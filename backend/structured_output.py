"""Sortie JSON Schema native quand le fournisseur BYOK la prend en charge, sinon json_object.

Le schema natif est non strict : il guide le modele sans imposer les restrictions du mode strict.
La validation reste faite par Pydantic chez l'appelant ; ce module ne corrige aucune donnee.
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
