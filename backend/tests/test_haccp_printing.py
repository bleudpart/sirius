import asyncio
import hashlib
import json
import uuid
from datetime import datetime, timedelta, timezone
from unittest.mock import AsyncMock

import httpx
import pytest
from fastapi import FastAPI, HTTPException, Request
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

import cloud_link
import haccp_database
import routers.haccp_printing as printing_routes
from haccp_activity import read_activity
from models.haccp import EtiquetteHaccp
from models.haccp_printing import HaccpPrintJob, HaccpPrintRelayCredential, HaccpPrintStation
from routers.haccp_printing import make_haccp_print_router
from schemas.haccp import EtiquetteVisionOutput


@pytest.fixture
def api(tmp_path, monkeypatch):
    monkeypatch.setenv("SIRIUS_DATA_DIR", str(tmp_path))
    monkeypatch.setenv("SIRIUS_CLOUD_RELAY", "0")
    haccp_database._configured_engine.cache_clear()

    async def scope(request: Request) -> str:
        user = request.headers.get("x-test-user")
        if not user:
            raise HTTPException(401, "Connexion requise.")
        request.state.haccp_actor = user
        if request.headers.get("x-test-company"):
            return "company:" + request.headers["x-test-company"]
        return "user:" + user

    app = FastAPI()
    async def relay_owner_scope(owner_user_id: str) -> str:
        return "user:" + owner_user_id

    app.include_router(make_haccp_print_router(
        scope, lambda request: request.headers.get("x-local") == "yes", relay_owner_scope,
    ), prefix="/api")
    with Session(haccp_database.get_engine()) as db:
        row = EtiquetteHaccp(
            **EtiquetteVisionOutput(nom_produit="Saumon", numero_lot="LOT42", dlc_ou_ddm="2099-12-31", type_date="DLC").model_dump(),
            scope_key="user:one", image_path="unused",
            type_operation="ouverture", date_ouverture=datetime.utcnow(),
            dlc_secondaire=datetime.utcnow() + timedelta(hours=24),
            duree_conservation_heures=24, justification_duree="PMS relu", regle_confirmee=True,
        )
        db.add(row); db.commit()
        label_id = row.id
    with TestClient(app) as client:
        yield client, label_id
    haccp_database.get_engine().dispose()
    haccp_database._configured_engine.cache_clear()


def request(client, path, body=None, user="one", local=False):
    headers = {"x-test-user": user} if user else {}
    if local:
        headers["x-local"] = "yes"
    url = "/api/haccp/impression" + path
    return client.post(url, json=body, headers=headers) if body is not None else client.get(url, headers=headers)


def configure(client):
    relay = str(uuid.uuid4())
    response = request(client, "/poste", {
        "relay_id": relay, "device_name": "USB test", "width_mm": 60, "height_mm": 50,
    })
    assert response.status_code == 200, response.text
    return relay


def queue(client, label_id):
    return request(client, "/demandes", {"label_id": label_id, "reviewed": True})


def relay_request(client, path, token, body=None):
    headers = {"x-sirius-print-relay": token}
    url = "/api/haccp/impression/relais" + path
    return client.post(url, json=body, headers=headers) if body is not None else client.get(url, headers=headers)


def test_full_flow_is_durable_and_claim_is_never_delivered_twice(api):
    client, label_id = api
    relay = configure(client)
    assert request(client, "/etat").json()["station"]["online"]
    response = queue(client, label_id)
    assert response.status_code == 200, response.text
    job = response.json()
    assert queue(client, label_id).json()["id"] == job["id"]
    claimed = request(client, "/prochaine", {"relay_id": relay}).json()["job"]
    assert claimed["id"] == job["id"]
    assert claimed["widthMm"] == 60 and claimed["heightMm"] == 50
    assert "ΣIRIUS" in claimed["html"] and "<article>" in claimed["html"]
    assert "<!doctype" not in claimed["html"] and "<html" not in claimed["html"]
    assert request(client, "/prochaine", {"relay_id": relay}).json() == {"job": None}
    confirmed = request(client, f"/demandes/{job['id']}/confirmation", {
        "relay_id": relay, "status": "accepted",
    })
    assert confirmed.status_code == 200
    assert confirmed.json()["status"] == "accepted"
    assert "papier" in confirmed.json()["detail"]
    haccp_database.get_engine().dispose()
    haccp_database._configured_engine.cache_clear()
    assert queue(client, label_id).json()["status"] == "accepted"
    assert request(client, "/prochaine", {"relay_id": relay}).json()["job"] is None


