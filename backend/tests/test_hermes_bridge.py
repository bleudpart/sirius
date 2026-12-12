import asyncio
import json
import time
from types import SimpleNamespace
from unittest.mock import AsyncMock

import httpx
import pytest
from fastapi import FastAPI

import server
import sirius_brain
from services import hermes_bridge as bridge


@pytest.fixture
def configured(monkeypatch):
    monkeypatch.setenv("HERMES_API_URL", "https://hermes.example/api/hermes/ask")
    monkeypatch.setenv("HERMES_API_KEY", "test-hermes-key")
    monkeypatch.setenv("HERMES_TIMEOUT_SECONDS", "6.0")
    monkeypatch.setattr(bridge, "_client", None)


@pytest.mark.parametrize("query,expected", [
    ("Comment installer ΣIRIUS sur Android ?", True),
    ("Quels sont les tarifs de Sirius ?", True),
    ("Quelles mises à jour de ΣIRIUS sont disponibles ?", True),
    ("Où est la documentation de Sirius ?", True),
    ("Comment fonctionne le BYOK ?", True),
    ("Je suis bêta-testeur, remonte ce bug au portail de Sirius", True),
    ("Comment ajouter mes clés API ?", True),
    ("Comment fonctionne le module de Sirius ?", True),
    ("Sirius, ouvre les réglages", False),
    ("Sirius, ouvre le module d'abonnement", False),
    ("Ouvre HACCP", False),
    ("Quelle température HACCP dans Sirius ?", False),
    ("Crée une facture dans Sirius", False),
    ("Calcule 20 * 5", False),
    ("Quel est le prix du boeuf ?", False),
    ("Comment faire un gâteau ?", False),
    ("Quelles nouveautés chez Apple ?", False),
    ("Bonjour", False),
])
def test_tool_scope_preserves_local_domains(query, expected):
    assert bridge.should_ask_hermes(query) is expected


def test_validated_non_chat_route_keeps_priority():
    assert not bridge.should_ask_hermes(
        "Quels sont les tarifs de Sirius ?",
        {"module": "ui", "action": "OPEN_MODULE", "params": {"module": "pricing"}},
    )


def test_payload_bearer_and_connection_reuse(configured, monkeypatch):
    async def scenario():
        requests = []

        def handler(request):
            requests.append(request)
            return httpx.Response(200, json={"answer": " Une aide concise. ", "action": {"type": "delete"}})

        client = httpx.AsyncClient(transport=httpx.MockTransport(handler))
        monkeypatch.setattr(bridge, "_client", client)
        try:
            for voice_mode in (True, False):
                assert await bridge.ask_hermes("Question", session_id="opaque", voice_mode=voice_mode) == "Une aide concise."
            assert [json.loads(r.content) for r in requests] == [
                {"query": "Question", "source": "sirius_app", "session_id": "opaque", "voice_mode": mode}
                for mode in (True, False)
            ]
            assert all(r.headers["Authorization"] == "Bearer test-hermes-key" for r in requests)
            assert requests[0].extensions["timeout"]["read"] == 6.0
            assert bridge._client is client
        finally:
            await bridge.close_hermes_connection()
        assert client.is_closed
        assert bridge._client is None

    asyncio.run(scenario())


@pytest.mark.parametrize("response", [
    httpx.Response(503, json={"answer": "Ne pas utiliser cette erreur"}),
    httpx.Response(401, json={"answer": "Refus"}),
    httpx.Response(302, headers={"Location": "https://other.example/"}),
    httpx.Response(200, content=b"not-json"),
    httpx.Response(200, json={"answer": "   "}),
    httpx.Response(200, json={"answer": 42}),
    httpx.Response(200, json=["unexpected"]),
    httpx.Response(200, json={"response": "Contrat incorrect"}),
])
def test_bad_response_is_explicit_failure(configured, monkeypatch, response):
    async def scenario():
        client = httpx.AsyncClient(transport=httpx.MockTransport(lambda _request: response))
        monkeypatch.setattr(bridge, "_client", client)
        try:
            with pytest.raises(bridge.HermesUnavailable) as error:
                await bridge.ask_hermes("Question", session_id="test")
            assert "test-hermes-key" not in str(error.value)
        finally:
            await bridge.close_hermes_connection()

    asyncio.run(scenario())


@pytest.mark.parametrize("url,timeout", [
    ("http://hermes.example/ask", "6"),
    ("https://user:secret@hermes.example/ask", "6"),
    ("https://hermes.example/ask?key=secret", "6"),
    ("https://hermes.example:invalid/ask", "6"),
    ("https://hermes.example/ask", "nan"),
    ("https://hermes.example/ask", "0"),
    ("https://hermes.example/ask", "invalid"),
])
def test_invalid_configuration_does_not_create_client(configured, monkeypatch, url, timeout):
    monkeypatch.setenv("HERMES_API_URL", url)
    monkeypatch.setenv("HERMES_TIMEOUT_SECONDS", timeout)
    with pytest.raises(bridge.HermesUnavailable, match="configuration invalide"):
        asyncio.run(bridge.ask_hermes("Question", session_id="test"))
    assert bridge._client is None


