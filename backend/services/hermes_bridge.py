"""Outil de support HERMES Web, distinct de l'aiguilleur local HERMES."""
import asyncio
import math
import os
import re
import unicodedata
from urllib.parse import urlsplit

import httpx

from self_support import is_help_request, select_sheets


class HermesUnavailable(RuntimeError):
    """Erreur sans secret : l'orchestrateur reprend son auto-support local."""


_client: httpx.AsyncClient | None = None
_PRODUCT = re.compile(r"\b(?:sirius|zirius)\b")
_TOPIC = re.compile(
    r"\b(?:install\w*|module\w*|byok|cles? api|abonn\w*|tarifs?|prix|cout\w*"
    r"|mise[s]? a jour|nouveaut\w*|document\w*|faq|guide|support|bugs?|beta"
    r"|site|portail|fonction\w*|utilis\w*|configur\w*)\b"
)
_LOCAL_DOMAIN = re.compile(
    r"\b(?:haccp|temperature|tracabilite|etiquette|fin de service|factures?|devis"
    r"|stocks?|agenda|rendez vous|calcul\w*)\b|\d\s*[+*/=]\s*\d"
)
_LOCAL_COMMAND = re.compile(
    r"^(?:(?:sirius|zirius)\s+)?(?:ouvre|ferme|reduis|minimise|arrete|calcule)\b"
)


def should_ask_hermes(query: str, route: dict | None = None) -> bool:
    if route is not None and (route["module"], route["action"]) != ("assistant", "CHAT"):
        return False
    text = query.lower().replace("σ", "s").replace("’", "'")
    text = "".join(c for c in unicodedata.normalize("NFD", text) if not unicodedata.combining(c))
    if _LOCAL_DOMAIN.search(text) or _LOCAL_COMMAND.search(text):
        return False
    text = re.sub(r"[^a-z0-9]+", " ", text).strip()
    if _LOCAL_COMMAND.search(text):
        return False
    if _PRODUCT.search(text) and (_TOPIC.search(text) or is_help_request(query)):
        return True
    if re.search(r"\b(?:byok|beta[- ]testeurs?)\b", text):
        return True
    # Reutiliser les fiches existantes sans envoyer les questions metier au site.
    return (is_help_request(query) or text.startswith("comment ")) and bool(
        set(select_sheets(query)) & {"navigation", "voix", "cles-api", "abonnement"}
    )


def hermes_enabled() -> bool:
    return bool(os.getenv("HERMES_API_URL", "").strip() or os.getenv("HERMES_API_KEY", "").strip())


def _configuration() -> tuple[str, str, float]:
    url = os.getenv("HERMES_API_URL", "").strip()
    key = os.getenv("HERMES_API_KEY", "").strip()
    try:
        parsed = urlsplit(url)
        httpx.URL(url)
        timeout = float(os.getenv("HERMES_TIMEOUT_SECONDS", "6.0"))
        secure = parsed.scheme == "https" or (
            parsed.scheme == "http" and parsed.hostname in {"localhost", "127.0.0.1", "::1"}
        )
        valid = (
            secure and parsed.hostname and not parsed.username and not parsed.password
            and not parsed.query and not parsed.fragment and key
            and "\r" not in key and "\n" not in key and key.isascii()
            and math.isfinite(timeout) and timeout > 0
        )
    except (ValueError, httpx.InvalidURL):
        raise HermesUnavailable("configuration invalide") from None
    if not valid:
        raise HermesUnavailable("configuration invalide")
    return url, key, timeout


async def ask_hermes(query: str, *, session_id: str, voice_mode: bool = True) -> str:
    global _client
    url, key, timeout = _configuration()
    if _client is None or _client.is_closed:
        _client = httpx.AsyncClient(follow_redirects=False)
    try:
        # Budget total, et non un delai de six secondes par phase ou par tentative.
        response = await asyncio.wait_for(
            _client.post(
                url,
                headers={"Authorization": f"Bearer {key}"},
                json={"query": query, "source": "sirius_app",
                      "session_id": session_id, "voice_mode": voice_mode},
                timeout=timeout,
            ),
            timeout=timeout,
        )
        response.raise_for_status()
    except (httpx.HTTPError, httpx.InvalidURL, TimeoutError):
        raise HermesUnavailable("appel indisponible") from None
    try:
        data = response.json()
    except ValueError:
        raise HermesUnavailable("JSON invalide") from None
    answer = data.get("answer") if isinstance(data, dict) else None
    if not isinstance(answer, str) or not answer.strip() or len(answer) > 32000:
        raise HermesUnavailable("reponse invalide")
    return answer.strip()


async def close_hermes_connection() -> None:
    global _client
    if _client is not None:
        await _client.aclose()
        _client = None
