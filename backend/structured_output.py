"""Sortie JSON Schema native quand le fournisseur BYOK la prend en charge, sinon json_object.

Le schema natif est non strict : il guide le modele sans imposer les restrictions du mode strict.
La validation reste faite par Pydantic chez l'appelant ; ce module ne corrige aucune donnee.
OpenAI-compatibles : structured_completion. Gemini (google-genai) : gemini_structured_json.
"""
import logging
import re

from openai import BadRequestError, UnprocessableEntityError

logger = logging.getLogger(__name__)
JSON_OBJECT = {"type": "json_object"}
_UNSUPPORTED: set[tuple[str, str]] = set()
_SCHEMA_ERROR = re.compile(r"response_format|json_schema|schema", re.IGNORECASE)


def schema_name(schema: dict, default: str = "sirius_output") -> str:
    name = re.sub(r"[^A-Za-z0-9_-]", "_", str(schema.get("title") or default))[:64]
    return name or default


def native_format(schema: dict, name: str) -> dict:
    return {"type": "json_schema", "json_schema": {"name": name, "schema": schema, "strict": False}}


async def structured_completion(client, *, model: str, schema: dict, **params) -> tuple[object, bool]:
    """Renvoie (reponse, natif). Les erreurs du fournisseur autres que le format remontent telles quelles."""
    name = schema_name(schema)
    if (model, name) not in _UNSUPPORTED:
        try:
            response = await client.chat.completions.create(
                model=model, response_format=native_format(schema, name), **params,
            )
            return response, True
        except (BadRequestError, UnprocessableEntityError) as error:
            if not _SCHEMA_ERROR.search(str(error)):
                raise
            _UNSUPPORTED.add((model, name))
            logger.info("[STRUCTURED] Schema natif refuse par %s ; repli json_object", model)
    return await client.chat.completions.create(model=model, response_format=JSON_OBJECT, **params), False


_GEMINI_UNSUPPORTED: set[tuple[str, str]] = set()
_FENCE = re.compile(r"^\s*```(?:json)?\s*|\s*```\s*$", re.IGNORECASE)


async def gemini_structured_json(client, *, model: str, schema: dict, contents, decode, config: dict | None = None
                                 ) -> tuple[object, str]:
    """Gemini BYOK : schema JSON natif, puis JSON simple, puis texte libre (comportement historique).

    Renvoie (donnees decodees, mode). Une reponse illisible passe au niveau suivant ; une erreur du
    fournisseur sans rapport avec le format remonte telle quelle. `decode` leve ValueError si invalide.
    """
    from google.genai import errors, types

    name = schema_name(schema)
    steps = [
        ("schema", {"response_mime_type": "application/json", "response_json_schema": schema}),
        ("json", {"response_mime_type": "application/json"}),
        ("text", {}),
    ]
    failure: ValueError | None = None
    for mode, extra in steps:
        if mode == "schema" and (model, name) in _GEMINI_UNSUPPORTED:
            continue
        try:
            response = await client.aio.models.generate_content(
                model=model, contents=contents, config=types.GenerateContentConfig(**(config or {}), **extra),
            )
        except errors.ClientError as error:
            if mode == "text" or error.code != 400 or not _SCHEMA_ERROR.search(str(error)):
                raise
            if mode == "schema":
                _GEMINI_UNSUPPORTED.add((model, name))
            logger.info("[STRUCTURED] Format %s refuse par %s ; niveau suivant", mode, model)
            continue
        text = getattr(response, "text", None) or ""
        try:
            if not text.strip():
                raise ValueError("Reponse vide")
            return decode(_FENCE.sub("", text) if mode == "text" else text), mode
        except ValueError as error:
            failure = error
            logger.warning("[STRUCTURED] Sortie Gemini %s illisible ; niveau suivant", mode)
    raise failure or ValueError("Aucune sortie Gemini exploitable")
