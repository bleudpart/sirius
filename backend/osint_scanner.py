# © 2026 Daniel Partel – ΣIRIUS Assistant. Tous droits réservés.
"""HERACLES : recherche d'un pseudo sur des profils publics, isolée et bornée dans le temps.

Sherlock ou Maigret est utilisé s'il est installé dans l'environnement Python local
(jamais dans l'application packagée). Sinon, une vérification HTTP légère interroge
une liste fermée de plateformes : aucune URL fournie par l'utilisateur n'est appelée.
"""

from __future__ import annotations

import asyncio
import importlib.util
import json
import logging
import os
import re
import shutil
import sys
import tempfile
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path
from typing import Callable
from urllib.parse import urlsplit

import httpx
import psutil

logger = logging.getLogger(__name__)

SCAN_TIMEOUT = 30.0
EXTERNAL_TIMEOUT = 20.0
SITE_TIMEOUT = 8.0
MAX_BODY = 64 * 1024
MAX_EXTERNAL_RESULTS = 200
USERNAME_PATTERN = re.compile(r"^[A-Za-z0-9][A-Za-z0-9._-]{1,29}$")
USER_AGENT = "SIRIUS-HERACLES/1.0 (+https://sirius-assistant.fr)"
FOUND, ABSENT, UNCERTAIN = "trouvé", "absent", "incertain"


class InvalidUsername(ValueError):
    pass


@dataclass(frozen=True)
class Platform:
    id: str
    label: str
    profile: str
    probe: str | None = None
    detect: Callable[[int, bytes], str] | None = None


def _by_status(status: int, _body: bytes) -> str:
    if status == 200:
        return FOUND
    if status in (404, 410):
        return ABSENT
    return UNCERTAIN


def _json(body: bytes):
    try:
        return json.loads(body.decode("utf-8", "replace"))
    except ValueError:
        return None


def _non_empty_list(status: int, body: bytes) -> str:
    data = _json(body) if status == 200 else None
    if not isinstance(data, list):
        return UNCERTAIN
    return FOUND if data else ABSENT


def _json_object(status: int, body: bytes) -> str:
    if status != 200:
        return _by_status(status, body)
    data = _json(body)
    if data is None and body.strip() == b"null":
        return ABSENT
    return FOUND if isinstance(data, dict) and data else UNCERTAIN


def _keybase(status: int, body: bytes) -> str:
    data = _json(body) if status == 200 else None
    them = data.get("them") if isinstance(data, dict) else None
    if not isinstance(them, list):
        return UNCERTAIN
    return FOUND if any(them) else ABSENT


def _npm_maintainer(status: int, body: bytes) -> str:
    data = _json(body) if status == 200 else None
    if not isinstance(data, dict) or not isinstance(data.get("total"), int):
        return UNCERTAIN
    return FOUND if data["total"] > 0 else ABSENT


PLATFORMS: tuple[Platform, ...] = (
    Platform("github", "GitHub", "https://github.com/{u}"),
    Platform("gitlab", "GitLab", "https://gitlab.com/{u}", "https://gitlab.com/api/v4/users?username={u}", _non_empty_list),
    Platform("codeberg", "Codeberg", "https://codeberg.org/{u}", "https://codeberg.org/api/v1/users/{u}"),
    Platform("keybase", "Keybase", "https://keybase.io/{u}",
             "https://keybase.io/_/api/1.0/user/lookup.json?usernames={u}", _keybase),
    Platform("hackernews", "Hacker News", "https://news.ycombinator.com/user?id={u}",
             "https://hacker-news.firebaseio.com/v0/user/{u}.json", _json_object),
    Platform("devto", "DEV", "https://dev.to/{u}", "https://dev.to/api/users/by_username?url={u}"),
    Platform("dockerhub", "Docker Hub", "https://hub.docker.com/u/{u}", "https://hub.docker.com/v2/users/{u}/"),
    Platform("npm", "npm", "https://www.npmjs.com/~{u}",
             "https://registry.npmjs.org/-/v1/search?text=maintainer:{u}&size=1", _npm_maintainer),
    Platform("chesscom", "Chess.com", "https://www.chess.com/member/{u}", "https://api.chess.com/pub/player/{l}"),
    Platform("lichess", "Lichess", "https://lichess.org/@/{u}", "https://lichess.org/api/user/{u}"),
)

