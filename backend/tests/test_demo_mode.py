import asyncio
import sqlite3
from datetime import datetime, timedelta, timezone
from unittest.mock import AsyncMock

import httpx
import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

import cloud_link
import pdf_exporter
from access_gate import AccessGateMiddleware
from demo_mode import DemoStore
from local_docstore import LocalDocStore
from routes.demo import make_demo_router
from provider_access import ProviderAccessMiddleware
from schemas.haccp import PARIS


@pytest.fixture
def api(tmp_path):
    store = DemoStore(tmp_path / "demo.sqlite3")
    app = FastAPI()
    app.include_router(make_demo_router(lambda: store), prefix="/api")
    app.add_middleware(AccessGateMiddleware, db=None)
    app.add_middleware(ProviderAccessMiddleware, db=None)
    with TestClient(app) as client:
        yield store, client
    store.engine.dispose()


def start(client):
    response = client.post("/api/demo/start")
    assert response.status_code == 200, response.text
    return response.json()


def headers(guest):
    return {"X-Sirius-Demo-Session": guest["token"]}


def test_demo_data_is_scoped_idempotent_and_fully_purged(api, tmp_path):
    store, client = api
    real = LocalDocStore(tmp_path / "real.sqlite3")
    asyncio.run(real.agora_deals.insert_one({"user_id": "real", "id": "real-deal"}))
    before = (tmp_path / "real.sqlite3").read_bytes()
    one, two = start(client), start(client)
    h1, h2 = headers(one), headers(two)
    assert client.post("/api/demo/start", headers=h1).json() == one
    paris_today = datetime.now(PARIS).date()
    today = paris_today.isoformat()
    query = f"?start_date={today}&end_date={today}&comparison=none"
    dashboard = client.get(f"/api/demo/finance/{one['company_id']}/dashboard{query}", headers=h1)
    assert dashboard.status_code == 200, dashboard.text
    for kind in ("revenues", "expenses"):
        result = client.get(f"/api/demo/finance/{one['company_id']}/entries/{kind}", headers=h1)
        assert len(result.json()["entries"]) == 1
    assert client.get(f"/api/demo/finance/{two['company_id']}/dashboard{query}", headers=h1).status_code == 404
    records = client.get("/api/demo/haccp/registre/recherche?terme=DEMO-LOT", headers=h1).json()
    assert len(records) == 2
    assert {record["dlc_ou_ddm"] for record in records} == {
        (paris_today + timedelta(days=1)).isoformat(), (paris_today + timedelta(days=7)).isoformat()
    }
    events = client.get("/api/demo/sentinel", headers=h1).json()["events"]
    assert len(events) == 2 and all(event["links"] for event in events)
    assert {event["module"] for event in events} == {"finance", "haccp"}
    assert not {event["event_id"] for event in events}.intersection(
        event["event_id"] for event in client.get("/api/demo/sentinel", headers=h2).json()["events"]
    )
    deal = client.get("/api/demo/agora/deals", headers=h1).json()["deals"][0]
    assert client.get(f"/api/demo/agora/deals/{deal['id']}/pdf", headers=h2).status_code == 404
    assert client.post("/api/demo/exit", headers=h1).json() == {"ok": True, "cleaned": True}
    assert client.post("/api/demo/exit", headers=h1).json() == {"ok": True, "cleaned": True}
    assert client.get("/api/demo/sentinel", headers=h1).status_code == 401
    assert len(client.get("/api/demo/haccp/registre/recherche", headers=h2).json()) == 2
    with store.connection() as connection:
        scope = store.scope(one["id"])
        for table in ("sm_episodes", "sm_entities", "sm_invalidations"):
            assert connection.execute(f"SELECT count(*) FROM {table} WHERE scope=?", (scope,)).fetchone()[0] == 0
        assert connection.execute("SELECT count(*) FROM sm_mentions").fetchone()[0] == 2
        assert connection.execute("SELECT count(*) FROM documents WHERE user_id=?", (scope,)).fetchone()[0] == 0
        assert connection.execute("SELECT count(*) FROM etiquettes_haccp WHERE scope_key=?", (scope,)).fetchone()[0] == 0
        for table in ("finance_revenues", "finance_expenses"):
            assert connection.execute(f"SELECT count(*) FROM {table} WHERE company_id=?", (one["company_id"],)).fetchone()[0] == 0
    client.post("/api/demo/exit", headers=h2).raise_for_status()
    with store.connection() as connection:
        for table in ("demo_sessions", "documents", "sm_episodes", "sm_entities", "sm_mentions",
                      "finance_revenues", "finance_expenses", "finance_companies", "etiquettes_haccp"):
            assert connection.execute(f"SELECT count(*) FROM {table}").fetchone()[0] == 0
    assert (tmp_path / "real.sqlite3").read_bytes() == before


