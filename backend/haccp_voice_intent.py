"""Routage vocal des étiquettes HACCP : le LLM rapide renvoie seulement PRINT_DLC ou NONE.

Le modèle rapproche le produit prononcé de la mise en place ; le serveur n'accepte qu'un nom
présent tel quel dans cette liste, pour ne jamais imprimer une DLC inventée.
"""
import json
import logging
import unicodedata

from sirius_brain import fast_client, fast_options, fast_routes

logger = logging.getLogger(__name__)

MAX_QUANTITY = 99
NONE = {"action": "NONE", "produit": None, "quantite": None}

_SYSTEM_PROMPT = """Tu es le routeur vocal des étiquettes HACCP d'une cuisine professionnelle.
Réponds UNIQUEMENT par un objet JSON : {"action": "PRINT_DLC" | "NONE", "produit": string | null, "quantite": integer | null}.

PRINT_DLC : l'utilisateur veut imprimer, sortir, éditer ou obtenir une ou plusieurs étiquettes de préparation / DLC,
quelle que soit la formulation (« il me faut une étiquette pour le poulet », « tu peux m'imprimer deux étiquettes riz »,
« étiquette de préparation sauce tomate », « j'ai besoin de 3 DLC pour la purée »).
NONE : toute autre demande, y compris les étiquettes d'ouverture ou de réception, les questions sur les étiquettes,
les comptages, statistiques, rapports, ou une conversation sans demande d'impression.

produit : recopie EXACTEMENT un nom de la liste MISE_EN_PLACE qui correspond au produit demandé (pluriel,
article, faute de reconnaissance vocale ou synonyme évident tolérés). Mets null si aucun produit n'est cité,
si aucun nom de la liste ne correspond, ou si plusieurs noms correspondent autant. N'invente jamais un nom.
quantite : nombre d'étiquettes demandé (« deux » = 2), null s'il n'est pas précisé."""


def _fold(value: str) -> str:
    plain = unicodedata.normalize("NFKD", value.casefold()).encode("ascii", "ignore").decode("ascii")
    return " ".join(plain.split())


def validate_label_intent(data, names: list[str]) -> dict:
    """Ne garde qu'une décision sûre : produit exact de la liste, quantité entière bornée."""
    if not isinstance(data, dict) or data.get("action") != "PRINT_DLC":
        return dict(NONE)
    produit = data.get("produit")
    canonical = None
    if isinstance(produit, str) and produit.strip():
        matches = [name for name in names if _fold(name) == _fold(produit)]
        canonical = matches[0] if len(matches) == 1 else None
    quantite = data.get("quantite")
    if isinstance(quantite, str) and quantite.strip().isdigit():
        quantite = int(quantite.strip())
    if isinstance(quantite, bool) or not isinstance(quantite, int) or not 1 <= quantite <= MAX_QUANTITY:
        quantite = None
    return {"action": "PRINT_DLC", "produit": canonical, "quantite": quantite}


class LabelIntentUnavailable(RuntimeError):
    pass


async def classify_label_request(text: str, names: list[str], *, awaiting_product: bool = False,
                                 keys: dict | None = None) -> dict:
    routes = fast_routes(keys)
    if not routes:
        raise LabelIntentUnavailable("Clé Groq absente : routage vocal des étiquettes indisponible.")
    context = {"MISE_EN_PLACE": names[:300]}
    if awaiting_product:
        context["CONTEXTE"] = ("ΣIRIUS vient de demander « Pour quel produit ? » pour une étiquette DLC : "
                               "une réponse qui nomme un produit est une demande PRINT_DLC.")
    messages = [
        {"role": "system", "content": _SYSTEM_PROMPT},
        {"role": "user", "content": f"{json.dumps(context, ensure_ascii=False)}\nPHRASE : {text}"},
    ]
    last_error = None
    for service, key, model in routes[:2]:
        try:
            response = await fast_client(service, key).chat.completions.create(
                model=model, messages=messages, temperature=0, response_format={"type": "json_object"},
                **fast_options(service, 400), timeout=6.0,
            )
            return validate_label_intent(json.loads(response.choices[0].message.content or ""), names)
        except Exception as error:
            last_error = error
            logger.warning("[HACCP:VOIX] routage %s refusé : %r", model, error)
    raise LabelIntentUnavailable("Routage vocal des étiquettes indisponible.") from last_error