def test_linux_relay_pairing_scopes_token_and_preserves_no_retry_flow(api):
    client, label_id = api
    relay = str(uuid.uuid4())
    paired = request(client, "/relais/associer", {
        "relay_id": relay, "device_name": "Brother_QL_820NWBc",
        "width_mm": 62, "height_mm": 50,
    })
    assert paired.status_code == 200, paired.text
    token = paired.json()["token"]
    assert token and paired.json()["relay_id"] == relay
    with Session(haccp_database.get_engine()) as db:
        credential = db.query(HaccpPrintRelayCredential).one()
        assert credential.token_hash == hashlib.sha256(token.encode()).hexdigest()
        assert token not in credential.token_hash

    assert relay_request(client, "/config", "invalid").status_code == 401
    config = relay_request(client, "/config", token)
    assert config.json() == {
        "relay_id": relay, "device_name": "Brother_QL_820NWBc",
        "width_mm": 62, "height_mm": 50,
    }
    assert request(client, "/prochaine", {"relay_id": relay}).status_code == 409
    job = queue(client, label_id).json()
    assert job["transport"] == "linux"
    claimed = relay_request(client, "/prochaine", token, {}).json()["job"]
    assert claimed["id"] == job["id"] and claimed["widthMm"] == 62
    assert relay_request(client, "/prochaine", token, {}).json() == {"job": None}

    confirmed = relay_request(client, f"/demandes/{job['id']}/confirmation", token, {"status": "uncertain"})
    assert confirmed.status_code == 200
    assert confirmed.json()["status"] == "uncertain"
    assert confirmed.json()["transport"] == "linux"
    assert relay_request(client, "/prochaine", token, {}).json() == {"job": None}


def test_linux_relay_replacement_requires_explicit_confirmation(api):
    client, _label_id = api
    first = str(uuid.uuid4())
    first_token = request(client, "/relais/associer", {
        "relay_id": first, "device_name": "Brother", "width_mm": 62, "height_mm": 50,
    }).json()["token"]
    second = str(uuid.uuid4())
    body = {"relay_id": second, "device_name": "Brother", "width_mm": 62, "height_mm": 50}
    assert request(client, "/relais/associer", body).status_code == 409
    replaced = request(client, "/relais/associer", {**body, "replace_existing": True})
    assert replaced.status_code == 200
    assert relay_request(client, "/config", first_token).status_code == 401
    assert relay_request(client, "/config", replaced.json()["token"]).status_code == 200


def test_authentication_scope_and_station_identity(api):
    client, label_id = api
    relay = configure(client)
    job = queue(client, label_id).json()
    assert request(client, "/etat", user=None).status_code == 401
    assert request(client, "/etat", user="two").json()["jobs"] == []
    assert request(client, "/demandes", {"label_id": label_id, "reviewed": True}, user="two").status_code == 404
    assert request(client, "/prochaine", {"relay_id": str(uuid.uuid4())}).status_code == 409
    assert request(client, f"/demandes/{job['id']}/confirmation", {
        "relay_id": relay, "status": "accepted",
    }, user="two").status_code == 409
    assert request(client, "/poste", {
        "relay_id": str(uuid.uuid4()), "device_name": "New", "width_mm": 60, "height_mm": 50,
    }).status_code == 409


