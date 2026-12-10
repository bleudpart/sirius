"""Routeur HERMES : contrat { module, action, params }, journal et dispatch typé sans relecture du texte."""
import asyncio
import json
from pathlib import Path
from types import SimpleNamespace

import pytest
from fastapi import FastAPI, HTTPException
from fastapi.testclient import TestClient

import command_router
from command_log import CommandLog, make_command_log_router
from command_router import InvalidRoute, RouterUnavailable, route_command, validate_route
from local_docstore import LocalDocStore


def test_validate_route_accepts_catalog_routes_and_normalizes():
    route = validate_route({"module": "haccp", "action": "PRINT_DLC",
                            "params": {"produit": "  Sauce   tomate ", "quantite": 2.0}})
    assert route == {"module": "haccp", "action": "PRINT_DLC", "params": {"produit": "Sauce tomate", "quantite": 2}}
    assert validate_route({"module": "assistant", "action": "CHAT"})["params"] == {}
    step = validate_route({"module": "work", "action": "RUN_CONFIRM", "params": {
        "reference": "a" * 32, "step": "send_mail", "fingerprint": "b" * 64}})
    assert step["params"]["step"] == "send_mail"


@pytest.mark.parametrize("route", [
    {"module": "inconnu", "action": "OPEN", "params": {}},
    {"module": "haccp", "action": "BURN", "params": {}},
    {"module": "haccp", "action": "PRINT_DLC", "params": {"produit": "x", "imprimante": "192.168.1.2"}},
    {"module": "haccp", "action": "PRINT_DLC", "params": {"quantite": 0}},
    {"module": "haccp", "action": "PRINT_DLC", "params": {"quantite": 1.5}},
    {"module": "haccp", "action": "PRINT_DLC", "params": {"quantite": True}},
    {"module": "agenda", "action": "CREATE", "params": {"title": "RDV", "start": "2026-11-02T09:00:00"}},
    {"module": "work", "action": "RUN_CONFIRM", "params": {"reference": "a" * 32, "step": "Étape!", "fingerprint": "b" * 64}},
    {"module": "haccp", "action": "OPEN", "params": {}, "say": "texte libre"},
])
def test_validate_route_refuses_anything_outside_the_catalog(route):
    with pytest.raises(InvalidRoute):
        validate_route(route)


def _fake_model(monkeypatch, payloads):
    calls = []

    class Completions:
        async def create(self, **kwargs):
            calls.append(kwargs)
            payload = payloads.pop(0)
            if isinstance(payload, Exception):
                raise payload
            return SimpleNamespace(choices=[SimpleNamespace(message=SimpleNamespace(content=json.dumps(payload)))])

    monkeypatch.setattr(command_router, "fast_routes", lambda keys: [("groq", "k", "m1"), ("cerebras", "k", "m2")])
    monkeypatch.setattr(command_router, "fast_client",
                        lambda service, key: SimpleNamespace(chat=SimpleNamespace(completions=Completions())))
    monkeypatch.setattr(command_router, "fast_options", lambda service, tokens: {})
    return calls


def test_route_command_uses_json_mode_context_and_second_model(monkeypatch):
    calls = _fake_model(monkeypatch, [RuntimeError("quota"),
                                      {"module": "haccp", "action": "PRINT_DLC", "params": {"produit": "Sauce tomate", "quantite": 3}}])
    route = asyncio.run(route_command("imprime trois étiquettes sauce tomate",
                                      context={"mise_en_place": ["Sauce tomate"], "secret": "ignored"}))
    assert route["params"] == {"produit": "Sauce tomate", "quantite": 3}
    assert calls[1]["temperature"] == 0 and calls[1]["response_format"] == {"type": "json_object"}
    user_message = calls[1]["messages"][1]["content"]
    assert "MISE_EN_PLACE" in user_message and "secret" not in user_message


def test_invalid_model_output_becomes_clarification_never_an_action(monkeypatch):
    _fake_model(monkeypatch, [{"module": "mail", "action": "ACT_ON_MESSAGE", "params": {"ordinal": 1, "operation": "nuke"}}])
    route = asyncio.run(route_command("supprime tout"))
    assert route["module"] == "assistant" and route["action"] == "CLARIFY"


def test_unavailable_router_raises_instead_of_chatting(monkeypatch):
    _fake_model(monkeypatch, [RuntimeError("down"), RuntimeError("down")])
    with pytest.raises(RouterUnavailable):
        asyncio.run(route_command("ouvre la météo"))
    monkeypatch.setattr(command_router, "fast_routes", lambda keys: [])
    with pytest.raises(RouterUnavailable):
        asyncio.run(route_command("ouvre la météo"))


def test_frontend_catalog_copy_is_identical():
    backend = Path(__file__).resolve().parents[1] / "intent_catalog.json"
    frontend = Path(__file__).resolve().parents[2] / "frontend" / "src" / "lib" / "intentCatalog.json"
    assert json.loads(frontend.read_text(encoding="utf-8")) == json.loads(backend.read_text(encoding="utf-8"))


