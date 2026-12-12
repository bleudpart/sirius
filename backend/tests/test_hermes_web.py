import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

import sirius_brain
from routes.hermes_web import make_hermes_web_router
from self_support import public_support_reply

KEY = "hermes-test-key-not-secret"
BODY = {"query": "Comment installer ΣIRIUS ?", "source": "sirius_app", "session_id": "abc", "voice_mode": True}


@pytest.fixture
def client(monkeypatch):
    monkeypatch.setenv("HERMES_API_KEY", KEY)
    app = FastAPI()
    app.include_router(make_hermes_web_router(lambda *_a, **_k: True), prefix="/api")
    return TestClient(app)


def ask(client, body=BODY, key=KEY):
    headers = {"Authorization": f"Bearer {key}"} if key is not None else {}
    return client.post("/api/hermes/ask", json=body, headers=headers)


@pytest.mark.parametrize("key", [None, "mauvaise-cle", ""])
def test_cle_absente_ou_invalide_renvoie_401(client, key):
    assert ask(client, key=key).status_code == 401


def test_serveur_sans_cle_refuse_sans_accepter_les_appels(client, monkeypatch):
    monkeypatch.delenv("HERMES_API_KEY")
    assert ask(client).status_code == 503


def test_mode_vocal_consigne_et_reponse_courte_sans_markdown(client, monkeypatch):
    seen = {}

    async def fake_llm(messages, keys=None, **_kwargs):
        seen["system"] = messages[0]["content"]
        return "## Installation\n- **Téléchargez** l'installateur. Lancez-le. Connectez-vous. Reliez le PC. Profitez."

    monkeypatch.setattr(sirius_brain, "_module_llm", fake_llm)
    response = ask(client)
    assert response.status_code == 200
    assert response.json() == {"answer": "Téléchargez l'installateur. Lancez-le. Connectez-vous."}
    assert "2 à 3 phrases maximum, sans Markdown" in seen["system"]
    assert "Tarifs" in seen["system"]


def test_mode_texte_garde_la_reponse_du_modele(client, monkeypatch):
    async def fake_llm(messages, keys=None, **_kwargs):
        assert "2 à 3 phrases" not in messages[0]["content"]
        return "**Pro** : 135 €."

    monkeypatch.setattr(sirius_brain, "_module_llm", fake_llm)
    assert ask(client, {**BODY, "voice_mode": False}).json() == {"answer": "**Pro** : 135 €."}


def test_modele_indisponible_repli_sur_le_support_public(client, monkeypatch):
    async def broken(*_args, **_kwargs):
        raise RuntimeError("secret-provider-detail")

    monkeypatch.setattr(sirius_brain, "_module_llm", broken)
    response = ask(client)
    assert response.status_code == 200
    assert response.json() == {"answer": public_support_reply(BODY["query"])[1]}


@pytest.mark.parametrize("body", [{**BODY, "query": ""}, {**BODY, "extra": 1}, {**BODY, "source": "inconnu"}])
def test_payload_invalide_refuse(client, body):
    assert ask(client, body).status_code == 422