def test_review_offline_and_invalid_labels_are_explicit(api):
    client, label_id = api
    assert queue(client, label_id).status_code == 409
    relay = configure(client)
    assert request(client, "/demandes", {"label_id": label_id, "reviewed": False}).status_code == 422
    assert request(client, "/demandes", {"label_id": label_id, "reviewed": "true"}).status_code == 422
    with Session(haccp_database.get_engine()) as db:
        db.get(HaccpPrintStation, "user:one").last_seen = datetime.utcnow() - timedelta(minutes=5)
        db.commit()
    offline = queue(client, label_id)
    assert offline.status_code == 409
    assert offline.json()["detail"].startswith("Le relais d'impression est hors ligne.")
    assert request(client, "/etat").json()["jobs"] == []
    request(client, "/prochaine", {"relay_id": relay})
    with Session(haccp_database.get_engine()) as db:
        db.get(EtiquetteHaccp, label_id).conforme_reception = False
        db.commit()
    assert queue(client, label_id).status_code == 422


def test_expired_job_is_cancelled_at_claim_and_never_printed(api):
    client, label_id = api
    relay = configure(client)
    job = queue(client, label_id).json()
    with Session(haccp_database.get_engine()) as db:
        db.get(EtiquetteHaccp, label_id).dlc_secondaire = datetime(2000, 1, 1)
        db.commit()
    assert request(client, "/prochaine", {"relay_id": relay}).json()["job"] is None
    assert request(client, "/etat").json()["jobs"][0]["status"] == "cancelled"
    assert request(client, f"/demandes/{job['id']}/confirmation", {
        "relay_id": relay, "status": "accepted",
    }).status_code == 409


def test_claim_without_confirmation_becomes_uncertain_never_requeued(api):
    client, label_id = api
    relay = configure(client)
    job = queue(client, label_id).json()
    request(client, "/prochaine", {"relay_id": relay})
    with Session(haccp_database.get_engine()) as db:
        db.get(HaccpPrintJob, job["id"]).claimed_at = datetime.utcnow() - timedelta(minutes=3)
        db.commit()
    assert request(client, "/etat").json()["jobs"][0]["status"] == "uncertain"
    assert request(client, "/prochaine", {"relay_id": relay}).json()["job"] is None
    assert queue(client, label_id).json()["status"] == "uncertain"


def direct_queue(client, label_id, device, user="one"):
    return request(client, "/android/demandes", {
        "device_id": device, "label_id": label_id, "reviewed": True,
    }, user=user)


def claimed_job(client, label_id, transport):
    if transport == "windows":
        identity = {"relay_id": configure(client)}
        job = queue(client, label_id).json()
        assert request(client, "/prochaine", identity).json()["job"]["id"] == job["id"]
        return job, identity, f"/demandes/{job['id']}/confirmation"
    identity = {"device_id": str(uuid.uuid4())}
    job = direct_queue(client, label_id, identity["device_id"]).json()
    assert request(client, f"/android/demandes/{job['id']}/prise", identity).json()["job"]["id"] == job["id"]
    return job, identity, f"/android/demandes/{job['id']}/confirmation"


@pytest.mark.parametrize("transport", ["windows", "android"])
@pytest.mark.parametrize("status", ["accepted", "uncertain"])
def test_confirmation_is_timestamped_once_and_never_redated(api, monkeypatch, transport, status):
    client, label_id = api
    job, identity, path = claimed_job(client, label_id, transport)
    assert job["accepted_at"] is None
    confirmed_at = datetime.utcnow().replace(microsecond=0) + timedelta(seconds=30)
    monkeypatch.setattr(printing_routes, "_now", lambda: confirmed_at)
    result = request(client, path, {**identity, "status": status}).json()
    expected = confirmed_at.replace(tzinfo=timezone.utc).isoformat() if status == "accepted" else None
    assert result["accepted_at"] == expected
    monkeypatch.setattr(printing_routes, "_now", lambda: confirmed_at + timedelta(days=1))
    repeated = request(client, path, {**identity, "status": "accepted"}).json()
    assert repeated["status"] == status and repeated["accepted_at"] == expected
    day = confirmed_at.replace(tzinfo=timezone.utc).astimezone(printing_routes.PARIS).date()
    report = read_activity("user:one", day, day + timedelta(days=1))
    assert [item.impressions_confirmees for item in report.jours] == [int(status == "accepted"), 0]


