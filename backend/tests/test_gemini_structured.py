import asyncio
import io
import json
from types import SimpleNamespace

import pytest
from google.genai import errors
from PIL import Image

import provider_access
import services.haccp_vision as vision
import structured_output
from tri_cortex.credentials import EphemeralKeys

SCHEMA = {"title": "Lecture", "type": "object", "properties": {"lot": {"type": "string"}}}


class FakeModels:
    def __init__(self, outcomes):
        self.outcomes, self.calls = list(outcomes), []

    async def generate_content(self, *, model, contents, config):
        self.calls.append((model, config.response_mime_type, config.response_json_schema))
        outcome = self.outcomes.pop(0)
        if isinstance(outcome, Exception):
            raise outcome
        return SimpleNamespace(text=outcome)


def client(*outcomes):
    models = FakeModels(outcomes)

    async def aclose():
        models.closed = True

    return SimpleNamespace(aio=SimpleNamespace(models=models, aclose=aclose)), models


def schema_refused():
    return errors.ClientError(400, {"error": {"code": 400, "message": "Invalid JSON schema", "status": "INVALID_ARGUMENT"}})


def run(fake, model="gemini-test"):
    return asyncio.run(structured_output.gemini_structured_json(
        fake, model=model, schema=SCHEMA, contents=["x"], decode=json.loads))


@pytest.fixture(autouse=True)
def empty_cache():
    structured_output._GEMINI_UNSUPPORTED.clear()
    yield
    structured_output._GEMINI_UNSUPPORTED.clear()


def test_refused_schema_falls_back_to_json_and_is_remembered():
    fake, models = client(schema_refused(), '{"lot": "A1"}', '{"lot": "B2"}')
    assert run(fake) == ({"lot": "A1"}, "json")
    assert [call[1:] for call in models.calls] == [("application/json", SCHEMA), ("application/json", None)]
    assert run(fake) == ({"lot": "B2"}, "json")
    assert models.calls[-1][2] is None


def test_unreadable_output_moves_down_to_fenced_free_text():
    fake, models = client("pas du json", "", '```json\n{"lot": "C3"}\n```')
    assert run(fake) == ({"lot": "C3"}, "text")
    assert [call[1] for call in models.calls] == ["application/json", "application/json", None]


def test_provider_errors_unrelated_to_format_are_raised():
    quota = errors.ClientError(429, {"error": {"code": 429, "message": "quota", "status": "RESOURCE_EXHAUSTED"}})
    fake, models = client(quota)
    with pytest.raises(errors.ClientError):
        run(fake)
    assert len(models.calls) == 1


def test_ephemeral_slot_distinguishes_direct_send_from_lost_key():
    keys = EphemeralKeys()
    assert keys.peek("u", "d") is None
    keys.put("u", "d", {})
    assert keys.peek("u", "d") == {}


def test_gemini_header_is_accepted_on_vision_and_retry_routes_only():
    key = b"AIza-test-0123456789abcdef"
    headers = [(b"x-sirius-gemini-key", key)]
    retry = "/api/cortex/tri/jobs/" + "a" * 32 + "/retry"
    for path in ("/api/haccp/etiquettes/scan", retry):
        assert provider_access._vision_header_key({"path": path, "headers": headers}) == {"gemini": key.decode()}
    assert provider_access._vision_header_key({"path": "/api/cortex/tri/jobs/zz/retry", "headers": headers}) == {}


def test_personal_gemini_key_reads_label_and_saturated_model_uses_fallback(monkeypatch):
    monkeypatch.delenv("OPENAI_API_KEY", raising=False)
    monkeypatch.setattr(provider_access, "personal_key", lambda service, keys=None: {
        "gemini": "AIza-personnelle-0123456789"}.get(service, ""))
    saturated = errors.ServerError(503, {"error": {"code": 503, "message": "overloaded", "status": "UNAVAILABLE"}})
    fake, models = client(saturated, '{"lot": "D4"}')
    created = []

    def make(api_key, http_options):
        created.append((api_key, http_options.retry_options.attempts))
        return fake

    monkeypatch.setattr("google.genai.Client", make)
    image = io.BytesIO()
    Image.new("RGB", (4, 4), "white").save(image, format="PNG")
    parsed = asyncio.run(vision.demander_document_vision(
        image.getvalue(), "image/png", system_prompt="Lis.", schema=SCHEMA))
    assert parsed == {"lot": "D4"}
    assert created == [("AIza-personnelle-0123456789", 1)]
    assert [call[0] for call in models.calls] == [vision.GEMINI_VISION_MODEL, vision.GEMINI_VISION_FALLBACK]
    assert models.closed


def test_personal_openai_key_wins_over_gemini_and_server_key(monkeypatch):
    monkeypatch.setenv("OPENAI_API_KEY", "sk-serveur-0123456789")
    keys = {"openai": "sk-perso-0123456789", "gemini": "AIza-perso-0123456789"}
    monkeypatch.setattr(provider_access, "personal_key", lambda service, _=None: keys.get(service, ""))
    assert vision.vision_provider() == ("openai", "sk-perso-0123456789")
    del keys["openai"]
    assert vision.vision_provider() == ("gemini", "AIza-perso-0123456789")
    keys.clear()
    assert vision.vision_provider() == ("openai", "sk-serveur-0123456789")
