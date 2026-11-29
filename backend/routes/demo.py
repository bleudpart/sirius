"""Routes visiteur fermees : aucune route IA ou relais n'est montee ici."""
import logging
import sqlite3
from datetime import date
from typing import Annotated

from fastapi import APIRouter, Depends, Header, HTTPException, Query, Request, Response
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session
from starlette.concurrency import run_in_threadpool

from demo_mode import NOTICE, get_demo_store
from finance_entries import list_entries
from modules_api import AGORA_STAGES, agora_quote_context
from pdf_exporter import export_document
from routers.finance import load_dashboard, parse_period
from routers.haccp import register_pdf_context, registry_records
from schemas.finance import ComparisonMode
from schemas.finance_entries import FinanceEntryKind
from schemas.brain_schemas import sentences
from self_support import HELP_SHEETS, select_sheets, support_action

logger = logging.getLogger(__name__)


class DemoQuestion(BaseModel):
    model_config = ConfigDict(extra="forbid")
    text: str = Field(min_length=1, max_length=2000)


def make_demo_router(store_factory=get_demo_store):
    router = APIRouter(prefix="/demo", tags=["demonstration"])

    async def call(operation, *args, **kwargs):
        try:
            return await run_in_threadpool(operation, *args, **kwargs)
        except (sqlite3.Error, SQLAlchemyError, OSError) as error:
            logger.error("[DEMO] Stockage indisponible (%s)", type(error).__name__)
            raise HTTPException(503, "Démo indisponible : réessayez. Le nettoyage doit être confirmé avant de quitter.") from error

    async def store():
        return await call(store_factory)

    async def session(
        current=Depends(store), token: Annotated[str, Header(alias="X-Sirius-Demo-Session")] = "",
    ):
        return await call(current.session, token)

    def scoped_company(current, guest, company_id):
        if company_id != current.company_id(guest["id"]):
            raise HTTPException(404, "Entreprise de démonstration introuvable.")
        return company_id

    @router.post("/start")
    async def start(request: Request, current=Depends(store)):
        return await call(current.start, request.client.host if request.client else "unknown",
                          request.headers.get("X-Sirius-Demo-Session", ""))

    @router.get("/status")
    async def status(current=Depends(store), guest=Depends(session)):
        return current.public(guest)

    @router.post("/exit")
    async def exit_demo(current=Depends(store), token: Annotated[str, Header(alias="X-Sirius-Demo-Session")] = ""):
        await call(current.exit, token)
        return {"ok": True, "cleaned": True}

    @router.get("/enterprise/context")
    async def enterprise(current=Depends(store), guest=Depends(session)):
        company = current.company_id(guest["id"])
        return {"company": {"id": company, "name": current.public(guest)["company_name"]},
                "membership": {"company_id": company, "role": "manager"}, "is_demo": True}

    @router.get("/enterprise/sites")
    async def sites(current=Depends(store), guest=Depends(session)):
        return {"items": [{"id": guest["id"], "name": current.public(guest)["company_name"], "active": True}]}

    @router.get("/finance/{company_id}/dashboard")
    async def finance(company_id: str, start_date: date, end_date: date,
                      comparison: ComparisonMode = ComparisonMode.NONE, current=Depends(store), guest=Depends(session)):
        company = scoped_company(current, guest, company_id)
        period = parse_period(start_date, end_date)
        def load():
            with Session(current.engine) as db:
                return load_dashboard(db, company, period, comparison)
        return await call(load)

    @router.get("/finance/{company_id}/entries/{kind}")
    async def entries(company_id: str, kind: FinanceEntryKind, start_date: date | None = None,
                      end_date: date | None = None, limit: Annotated[int, Query(ge=1, le=500)] = 200,
                      current=Depends(store), guest=Depends(session)):
        company = scoped_company(current, guest, company_id)
        if start_date and end_date and end_date < start_date:
            raise HTTPException(422, "La date de fin précède la date de début.")
        def load():
            with Session(current.engine) as db:
                return list_entries(db, company, kind, start_date, end_date, limit)
        return await call(load)

    async def deals_for(current, guest):
        cursor = await call(current.documents.agora_deals.find,
                            {"user_id": current.scope(guest["id"])}, {"_id": 0})
        return await cursor.to_list(10)

    @router.get("/agora/deals")
    async def deals(current=Depends(store), guest=Depends(session)):
        return {"deals": await deals_for(current, guest), "stages": AGORA_STAGES}

    @router.get("/agora/objectif")
    async def objectif(guest=Depends(session)):
        return {"montant": 1500, "gagne_mois": 0, "progression_pct": 0}

    @router.get("/agora/deals/{deal_id}/pdf")
    async def sales_pdf(deal_id: str, current=Depends(store), guest=Depends(session)):
        deal = next((item for item in await deals_for(current, guest) if item["id"] == deal_id), None)
        if not deal:
            raise HTTPException(404, "Proposition de démonstration introuvable.")
        context = agora_quote_context(deal)
        context["notice"] = NOTICE
        context["footer"] = NOTICE
        document = await call(export_document, "sales_quote.html", context)
        return download(document, "DEMO-proposition")

    @router.get("/haccp/registre/recherche")
    async def labels(request: Request, terme: str | None = None, date_debut: date | None = None,
                     date_fin: date | None = None, non_conforme_seul: bool = False, categorie: str | None = None,
                     current=Depends(store), guest=Depends(session)):
        prefix = str(request.url).split("/recherche", 1)[0]
        return await call(read_labels, current, guest, prefix, date_debut, date_fin, terme,
                          non_conforme_seul, categorie)

    def read_labels(current, guest, prefix, start=None, end=None, term=None, non_conforme=False, category=None):
        with Session(current.engine) as db:
            records = registry_records(db, current.scope(guest["id"]), prefix, start, end, term, non_conforme, category)
            return [record.model_copy(update={"chemin_donnees": f"demonstration/guided_demo.sqlite3#etiquettes_haccp/{record.id}"})
                    for record in records]

    @router.get("/haccp/registre/export-pdf")
    async def haccp_pdf(request: Request, date_debut: date | None = None, date_fin: date | None = None,
                        current=Depends(store), guest=Depends(session)):
        records = await call(read_labels, current, guest, str(request.url).split("/export-pdf", 1)[0], date_debut, date_fin)
        context = register_pdf_context(records, date_debut, date_fin)
        context["notice"], context["footer"] = NOTICE, NOTICE
        document = await call(export_document, "haccp_register.html", context)
        return download(document, "DEMO-registre-haccp")

    def download(document, name):
        return Response(document.content, media_type=document.media_type, headers={
            "Content-Disposition": f'attachment; filename="{name}.{document.extension}"',
            "Cache-Control": "no-store", "X-Sirius-Export-Engine": document.engine,
            "X-Content-Type-Options": "nosniff",
        })

    @router.get("/sentinel")
    async def memory(question: Annotated[str, Query(min_length=1, max_length=2000)] = "DEMO-LOT-001",
                     current=Depends(store), guest=Depends(session)):
        results = await call(current.memory.query, scope=current.scope(guest["id"]), question=question, limit=5)
        return {"events": results, "is_demo": True}

    @router.post("/support")
    async def support(body: DemoQuestion, guest=Depends(session)):
        ids = select_sheets(body.text, {})
        sheet = next((item for item in HELP_SHEETS if item["id"] in ids), HELP_SHEETS[0])
        reply = " ".join(sentences(sheet["steps"][0])[:2])
        action = support_action(f"aide {body.text}", reply)
        return {"answer": action["say"] if action else reply, "support": action, "is_demo": True}

    @router.api_route("/{path:path}", methods=["GET", "POST", "PUT", "PATCH", "DELETE"], include_in_schema=False)
    async def unavailable(path: str, guest=Depends(session)):
        raise HTTPException(403, "Cette fonction réelle n’est pas active dans la démo. "
                                "Utilisez le parcours guidé, puis quittez la démo pour configurer vos clés.")

    return router
