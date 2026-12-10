"""Routeur d'intentions unique HERMES : texte nettoyé -> { module, action, params }.

Le catalogue `intent_catalog.json` est la seule source des modules, actions et paramètres
autorisés. Le modèle rapide (Groq / Cerebras) choisit une route ; le serveur la valide
strictement avant de la renvoyer. Un routeur indisponible lève `RouterUnavailable` : le
client passe alors en secours hors ligne au lieu de confondre la panne avec une conversation.
"""
from __future__ import annotations

import json
import logging
import re
from datetime import date, datetime
from functools import lru_cache
from pathlib import Path
from zoneinfo import ZoneInfo

from sirius_brain import fast_client, fast_options, fast_routes

logger = logging.getLogger(__name__)

CATALOG_PATH = Path(__file__).with_name("intent_catalog.json")
PARIS = ZoneInfo("Europe/Paris")
CHAT = {"module": "assistant", "action": "CHAT", "params": {}}
_EMAIL = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
_CONTEXT_KEYS = {"active_module", "pending", "mise_en_place", "timezone", "platform", "display_file"}


class RouterUnavailable(RuntimeError):
    pass


class InvalidRoute(ValueError):
    pass


@lru_cache(maxsize=1)
def catalog() -> dict:
    return json.loads(CATALOG_PATH.read_text(encoding="utf-8"))


def _check_value(name: str, spec: dict, value):
    kind = spec["type"]
    if kind == "string":
        if not isinstance(value, str) or not value.strip():
            raise InvalidRoute(f"{name} : texte attendu")
        value = " ".join(value.split())
        if len(value) > spec.get("maxLength", 400):
            raise InvalidRoute(f"{name} : texte trop long")
        if "pattern" in spec and not re.fullmatch(spec["pattern"], value):
            raise InvalidRoute(f"{name} : format invalide")
        return value
    if kind == "enum":
        if value not in spec["enum"]:
            raise InvalidRoute(f"{name} : valeur hors liste")
        return value
    if kind == "boolean":
        if not isinstance(value, bool):
            raise InvalidRoute(f"{name} : booléen attendu")
        return value
    if kind in {"integer", "number"}:
        if isinstance(value, bool) or not isinstance(value, (int, float)):
            raise InvalidRoute(f"{name} : nombre attendu")
        if kind == "integer":
            if isinstance(value, float) and not value.is_integer():
                raise InvalidRoute(f"{name} : entier attendu")
            value = int(value)
        if "min" in spec and value < spec["min"] or "max" in spec and value > spec["max"]:
            raise InvalidRoute(f"{name} : hors bornes")
        return value
    if kind == "date":
        if not isinstance(value, str) or not re.fullmatch(r"\d{4}-\d{2}-\d{2}", value):
            raise InvalidRoute(f"{name} : date AAAA-MM-JJ attendue")
        try:
            date.fromisoformat(value)
        except ValueError as error:
            raise InvalidRoute(f"{name} : date invalide") from error
        return value
    if kind == "datetime":
        try:
            parsed = datetime.fromisoformat(value) if isinstance(value, str) else None
        except ValueError:
            parsed = None
        if parsed is None or parsed.tzinfo is None:
            raise InvalidRoute(f"{name} : date-heure ISO avec fuseau attendue")
        return value
    if kind == "email":
        if not isinstance(value, str) or not _EMAIL.fullmatch(value.strip()):
            raise InvalidRoute(f"{name} : adresse e-mail attendue")
        return value.strip().lower()
    if kind == "hex":
        if not isinstance(value, str) or not re.fullmatch(rf"[0-9a-f]{{{spec['length']}}}", value):
            raise InvalidRoute(f"{name} : référence invalide")
        return value
    if kind == "array":
        if not isinstance(value, list) or not value or len(value) > 10:
            raise InvalidRoute(f"{name} : liste attendue")
        items = [_check_value(name, spec["items"], item) for item in value]
        return list(dict.fromkeys(items))
    raise InvalidRoute(f"{name} : type inconnu")