# Ces réseaux bloquent les vérifications automatiques : lien seulement, à ouvrir soi-même.
MANUAL_PLATFORMS: tuple[Platform, ...] = (
    Platform("instagram", "Instagram", "https://www.instagram.com/{u}/"),
    Platform("x", "X", "https://x.com/{u}"),
    Platform("tiktok", "TikTok", "https://www.tiktok.com/@{u}"),
    Platform("youtube", "YouTube", "https://www.youtube.com/@{u}"),
    Platform("reddit", "Reddit", "https://www.reddit.com/user/{u}"),
    Platform("medium", "Medium", "https://medium.com/@{u}"),
)


def normalize_username(value: str) -> str:
    username = str(value or "").strip().lstrip("@")
    if not USERNAME_PATTERN.fullmatch(username):
        raise InvalidUsername("Pseudo invalide : 2 à 30 caractères, lettres, chiffres, point, tiret ou tiret bas.")
    return username


def classify_input(value: str) -> str:
    text = str(value or "").strip()
    if re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", text):
        return "email"
    if re.fullmatch(r"\+?[\d\s().-]{6,20}", text) and sum(ch.isdigit() for ch in text) >= 6:
        return "phone"
    if " " in text:
        return "name"
    return "username"


def _url(template: str, username: str) -> str:
    return template.format(u=username, l=username.lower())


def _entry(platform: Platform, username: str, status: str) -> dict:
    return {"platform": platform.id, "label": platform.label, "url": _url(platform.profile, username), "status": status}


def _external_tool() -> str | None:
    if getattr(sys, "frozen", False) or os.getenv("SIRIUS_OSINT_EXTERNAL", "1") == "0":
        return None
    for module in ("sherlock_project", "maigret"):
        try:
            if importlib.util.find_spec(module) is not None:
                return module
        except (ImportError, ValueError):
            continue
    return None


def _kill_tree(pid: int) -> None:
    try:
        root = psutil.Process(pid)
        targets = root.children(recursive=True) + [root]
    except psutil.Error:
        return
    for target in targets:
        try:
            target.kill()
        except psutil.Error:
            pass
    psutil.wait_procs(targets, timeout=5)


def _command(tool: str, username: str, folder: str, timeout: float) -> list[str]:
    site_timeout = str(int(min(SITE_TIMEOUT, timeout)))
    if tool == "maigret":
        return [sys.executable, "-m", "maigret", username, "--timeout", site_timeout, "--no-color",
                "--no-progressbar", "--folderoutput", folder, "-J", "simple"]
    return [sys.executable, "-m", "sherlock_project", username, "--timeout", site_timeout, "--no-color",
            "--print-found", "--folderoutput", folder]


def _public_profile(url: str) -> bool:
    parts = urlsplit(url)
    return parts.scheme in ("http", "https") and bool(parts.hostname) and len(url) <= 300


def _parse_external(tool: str, username: str, folder: Path) -> list[dict]:
    found: list[dict] = []
    if tool == "maigret":
        for report in folder.glob("*.json"):
            data = _json(report.read_bytes()[:5 * 1024 * 1024])
            if not isinstance(data, dict):
                continue
            for site, info in data.items():
                if not isinstance(info, dict):
                    continue
                status = info.get("status")
                claimed = isinstance(status, dict) and str(status.get("status", "")).lower() == "claimed"
                url = str(info.get("url_user") or "")
                if claimed and _public_profile(url):
                    found.append({"platform": str(site)[:60].lower(), "label": str(site)[:60], "url": url, "status": FOUND})
    else:
        for report in folder.glob("*.txt"):
            for line in report.read_text("utf-8", "replace").splitlines():
                url = line.strip()
                if _public_profile(url):
                    host = urlsplit(url).hostname.removeprefix("www.")
                    found.append({"platform": host, "label": host, "url": url, "status": FOUND})
    unique = {item["url"]: item for item in found}
    return list(unique.values())[:MAX_EXTERNAL_RESULTS]


async def _run_external(tool: str, username: str, timeout: float) -> list[dict]:
    folder = tempfile.mkdtemp(prefix="sirius-osint-")
    env = {key: os.environ[key] for key in ("PATH", "SYSTEMROOT", "TEMP", "TMP", "HOME", "USERPROFILE", "LANG")
           if key in os.environ}
    env["PYTHONIOENCODING"] = "utf-8"
    try:
        process = await asyncio.create_subprocess_exec(
            *_command(tool, username, folder, timeout), cwd=folder, env=env,
            stdin=asyncio.subprocess.DEVNULL, stdout=asyncio.subprocess.DEVNULL, stderr=asyncio.subprocess.DEVNULL,
        )
        try:
            await asyncio.wait_for(process.wait(), timeout)
        except BaseException:
            await asyncio.to_thread(_kill_tree, process.pid)
            raise
        if process.returncode != 0:
            raise RuntimeError(f"{tool} a terminé avec le code {process.returncode}")
        return await asyncio.to_thread(_parse_external, tool, username, Path(folder))
    finally:
        await asyncio.to_thread(shutil.rmtree, folder, True)


