"""Journal structuré des commandes : texte entendu -> route JSON -> statut d'exécution réel.

Une entrée par `command_id`, cloisonnée par utilisateur. Le texte est tronqué et les adresses
ou numéros sont masqués ; les contenus libres (corps de mail, réponse...) ne sont jamais
stockés, seule leur longueur l'est.
"""
from __future__ import annotations

import re
from datetime import datetime, timezone
from typing import Literal

from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel, Field

MAX_ENTRIES = 500
MAX_EVENTS = 20
SENSITIVE_PARAMS = {"body", "message", "reply_text", "text", "notes", "fact", "question"}
STATUSES = ("received", "routed", "needs_clarification", "awaiting_confirmation", "running",
            "accepted", "succeeded", "failed", "cancelled", "unknown")
_ID = r"^[A-Za-z0-9_-]{8,64}$"
_EMAIL = re.compile(r"[^@\s]+@[^@\s]+\.[^@\s]+")
_NUMBER = re.compile(r"\+?\d[\d .-]{7,}\d")


def redact(text: str | None, limit: int = 300) -> str:
    value = _EMAIL.sub("[e-mail]", " ".join(str(text or "").split()))
    return _NUMBER.sub("[numéro]", value)[:limit]


def redact_params(params: dict | None) -> dict:
    clean = {}
    for name, value in (params or {}).items():
        if name in SENSITIVE_PARAMS and isinstance(value, str):
            clean[name] = f"[{len(value)} caractères]"
        elif isinstance(value, str):
            clean[name] = redact(value, 120)
        elif isinstance(value, (int, float, bool)) or value is None:
            clean[name] = value
        elif isinstance(value, list):
            clean[name] = [redact(str(item), 40) for item in value[:10]]
    return clean


class RouteIn(BaseModel):
    module: str = Field(max_length=40)
    action: str = Field(max_length=40)
    params: dict = Field(default_factory=dict)


class CommandEvent(BaseModel):
    command_id: str = Field(pattern=_ID)
    status: Literal[STATUSES]
    text: str | None = Field(default=None, max_length=2000)
    route: RouteIn | None = None
    source: str | None = Field(default=None, max_length=40)
    detail: str | None = Field(default=None, max_length=500)


class CommandLog:
    def __init__(self, db):
        self.collection = db.sirius_command_log

    async def record(self, user_id: str, event: CommandEvent | dict) -> None:
        event = event if isinstance(event, CommandEvent) else CommandEvent(**event)
        now = datetime.now(timezone.utc).isoformat()
        query = {"user_id": user_id, "command_id": event.command_id}
        existing = await self.collection.find_one(query, {"_id": 0, "events": 1})
        entry = {"status": event.status, "at": now}
        if event.source:
            entry["source"] = event.source[:40]
        if event.detail:
            entry["detail"] = redact(event.detail, 200)
        fields = {"status": event.status, "updated_at": now,
                  "events": ((existing or {}).get("events") or [])[-(MAX_EVENTS - 1):] + [entry]}
        if event.text is not None:
            fields["text"] = redact(event.text)
        if event.route is not None:
            fields["route"] = {"module": event.route.module, "action": event.route.action,
                               "params": redact_params(event.route.params)}
        if existing is None:
            fields.update(user_id=user_id, command_id=event.command_id, created_at=now)
        await self.collection.update_one(query, {"$set": fields}, upsert=True)
        if existing is None:
            await self._prune(user_id)

    async def _prune(self, user_id: str) -> None:
        excess = await self.collection.count_documents({"user_id": user_id}) - MAX_ENTRIES
        if excess <= 0:
            return
        oldest = await self.collection.find({"user_id": user_id}, {"_id": 0, "command_id": 1}) \
            .sort("created_at", 1).limit(excess).to_list(excess)
        await self.collection.delete_many({"user_id": user_id,
                                           "command_id": {"$in": [row["command_id"] for row in oldest]}})

    async def recent(self, user_id: str, limit: int = 50) -> list[dict]:
        return await self.collection.find({"user_id": user_id}, {"_id": 0, "user_id": 0}) \
            .sort("updated_at", -1).limit(limit).to_list(limit)


def make_command_log_router(log: CommandLog, db, require_user):
    router = APIRouter(prefix="/commands", tags=["commands"])

    @router.post("/log")
    async def write(event: CommandEvent, request: Request):
        user = await require_user(request, db)
        await log.record(user["user_id"], event)
        return {"ok": True}

    @router.get("/log")
    async def read(request: Request, limit: int = 50):
        user = await require_user(request, db)
        if not 1 <= limit <= 200:
            raise HTTPException(422, "limit doit être compris entre 1 et 200.")
        return {"commands": await log.recent(user["user_id"], limit)}

    return router
