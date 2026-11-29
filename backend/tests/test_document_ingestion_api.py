import asyncio
import json
from types import SimpleNamespace
from unittest.mock import AsyncMock

import server


class FilesCollection:
    def __init__(self, record):
        self.record = record
        self.updated = None

    async def find_one(self, query, _projection):
        assert query["user_id"] == "user-1"
        return self.record

    async def update_one(self, query, update):
        assert query["user_id"] == "user-1"
        self.updated = update


def test_analysis_uses_personal_key_and_queues_private_temporal_memory(monkeypatch):
    record = {
        "id": "file-1",
        "storage_path": "stored/file.csv",
        "original_filename": "facture.csv",
        "content_type": "text/csv",
        "created_at": "2026-04-03T10:00:00+00:00",
    }
    files = FilesCollection(record)
    monkeypatch.setattr(server, "db", SimpleNamespace(files=files))
    monkeypatch.setattr(server, "require_user", AsyncMock(return_value={"user_id": "user-1"}))
    monkeypatch.setattr(server, "get_object", lambda _path: (
        "Référence;Date;Fournisseur\nFA-2026-04;2026-04-03;Metro\n".encode(), "text/csv",
    ))
    analyze = AsyncMock(return_value={
        "type": "document", "description": "Facture de Metro.", "points": [], "texte": "FA-2026-04",
    })
    monkeypatch.setattr(server, "analyze_upload", analyze)
    memory = AsyncMock()
    monkeypatch.setattr(server.tri_cortex_services, "memory_event", memory)

    result = asyncio.run(server.analyze_file(
        "file-1",
        server.FileAnalyzeIn(keys={"groq_key": "personal-secret"}, module="finance"),
        object(),
    ))

    assert result["analyse"]["ingestion"]["tables"][0]["rows"][0][0] == "FA-2026-04"
    assert analyze.await_args.kwargs["keys"] == {"groq_key": "personal-secret"}
    memory.assert_awaited_once()
    module, scope, actor, event_id, payload = memory.await_args.args
    assert (module, scope, actor, event_id) == ("finance", "user:user-1", "user-1", "document:file-1")
    assert json.loads(payload)["event_id"] == "document:file-1"
    assert "personal-secret" not in payload
    assert files.updated["$set"]["analyse"]["ingestion"]["format"] == "csv"


def test_local_extraction_does_not_call_ai_without_personal_key(monkeypatch):
    record = {
        "id": "file-2",
        "storage_path": "stored/notes.txt",
        "original_filename": "notes.txt",
        "content_type": "text/plain",
        "created_at": "2026-04-03T10:00:00+00:00",
    }
    monkeypatch.setattr(server, "db", SimpleNamespace(files=FilesCollection(record)))
    monkeypatch.setattr(server, "require_user", AsyncMock(return_value={"user_id": "user-1"}))
    monkeypatch.setattr(server, "get_object", lambda _path: (b"Projet architecture valide le 2026-04-03.", "text/plain"))
    analyze = AsyncMock(side_effect=AssertionError("un fournisseur ne doit pas etre appele"))
    monkeypatch.setattr(server, "analyze_upload", analyze)
    memory = AsyncMock()
    monkeypatch.setattr(server.tri_cortex_services, "memory_event", memory)

    result = asyncio.run(server.analyze_file(
        "file-2", server.FileAnalyzeIn(module="architecture"), object(),
    ))

    assert "Extraction locale terminée" in result["analyse"]["description"]
    analyze.assert_not_awaited()
    memory.assert_awaited_once()