def test_demo_exports_and_help_never_use_provider_or_cloud(api, monkeypatch):
    import provider_access
    import auth_api
    store, client = api
    monkeypatch.setenv("OPENAI_API_KEY", "server-key-never-used")
    monkeypatch.setenv("GROQ_API_KEY", "server-groq-never-used")
    remote = AsyncMock(side_effect=AssertionError("Aucun appel externe autorisé"))
    monkeypatch.setattr(auth_api, "require_user", remote)
    monkeypatch.setattr(provider_access, "provider_key", lambda *_args, **_kwargs: pytest.fail("Clé IA interdite en démo"))
    monkeypatch.setattr(httpx.AsyncClient, "request", remote)
    monkeypatch.setattr(cloud_link, "relay_haccp_registry", remote)
    monkeypatch.setattr(cloud_link, "relay_json", remote)
    guest = start(client)
    h = headers(guest)
    deal = client.get("/api/demo/agora/deals", headers=h).json()["deals"][0]
    paths = (f"/api/demo/agora/deals/{deal['id']}/pdf", "/api/demo/haccp/registre/export-pdf")
    monkeypatch.setattr(pdf_exporter, "_weasyprint", lambda _html: None)
    for path in paths:
        assert client.get(path).status_code == 401
        response = client.get(path, headers={**h, "X-Sirius-OpenAI-Key": "personal-never-used"})
        assert response.status_code == 200 and response.content.startswith(b"%PDF")
        assert "DEMO" in response.headers["content-disposition"]
    monkeypatch.setattr(pdf_exporter, "_reportlab", lambda *_args: None)
    for path in paths:
        response = client.get(path, headers=h)
        assert response.status_code == 200 and response.headers["content-type"].startswith("text/html")
        assert "DÉMONSTRATION" in response.text
    support = client.post("/api/demo/support", headers=h, json={"text": "aide HACCP"}).json()
    assert support["answer"] and support["is_demo"]
    assert client.post("/api/demo/chat", headers=h, json={"text": "question payante"}).status_code == 403
    assert client.post("/api/demo/haccp/etiquettes/scan", headers=h).status_code == 403
    assert client.get("/api/demo/cloud/status", headers=h).status_code == 403
    remote.assert_not_called()
    with store.connection() as connection:
        assert "personal-never-used" not in str(connection.execute("SELECT * FROM documents").fetchall())
    assert guest["token"].encode() not in store.path.read_bytes()


def test_expiry_and_failed_cleanup_do_not_unlock_before_confirmation(api, monkeypatch):
    store, client = api
    guest = start(client)
    with store.connection() as connection:
        connection.execute("UPDATE demo_sessions SET expires_at=? WHERE id=?",
                           ((datetime.now(timezone.utc) - timedelta(seconds=1)).isoformat(), guest["id"]))
        connection.commit()
    assert client.get("/api/demo/sentinel", headers=headers(guest)).status_code == 410
    with store.connection() as connection:
        assert connection.execute("SELECT count(*) FROM sm_episodes").fetchone()[0] == 0
    real_purge = store.purge
    def broken(*_args, **_kwargs):
        raise sqlite3.OperationalError("Simulation nettoyage indisponible")
    monkeypatch.setattr(store, "purge", broken)
    assert client.post("/api/demo/exit", headers=headers(guest)).status_code == 503
    monkeypatch.setattr(store, "purge", real_purge)
    assert client.post("/api/demo/exit", headers=headers(guest)).json()["cleaned"] is True
