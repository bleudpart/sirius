"""Bouton « Relancer » : la cle BYOK voyage en memoire vive, jamais en SQLite ni via la cle du serveur."""
import asyncio
from unittest.mock import AsyncMock

import pytest
from fastapi import FastAPI, HTTPException
from fastapi.testclient import TestClient

import cloud_link
import tri_cortex.vision as vision_module
from provider_access import _vision_header_key, bind_keys, personal_key
from services.haccp_vision import VisionKeyRejected
from tri_cortex.routes import make_cortex_router
from tri_cortex.schemas import AwaitingUserKey, TaskContext, TaskFailed
from test_tri_cortex import label, runtime, stored, until
from test_tri_cortex_api import Database

KEY = "sk-relance-personnelle-0123456789"
SCOPE = "user:solo"


def bind_vision_headers(app):
    """Equivalent minimal de ProviderAccessMiddleware pour les en-tetes Vision."""
    async def wrapped(scope, receive, send):
        if scope["type"] == "http":
            bind_keys(_vision_header_key(scope))
        await app(scope, receive, send)
    return wrapped


@pytest.fixture
def relaunch(tmp_path, monkeypatch):
    monkeypatch.setattr(cloud_link, "relay_allowed", lambda: False)
    seen = []

    async def reader(*_args):
        seen.append(personal_key("openai"))
        if len(seen) == 1:
            raise TaskFailed("Lecture illisible")
        return label()

    async def authenticate(connection, _db):
        if connection.headers.get("x-test-user") != "solo":
            raise HTTPException(401, "Session requise")
        return {"user_id": "solo"}

    core = runtime(tmp_path, reader)
    app = FastAPI()
    app.include_router(make_cortex_router(Database(), authenticate, core,
                                          allowed_origins=frozenset({"https://example.test"})), prefix="/api")
    with TestClient(bind_vision_headers(app)) as client:
        client.portal.call(core.start)
        try:
            job = client.portal.call(core.vision, TaskContext(scope=SCOPE, actor_id="solo"),
                                     b"photo-relance", "image/png", "vision_label", "relance")
            client.portal.call(until, lambda: core.store.get(job.id, frozenset({SCOPE})).state == "failed")
            yield client, core, job, seen
        finally:
            client.portal.call(core.stop)


HEADERS = {"x-test-user": "solo", "origin": "https://example.test"}


def test_relancer_sans_cle_refuse_explicitement_sans_toucher_la_tache(relaunch, tmp_path):
    client, core, job, seen = relaunch
    response = client.post(f"/api/cortex/tri/jobs/{job.id}/retry", headers=HEADERS)
    assert response.status_code == 400
    assert "Réglages › Clés API" in response.json()["detail"]
    assert core.store.get(job.id, frozenset({SCOPE})).state == "failed"
    assert len(seen) == 1


def test_relancer_transmet_la_cle_en_memoire_sans_l_ecrire_en_sqlite(relaunch, tmp_path):
    client, core, job, seen = relaunch
    response = client.post(f"/api/cortex/tri/jobs/{job.id}/retry", headers=HEADERS | {"X-Sirius-OpenAI-Key": KEY})
    assert response.status_code == 202, response.text
    client.portal.call(until, lambda: core.store.get(job.id, frozenset({SCOPE})).state == "done")
    assert seen == ["", KEY]
    assert KEY not in stored(tmp_path)


def test_relancer_via_le_relais_cloud_transmet_la_cle_en_en_tete(relaunch, monkeypatch):
    client, _core, job, _seen = relaunch
    monkeypatch.setattr(cloud_link, "relay_allowed", lambda: True)
    mocked = AsyncMock(return_value={"id": job.id})
    monkeypatch.setattr(cloud_link, "relay_cortex", mocked)
    client.post(f"/api/cortex/tri/jobs/{job.id}/retry", headers=HEADERS | {"X-Sirius-OpenAI-Key": KEY})
    assert mocked.await_args.kwargs["headers"] == {"X-Sirius-OpenAI-Key": KEY}


def test_cle_refusee_met_la_tache_en_attente_et_oublie_la_cle(tmp_path, monkeypatch):
    async def rejected(*_args, **_kwargs):
        raise VisionKeyRejected()

    monkeypatch.setattr(vision_module, "demander_document_vision", rejected)
    monkeypatch.setattr(vision_module, "validate_source_image", lambda *_args: None)

    async def scenario():
        core = runtime(tmp_path, vision_module.read_vision)
        await core.start()
        try:
            context = TaskContext(scope=SCOPE, actor_id="solo")
            bind_keys({"openai": KEY})
            try:
                job = await core.vision(context, b"photo-refusee", "image/png", "vision_label", "refus")
            finally:
                bind_keys({})
            await until(lambda: core.store.get(job.id, frozenset({SCOPE})).state == "awaiting_user_key")
            parked = core.store.get(job.id, frozenset({SCOPE}))
            assert "refusée par le fournisseur" in parked.error_message
            assert core.vision_keys.peek(SCOPE, job.input.image_digest) is None
            assert KEY not in stored(tmp_path)
        finally:
            await core.stop()

    asyncio.run(scenario())
