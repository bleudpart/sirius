import asyncio

import httpx
import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from auth_api import create_access_token, is_direct_local_request, require_user
from routers import portrait


PATH = "/api/portrait/state"


def headers(user):
    return {"Authorization": f"Bearer {create_access_token(user)}"}


@pytest.fixture
def app(monkeypatch):
    monkeypatch.setenv("SIRIUS_CLOUD_RELAY", "0")
    app = FastAPI()
    app.include_router(portrait.make_portrait_router(None, require_user, is_direct_local_request), prefix="/api")
    return app


def test_state_requires_an_account_and_exposes_only_its_phase(app):
    with TestClient(app) as client:
        assert client.get(PATH).status_code == 401
        assert client.post(PATH, json={"phase": "speaking"}).status_code == 401
        assert client.post(PATH, headers=headers("pc"), json={"phase": "speaking", "audio": "no"}).status_code == 422
        assert client.post(PATH, headers=headers("pc"), json={"phase": "secret text"}).status_code == 422
        emitted = client.post(PATH, headers=headers("pc"), json={"phase": "speaking"}).json()
        same = client.get(PATH, headers=headers("pc"))
        other = client.get(PATH, headers=headers("other"))
        assert same.headers["Cache-Control"] == "private, no-store"
        assert same.json() == emitted
        assert set(emitted) == {"phase", "revision"}
        assert other.json() == {"phase": "off", "revision": "off"}


def test_stop_wakes_the_screen_and_heartbeat_extends_expiry(app, monkeypatch):
    now = [100.0]
    monkeypatch.setattr(portrait, "monotonic", lambda: now[0])

    async def scenario():
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://test",
                                     headers=headers("pc")) as client:
            response = await client.post(PATH, json={"phase": "speaking"})
            started = response.json()
            now[0] += 20
            heartbeat = await client.post(PATH, json={"phase": "speaking"})
            assert heartbeat.json() == started
            now[0] += 6
            assert (await client.get(PATH)).json() == started
            waiting = asyncio.create_task(client.get(PATH, params={"after": started["revision"]}))
            await asyncio.sleep(0)
            assert not waiting.done()
            await client.post(PATH, json={"phase": "off"})
            assert (await asyncio.wait_for(waiting, 1)).json()["phase"] == "off"
            await client.post(PATH, json={"phase": "speaking"})
            now[0] += 26
            assert (await client.get(PATH)).json()["phase"] == "off"

    asyncio.run(scenario())


def test_pc_relay_requires_direct_origin_and_cloud_link(app, monkeypatch):
    monkeypatch.setenv("SIRIUS_CLOUD_RELAY", "1")
    monkeypatch.setattr(portrait.cloud_link, "linked", lambda: False)
    with TestClient(app) as client:
        state = {"phase": "listening"}
        direct = headers("pc")
        proxy = {**direct, "X-Forwarded-For": "127.0.0.1"}
        assert client.post(PATH, headers=proxy, json=state).status_code == 403
        assert client.post(PATH, headers=direct, json=state).status_code == 409
        monkeypatch.setattr(portrait.cloud_link, "linked", lambda: True)
        requests = []

        async def relay(path, payload):
            requests.append((path, payload))
            return {"phase": "listening", "revision": "abcd"}

        monkeypatch.setattr(portrait.cloud_link, "relay_json", relay)
        assert client.post(PATH, headers=direct, json=state).json()["phase"] == "listening"
        assert requests == [(PATH, state)]
        assert client.get(PATH, headers=direct).json()["phase"] == "off"
