"""Mémoire temporelle unifiée de la Sentinelle, inspirée de Graphiti, sur SQLite local.

Chaque fait daté (épisode) garde deux dates : `valid_at` (quand le fait a eu lieu) et
`recorded_at` (quand ΣIRIUS l'a appris). Les épisodes sont reliés entre modules par des
entités explicites (lot, facture, devis, fournisseur, client, projet...). Une simple
ressemblance de noms ne crée jamais de lien.

BYOK strict : `user_api_key` n'est jamais stocké, journalisé ni remplacé par une clé
serveur. Il sert uniquement à l'enrichissement optionnel (`extractor`). Sans clé, le
fait reste enregistré localement avec l'état « pending ».
"""
from __future__ import annotations

import asyncio
import hashlib
import json
import logging
import re
import sqlite3
import unicodedata
import uuid
from collections.abc import Awaitable, Callable
from contextlib import contextmanager
from datetime import date, datetime, time, timezone
from pathlib import Path
from typing import Any, Iterator

from runtime_paths import data_file

logger = logging.getLogger(__name__)

DB_NAME = "sentinel_memory.sqlite3"
MAX_PAYLOAD_CHARS = 20_000
MAX_LIMIT = 50

MODULES = ("finance", "ventes", "haccp", "architecture", "osint", "voix")
_MODULE_ALIASES = {
    "finance": "finance", "finances": "finance", "compta": "finance", "comptabilite": "finance",
    "ventes": "ventes", "vente": "ventes", "devis": "ventes", "sales": "ventes",
    "ventes/devis": "ventes", "ventes_devis": "ventes",
    "haccp": "haccp",
    "architecture": "architecture", "archi": "architecture",
    "osint": "osint",
    "voix": "voix", "voice": "voix", "vocal": "voix",
}

Entity = dict[str, str]
Extractor = Callable[[str, str], Awaitable[list[Entity]]]

_ID_PATTERNS: tuple[tuple[str, re.Pattern[str]], ...] = (
    ("lot", re.compile(r"\blot\s*(?:n[°o]\s*)?[:#-]?\s*([A-Z0-9][A-Z0-9./-]{2,})", re.I)),
    ("facture", re.compile(r"\b(?:facture|invoice)\s*(?:n[°o]\s*)?[:#-]?\s*([A-Z0-9][A-Z0-9./-]{2,})", re.I)),
    ("devis", re.compile(r"\bdevis\s*(?:n[°o]\s*)?[:#-]?\s*([A-Z0-9][A-Z0-9./-]{2,})", re.I)),
    ("bon_livraison", re.compile(r"\b(?:BL|bon de livraison)\s*(?:n[°o]\s*)?[:#-]?\s*([A-Z0-9][A-Z0-9./-]{2,})", re.I)),
    ("siret", re.compile(r"\bsiret\s*[:#-]?\s*(\d{3}\s?\d{3}\s?\d{3}\s?\d{5})", re.I)),
)
_NAMED_PATTERN = re.compile(
    r"\b(fournisseur|client|projet|chantier|produit)\s*:?\s+"
    r"([A-ZÀ-Ý0-9][\w&'.-]*(?:\s+[A-ZÀ-Ý0-9][\w&'.-]*){0,3})"
)
_ISO_DATE = re.compile(r"\b(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2}))?)?")
_FR_DATE = re.compile(r"\b(\d{1,2})/(\d{1,2})/(\d{4})\b")
_WORD = re.compile(r"[a-z0-9]{3,}")
_STOPWORDS = frozenset(
    "les des une pour par avec dans sur qui que quoi quel quelle quels quelles est sont "
    "ont the and was entre depuis avant apres lien liens quand comment pourquoi tout tous "
    "cette ces mon mes ton tes son ses leur leurs nous vous ils elles fait faits".split()
)


class SentinelMemoryError(ValueError):
    """Entrée refusée par la mémoire Sentinelle."""


