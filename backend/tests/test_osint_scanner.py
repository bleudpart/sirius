import asyncio
import json
import sys
from pathlib import Path
from types import SimpleNamespace

import httpx
import pytest
from fastapi import FastAPI, HTTPException
from fastapi.testclient import TestClient

import osint_scanner
from routes.atlas_heracles import make_heracles_router


def run(coro):
    return asyncio.run(coro)


def _transport(found_hosts):
    def handler(request):
        host = request.url.host
        if host == "gitlab.com":
            return httpx.Response(200, json=[{"id": 1}] if host in found_hosts else [])
        if host == "registry.npmjs.org":
            return httpx.Response(503)
        return httpx.Response(200 if host in found_hosts else 404, text="ok")
    return httpx.MockTransport(handler)


def test_invalid_usernames_are_rejected_before_any_request():
    for value in ("a", "../etc", "x" * 31, "user name", "http://127.0.0.1", "-start"):
        with pytest.raises(osint_scanner.InvalidUsername):
            osint_scanner.normalize_username(value)
    assert osint_scanner.normalize_username("@john_doe") == "john_doe"


def test_http_fallback_classifies_platforms_and_lists_manual_links(monkeypatch):
    monkeypatch.setattr(osint_scanner, "_external_tool", lambda: None)
    scan = run(osint_scanner.scan_username("johndoe", transport=_transport({"github.com", "gitlab.com"})))
    status = {item["platform"]: item["status"] for item in scan["results"]}
    assert scan["engine"] == "http"
    assert status["github"] == status["gitlab"] == "trouvé"
    assert status["devto"] == "absent"
    assert status["npm"] == status["reddit"] == status["instagram"] == "incertain"
    assert all(item["url"].startswith("https://") and "johndoe" in item["url"] for item in scan["results"])
    assert "GitHub" in scan["summary"] and "GitLab" in scan["summary"]


def test_http_fallback_never_follows_redirects(monkeypatch):
    monkeypatch.setattr(osint_scanner, "_external_tool", lambda: None)
    seen = []

    def handler(request):
        seen.append(request.url.host)
        return httpx.Response(302, headers={"Location": "http://169.254.169.254/latest"})

    scan = run(osint_scanner.scan_username("johndoe", transport=httpx.MockTransport(handler)))
    assert "169.254.169.254" not in seen
    assert {item["status"] for item in scan["results"]} == {"incertain"}


def test_external_tool_is_killed_at_deadline_and_temp_folder_removed(monkeypatch, tmp_path):
    folders = []
    real_mkdtemp = osint_scanner.tempfile.mkdtemp

    def mkdtemp(**kwargs):
        folder = real_mkdtemp(dir=tmp_path, **kwargs)
        folders.append(Path(folder))
        return folder

    monkeypatch.setattr(osint_scanner.tempfile, "mkdtemp", mkdtemp)
    monkeypatch.setattr(osint_scanner, "_external_tool", lambda: "sherlock_project")
    monkeypatch.setattr(osint_scanner, "EXTERNAL_TIMEOUT", 0.5)
    monkeypatch.setattr(osint_scanner, "_command",
                        lambda *_: [sys.executable, "-c", "import time; time.sleep(60)"])
    scan = run(osint_scanner.scan_username("johndoe", timeout=5, transport=_transport(set())))
    assert scan["engine"] == "http"
    assert folders and not folders[0].exists()


def test_external_sherlock_report_is_parsed(monkeypatch, tmp_path):
    monkeypatch.setattr(osint_scanner, "_external_tool", lambda: "sherlock_project")
    script = ("import pathlib,sys; pathlib.Path('johndoe.txt').write_text("
              "'https://github.com/johndoe\\nhttps://gitlab.com/johndoe\\nTotal Websites Username Detected On : 2\\n')")
    monkeypatch.setattr(osint_scanner, "_command", lambda *_: [sys.executable, "-c", script])
    scan = run(osint_scanner.scan_username("johndoe", timeout=10))
    assert scan["engine"] == "sherlock_project"
    found = [item["url"] for item in scan["results"] if item["status"] == "trouvé"]
    assert found == ["https://github.com/johndoe", "https://gitlab.com/johndoe"]


def test_memory_payload_is_dated_and_lists_found_profiles_only():
    scan = {"username": "JohnDoe", "engine": "http", "checked_at": "2026-11-20T10:00:00+00:00", "results": [
        {"label": "GitHub", "url": "https://github.com/JohnDoe", "status": "trouvé"},
        {"label": "PyPI", "url": "https://pypi.org/user/JohnDoe/", "status": "absent"},
    ]}
    event_id, payload = osint_scanner.memory_payload(scan)
    data = json.loads(payload)
    assert event_id == "osint-username:johndoe:2026-11-20"
    assert data["occurred_at"] == "2026-11-20T10:00:00+00:00"
    assert "GitHub (https://github.com/JohnDoe)" in data["text"] and "PyPI" not in data["text"]
    assert data["entities"] == [{"kind": "pseudo", "name": "JohnDoe"}]


def _app(scan, memory, user="u1", db=None):
    async def require_user(request, db):
        if user is None:
            raise HTTPException(status_code=401, detail="Session requise")
        return {"user_id": user}

    services = SimpleNamespace(memory_event=memory)
    app = FastAPI()
    app.include_router(make_heracles_router(db or _db(), require_user, services, scan=scan), prefix="/api")
    return TestClient(app)


def _db():
    import uuid
    from local_docstore import LocalDocStore
    return LocalDocStore(_DB_DIR[0] / f"heracles-{uuid.uuid4().hex}.db")


_DB_DIR = [None]


@pytest.fixture(autouse=True)
def _db_dir(tmp_path):
    _DB_DIR[0] = tmp_path
    yield
    _DB_DIR[0] = None