@pytest.mark.parametrize("transport", ["windows", "android"])
def test_repeated_legacy_confirmation_does_not_invent_a_historical_date(api, transport):
    client, label_id = api
    job, identity, path = claimed_job(client, label_id, transport)
    with Session(haccp_database.get_engine()) as db:
        db.get(HaccpPrintJob, job["id"]).status = "accepted"
        db.commit()
    response = request(client, path, {**identity, "status": "accepted"})
    assert response.status_code == 200 and response.json()["accepted_at"] is None


@pytest.mark.parametrize("transport", ["windows", "android"])
def test_concurrent_confirmations_count_only_one_submission(api, monkeypatch, transport):
    from concurrent.futures import ThreadPoolExecutor
    from threading import Barrier
    client, label_id = api
    _job, identity, path = claimed_job(client, label_id, transport)
    barrier = Barrier(2)
    confirmed_at = datetime.utcnow() + timedelta(seconds=30)
    def clock():
        barrier.wait(timeout=10)
        return confirmed_at
    monkeypatch.setattr(printing_routes, "_now", clock)
    def confirm(_):
        with TestClient(client.app) as worker:
            return request(worker, path, {**identity, "status": "accepted"})
    with ThreadPoolExecutor(max_workers=2) as pool:
        results = list(pool.map(confirm, range(2)))
    assert [result.status_code for result in results] == [200, 200]
    assert results[0].json()["accepted_at"] == results[1].json()["accepted_at"]
    day = confirmed_at.replace(tzinfo=timezone.utc).astimezone(printing_routes.PARIS).date()
    assert read_activity("user:one", day, day).impressions_confirmees == 1


@pytest.mark.parametrize("transport", ["windows", "android"])
@pytest.mark.parametrize("winner", ["accepted", "uncertain"])
def test_stale_confirmation_cannot_overwrite_another_worker_result(api, monkeypatch, transport, winner):
    client, label_id = api
    job, identity, path = claimed_job(client, label_id, transport)
    first_time = datetime.utcnow()
    def other_worker_finished():
        with Session(haccp_database.get_engine()) as db:
            other = db.get(HaccpPrintJob, job["id"])
            other.status = winner
            other.accepted_at = first_time if winner == "accepted" else None
            db.commit()
        return first_time + timedelta(days=1)
    monkeypatch.setattr(printing_routes, "_now", other_worker_finished)
    response = request(client, path, {**identity, "status": "accepted"})
    assert response.status_code == 200 and response.json()["status"] == winner
    assert response.json()["accepted_at"] == (
        first_time.replace(tzinfo=timezone.utc).isoformat() if winner == "accepted" else None
    )