def test_command_log_redacts_and_is_scoped(tmp_path):
    db = LocalDocStore(tmp_path / "log.sqlite3")

    async def user(request, _db):
        uid = request.headers.get("x-user")
        if not uid:
            raise HTTPException(401)
        return {"user_id": uid}

    app = FastAPI()
    app.include_router(make_command_log_router(CommandLog(db), db, user), prefix="/api")
    with TestClient(app) as client:
        event = {"command_id": "cmd-12345678", "status": "routed", "text": "écris à jean@example.com au 06 12 34 56 78",
                 "route": {"module": "mail", "action": "ACT_ON_MESSAGE",
                           "params": {"ordinal": 1, "operation": "reply", "reply_text": "secret"}}, "source": "hermes"}
        assert client.post("/api/commands/log", json=event).status_code == 401
        assert client.post("/api/commands/log", json=event, headers={"x-user": "a"}).status_code == 200
        done = {"command_id": "cmd-12345678", "status": "succeeded", "source": "dispatcher"}
        assert client.post("/api/commands/log", json=done, headers={"x-user": "a"}).status_code == 200
        assert client.post("/api/commands/log", json={**done, "status": "bizarre"}, headers={"x-user": "a"}).status_code == 422
        rows = client.get("/api/commands/log", headers={"x-user": "a"}).json()["commands"]
        assert client.get("/api/commands/log", headers={"x-user": "b"}).json()["commands"] == []
    assert len(rows) == 1 and rows[0]["status"] == "succeeded"
    assert [item["status"] for item in rows[0]["events"]] == ["routed", "succeeded"]
    assert "example.com" not in rows[0]["text"] and "56 78" not in rows[0]["text"]
    assert rows[0]["route"]["params"]["reply_text"] == "[6 caractères]"


@pytest.fixture
def server_app(tmp_path, monkeypatch):
    import server
    db = LocalDocStore(tmp_path / "chat.sqlite3")

    async def user(request, _db):
        return {"user_id": request.headers.get("x-user", "one")}

    async def no_model(*args, **kwargs):
        pytest.fail("Une route typée ne doit pas réinterpréter le texte ni appeler la conversation")

    monkeypatch.setattr(server, "db", db)
    monkeypatch.setattr(server, "command_log", CommandLog(db))
    monkeypatch.setattr(server, "require_user", user)
    monkeypatch.setattr(server, "_rate_ok", lambda *args, **kwargs: True)
    monkeypatch.setattr(server.cloud_link, "should_relay_chat", lambda keys: False)
    monkeypatch.setattr(server.usage_quota, "consume", lambda *args, **kwargs: asyncio.sleep(0))
    for name in ("ask_sirius", "repondre_analyse", "answer_closing_question", "answer_activity_question"):
        monkeypatch.setattr(server, name, no_model)
    for service in (server.operational_work, server.finance_conversation, server.work_conversation):
        monkeypatch.setattr(service, "handle", no_model)
    app = FastAPI()
    app.include_router(server.api_router)
    return server, app


def test_intent_protocol_2_returns_validated_route_and_logs(server_app, monkeypatch):
    server, app = server_app
    seen = {}

    async def fake_route(text, keys=None, context=None):
        seen.update(text=text, context=context)
        return {"module": "ui", "action": "OPEN", "params": {"target": "meteo"}}

    monkeypatch.setattr(server, "route_command", fake_route)
    with TestClient(app) as client:
        body = {"text": "ouvre la météo", "protocol": 2, "command_id": "cmd-abcdef12", "context": {"platform": "android"}}
        data = client.post("/api/intent", json=body).json()
    assert data["protocol"] == 2 and data["route"]["action"] == "OPEN" and data["command_id"] == "cmd-abcdef12"
    assert seen["context"] == {"platform": "android"}
    rows = asyncio.run(server.command_log.recent("one"))
    assert rows[0]["status"] == "routed" and rows[0]["route"]["module"] == "ui"


def test_intent_protocol_2_router_outage_is_503_not_chat(server_app, monkeypatch):
    server, app = server_app

    async def down(*args, **kwargs):
        raise RouterUnavailable("down")

    monkeypatch.setattr(server, "route_command", down)
    with TestClient(app) as client:
        response = client.post("/api/intent", json={"text": "ouvre la météo", "protocol": 2, "command_id": "cmd-abcdef12"})
    assert response.status_code == 503
    assert asyncio.run(server.command_log.recent("one"))[0]["status"] == "failed"


def test_legacy_intent_without_protocol_is_unchanged(server_app, monkeypatch):
    server, app = server_app

    async def legacy(text):
        return {"action": "open_module", "target": "meteo"}

    async def must_not_route(*args, **kwargs):
        pytest.fail("Le protocole historique ne passe pas par HERMES v2")

    monkeypatch.setattr(server, "parse_intent", legacy)
    monkeypatch.setattr(server, "route_command", must_not_route)
    with TestClient(app) as client:
        assert client.post("/api/intent", json={"text": "ouvre la météo"}).json() == {"action": "open_module", "target": "meteo"}