def _fake_scan(username):
    async def scan(_):
        return {"type": "username", "username": username, "engine": "http", "checked_at": "2026-11-20T10:00:00+00:00",
                "results": [{"platform": "github", "label": "GitHub", "url": f"https://github.com/{username}",
                             "status": "trouvé"}], "links": [], "summary": "ok"}
    return scan


def test_route_requires_session_and_legitimate_purpose():
    calls = []

    async def memory(*args):
        calls.append(args)

    assert _app(_fake_scan("johndoe"), memory, user=None).post(
        "/api/heracles/check", json={"input": "johndoe", "authorized": True}).status_code == 401
    assert _app(_fake_scan("johndoe"), memory).post(
        "/api/heracles/check", json={"input": "johndoe"}).status_code == 400
    assert calls == []


def test_route_scans_username_and_records_osint_event_in_user_scope():
    calls = []

    async def memory(*args):
        calls.append(args)

    reply = _app(_fake_scan("johndoe"), memory).post(
        "/api/heracles/check", json={"input": "@johndoe", "authorized": True})
    assert reply.status_code == 200
    data = reply.json()
    assert data["parameters"] == {"input": "johndoe", "inputType": "username"}
    assert data["result"]["memorized"] is True
    module, scope, actor, event_id, _payload = calls[0]
    assert (module, scope, actor, event_id) == ("osint", "user:u1", "u1", "osint-username:johndoe:2026-11-20")


def test_route_answers_other_types_without_scanning():
    async def never(_):
        raise AssertionError("aucun scan attendu")

    async def memory(*args):
        raise AssertionError("aucune mémoire attendue")

    data = _app(never, memory).post(
        "/api/heracles/check", json={"input": "contact@example.com", "authorized": True}).json()
    assert data["parameters"]["inputType"] == "email"
    assert data["result"]["type"] == "unsupported"


def test_route_reports_timeout_and_memory_failure_without_crashing():
    async def slow(_):
        raise asyncio.TimeoutError

    async def memory(*args):
        raise OSError("disque plein")

    assert _app(slow, memory).post(
        "/api/heracles/check", json={"input": "johndoe", "authorized": True}).status_code == 504
    data = _app(_fake_scan("johndoe"), memory).post(
        "/api/heracles/check", json={"input": "johndoe", "authorized": True}).json()
    assert data["result"]["memorized"] is False

def _scan_with_statuses(_):
    async def scan(username):
        return {"type": "username", "username": username, "engine": "http", "checked_at": "2026-11-20T10:00:00+00:00",
                "results": [
                    {"platform": "github", "label": "GitHub", "url": "https://github.com/johndoe", "status": "trouvé"},
                    {"platform": "npm", "label": "npm", "url": "https://www.npmjs.com/~johndoe", "status": "incertain"},
                    {"platform": "pypi", "label": "PyPI", "url": "https://pypi.org/user/johndoe/", "status": "absent"},
                ], "links": [], "summary": "1 profil trouvé."}
    return scan


async def _no_memory(*args):
    return None


def test_pdf_export_belongs_to_its_owner_and_ignores_client_content(monkeypatch):
    import pdf_exporter

    captured = []

    def export(template, context):
        captured.append((template, context))
        return pdf_exporter.ExportedDocument(b"%PDF-1.4 test", "application/pdf", "pdf", "reportlab")

    monkeypatch.setattr(pdf_exporter, "export_document", export)
    db = _db()
    owner = _app(_scan_with_statuses(None), _no_memory, db=db)
    report_id = owner.post("/api/heracles/check", json={"input": "johndoe", "authorized": True}).json()["result"]["report_id"]

    assert _app(_scan_with_statuses(None), _no_memory, user="u2", db=db).post(
        "/api/heracles/pdf", json={"report_id": report_id}).status_code == 404
    assert _app(_scan_with_statuses(None), _no_memory, user=None, db=db).post(
        "/api/heracles/pdf", json={"report_id": report_id}).status_code == 401
    assert owner.post("/api/heracles/pdf", json={"payload": {"result": "injecté"}}).status_code == 422

    reply = owner.post("/api/heracles/pdf", json={"report_id": report_id, "payload": {"username": "autre"}})
    assert reply.status_code == 200
    assert reply.content == b"%PDF-1.4 test"
    assert reply.headers["content-disposition"] == 'attachment; filename="OSINT_johndoe.pdf"'
    template, context = captured[0]
    assert template == "heracles_report.html"
    assert ("Cible", "johndoe") in context["meta"] and ("Date de l'enquête", "20/11/2026 10:00 UTC") in context["meta"]
    confirmed, manual = context["sections"]
    assert confirmed["rows"] == [["GitHub", "https://github.com/johndoe"]]
    assert manual["rows"] == [["npm", "https://www.npmjs.com/~johndoe"]]


def test_pdf_export_falls_back_to_printable_html_without_pdf_engines(monkeypatch):
    import pdf_exporter

    monkeypatch.setattr(pdf_exporter, "_weasyprint", lambda html: None)
    monkeypatch.setattr(pdf_exporter, "_reportlab", lambda context: None)
    client = _app(_scan_with_statuses(None), _no_memory)
    report_id = client.post("/api/heracles/check", json={"input": "johndoe", "authorized": True}).json()["result"]["report_id"]
    reply = client.post("/api/heracles/pdf", json={"report_id": report_id})
    assert reply.status_code == 200
    assert reply.headers["content-type"].startswith("text/html")
    assert reply.headers["content-disposition"].endswith('OSINT_johndoe.html"')
    assert "Liens à vérifier manuellement" in reply.text and "https://www.npmjs.com/~johndoe" in reply.text
