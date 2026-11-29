import asyncio
import json

import pytest

import sentinel_memory
from sentinel_memory import SentinelEnrichmentError, SentinelMemoryError, query_sentinel_context, record_sirius_event


def run(coro):
    return asyncio.run(coro)


def test_relie_haccp_et_finance_par_le_lot_avec_dates(tmp_path):
    db = tmp_path / "sm.sqlite3"
    run(record_sirius_event("HACCP", "Réception 2026-03-02 fournisseur Metro, lot L2026-77 saumon.", "", db_path=db))
    run(record_sirius_event("Finance", "Facture F-901 du 05/03/2026 fournisseur Metro, lot L2026-77.", "", db_path=db))
    run(record_sirius_event("Voix", "Note vocale sans rapport avec les achats.", "", db_path=db))

    results = run(query_sentinel_context("Que s'est-il passé pour le lot L2026-77 ?", "", db_path=db))

    assert [r["module"] for r in results[:2]] == ["finance", "haccp"]
    finance = results[0]
    assert finance["valid_at"].startswith("2026-03-05")
    link = finance["links"][0]
    assert link["module"] == "haccp" and link["days_from_event"] == -3
    assert {"kind": "lot", "name": "L2026-77"} in link["via"]
    assert all(r["module"] != "voix" for r in results)


def test_evenement_rejoue_n_est_pas_duplique(tmp_path):
    db = tmp_path / "sm.sqlite3"
    payload = json.dumps({"event_id": "entry-42", "occurred_at": "2026-04-01T09:00:00Z",
                          "text": "Écriture validée", "entities": [{"kind": "client", "name": "Dupont"}]})
    first = run(record_sirius_event("finance", payload, "", db_path=db))
    second = run(record_sirius_event("compta", payload, "", db_path=db))

    assert first["duplicate"] is False and second["duplicate"] is True
    assert second["event_id"] == first["event_id"]
    assert first["valid_at"] == "2026-04-01T09:00:00+00:00"


def test_byok_cle_transmise_uniquement_a_l_extracteur_et_jamais_stockee(tmp_path):
    db = tmp_path / "sm.sqlite3"
    seen = []

    async def extractor(text, key):
        seen.append(key)
        return [{"kind": "projet", "name": "Cuisine Nord"}]

    secret = "sk-user-secret-123"
    with_key = run(record_sirius_event("architecture", "Plan validé 2026-05-10.", secret,
                                       extractor=extractor, db_path=db))
    without_key = run(record_sirius_event("architecture", "Plan modifié 2026-05-12.", "",
                                          extractor=extractor, db_path=db))

    assert seen == [secret]
    assert with_key["enrichment"] == "ai"
    assert {"kind": "projet", "name": "Cuisine Nord"} in with_key["entities"]
    assert without_key["enrichment"] == "pending"
    assert secret.encode() not in db.read_bytes()


def test_extracteur_en_panne_conserve_le_fait(tmp_path):
    async def broken(text, key):
        raise SentinelEnrichmentError("quota")

    result = run(record_sirius_event("osint", "Veille 2026-06-01 fournisseur Acme.", "k",
                                     extractor=broken, db_path=tmp_path / "sm.sqlite3"))
    assert result["enrichment"] == "failed"
    assert {"kind": "fournisseur", "name": "Acme"} in result["entities"]


def test_perimetres_isoles_et_module_inconnu_refuse(tmp_path):
    db = tmp_path / "sm.sqlite3"
    run(record_sirius_event("devis", "Devis D-55 client Martin 2026-02-01.", "", scope="user:a", db_path=db))

    assert run(query_sentinel_context("devis D-55", "", scope="user:b", db_path=db)) == []
    assert run(query_sentinel_context("devis D-55", "", scope="user:a", db_path=db))[0]["module"] == "ventes"
    with pytest.raises(SentinelMemoryError):
        run(record_sirius_event("meteo", "x", "", db_path=db))


def test_chemin_par_defaut_dans_le_dossier_de_donnees(tmp_path, monkeypatch):
    monkeypatch.setenv("SIRIUS_DATA_DIR", str(tmp_path))
    run(record_sirius_event("voix", "Rappel 2026-01-01.", ""))
    assert (tmp_path / sentinel_memory.DB_NAME).exists()


def test_filtre_module_limite_aussi_les_liens(tmp_path):
    db = tmp_path / "sm.sqlite3"
    run(record_sirius_event("haccp", "Réception 2026-03-02 fournisseur Metro lot LOT-42.", "",
                            scope="company:a", db_path=db))
    run(record_sirius_event("finance", "Facture 2026-03-05 fournisseur Metro lot LOT-42.", "",
                            scope="company:a", db_path=db))

    only_haccp = run(query_sentinel_context(
        "Que s'est-il passé avec le lot LOT-42 ?", "", scope="company:a",
        allowed_modules=("haccp",), db_path=db,
    ))
    both = run(query_sentinel_context(
        "Que s'est-il passé avec le lot LOT-42 ?", "", scope="company:a",
        allowed_modules=("haccp", "finance"), db_path=db,
    ))

    assert [item["module"] for item in only_haccp] == ["haccp"]
    assert only_haccp[0]["links"] == []
    assert both[0]["module"] == "finance"
    assert {item["module"] for item in both[0]["links"]} == {"haccp"}


def test_invalidation_ecriture_et_tombe_avant_evenement(tmp_path):
    db = tmp_path / "sm.sqlite3"
    deleted = json.dumps({
        "event_id": "finance-entry-deleted:expenses:7",
        "occurred_at": "2026-03-06T09:00:00Z",
        "invalidates_event_id": "finance-entry:7",
        "text": "Écriture Finance expenses identifiant 7 supprimée.",
        "entities": [{"kind": "finance_entry", "name": "7"}],
    })
    original = json.dumps({
        "event_id": "finance-entry:7", "occurred_at": "2026-03-05",
        "text": "Écriture Finance expenses fournisseur Metro.",
        "entities": [{"kind": "fournisseur", "name": "Metro"}],
    })

    run(record_sirius_event("finance", deleted, "", scope="company:a", db_path=db))
    result = run(record_sirius_event("finance", original, "", scope="company:a", db_path=db))

    assert result["invalid_at"] is not None
    assert run(query_sentinel_context(
        "fournisseur Metro", "", scope="company:a", db_path=db,
    )) == []