async def _probe(client: httpx.AsyncClient, platform: Platform, username: str) -> dict:
    try:
        async with client.stream("GET", _url(platform.probe or platform.profile, username)) as response:
            body = b""
            async for chunk in response.aiter_bytes():
                body += chunk
                if len(body) >= MAX_BODY:
                    break
            status = (platform.detect or _by_status)(response.status_code, body[:MAX_BODY])
    except (httpx.HTTPError, ValueError):
        status = UNCERTAIN
    return _entry(platform, username, status)


async def _run_http(username: str, timeout: float, transport: httpx.AsyncBaseTransport | None = None) -> list[dict]:
    limit = max(1.0, min(SITE_TIMEOUT, timeout))
    async with httpx.AsyncClient(
        timeout=httpx.Timeout(limit), follow_redirects=False, trust_env=False, transport=transport,
        headers={"User-Agent": USER_AGENT, "Accept": "*/*"},
        limits=httpx.Limits(max_connections=12),
    ) as client:
        return list(await asyncio.gather(*(_probe(client, platform, username) for platform in PLATFORMS)))


def _summary(username: str, results: list[dict]) -> str:
    found = [item["label"] for item in results if item["status"] == FOUND]
    uncertain = sum(item["status"] == UNCERTAIN for item in results)
    if found:
        text = f"Pseudo « {username} » trouvé sur {len(found)} plateforme(s) : {', '.join(found[:12])}"
        text += "…" if len(found) > 12 else "."
    else:
        text = f"Aucun profil public trouvé pour « {username} » sur les plateformes vérifiées."
    if uncertain:
        text += f" {uncertain} résultat(s) incertain(s) à vérifier à la main."
    return text + " Un même pseudo peut appartenir à des personnes différentes."


async def scan_username(username: str, *, timeout: float = SCAN_TIMEOUT,
                        transport: httpx.AsyncBaseTransport | None = None) -> dict:
    """Retourne les profils publics d'un pseudo en `timeout` secondes au plus (30 s maximum)."""
    username = normalize_username(username)
    budget = min(float(timeout), SCAN_TIMEOUT)
    loop = asyncio.get_running_loop()
    deadline = loop.time() + budget

    async def run() -> tuple[str, list[dict]]:
        tool = _external_tool()
        if tool:
            try:
                return tool, await _run_external(tool, username, min(EXTERNAL_TIMEOUT, budget))
            except (asyncio.TimeoutError, OSError, RuntimeError, ValueError) as error:
                logger.warning("[HERACLES] %s indisponible, repli HTTP (%s)", tool, type(error).__name__)
        return "http", await _run_http(username, deadline - loop.time(), transport)

    engine, results = await asyncio.wait_for(run(), budget)
    results = results + [_entry(platform, username, UNCERTAIN) for platform in MANUAL_PLATFORMS]
    return {
        "type": "username",
        "username": username,
        "engine": engine,
        "results": results,
        "links": [{"platform": item["platform"], "url": item["url"]} for item in results],
        "summary": _summary(username, results),
        "checked_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
    }


def memory_payload(scan: dict) -> tuple[str, str]:
    """Événement daté pour la mémoire Sentinelle : seuls les profils trouvés sont détaillés."""
    username = scan["username"]
    found = [item for item in scan["results"] if item["status"] == FOUND]
    profiles = "; ".join(f"{item['label']} ({item['url']})" for item in found[:40]) or "aucun profil trouvé"
    event_id = f"osint-username:{username.lower()}:{scan['checked_at'][:10]}"
    payload = json.dumps({
        "event_id": event_id,
        "occurred_at": scan["checked_at"],
        "source": "heracles",
        "text": f"Recherche HERACLES du pseudo « {username} » : {profiles}. "
                f"{len(scan['results'])} plateformes vérifiées (moteur {scan['engine']}).",
        "entities": [{"kind": "pseudo", "name": username}],
    }, ensure_ascii=False)
    return event_id, payload
