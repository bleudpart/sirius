"""Bac a sable visiteur : aucun compte, fournisseur IA ou stockage metier reel."""
import hashlib
import json
import secrets
import sqlite3
import threading
import time
import uuid
from contextlib import closing
from datetime import datetime, timedelta, timezone
from pathlib import Path

from fastapi import HTTPException
from sqlalchemy import URL, create_engine, event
from sqlalchemy.orm import Session

from local_docstore import LocalDocStore
from models.finance import Base as FinanceBase, CompanyProfile, PurchaseExpense, TransactionRevenue
from models.haccp import Base as HaccpBase, EtiquetteHaccp
from runtime_paths import data_dir
from schemas.finance import CompanyProfileIn, PurchaseExpenseIn, TransactionRevenueIn
from schemas.haccp import PARIS, EtiquetteVisionOutput
from sentinel_memory import SentinelMemory, delete_sentinel_scope

NOTICE = "DÉMONSTRATION — données fictives, sans valeur commerciale ou sanitaire."
COMPANY_NAME = "Le Bistrot Exemple — FICTIF"
LIFETIME = timedelta(hours=2)


class DemoStore:
    def __init__(self, path: Path):
        self.path = Path(path)
        self.path.parent.mkdir(parents=True, exist_ok=True)
        self.documents = LocalDocStore(self.path)
        self.memory = SentinelMemory(self.path)
        self.memory.initialize()
        self.engine = create_engine(
            URL.create("sqlite", database=str(self.path)),
            connect_args={"check_same_thread": False, "timeout": 30},
        )
        @event.listens_for(self.engine, "connect")
        def configure(connection, _record):
            connection.execute("PRAGMA foreign_keys=ON")
            connection.create_function("haccp_casefold", 1,
                                       lambda value: value.casefold() if value is not None else None,
                                       deterministic=True)
        FinanceBase.metadata.create_all(self.engine)
        HaccpBase.metadata.create_all(self.engine)
        with closing(self.connection()) as connection, connection:
            connection.execute(
                "CREATE TABLE IF NOT EXISTS demo_sessions ("
                "token_hash TEXT PRIMARY KEY, id TEXT NOT NULL UNIQUE, "
                "expires_at TEXT NOT NULL, state TEXT NOT NULL)"
            )
            connection.execute(
                "CREATE TABLE IF NOT EXISTS demo_cleanup_receipts ("
                "token_hash TEXT PRIMARY KEY, expires_at TEXT NOT NULL)"
            )
        self._lock = threading.RLock()
        self._starts: dict[str, list[float]] = {}

    def connection(self):
        connection = sqlite3.connect(self.path, timeout=30)
        connection.row_factory = sqlite3.Row
        connection.execute("PRAGMA foreign_keys=ON")
        connection.execute("PRAGMA secure_delete=ON")
        return connection

    @staticmethod
    def scope(identity: str) -> str:
        return f"demo:{identity}"

    @staticmethod
    def company_id(identity: str) -> str:
        return f"demo_{identity}"

    @staticmethod
    def digest(token: str) -> str:
        return hashlib.sha256(token.encode("utf-8")).hexdigest()

    def session(self, token: str, *, for_cleanup: bool = False) -> dict:
        if not isinstance(token, str) or not 32 <= len(token) <= 128:
            raise HTTPException(401, "Session de démonstration requise.")
        with closing(self.connection()) as connection:
            row = connection.execute(
                "SELECT * FROM demo_sessions WHERE token_hash=?", (self.digest(token),)
            ).fetchone()
        if row is None:
            raise HTTPException(401, "Session de démonstration inconnue.")
        result = dict(row)
        if not for_cleanup and result["state"] == "cleaned":
            raise HTTPException(410, "La démonstration a expiré et ses données ont été nettoyées.")
        if not for_cleanup and result["state"] != "active":
            raise HTTPException(409, "Nettoyage de la démo en cours. Réessayez de quitter la démo.")
        if not for_cleanup and datetime.fromisoformat(result["expires_at"]) <= datetime.now(timezone.utc):
            self.purge(result["id"], keep_session=True)
            raise HTTPException(410, "La démonstration a expiré et ses données ont été nettoyées.")
        return result

    def start(self, peer: str, token: str = "") -> dict:
        with self._lock:
            if token:
                saved = self.session(token)
                return self.public(saved, token)
            now = datetime.now(timezone.utc)
            with closing(self.connection()) as connection, connection:
                expired = connection.execute(
                    "SELECT id FROM demo_sessions WHERE expires_at<=? AND state!='cleaned'", (now.isoformat(),)
                ).fetchall()
                connection.execute("DELETE FROM demo_cleanup_receipts WHERE expires_at<=?", (now.isoformat(),))
            for row in expired:
                self.purge(row["id"], keep_session=True)
            tick = time.monotonic()
            self._starts = {key: [stamp for stamp in stamps if tick - stamp < 600]
                            for key, stamps in self._starts.items() if stamps and tick - stamps[-1] < 600}
            recent = self._starts.setdefault(peer, [])
            if len(recent) >= 5:
                raise HTTPException(429, "Trop de démarrages de démo. Réessayez dans quelques minutes.")
            recent.append(tick)
            identity, token = uuid.uuid4().hex, secrets.token_urlsafe(32)
            row = {"id": identity, "token_hash": self.digest(token),
                   "expires_at": (now + LIFETIME).isoformat(), "state": "preparing"}
            with closing(self.connection()) as connection, connection:
                connection.execute(
                    "INSERT INTO demo_sessions VALUES (:token_hash,:id,:expires_at,:state)", row
                )
            try:
                self.seed(identity, now)
                with closing(self.connection()) as connection, connection:
                    connection.execute("UPDATE demo_sessions SET state='active' WHERE id=?", (identity,))
            except BaseException:
                self.purge(identity)
                raise
            return self.public(row, token)

    def public(self, row: dict, token: str = "") -> dict:
        return {"id": row["id"], "token": token, "expires_at": row["expires_at"],
                "company_id": self.company_id(row["id"]), "company_name": COMPANY_NAME,
                "is_demo": True, "notice": NOTICE}

    def seed(self, identity: str, now: datetime) -> None:
        scope, company = self.scope(identity), self.company_id(identity)
        today = now.astimezone(PARIS).date()
        profile = CompanyProfileIn(id=company, name=COMPANY_NAME, sector="HOSPITALITY")
        revenue = TransactionRevenueIn(
            company_id=company, date=today, amount_ht="420.00", amount_ttc="462.00",
            vat_rate="10.00", payment_method="CARD", allocation="FOOD",
            business_reference="DEMO-SERVICE-001", ticket_count=14,
        )
        purchase = PurchaseExpenseIn(
            company_id=company, date=today, supplier="Ferme Exemple — FICTIVE",
            amount_ht="180.00", amount_vat="9.90", amount_ttc="189.90", deductible_vat="9.90",
            category="MATIERE_PREMIERE", allocation="FOOD", business_reference="DEMO-LOT-001",
        )
        deal = {
            "id": uuid.uuid4().hex, "user_id": scope, "nom": "Client Exemple",
            "entreprise": "Atelier Exemple — FICTIF", "email": "client@example.invalid",
            "valeur": 980, "etape": "PROPOSITION", "note": "Buffet de 35 personnes — proposition fictive.",
            "relance": "", "created_at": now.isoformat(), "updated_at": now.isoformat(), "is_demo": True,
        }
        with Session(self.engine) as session, session.begin():
            session.add(CompanyProfile(**profile.model_dump()))
            session.flush()
            session.add(TransactionRevenue(**revenue.model_dump()))
            session.add(PurchaseExpense(**purchase.model_dump()))
            for index, (product, days) in enumerate((("Poulet fermier", 1), ("Yaourts nature", 7)), 1):
                label = EtiquetteVisionOutput(
                    nom_produit=f"{product} — FICTIF", numero_lot=f"DEMO-LOT-00{index}",
                    fournisseur_ou_marque="Ferme Exemple — FICTIVE",
                    dlc_ou_ddm=today + timedelta(days=days), type_date="DLC",
                    categorie="Viandes" if index == 1 else "Produits laitiers",
                    conforme_reception=True,
                    commentaire_anomalie="DLC proche : à utiliser demain (exemple)." if index == 1 else None,
                )
                session.add(EtiquetteHaccp(
                    **label.model_dump(), scope_key=scope, created_at=now.replace(tzinfo=None),
                    operateur="Utilisateur de démonstration", restaurant_name=COMPANY_NAME, image_path="",
                ))
        with closing(self.connection()) as connection, connection:
            connection.execute(
                "INSERT INTO documents(collection,doc,user_id) VALUES ('agora_deals',?,?)",
                (json.dumps(deal, ensure_ascii=False), scope),
            )
        entity = {"kind": "lot", "name": "DEMO-LOT-001"}
        for module, text, occurred in (
            ("finance", "Achat fictif de 180,00 € HT : lot DEMO-LOT-001, fournisseur Ferme Exemple.", now - timedelta(hours=2)),
            ("haccp", f"Réception fictive du lot DEMO-LOT-001 : DLC {today + timedelta(days=1)} à surveiller.", now),
        ):
            self.memory.record(
                scope=scope, module=module,
                envelope={"text": text, "event_id": f"demo-{module}", "source": "demonstration"},
                entities=[(entity, "source")], valid_at=occurred, enrichment="local",
            )

    def exit(self, token: str) -> None:
        with self._lock, closing(self.connection()) as connection:
            receipt = connection.execute(
                "SELECT expires_at FROM demo_cleanup_receipts WHERE token_hash=?", (self.digest(token),)
            ).fetchone()
            if receipt and datetime.fromisoformat(receipt["expires_at"]) > datetime.now(timezone.utc):
                return
            guest = self.session(token, for_cleanup=True)
            self.purge(guest["id"], receipt_hash=self.digest(token))

    def purge(self, identity: str, *, keep_session: bool = False, receipt_hash: str | None = None) -> None:
        scope, company = self.scope(identity), self.company_id(identity)
        with self._lock, closing(self.connection()) as connection, connection:
            connection.execute("BEGIN IMMEDIATE")
            # Exclusivement cette base de demonstration, jamais les archives metier reelles.
            for table in reversed(FinanceBase.metadata.sorted_tables):
                if "company_id" in table.c:
                    connection.execute(f'DELETE FROM "{table.name}" WHERE company_id=?', (company,))
            connection.execute("DELETE FROM finance_companies WHERE id=?", (company,))
            for table in reversed(HaccpBase.metadata.sorted_tables):
                if "scope_key" in table.c:
                    connection.execute(f'DELETE FROM "{table.name}" WHERE scope_key=?', (scope,))
            connection.execute("DELETE FROM documents WHERE user_id=?", (scope,))
            delete_sentinel_scope(connection, scope)
            if keep_session:
                connection.execute("UPDATE demo_sessions SET state='cleaned' WHERE id=?", (identity,))
            else:
                connection.execute("DELETE FROM demo_sessions WHERE id=?", (identity,))
            if receipt_hash:
                # Accuse de nettoyage anonyme pour rejouer une sortie dont la reponse reseau a ete perdue.
                connection.execute("INSERT OR REPLACE INTO demo_cleanup_receipts VALUES (?,?)",
                                   (receipt_hash, (datetime.now(timezone.utc) + LIFETIME).isoformat()))


_store = None
_store_lock = threading.Lock()


def get_demo_store() -> DemoStore:
    global _store
    with _store_lock:
        if _store is None:
            _store = DemoStore(data_dir() / "demonstration" / "guided_demo.sqlite3")
        return _store
