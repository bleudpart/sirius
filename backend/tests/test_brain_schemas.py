import asyncio
import re
from decimal import Decimal
from pathlib import Path
from types import SimpleNamespace
from typing import get_args

import pytest
from pydantic import ValidationError

import sirius_brain
from provider_access import _vision_header_key
from schemas.brain_schemas import HaccpExtraction, KnownModule, MarginAlert, SupportVoiceAction, validate_routing
from schemas.haccp import EtiquetteVisionOutput
from self_support import support_action
from tri_cortex.brains import Brain2DeepReasoning
from tri_cortex.schemas import PriceAuditInput, VisionResult, vision_model_schema


def label(**changes):
    values = {"nom_produit": "Saumon", "numero_lot": "LOT-42", "fournisseur_ou_marque": "Maison",
              "dlc_ou_ddm": "2099-12-31", "type_date": "DLC"}
    return EtiquetteVisionOutput(**(values | changes))


@pytest.mark.parametrize("data,expected", [
    ({"action": "open_module", "target": " ATLAS ", "say": "J'ouvre ATLAS.", "extra": 1},
     {"action": "open_module", "target": "atlas", "say": "J'ouvre ATLAS."}),
    ({"action": "general"}, {"action": "general", "query": "bonjour"}),
    ({"action": "minimize_all"}, {"action": "minimize_all"}),
])
def test_routing_decisions_are_normalised(data, expected):
    assert validate_routing(data, "bonjour") == expected


@pytest.mark.parametrize("data", [
    {"action": "delete_everything"}, {"action": "open_module"}, {"action": "open_module", "target": "../etc"},
    {"action": "open_module", "target": 12}, [], "general", None,
    {"action": "open_module", "target": "finance"}, {"action": "close_module", "target": "osint"},
])
def test_invalid_routing_decisions_are_refused(data):
    assert validate_routing(data, "bonjour") is None


def test_every_module_named_by_the_router_prompt_is_accepted():
    listed = sirius_brain._INTENT_SYSTEM_PROMPT.split("<id> est l'identifiant", 1)[1].split("\n\n", 1)[0]
    ids = [part.strip(" .\n") for part in re.sub(r"\([^)]*\)", "", listed.split(":", 1)[1]).split(",")]
    assert len(ids) > 40
    for target in ids:
        assert validate_routing({"action": "open_module", "target": target}, "x")["target"] == target


def test_known_modules_match_the_windows_the_hud_can_open():
    src = Path(__file__).resolve().parents[2] / "frontend" / "src"
    registry = set(re.findall(r'\{\s*id:\s*"([a-z0-9_]+)"', (src / "moduleRegistry.js").read_text(encoding="utf-8")))
    app = (src / "App.js").read_text(encoding="utf-8")
    extras = set(re.findall(r"(\w+): \(\) =>", app.split("const extra = {", 1)[1].split("}[target]", 1)[0]))
    # "reload" relance l'application : ce n'est pas une fenêtre que le Cerveau 1 peut ouvrir.
    openable = (registry - {"reload"}) | extras
    assert set(get_args(KnownModule)) == openable
    assert validate_routing({"action": "open_module", "target": "reload"}, "x") is None


def test_parse_intent_falls_back_to_general_on_invalid_model_output(monkeypatch):
    calls = []

    async def create(**kwargs):
        calls.append(kwargs)
        return SimpleNamespace(choices=[SimpleNamespace(message=SimpleNamespace(
            content='{"action": "rm_rf", "target": "tout"}'))])

    client = SimpleNamespace(chat=SimpleNamespace(completions=SimpleNamespace(create=create)))
    monkeypatch.setattr(sirius_brain, "fast_provider", lambda: ("groq", "test-key", None, ["m1", "m2"]))
    monkeypatch.setattr(sirius_brain, "fast_client", lambda service, key: client)
    result = asyncio.run(sirius_brain.parse_intent("fais un truc bizarre avec le système"))
    assert result == {"action": "general", "query": "fais un truc bizarre avec le système"}
    assert len(calls) == 1 and calls[0]["response_format"] == {"type": "json_object"}


def test_haccp_extraction_hides_unreadable_values():
    summary = HaccpExtraction.from_label(label(numero_lot="ILLISIBLE", champs_incertains=["numero_lot"]))
    assert summary.lot is None and summary.produit == "Saumon"
    assert summary.lecture_complete is False and summary.requires_human_review is True
    assert HaccpExtraction.from_label(label()).lecture_complete is True


def test_vision_result_refuses_a_summary_that_does_not_match_the_label():
    document = label()
    VisionResult(kind="label", document=document, haccp=HaccpExtraction.from_label(document))
    with pytest.raises(ValidationError):
        VisionResult(kind="label", document=document, haccp=HaccpExtraction.from_label(label(numero_lot="AUTRE")))
    assert "haccp" not in vision_model_schema()["properties"]


def price_input(**changes):
    return PriceAuditInput.model_validate({
        "supplier_id": "s", "product_id": "p", "baseline_reference": "BL-1", "current_reference": "BL-2",
        "currency": "EUR", "unit": "kg", "period": {"start_date": "2026-01-01", "end_date": "2026-01-31"},
        "previous_unit_price_ht": "10", "current_unit_price_ht": "12", "quantity": "100",
        "revenue_ht": "5000", "food_cost_before_ht": "2000", "other_variable_costs_ht": "500", "fixed_costs_ht": "1000",
        "sources_confirmed": True,
    } | changes)


@pytest.mark.parametrize("changes,severity", [
    ({}, "attention"),
    ({"current_unit_price_ht": "9"}, "info"),
    ({"current_unit_price_ht": "40"}, "critique"),
])
def test_margin_alert_severity_follows_decimal_audit(changes, severity):
    alert = MarginAlert.from_audit(Brain2DeepReasoning._prices(price_input(**changes)))
    assert alert.severity == severity
    assert alert.accounting_written is False and isinstance(alert.food_cost_delta_ht, Decimal)


def test_support_action_keeps_two_sentences_and_known_sheets():
    action = support_action("comment j'ajoute une clé API ?", "Ouvrez Réglages. Puis l'onglet clés. Collez la clé. C'est fait ?")
    assert action["sheet_id"] == "cles-api" and action["trimmed"] is True
    assert action["say"] == "Ouvrez Réglages. Puis l'onglet clés."
    assert support_action("quelle heure est-il", "Il est midi.") is None
    with pytest.raises(ValidationError):
        SupportVoiceAction(sheet_id="inventee", say="Bonjour.", awaiting_confirmation=False)


def test_openai_header_is_only_read_on_vision_routes():
    headers = [(b"x-sirius-openai-key", b"sk-test-0123456789abcdefghij")]
    assert _vision_header_key({"path": "/api/haccp/etiquettes/scan", "headers": headers}) == {
        "openai": "sk-test-0123456789abcdefghij"}
    assert _vision_header_key({"path": "/api/chat", "headers": headers}) == {}
    assert _vision_header_key({"path": "/api/cortex/tri/vision", "headers": [(b"x-sirius-openai-key", b"court")]}) == {}