def test_android_direct_needs_no_windows_station_and_has_separate_ack_evidence(api):
    client, label_id = api
    device = str(uuid.uuid4())
    job = direct_queue(client, label_id, device).json()
    assert job["transport"] == "android" and job["status"] == "pending"
    assert request(client, "/etat").json()["station"] is None
    claimed = request(client, f"/android/demandes/{job['id']}/prise", {"device_id": device}).json()["job"]
    assert claimed["id"] == job["id"] and claimed["labelId"] == label_id
    assert claimed["product"] == "Saumon"
    assert set(claimed) == {"id", "labelId", "product", "lot", "opened", "deadline", "operator"}
    assert request(client, f"/android/demandes/{job['id']}/prise", {"device_id": device}).json()["job"] is None
    ack = request(client, f"/android/demandes/{job['id']}/confirmation", {
        "device_id": device, "status": "accepted",
    })
    assert ack.status_code == 200 and ack.json()["status"] == "accepted"
    assert "SDK Brother" in ack.json()["detail"] and "Windows" not in ack.json()["detail"]
    assert direct_queue(client, label_id, device).json()["id"] == job["id"]
    assert direct_queue(client, label_id, str(uuid.uuid4())).json()["id"] == job["id"]
    assert queue(client, label_id).json()["id"] == job["id"]


def make_preparation(label_id):
    with Session(haccp_database.get_engine()) as db:
        row = db.get(EtiquetteHaccp, label_id)
        row.type_operation = "preparation"
        row.nom_produit = "Soupe TEST"
        row.date_fabrication = (datetime.utcnow() - timedelta(hours=1)).replace(microsecond=0)
        row.dlc_secondaire = row.date_fabrication + timedelta(hours=row.duree_conservation_heures)
        row.date_ouverture = None
        row.image_path = ""
        row.conditions_conservation = "Entre 0 et +3 C, en bac ferme."
        row.restaurant_name = "Cuisine test"
        db.commit()


@pytest.mark.parametrize("transport", ["windows", "android"])
def test_preparation_prints_fabrication_exact_deadline_and_storage_conditions(api, transport):
    client, label_id = api
    make_preparation(label_id)
    if transport == "windows":
        relay = configure(client)
        response = queue(client, label_id)
        assert response.status_code == 200
        payload = request(client, "/prochaine", {"relay_id": relay}).json()["job"]
        assert "PREPARATION" in payload["html"] and "OUVERTURE" not in payload["html"]
        assert "Fabrication" in payload["html"] and "DLC" in payload["html"]
        assert "Entre 0 et +3 C, en bac ferme." in payload["html"]
    else:
        device = str(uuid.uuid4())
        response = direct_queue(client, label_id, device)
        assert response.status_code == 200
        payload = request(client, f"/android/demandes/{response.json()['id']}/prise", {"device_id": device}).json()["job"]
        assert payload["operation"] == "preparation"
        assert payload["product"] == "Soupe TEST"
        assert payload["prepared"] and payload["deadline"]
        assert payload["storage"] == "Entre 0 et +3 C, en bac ferme."
        assert "opened" not in payload
        assert len(payload["prepared"]) == 25 and len(payload["deadline"]) == 25


@pytest.mark.parametrize("field,value", [
    ("date_fabrication", None), ("conditions_conservation", None),
    ("conditions_conservation", ""), ("regle_confirmee", False),
])
def test_incomplete_preparations_cannot_be_printed_by_either_transport(api, field, value):
    client, label_id = api
    make_preparation(label_id)
    configure(client)
    with Session(haccp_database.get_engine()) as db:
        setattr(db.get(EtiquetteHaccp, label_id), field, value)
        db.commit()
    assert queue(client, label_id).status_code == 422
    assert direct_queue(client, label_id, str(uuid.uuid4())).status_code == 422


def test_preparation_expiring_before_android_claim_is_cancelled(api):
    client, label_id = api
    make_preparation(label_id)
    device = str(uuid.uuid4())
    job = direct_queue(client, label_id, device).json()
    with Session(haccp_database.get_engine()) as db:
        db.get(EtiquetteHaccp, label_id).dlc_secondaire = datetime(2000, 1, 1)
        db.commit()
    response = request(client, f"/android/demandes/{job['id']}/prise", {"device_id": device}).json()
    assert response["job"] is None and response["state"]["status"] == "cancelled"