def validate_route(data) -> dict:
    """Refuse tout module, action ou paramètre absent du catalogue ; normalise les valeurs."""
    if not isinstance(data, dict) or set(data) - {"module", "action", "params"}:
        raise InvalidRoute("objet { module, action, params } attendu")
    module = catalog()["modules"].get(data.get("module"))
    if module is None:
        raise InvalidRoute("module inconnu")
    action = module["actions"].get(data.get("action"))
    if action is None:
        raise InvalidRoute("action inconnue")
    params = data.get("params") or {}
    if not isinstance(params, dict):
        raise InvalidRoute("params doit être un objet")
    unknown = set(params) - set(action["params"])
    if unknown:
        raise InvalidRoute(f"paramètre inconnu : {sorted(unknown)[0]}")
    clean = {}
    for name, spec in action["params"].items():
        value = params.get(name)
        if value is None:
            if spec.get("required"):
                raise InvalidRoute(f"{name} manquant")
            continue
        clean[name] = _check_value(name, spec, value)
    return {"module": data["module"], "action": data["action"], "params": clean}


def _catalog_prompt() -> str:
    lines = []
    for module_name, module in catalog()["modules"].items():
        lines.append(f"## {module_name} — {module['description']}")
        for action_name, action in module["actions"].items():
            params = []
            for name, spec in action["params"].items():
                kind = "|".join(spec["enum"]) if spec["type"] == "enum" else spec["type"]
                if spec["type"] == "array":
                    kind = "[" + "|".join(spec["items"].get("enum", [])) + "]"
                params.append(f"{name}{'' if spec.get('required') else '?'}:{kind}")
            lines.append(f"- {action_name}({', '.join(params)}) : {action['description']}")
    return "\n".join(lines)


_SYSTEM = """Tu es HERMES, le routeur d'intentions de l'assistant vocal ΣIRIUS (français, transcription vocale imparfaite).
Réponds UNIQUEMENT par un objet JSON {"module": string, "action": string, "params": object} choisi dans le CATALOGUE.
Règles :
- Une seule route. N'ajoute aucun paramètre absent du catalogue ; omets un paramètre facultatif inconnu.
- Toute question, discussion, demande d'explication ou de connaissance générale sans action d'interface => assistant.CHAT.
- Si une action est voulue mais qu'un paramètre obligatoire manque ou est ambigu => assistant.CLARIFY avec une question courte.
- Dates : AAAA-MM-JJ ; date-heures : ISO 8601 avec décalage horaire, calculées depuis MAINTENANT.
- haccp.PRINT_DLC.produit : recopie exactement un nom de MISE_EN_PLACE quand il correspond ; sinon le nom entendu.
- Une confirmation ou un refus isolé (« oui », « non ») sans dialogue en attente => assistant.CHAT.
- Ne transforme jamais une question en action d'envoi, suppression ou achat.

CATALOGUE :
"""


def _context_block(context: dict | None) -> str:
    context = {key: value for key, value in (context or {}).items() if key in _CONTEXT_KEYS and value}
    names = context.pop("mise_en_place", None)
    now = datetime.now(PARIS)
    block = {"MAINTENANT": now.isoformat(timespec="minutes"), "JOUR": now.strftime("%A"), **context}
    if isinstance(names, list):
        block["MISE_EN_PLACE"] = [str(name)[:120] for name in names[:300]]
    return json.dumps(block, ensure_ascii=False)


async def route_command(text: str, *, keys: dict | None = None, context: dict | None = None) -> dict:
    text = " ".join((text or "").split())[:600]
    if not text:
        return dict(CHAT)
    routes = fast_routes(keys)
    if not routes:
        raise RouterUnavailable("Aucun modèle rapide configuré pour HERMES.")
    messages = [
        {"role": "system", "content": _SYSTEM + _catalog_prompt()},
        {"role": "user", "content": f"CONTEXTE : {_context_block(context)}\nPHRASE : {text}"},
    ]
    last_error = None
    for service, key, model in routes[:2]:
        try:
            response = await fast_client(service, key).chat.completions.create(
                model=model, messages=messages, temperature=0, response_format={"type": "json_object"},
                **fast_options(service, 400), timeout=6.0,
            )
            raw = json.loads(response.choices[0].message.content or "")
        except Exception as error:
            last_error = error
            logger.warning("[HERMES] modèle %s indisponible : %r", model, error)
            continue
        try:
            return validate_route(raw)
        except InvalidRoute as error:
            logger.warning("[HERMES] route refusée (%s) : %s", model, error)
            return {"module": "assistant", "action": "CLARIFY",
                    "params": {"question": "Je n'ai pas compris précisément. Pouvez-vous reformuler ?"}}
    raise RouterUnavailable("Routeur HERMES indisponible.") from last_error