class SentinelEnrichmentError(RuntimeError):
    """Échec attendu d'un enrichisseur BYOK ; le fait local reste enregistrable."""


def delete_sentinel_scope(connection: sqlite3.Connection, scope: str) -> None:
    """Participe a la transaction de purge du bac a sable, avec FK actives."""
    scope = _check_scope(scope)
    connection.execute(
        "DELETE FROM sm_mentions WHERE episode_id IN (SELECT id FROM sm_episodes WHERE scope=?)",
        (scope,),
    )
    connection.execute("DELETE FROM sm_episodes WHERE scope=?", (scope,))
    connection.execute("DELETE FROM sm_entities WHERE scope=?", (scope,))
    connection.execute("DELETE FROM sm_invalidations WHERE scope=?", (scope,))


def _fold(text: str) -> str:
    decomposed = unicodedata.normalize("NFKD", text)
    return "".join(c for c in decomposed if not unicodedata.combining(c)).casefold()


def normalize_module(module_name: str) -> str:
    key = _fold(str(module_name or "").strip())
    module = _MODULE_ALIASES.get(key)
    if module is None:
        raise SentinelMemoryError(f"Module inconnu pour la mémoire Sentinelle : {module_name!r}.")
    return module


def _entity_key(kind: str, name: str) -> tuple[str, str]:
    kind_key = re.sub(r"[^a-z0-9_]", "_", _fold(kind.strip()))[:40] or "entite"
    value = re.sub(r"\s+", " ", _fold(name.strip()))
    if kind_key in {"lot", "facture", "devis", "bon_livraison", "siret"}:
        value = re.sub(r"[\s]", "", value)
    return kind_key, value[:160]


def _to_utc(value: Any) -> datetime | None:
    if value in (None, ""):
        return None
    if isinstance(value, datetime):
        parsed = value
    elif isinstance(value, date):
        parsed = datetime.combine(value, time(12, 0))
    else:
        text = str(value).strip()
        try:
            parsed = datetime.fromisoformat(text.replace("Z", "+00:00"))
        except ValueError:
            match = _FR_DATE.fullmatch(text)
            if not match:
                raise SentinelMemoryError(f"Date illisible : {text!r}.") from None
            day, month, year = (int(part) for part in match.groups())
            parsed = datetime(year, month, day, 12, 0)
    if parsed.tzinfo is None:
        parsed = parsed.replace(tzinfo=timezone.utc)
    return parsed.astimezone(timezone.utc)


def _dates_in(text: str) -> list[datetime]:
    found: list[datetime] = []
    for match in _ISO_DATE.finditer(text):
        year, month, day, hour, minute, second = match.groups()
        try:
            found.append(datetime(int(year), int(month), int(day), int(hour or 12),
                                  int(minute or 0), int(second or 0), tzinfo=timezone.utc))
        except ValueError:
            continue
    for match in _FR_DATE.finditer(text):
        day, month, year = (int(part) for part in match.groups())
        try:
            found.append(datetime(year, month, day, 12, 0, tzinfo=timezone.utc))
        except ValueError:
            continue
    return found


def extract_entities(text: str) -> list[Entity]:
    """Identifiants explicites uniquement : pas de liens devinés sur des noms proches."""
    entities: dict[tuple[str, str], Entity] = {}
    for kind, pattern in _ID_PATTERNS:
        for match in pattern.finditer(text):
            name = match.group(1).rstrip(".-/")
            entities.setdefault(_entity_key(kind, name), {"kind": kind, "name": name})
    for match in _NAMED_PATTERN.finditer(text):
        kind = _fold(match.group(1))
        name = match.group(2).strip().rstrip(".")
        entities.setdefault(_entity_key(kind, name), {"kind": kind, "name": name})
    return list(entities.values())