def test_direct_target_is_never_claimed_or_acknowledged_by_windows_even_with_same_id(api):
    client, label_id = api
    relay = configure(client)
    job = direct_queue(client, label_id, relay).json()
    assert request(client, "/prochaine", {"relay_id": relay}).json()["job"] is None
    assert request(client, "/etat").json()["station"]["device_name"] == "USB test"
    assert request(client, f"/demandes/{job['id']}/confirmation", {
        "relay_id": relay, "status": "accepted",
    }).status_code == 409


def test_windows_target_is_never_delivered_to_android(api):
    client, label_id = api
    relay = configure(client)
    job = queue(client, label_id).json()
    assert direct_queue(client, label_id, relay).json()["transport"] == "windows"
    assert request(client, f"/android/demandes/{job['id']}/prise", {"device_id": relay}).status_code == 404


def test_direct_auth_scope_device_and_review_are_enforced(api):
    client, label_id = api
    device = str(uuid.uuid4())
    assert direct_queue(client, label_id, device, user=None).status_code == 401
    assert direct_queue(client, label_id, device, user="two").status_code == 404
    assert request(client, "/android/demandes", {
        "device_id": device, "label_id": label_id, "reviewed": False,
    }).status_code == 422
    assert request(client, "/android/demandes", {
        "device_id": device, "label_id": label_id, "reviewed": "true",
    }).status_code == 422
    job = direct_queue(client, label_id, device).json()
    assert request(client, f"/android/demandes/{job['id']}/prise", {"device_id": str(uuid.uuid4())}).status_code == 404
    assert request(client, f"/android/demandes/{job['id']}/confirmation", {
        "device_id": device, "status": "accepted",
    }, user="two").status_code == 404
    assert request(client, f"/android/demandes/{job['id']}/confirmation", {
        "device_id": device, "status": "accepted",
    }).status_code == 409


def test_company_shared_registry_does_not_share_phone_ownership(api):
    client, label_id = api
    with Session(haccp_database.get_engine()) as db:
        db.get(EtiquetteHaccp, label_id).scope_key = "company:kitchen"
        db.commit()
    device = str(uuid.uuid4())
    base = "/api/haccp/impression/android/demandes"
    headers = {"x-test-user": "one", "x-test-company": "kitchen"}
    job = client.post(base, json={"device_id": device, "label_id": label_id, "reviewed": True}, headers=headers).json()
    other = {"x-test-user": "two", "x-test-company": "kitchen"}
    assert client.post(f"{base}/{job['id']}/prise", json={"device_id": device}, headers=other).status_code == 404
    assert client.post(f"{base}/{job['id']}/confirmation", json={
        "device_id": device, "status": "accepted",
    }, headers=other).status_code == 404
    assert client.post(f"{base}/{job['id']}/prise", json={"device_id": device}, headers=headers).json()["job"]


def test_direct_expiration_and_uncertainty_never_allow_another_delivery(api):
    client, label_id = api
    device = str(uuid.uuid4())
    job = direct_queue(client, label_id, device).json()
    assert request(client, f"/android/demandes/{job['id']}/prise", {"device_id": device}).json()["job"]
    with Session(haccp_database.get_engine()) as db:
        db.get(HaccpPrintJob, job["id"]).claimed_at = datetime.utcnow() - timedelta(minutes=3)
        db.commit()
    assert request(client, "/etat").json()["jobs"][0]["status"] == "uncertain"
    late = request(client, f"/android/demandes/{job['id']}/confirmation", {
        "device_id": device, "status": "accepted",
    })
    assert late.json()["status"] == "uncertain"
    assert request(client, f"/android/demandes/{job['id']}/prise", {"device_id": device}).json()["job"] is None


def test_direct_revalidates_label_at_claim(api):
    client, label_id = api
    device = str(uuid.uuid4())
    job = direct_queue(client, label_id, device).json()
    with Session(haccp_database.get_engine()) as db:
        db.get(EtiquetteHaccp, label_id).dlc_secondaire = datetime(2000, 1, 1)
        db.commit()
    response = request(client, f"/android/demandes/{job['id']}/prise", {"device_id": device}).json()
    assert response["job"] is None and response["state"]["status"] == "cancelled"


