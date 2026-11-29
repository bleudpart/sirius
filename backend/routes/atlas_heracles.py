# © 2026 Daniel Partel – ΣIRIUS Assistant. Tous droits réservés.
"""Stub de compatibilité ATLAS (itinéraires) et route HERACLES (OSINT sur pseudo public)."""

import asyncio
import logging
import sqlite3
import time
import uuid
from collections import deque
from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, HTTPException, Request, Response
from pydantic import BaseModel, Field
from pymongo.errors import PyMongoError

import osint_scanner
import pdf_exporter

logger = logging.getLogger(__name__)

DISCLAIMER = (
    "Ce module analyse uniquement des données publiques. Utilisation réservée aux démarches "
    "légitimes, conformes à la loi et au respect de la vie privée."
)
SCANS_PER_WINDOW = 10
SCAN_WINDOW = 600.0
REPORT_RETENTION = timedelta(days=30)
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


class HeraclesPdf(BaseModel):
    report_id: str = Field(pattern=r"^[0-9a-f]{32}$")


def _report_context(result: dict) -> dict:
    """Le rapport ne reprend que le resultat enregistre cote serveur, jamais un contenu envoye par le client."""
    found = [item for item in result.get("results", []) if item.get("status") == osint_scanner.FOUND]
    uncertain = [item for item in result.get("results", []) if item.get("status") == osint_scanner.UNCERTAIN]
    checked = result.get("checked_at") or ""
    try:
        checked = datetime.fromisoformat(checked).astimezone(timezone.utc).strftime("%d/%m/%Y %H:%M UTC")
    except ValueError:
        pass
    return {
        "title": "Rapport d'enquête HERACLES",
        "subtitle": "Recherche de pseudo public — ΣIRIUS",
        "generated_at": datetime.now(timezone.utc).strftime("%d/%m/%Y %H:%M UTC"),
        "meta": [
            ("Cible", result.get("username", "")),
            ("Type", "Pseudo public"),
            ("Date de l'enquête", checked),
            ("Plateformes vérifiées", str(len(result.get("results", [])))),
            ("Profils confirmés", str(len(found))),
        ],
        "notice": DISCLAIMER + " Un profil trouvé indique qu'un compte porte ce pseudo, pas qu'il appartient à la même personne.",
        "sections": [
            {"heading": "Profils confirmés", "columns": ["Plateforme", "Adresse"],
             "rows": [[item.get("label", ""), item.get("url", "")] for item in found],
             "empty": "Aucun profil confirmé."},
            {"heading": "Liens à vérifier manuellement", "columns": ["Plateforme", "Adresse"],
             "rows": [[item.get("label", ""), item.get("url", "")] for item in uncertain],
             "empty": "Aucun lien en attente de vérification."},
        ],
        "footer": result.get("summary", ""),
    }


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
        result["report_id"] = await save_report(uid, result)
        found = sum(item["status"] == osint_scanner.FOUND for item in result["results"])
        return response(username, "username", result, f"Enquête terminée sur le pseudo {username} : {found} profil(s) trouvé(s).")

    async def save_report(uid: str, result: dict) -> str | None:
        now = datetime.now(timezone.utc)
        report_id = uuid.uuid4().hex
        stored = {key: value for key, value in result.items() if key != "memorized"}
        try:
            await db.heracles_reports.delete_many({"user_id": uid, "created_at": {"$lt": (now - REPORT_RETENTION).isoformat()}})
            await db.heracles_reports.insert_one(
                {"report_id": report_id, "user_id": uid, "created_at": now.isoformat(), "result": stored})
        except (PyMongoError, sqlite3.Error, OSError) as error:
            logger.warning("[HERACLES] Rapport non enregistré (%s)", type(error).__name__)
            return None
        return report_id

    @router.post("/heracles/pdf")
    async def heracles_pdf(body: HeraclesPdf, request: Request):
        user = await require_user(request, db)
        report = await db.heracles_reports.find_one({"report_id": body.report_id, "user_id": user["user_id"]})
        if not report:
            raise HTTPException(status_code=404, detail="Rapport introuvable. Relance l'enquête pour l'exporter.")
        document = await asyncio.to_thread(
            pdf_exporter.export_document, "heracles_report.html", _report_context(report["result"]))
        name = "".join(c if c.isalnum() or c in "-_" else "_" for c in report["result"].get("username", ""))[:40]
        return Response(document.content, media_type=document.media_type, headers={
            "Content-Disposition": f'attachment; filename="OSINT_{name or "rapport"}.{document.extension}"',
            "X-Sirius-Export-Engine": document.engine, "Cache-Control": "no-store",
        })

    return router