def _parse_payload(payload_text: str) -> dict[str, Any]:
    if not isinstance(payload_text, str) or not payload_text.strip():
        raise SentinelMemoryError("Le fait à enregistrer est vide.")
    if len(payload_text) > MAX_PAYLOAD_CHARS:
        raise SentinelMemoryError("Le fait à enregistrer est trop long.")
    stripped = payload_text.strip()
    envelope: dict[str, Any] = {"text": stripped}
    if stripped.startswith("{"):
        try:
            decoded = json.loads(stripped)
        except json.JSONDecodeError:
            decoded = None
        if isinstance(decoded, dict):
            envelope = decoded
            text = str(envelope.get("text") or envelope.get("summary") or "").strip()
            if not text:
                raise SentinelMemoryError("L'enveloppe JSON doit contenir un champ « text ».")
            envelope["text"] = text
    return envelope


def _clean_entities(raw: Any) -> list[Entity]:
    if not isinstance(raw, list):
        return []
    cleaned: list[Entity] = []
    for item in raw[:50]:
        if isinstance(item, dict) and str(item.get("kind", "")).strip() and str(item.get("name", "")).strip():
            cleaned.append({"kind": str(item["kind"]).strip()[:40], "name": str(item["name"]).strip()[:160]})
    return cleaned


def _tokens(text: str) -> set[str]:
    return {word for word in _WORD.findall(_fold(text)) if word not in _STOPWORDS}


def _iso(value: datetime) -> str:
    return value.astimezone(timezone.utc).isoformat(timespec="seconds")


def _check_key(user_api_key: str) -> str:
    if user_api_key is None:
        return ""
    if not isinstance(user_api_key, str):
        raise SentinelMemoryError("La clé API utilisateur doit être une chaîne.")
    return user_api_key.strip()