def test_concurrent_direct_requests_and_claims_deliver_only_once(api):
    from concurrent.futures import ThreadPoolExecutor
    client, label_id = api
    device = str(uuid.uuid4())
    with ThreadPoolExecutor(max_workers=2) as pool:
        jobs = list(pool.map(lambda _: direct_queue(client, label_id, device).json(), range(2)))
    assert jobs[0]["id"] == jobs[1]["id"]
    with ThreadPoolExecutor(max_workers=2) as pool:
        claims = list(pool.map(lambda _: request(
            client, f"/android/demandes/{jobs[0]['id']}/prise", {"device_id": device},
        ).json(), range(2)))
    assert sum(claim.get("job") is not None for claim in claims) == 1


@pytest.mark.parametrize("changes", [
    {"width_mm": 0}, {"height_mm": 999}, {"width_mm": 60.5},
    {"device_name": " "}, {"relay_id": "invalid"}, {"width_mm": True},
])
def test_invalid_station_settings(api, changes):
    client, _ = api
    payload = {"relay_id": str(uuid.uuid4()), "device_name": "Test", "width_mm": 60, "height_mm": 50}
    assert request(client, "/poste", payload | changes).status_code == 422


def test_cloud_proxy_uses_linked_session_and_requires_direct_local_request(api, monkeypatch):
    client, _ = api
    monkeypatch.setenv("SIRIUS_CLOUD_RELAY", "1")
    monkeypatch.setattr(cloud_link, "linked", lambda: True)
    relay = AsyncMock(return_value={"station": None, "jobs": []})
    monkeypatch.setattr(cloud_link, "relay_haccp_print", relay)
    assert request(client, "/etat").status_code == 403
    assert request(client, "/etat", local=True).json()["jobs"] == []
    relay.assert_awaited_once_with("/etat", None)
    monkeypatch.setattr(cloud_link, "linked", lambda: False)
    assert request(client, "/etat", local=True).status_code == 409


def test_cloud_print_transport_bearer_and_no_credentials_in_payload(monkeypatch):
    calls = []
    def handle(request):
        calls.append(request)
        return httpx.Response(200, json={"job": None})
    monkeypatch.setattr(cloud_link, "transport", httpx.MockTransport(handle))
    monkeypatch.setattr(cloud_link, "load_state", lambda: {"access_token": "fake-unit-test-token"})
    assert asyncio.run(cloud_link.relay_haccp_print("/prochaine", {"relay_id": str(uuid.uuid4())})) == {"job": None}
    assert calls[0].url.path == "/api/haccp/impression/prochaine"
    assert calls[0].headers["authorization"] == "Bearer fake-unit-test-token"
    assert "access_token" not in json.loads(calls[0].content)


def test_concurrent_claims_only_one_consumer_gets_the_label(api):
    from concurrent.futures import ThreadPoolExecutor
    client, label_id = api
    relay = configure(client)
    assert queue(client, label_id).status_code == 200
    with ThreadPoolExecutor(max_workers=2) as pool:
        responses = list(pool.map(lambda _: request(client, "/prochaine", {"relay_id": relay}), range(2)))
    assert [response.status_code for response in responses] == [200, 200]
    assert sum(response.json()["job"] is not None for response in responses) == 1


def test_concurrent_enqueue_returns_one_unique_durable_request(api):
    from concurrent.futures import ThreadPoolExecutor
    client, label_id = api
    configure(client)
    with ThreadPoolExecutor(max_workers=2) as pool:
        responses = list(pool.map(lambda _: queue(client, label_id), range(2)))
    assert [response.status_code for response in responses] == [200, 200]
    assert responses[0].json()["id"] == responses[1].json()["id"]