def test_chat_rejects_invalid_route(server_app):
    _server, app = server_app
    with TestClient(app) as client:
        response = client.post("/api/chat", json={"text": "x", "route": {"module": "finance", "action": "BUY", "params": {}}})
    assert response.status_code == 422


@pytest.mark.parametrize("route, service, method", [
    ({"module": "finance", "action": "LIST_MONITORING", "params": {}}, "finance_conversation", "execute"),
    ({"module": "work", "action": "RESULTS", "params": {"view": "reminders"}}, "operational_work", "execute"),
    ({"module": "work", "action": "DAY", "params": {}}, "work_conversation", "execute"),
])
def test_chat_route_reaches_exactly_one_service(server_app, monkeypatch, route, service, method):
    server, app = server_app
    calls = []

    async def fake(*args, **kwargs):
        calls.append(args[0])
        return {"answer": "fait", "state": "READ_ONLY", "executed": False, "work_sources": [], "work_suggestions": []}

    monkeypatch.setattr(getattr(server, service), method, fake)
    with TestClient(app) as client:
        data = client.post("/api/chat", json={"text": "texte quelconque qui ne doit pas être relu", "route": route}).json()
    assert data["answer"] == "fait" and len(calls) == 1
    assert calls[0]["module"] == route["module"] and calls[0]["action"] == route["action"]


def test_agenda_route_stages_without_llm_and_keeps_confirmation(server_app, monkeypatch, tmp_path):
    server, app = server_app
    import chronos_assistant
    from chronos_store import ChronosStore

    store = ChronosStore(tmp_path / "chronos.sqlite3")
    monkeypatch.setattr("runtime_paths.data_file", lambda name: tmp_path / name)

    async def no_llm(*args, **kwargs):
        pytest.fail("Une route agenda typée ne rappelle pas de modèle")

    monkeypatch.setattr(chronos_assistant, "_next_tool", no_llm)

    async def not_strategic(*args, **kwargs):
        return None

    monkeypatch.setattr(server, "repondre_analyse", not_strategic)
    route = {"module": "agenda", "action": "CREATE", "params": {
        "title": "Dentiste", "start": "2026-11-20T09:00:00+01:00", "end": "2026-11-20T10:00:00+01:00"}}
    with TestClient(app) as client:
        staged = client.post("/api/chat", json={"text": "rdv dentiste", "route": route, "session_id": "s"}).json()
        assert staged["chronos_state"] == "WAITING_CONFIRMATION" and staged["chronos_changed"] is False
        assert store.list_events("one", __import__("datetime").date(2026, 11, 20), "Europe/Paris")["events"] == []
        missing_end = {**route, "params": {k: v for k, v in route["params"].items() if k != "end"}}
        assert "fin" in client.post("/api/chat", json={"text": "rdv", "route": missing_end, "session_id": "s"}).json()["answer"]
        token = staged["chronos_pending"]
        done = client.post("/api/chat", json={"text": f"confirme agenda {token}", "route": {
            "module": "assistant", "action": "CHAT", "params": {}}, "session_id": "s"}).json()
    assert done["chronos_changed"] is True
    events = store.list_events("one", __import__("datetime").date(2026, 11, 20), "Europe/Paris")["events"]
    assert [event["title"] for event in events] == ["Dentiste"]


def test_agenda_delete_route_with_ambiguous_target_asks(server_app, monkeypatch, tmp_path):
    server, app = server_app
    from chronos_store import ChronosStore

    store = ChronosStore(tmp_path / "chronos.sqlite3")
    monkeypatch.setattr("runtime_paths.data_file", lambda name: tmp_path / name)
    for hour in (9, 14):
        store.create_event("one", {"title": f"Réunion équipe {hour}h", "start": f"2026-11-20T{hour:02d}:00:00+01:00",
                                   "end": f"2026-11-20T{hour:02d}:30:00+01:00", "timezone": "Europe/Paris", "notes": ""})
    route = {"module": "agenda", "action": "DELETE", "params": {"date": "2026-11-20", "target": "réunion"}}
    with TestClient(app) as client:
        data = client.post("/api/chat", json={"text": "supprime la réunion", "route": route}).json()
    assert "Plusieurs rendez-vous" in data["answer"] and data["chronos_pending"] is None


def test_home_resolution_never_picks_an_arbitrary_device():
    from home_assistant import _tokens, resolve_entities
    ents = [{"entity_id": eid, "domain": eid.split(".")[0], "name": name, "tokens": _tokens(name)}
            for eid, name in [("light.salon", "Lumière salon"), ("light.cuisine", "Lumière cuisine plan de travail"),
                              ("switch.salon", "Prise salon"), ("light.chambre", "Chambre")]]
    assert [e["entity_id"] for e in resolve_entities(ents, {"salon"}, "light")] == ["light.salon"]
    assert len(resolve_entities(ents, {"salon"})) == 2
    assert resolve_entities(ents, {"garage"}) == []