class SentinelMemory:
    def __init__(self, path: Path):
        self.path = Path(path)
        self._ready = False

    @contextmanager
    def _connection(self, *, write: bool = False) -> Iterator[sqlite3.Connection]:
        connection = sqlite3.connect(self.path, timeout=10, isolation_level=None)
        connection.row_factory = sqlite3.Row
        connection.execute("PRAGMA foreign_keys=ON")
        try:
            if write:
                connection.execute("BEGIN IMMEDIATE")
            yield connection
            if write:
                connection.commit()
        except BaseException:
            if write and connection.in_transaction:
                connection.rollback()
            raise
        finally:
            connection.close()

    def initialize(self) -> None:
        if self._ready:
            return
        self.path.parent.mkdir(parents=True, exist_ok=True)
        with self._connection() as connection:
            connection.execute("PRAGMA journal_mode=WAL")
            connection.executescript("""
                CREATE TABLE IF NOT EXISTS sm_episodes (
                    id TEXT PRIMARY KEY, scope TEXT NOT NULL, module TEXT NOT NULL,
                    source_ref TEXT, dedupe_key TEXT NOT NULL, content TEXT NOT NULL,
                    valid_at TEXT NOT NULL, recorded_at TEXT NOT NULL, invalid_at TEXT,
                    enrichment TEXT NOT NULL,
                    UNIQUE(scope, dedupe_key)
                );
                CREATE INDEX IF NOT EXISTS ix_sm_episodes_time ON sm_episodes(scope, valid_at);
                CREATE TABLE IF NOT EXISTS sm_entities (
                    id INTEGER PRIMARY KEY AUTOINCREMENT, scope TEXT NOT NULL,
                    kind TEXT NOT NULL, normalized TEXT NOT NULL, name TEXT NOT NULL,
                    UNIQUE(scope, kind, normalized)
                );
                CREATE TABLE IF NOT EXISTS sm_mentions (
                    episode_id TEXT NOT NULL REFERENCES sm_episodes(id) ON DELETE CASCADE,
                    entity_id INTEGER NOT NULL REFERENCES sm_entities(id) ON DELETE CASCADE,
                    origin TEXT NOT NULL,
                    PRIMARY KEY (episode_id, entity_id)
                );
                CREATE INDEX IF NOT EXISTS ix_sm_mentions_entity ON sm_mentions(entity_id);
                CREATE TABLE IF NOT EXISTS sm_invalidations (
                    scope TEXT NOT NULL, module TEXT NOT NULL, external_id TEXT NOT NULL,
                    invalidated_at TEXT NOT NULL,
                    PRIMARY KEY (scope, module, external_id)
                );
            """)
        self._ready = True

    def record(self, *, scope: str, module: str, envelope: dict[str, Any], entities: list[tuple[Entity, str]],
               valid_at: datetime, enrichment: str) -> dict[str, Any]:
        self.initialize()
        text = envelope["text"]
        event_id = str(envelope.get("event_id") or "").strip()[:120]
        dedupe = f"id:{module}:{event_id}" if event_id else "sha:" + hashlib.sha256(
            f"{module}\n{_iso(valid_at)}\n{text}".encode("utf-8")).hexdigest()
        source_ref = str(envelope.get("source") or "").strip()[:300] or None
        recorded_at = _iso(datetime.now(timezone.utc))
        invalidates_event_id = str(envelope.get("invalidates_event_id") or "").strip()[:120]
        with self._connection(write=True) as connection:
            existing = connection.execute(
                "SELECT * FROM sm_episodes WHERE scope=? AND dedupe_key=?", (scope, dedupe)).fetchone()
            if existing is not None:
                return self._episode_dict(connection, existing) | {"duplicate": True}
            if invalidates_event_id:
                connection.execute(
                    "INSERT INTO sm_invalidations (scope, module, external_id, invalidated_at) VALUES (?,?,?,?)"
                    " ON CONFLICT(scope, module, external_id) DO UPDATE SET invalidated_at=excluded.invalidated_at",
                    (scope, module, invalidates_event_id, recorded_at),
                )
                connection.execute(
                    "UPDATE sm_episodes SET invalid_at=COALESCE(invalid_at, ?)"
                    " WHERE scope=? AND dedupe_key=?",
                    (recorded_at, scope, f"id:{module}:{invalidates_event_id}"),
                )
            invalidated = connection.execute(
                "SELECT invalidated_at FROM sm_invalidations WHERE scope=? AND module=? AND external_id=?",
                (scope, module, event_id),
            ).fetchone() if event_id else None
            invalid_at = invalidated["invalidated_at"] if invalidated else None
            episode_id = uuid.uuid4().hex
            connection.execute(
                "INSERT INTO sm_episodes (id, scope, module, source_ref, dedupe_key, content, valid_at,"
                " recorded_at, invalid_at, enrichment) VALUES (?,?,?,?,?,?,?,?,?,?)",
                (episode_id, scope, module, source_ref, dedupe, text, _iso(valid_at), recorded_at, invalid_at, enrichment))
            for entity, origin in entities:
                kind, normalized = _entity_key(entity["kind"], entity["name"])
                if not normalized:
                    continue
                connection.execute(
                    "INSERT OR IGNORE INTO sm_entities (scope, kind, normalized, name) VALUES (?,?,?,?)",
                    (scope, kind, normalized, entity["name"]))
                entity_id = connection.execute(
                    "SELECT id FROM sm_entities WHERE scope=? AND kind=? AND normalized=?",
                    (scope, kind, normalized)).fetchone()["id"]
                connection.execute(
                    "INSERT OR IGNORE INTO sm_mentions (episode_id, entity_id, origin) VALUES (?,?,?)",
                    (episode_id, entity_id, origin))
            row = connection.execute("SELECT * FROM sm_episodes WHERE id=?", (episode_id,)).fetchone()
            return self._episode_dict(connection, row) | {"duplicate": False}

    @staticmethod
    def _entities_of(connection: sqlite3.Connection, episode_id: str) -> list[dict[str, Any]]:
        rows = connection.execute(
            "SELECT e.id, e.kind, e.name FROM sm_mentions m JOIN sm_entities e ON e.id = m.entity_id"
            " WHERE m.episode_id=? ORDER BY e.kind, e.normalized", (episode_id,)).fetchall()
        return [{"id": row["id"], "kind": row["kind"], "name": row["name"]} for row in rows]

    def _episode_dict(self, connection: sqlite3.Connection, row: sqlite3.Row) -> dict[str, Any]:
        return {
            "event_id": row["id"], "module": row["module"], "text": row["content"],
            "source": row["source_ref"], "valid_at": row["valid_at"], "recorded_at": row["recorded_at"],
            "invalid_at": row["invalid_at"], "enrichment": row["enrichment"],
            "entities": [{"kind": e["kind"], "name": e["name"]} for e in self._entities_of(connection, row["id"])],
        }

    def query(self, *, scope: str, question: str, limit: int,
              allowed_modules: tuple[str, ...] | None = None) -> list[dict[str, Any]]:
        self.initialize()
        if allowed_modules is not None and not allowed_modules:
            return []
        if allowed_modules is not None and not set(allowed_modules).issubset(MODULES):
            raise SentinelMemoryError("Filtre de modules invalide.")
        question_entities = {_entity_key(e["kind"], e["name"]) for e in extract_entities(question)}
        question_tokens = _tokens(question)
        question_dates = _dates_in(question)
        with self._connection() as connection:
            module_clause = ""
            params: tuple[Any, ...] = (scope,)
            if allowed_modules is not None:
                module_clause = " AND module IN (" + ",".join("?" for _ in allowed_modules) + ")"
                params += allowed_modules
            rows = connection.execute(
                "SELECT * FROM sm_episodes WHERE scope=? AND invalid_at IS NULL" + module_clause +
                " ORDER BY valid_at DESC LIMIT 2000", params).fetchall()
            scored: list[tuple[float, sqlite3.Row, list[dict[str, Any]]]] = []
            for row in rows:
                entities = self._entities_of(connection, row["id"])
                keys = {_entity_key(e["kind"], e["name"]) for e in entities}
                entity_tokens = set().union(*(_tokens(e["name"]) for e in entities)) if entities else set()
                score = 3.0 * len(question_entities & keys)
                score += 2.0 * len(question_tokens & entity_tokens)
                score += 1.0 * len(question_tokens & _tokens(row["content"]))
                if row["module"] in question_tokens:
                    score += 1.0
                if question_dates and score > 0:
                    valid_at = datetime.fromisoformat(row["valid_at"])
                    gap = min(abs((valid_at - target).days) for target in question_dates)
                    score += max(0.0, 2.0 - gap / 15)
                if score > 0:
                    scored.append((score, row, entities))
            scored.sort(key=lambda item: (item[0], item[1]["valid_at"]), reverse=True)
            results = []
            for score, row, entities in scored[:limit]:
                result = self._episode_dict(connection, row)
                result["score"] = round(score, 3)
                result["links"] = self._links(connection, row, entities, allowed_modules=allowed_modules)
                results.append(result)
            return results

    @staticmethod
    def _links(connection: sqlite3.Connection, row: sqlite3.Row,
               entities: list[dict[str, Any]], per_episode: int = 5,
               allowed_modules: tuple[str, ...] | None = None) -> list[dict[str, Any]]:
        """Épisodes partageant une entité explicite, avec l'écart en jours (négatif = avant)."""
        if not entities:
            return []
        ids = [entity["id"] for entity in entities]
        marks = ",".join("?" for _ in ids)
        module_clause = ""
        params: tuple[Any, ...] = (*ids, row["id"], row["scope"])
        if allowed_modules is not None:
            module_clause = " AND ep.module IN (" + ",".join("?" for _ in allowed_modules) + ")"
            params += allowed_modules
        linked = connection.execute(
            f"SELECT ep.id, ep.module, ep.content, ep.valid_at, e.kind, e.name"
            f" FROM sm_mentions m JOIN sm_episodes ep ON ep.id = m.episode_id"
            f" JOIN sm_entities e ON e.id = m.entity_id"
            f" WHERE m.entity_id IN ({marks}) AND ep.id <> ? AND ep.scope = ? AND ep.invalid_at IS NULL"
            f"{module_clause} ORDER BY ep.valid_at", params).fetchall()
        anchor = datetime.fromisoformat(row["valid_at"])
        links: dict[str, dict[str, Any]] = {}
        for item in linked:
            link = links.setdefault(item["id"], {
                "event_id": item["id"], "module": item["module"], "text": item["content"],
                "valid_at": item["valid_at"],
                "days_from_event": (datetime.fromisoformat(item["valid_at"]) - anchor).days,
                "via": [],
            })
            link["via"].append({"kind": item["kind"], "name": item["name"]})
        ordered = sorted(links.values(), key=lambda link: abs(link["days_from_event"]))
        return sorted(ordered[:per_episode], key=lambda link: link["valid_at"])


