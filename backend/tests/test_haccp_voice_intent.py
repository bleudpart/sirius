import asyncio
import json
from types import SimpleNamespace

import haccp_voice_intent as intent

NAMES = ["Sauce tomate", "Riz cuit", "Poulet rôti"]


def test_validation_keeps_only_exact_list_names_and_bounded_quantity():
    assert intent.validate_label_intent({"action": "PRINT_DLC", "produit": "poulet roti", "quantite": "2"}, NAMES) == {
        "action": "PRINT_DLC", "produit": "Poulet rôti", "quantite": 2,
    }
    assert intent.validate_label_intent({"action": "PRINT_DLC", "produit": "Purée", "quantite": 500}, NAMES) == {
        "action": "PRINT_DLC", "produit": None, "quantite": None,
    }
    assert intent.validate_label_intent({"action": "OPEN", "produit": "Riz cuit"}, NAMES) == intent.NONE
    assert intent.validate_label_intent(["PRINT_DLC"], NAMES) == intent.NONE


def test_classification_sends_mise_en_place_and_validates_model_json(monkeypatch):
    calls = []

    async def create(**request):
        calls.append(request)
        content = json.dumps({"action": "PRINT_DLC", "produit": "Riz cuit", "quantite": 3})
        return SimpleNamespace(choices=[SimpleNamespace(message=SimpleNamespace(content=content))])

    llm = SimpleNamespace(chat=SimpleNamespace(completions=SimpleNamespace(create=create)))
    monkeypatch.setattr(intent, "fast_routes", lambda keys=None: [("groq", "k", "m1"), ("groq", "k", "m2")])
    monkeypatch.setattr(intent, "fast_client", lambda service, key: llm)
    result = asyncio.run(intent.classify_label_request("il me faut trois DLC pour le riz", NAMES, awaiting_product=True))
    assert result == {"action": "PRINT_DLC", "produit": "Riz cuit", "quantite": 3}
    assert calls[0]["response_format"] == {"type": "json_object"}
    assert "Poulet rôti" in calls[0]["messages"][1]["content"]
    assert "Pour quel produit" in calls[0]["messages"][1]["content"]


def test_classification_without_fast_key_is_reported(monkeypatch):
    monkeypatch.setattr(intent, "fast_routes", lambda keys=None: [])
    try:
        asyncio.run(intent.classify_label_request("étiquette riz", NAMES))
    except intent.LabelIntentUnavailable:
        return
    raise AssertionError("LabelIntentUnavailable attendu")
