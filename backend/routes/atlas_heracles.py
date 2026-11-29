# © 2026 Daniel Partel – ΣIRIUS Assistant. Tous droits réservés.
"""Stub de compatibilité ATLAS (itinéraires) et route HERACLES (OSINT sur pseudo public)."""

import asyncio
import logging
import sqlite3
import time
from collections import deque

from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel, Field

import osint_scanner

logger = logging.getLogger(__name__)

DISCLAIMER = (
    "Ce module analyse uniquement des données publiques. Utilisation réservée aux démarches "
    "légitimes, conformes à la loi et au respect de la vie privée."
)
SCANS_PER_WINDOW = 10
SCAN_WINDOW = 600.0
_UNSUPPORTED = {
    "email": "La vérification d'un email",
    "phone": "La vérification d'un numéro de téléphone",
    "name": "La recherche par nom",
}


def make_stub_router():
    router = APIRouter(tags=["stubs"])

    @router.get("/atlas/route")
    async def atlas_route_get():
        return {"ok": True, "route": {"from": "Paris", "to": "Lyon", "distance_km": 420}, "status": "stub"}

    @router.post("/atlas/route")
    async def atlas_route_post(payload: dict | None = None):
        body = payload or {}
        return {"ok": True, "route": {"from": body.get("from_address", "Paris"), "to": body.get("to_address", "Lyon"), "distance_km": 420}, "status": "stub"}

    return router


class HeraclesCheck(BaseModel):
    input: str = Field(min_length=1, max_length=200)
    authorized: bool = False


def make_heracles_router(db, require_user, services, scan=osint_scanner.scan_username):
    router = APIRouter(tags=["heracles"])
    running: set[str] = set()
    history: dict[str, deque] = {}

    def allow(uid: str) -> bool:
        now = time.monotonic()
        recent = history.setdefault(uid, deque())
        while recent and recent[0] <= now - SCAN_WINDOW:
            recent.popleft()
        if len(recent) >= SCANS_PER_WINDOW:
            return False
        recent.append(now)
        return True

    def response(value: str, kind: str, result: dict, text: str) -> dict:
        return {
            "ok": True, "intent": "heracles.check", "responseText": text,
            "parameters": {"input": value, "inputType": kind}, "requiresConfirmation": False,
            "disclaimer": DISCLAIMER, "result": result,
        }

    @router.post("/heracles/check")
    async def heracles_check(body: HeraclesCheck, request: Request):
        user = await require_user(request, db)
        if not body.authorized:
            raise HTTPException(status_code=400, detail="Confirme que ta démarche est légitime avant de lancer l'enquête.")
        value = body.input.strip()
        kind = osint_scanner.classify_input(value)
        if kind != "username":
            summary = f"{_UNSUPPORTED[kind]} n'est pas encore disponible. HERACLES recherche pour l'instant un pseudo."
            return response(value, kind, {"type": "unsupported", "requested": kind, "summary": summary}, summary)
        try:
            username = osint_scanner.normalize_username(value)
        except osint_scanner.InvalidUsername as error:
            raise HTTPException(status_code=400, detail=str(error)) from error
        uid = user["user_id"]
        if uid in running:
            raise HTTPException(status_code=409, detail="Une enquête HERACLES est déjà en cours.")
        if not allow(uid):
            raise HTTPException(status_code=429, detail="Trop d'enquêtes HERACLES. Réessaie dans quelques minutes.")
        running.add(uid)
        try:
            result = await scan(username)
        except asyncio.TimeoutError as error:
            raise HTTPException(status_code=504, detail="L'enquête a dépassé 30 secondes. Réessaie plus tard.") from error
        finally:
            running.discard(uid)
        event_id, payload = osint_scanner.memory_payload(result)
        try:
            await services.memory_event("osint", f"user:{uid}", uid, event_id, payload)
            result["memorized"] = True
        except (OSError, ValueError, sqlite3.Error) as error:
            logger.warning("[HERACLES] Mémoire temporelle non confirmée (%s)", type(error).__name__)
            result["memorized"] = False
        found = sum(item["status"] == osint_scanner.FOUND for item in result["results"])
        return response(username, "username", result, f"Enquête terminée sur le pseudo {username} : {found} profil(s) trouvé(s).")

    return router