_stores: dict[Path, SentinelMemory] = {}


def _store(db_path: Path | str | None) -> SentinelMemory:
    path = Path(db_path) if db_path else data_file(DB_NAME)
    store = _stores.get(path)
    if store is None:
        store = _stores[path] = SentinelMemory(path)
    return store


def _check_scope(scope: str) -> str:
    value = str(scope or "").strip()
    if not value or len(value) > 200:
        raise SentinelMemoryError("Périmètre de mémoire invalide.")
    return value


async def record_sirius_event(module_name: str, payload_text: str, user_api_key: str, *,
                              scope: str = "default", extractor: Extractor | None = None,
                              db_path: Path | str | None = None) -> dict[str, Any]:
    """Enregistre un fait daté et le relie aux autres modules par ses entités explicites.

    `payload_text` est du texte libre ou une enveloppe JSON :
    {"event_id", "occurred_at", "text", "source", "entities": [{"kind", "name"}]}.
    `extractor(text, user_api_key)` n'est appelé qu'avec la clé de l'utilisateur.
    """
    module = normalize_module(module_name)
    key = _check_key(user_api_key)
    scope = _check_scope(scope)
    envelope = _parse_payload(payload_text)
    text = envelope["text"]

    valid_at = _to_utc(envelope.get("occurred_at") or envelope.get("valid_at"))
    if valid_at is None:
        dates = _dates_in(text)
        valid_at = dates[0] if dates else datetime.now(timezone.utc)

    entities: list[tuple[Entity, str]] = [(e, "source") for e in _clean_entities(envelope.get("entities"))]
    entities += [(e, "local") for e in extract_entities(text)]

    if extractor is None:
        enrichment = "local"
    elif not key:
        enrichment = "pending"
    else:
        try:
            enriched = await extractor(text, key)
            entities += [(e, "ai") for e in _clean_entities(enriched)]
            enrichment = "ai"
        except SentinelEnrichmentError as error:
            logger.warning("Enrichissement Sentinelle indisponible (%s).", type(error).__name__)
            enrichment = "failed"

    store = _store(db_path)
    return await asyncio.to_thread(store.record, scope=scope, module=module, envelope=envelope,
                                   entities=entities, valid_at=valid_at, enrichment=enrichment)


async def query_sentinel_context(question: str, user_api_key: str, limit: int = 5, *,
                                 scope: str = "default",
                                 allowed_modules: tuple[str, ...] | None = None,
                                 db_path: Path | str | None = None) -> list[dict[str, Any]]:
    """Retourne au plus `limit` faits pertinents avec leurs liens datés vers d'autres modules.

    La recherche est locale : aucune donnée ni clé ne quitte la machine.
    """
    _check_key(user_api_key)
    scope = _check_scope(scope)
    if not isinstance(question, str) or not question.strip():
        raise SentinelMemoryError("La question est vide.")
    limit = max(1, min(int(limit), MAX_LIMIT))
    store = _store(db_path)
    return await asyncio.to_thread(
        store.query, scope=scope, question=question.strip()[:2000], limit=limit,
        allowed_modules=allowed_modules,
    )