def test_total_timeout_has_no_retry(configured, monkeypatch):
    async def scenario():
        post = AsyncMock()

        async def slow(*_args, **_kwargs):
            await asyncio.sleep(1)

        post.side_effect = slow
        monkeypatch.setattr(bridge, "_client", SimpleNamespace(is_closed=False, post=post))
        monkeypatch.setenv("HERMES_TIMEOUT_SECONDS", "0.03")
        started = time.perf_counter()
        with pytest.raises(bridge.HermesUnavailable):
            await bridge.ask_hermes("Question", session_id="test")
        assert time.perf_counter() - started < 0.5
        assert post.await_count == 1

    asyncio.run(scenario())


@pytest.mark.parametrize("stream", [False, True])
@pytest.mark.parametrize("available", [False, True])
def test_chat_delegation_and_local_fallback(configured, monkeypatch, caplog, stream, available):
    async def scenario():
        app = FastAPI()
        app.include_router(server.api_router)
        user = {"user_id": "hermes-test-user"}
        monkeypatch.setattr(server, "require_user", AsyncMock(return_value=user))
        monkeypatch.setattr(server, "_rate_ok", lambda *_args, **_kwargs: True)
        monkeypatch.setattr(server, "_work_chat_response", AsyncMock(return_value=None))
        monkeypatch.setattr(server, "_chronos_chat_response", AsyncMock(return_value=None))
        monkeypatch.setattr(server, "_with_themis_context", AsyncMock())
        monkeypatch.setattr(server.cloud_link, "should_relay_chat", lambda _keys: False)
        monkeypatch.setattr(server, "_gather_memory_context", AsyncMock(return_value=[]))
        monkeypatch.setattr(server, "personal_key", lambda *_args: True)
        monkeypatch.setattr(server, "k3_source", lambda: "local")
        monkeypatch.setattr(server, "_support_action", lambda *_args: None)
        monkeypatch.setattr(server, "should_extract_memory", lambda *_args: False)
        store = SimpleNamespace(find_one=AsyncMock(return_value=None), update_one=AsyncMock())
        monkeypatch.setattr(server, "db", SimpleNamespace(sirius_chats=store))

        async def answer(_scope, operation):
            return await operation()

        monkeypatch.setattr(server.tri_cortex.brain1, "answer", answer)
        local = AsyncMock(return_value={"reponse": "Réponse locale"})
        monkeypatch.setattr(server, "ask_sirius", local)
        local_stream_calls = []

        async def local_stream(**_kwargs):
            local_stream_calls.append(True)
            yield "Réponse locale"

        monkeypatch.setattr(sirius_brain, "ask_sirius_stream", local_stream)
        remote = AsyncMock(
            return_value="Réponse HERMES",
            side_effect=None if available else bridge.HermesUnavailable("appel indisponible"),
        )
        monkeypatch.setattr(server, "ask_hermes", remote)
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://test") as client:
            response = await client.post(
                "/api/chat/stream" if stream else "/api/chat",
                json={"text": "Quels sont les tarifs de ΣIRIUS ?", "session_id": "device", "voice_mode": False},
            )
        assert response.status_code == 200
        if stream:
            events = [json.loads(line[6:]) for line in response.text.splitlines() if line.startswith("data: ")]
            assert [e["type"] for e in events] == ["delta", "done"]
            result = events[-1]
        else:
            result = response.json()
        assert result["answer"] == ("Réponse HERMES" if available else "Réponse locale")
        assert result["action"] is None
        assert remote.await_count == 1
        assert remote.call_args.kwargs["voice_mode"] is False
        opaque = remote.call_args.kwargs["session_id"]
        assert len(opaque) == 64 and "hermes-test-user" not in opaque
        assert store.update_one.await_count == 1
        assert store.update_one.call_args.args[1]["$set"]["history"][-1]["content"] == result["answer"]
        assert (local.await_count + len(local_stream_calls)) == (0 if available else 1)
        if available:
            assert result["key_source"] == "hermes"
        else:
            assert "Repli sur l'auto-support local" in caplog.text
        assert "test-hermes-key" not in caplog.text

    asyncio.run(scenario())


def test_disabled_configuration_preserves_existing_path(monkeypatch):
    monkeypatch.delenv("HERMES_API_URL", raising=False)
    monkeypatch.delenv("HERMES_API_KEY", raising=False)
    remote = AsyncMock()
    monkeypatch.setattr(server, "ask_hermes", remote)
    result = asyncio.run(server._hermes_chat_response(
        server.ChatRequest(text="Comment installer Sirius ?"), "user:device", [],
    ))
    assert result is None
    remote.assert_not_awaited()


@pytest.mark.parametrize("stream", [False, True])
def test_work_answer_precedes_hermes(configured, monkeypatch, stream):
    async def scenario():
        store = SimpleNamespace(find_one=AsyncMock(return_value=None))
        monkeypatch.setattr(server, "db", SimpleNamespace(sirius_chats=store))
        monkeypatch.setattr(server, "_work_chat_response", AsyncMock(return_value={"answer": "Réponse HACCP"}))
        remote = AsyncMock()
        monkeypatch.setattr(server, "ask_hermes", remote)
        req = server.ChatRequest(text="Comment fonctionne HACCP dans Sirius ?")
        response = await (server._chat_stream_reply if stream else server._chat_reply)(
            req, None, {"user_id": "user"},
        )
        if stream:
            chunks = [chunk async for chunk in response.body_iterator]
            assert "HACCP" in "".join(chunks)
        else:
            assert response["answer"] == "Réponse HACCP"
        remote.assert_not_awaited()

    asyncio.run(scenario())
