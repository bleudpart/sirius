"""Export de rapports ΣIRIUS : un gabarit HTML/CSS (Jinja2), trois moteurs par ordre de qualite.

1. WeasyPrint, importe a la demande : il depend de GTK/Pango, souvent absents sous Windows et Android.
   Il n'est jamais embarque dans l'application installee (voir sirius-backend.spec).
2. reportlab, deja embarque : PDF sobre construit depuis le meme contexte.
3. HTML imprimable (text/html) : toujours possible, l'utilisateur l'imprime en PDF depuis son navigateur.

Les gabarits de templates/pdf/ partagent un contexte commun. Ils servent a /api/heracles/pdf,
/api/agora/deals/{id}/pdf (proposition commerciale) et /api/haccp/registre/export-pdf :
    title, subtitle, generated_at, meta: [(libelle, valeur)], notice,
    sections: [{heading, columns, rows, empty}], footer
    + totals: [(libelle, valeur)] et validity pour sales_quote.html, responsible pour haccp_register.html
"""
import io
import logging
from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path
from xml.sax.saxutils import escape

from jinja2 import Environment, FileSystemLoader, select_autoescape

from runtime_paths import project_dir

logger = logging.getLogger(__name__)
TEMPLATES = ("heracles_report.html", "sales_quote.html", "haccp_register.html")
_FONT_CANDIDATES = (
    Path(r"C:\Windows\Fonts\arial.ttf"),
    Path("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"),
    Path("/system/fonts/Roboto-Regular.ttf"),
)


@dataclass(frozen=True)
class ExportedDocument:
    content: bytes
    media_type: str
    extension: str
    engine: str


def templates_dir() -> Path:
    return project_dir() / "backend" / "templates" / "pdf"


@lru_cache(maxsize=1)
def _environment() -> Environment:
    return Environment(loader=FileSystemLoader(str(templates_dir())), autoescape=select_autoescape(["html"]))


def render_html(template: str, context: dict) -> str:
    if template not in TEMPLATES:
        raise ValueError(f"Gabarit PDF inconnu : {template}")
    return _environment().get_template(template).render(**context)


def _weasyprint(html: str) -> bytes | None:
    try:
        from weasyprint import HTML
    except (ImportError, OSError) as error:
        logger.info("[PDF] WeasyPrint indisponible (%s) ; repli reportlab", type(error).__name__)
        return None
    try:
        return HTML(string=html, base_url=str(templates_dir())).write_pdf()
    except (OSError, ValueError) as error:
        logger.warning("[PDF] WeasyPrint a echoue (%s) ; repli reportlab", type(error).__name__)
        return None


@lru_cache(maxsize=1)
def _reportlab_font() -> str:
    from reportlab.pdfbase import pdfmetrics
    from reportlab.pdfbase.ttfonts import TTFont

    for path in _FONT_CANDIDATES:
        if path.is_file():
            try:
                pdfmetrics.registerFont(TTFont("SiriusReport", str(path)))
                return "SiriusReport"
            except Exception as error:  # police systeme corrompue ou illisible : on garde Helvetica
                logger.warning("[PDF] Police %s ignoree (%s)", path.name, type(error).__name__)
    return "Helvetica"


def _signatures(template: str, context: dict) -> list[str]:
    """Memes zones de signature que les gabarits HTML (sales_quote.html, haccp_register.html)."""
    if template == "sales_quote.html":
        return ["Bon pour accord — client", "Émetteur"]
    if template == "haccp_register.html":
        return [f"Responsable : {context.get('responsible') or ''}", "Visa et date de contrôle"]
    return []


def _reportlab(context: dict, signatures: list[str] | None = None) -> bytes | None:
    try:
        from reportlab.lib import colors
        from reportlab.lib.pagesizes import A4
        from reportlab.lib.styles import ParagraphStyle
        from reportlab.lib.units import mm
        from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle
    except ImportError:
        logger.warning("[PDF] reportlab absent ; repli HTML imprimable")
        return None
    font = _reportlab_font()

    def text(value) -> str:
        value = "" if value is None else str(value)
        return escape(value if font != "Helvetica" else value.replace("Σ", "S"))

    base = ParagraphStyle("body", fontName=font, fontSize=9, leading=12)
    title = ParagraphStyle("title", parent=base, fontSize=17, leading=21, textColor=colors.HexColor("#0b3a53"))
    heading = ParagraphStyle("heading", parent=base, fontSize=11.5, leading=15, spaceBefore=8, spaceAfter=4,
                             textColor=colors.HexColor("#0b3a53"))
    muted = ParagraphStyle("muted", parent=base, fontSize=8, textColor=colors.HexColor("#555555"))
    story = [Paragraph(text(context.get("title")), title)]
    if context.get("subtitle"):
        story.append(Paragraph(text(context["subtitle"]), muted))
    story.append(Spacer(1, 4 * mm))
    meta = [[Paragraph(f"<b>{text(label)}</b>", base), Paragraph(text(value), base)]
            for label, value in context.get("meta") or ()]
    if meta:
        story.append(Table(meta, colWidths=[45 * mm, None], hAlign="LEFT"))
    if context.get("notice"):
        story += [Spacer(1, 3 * mm), Paragraph(text(context["notice"]), muted)]
    for section in context.get("sections") or ():
        story.append(Paragraph(text(section.get("heading")), heading))
        rows = section.get("rows") or []
        if not rows:
            story.append(Paragraph(text(section.get("empty") or "Aucun element."), muted))
            continue
        data = [[Paragraph(f"<b>{text(column)}</b>", base) for column in section.get("columns") or ()]]
        data += [[Paragraph(text(cell), base) for cell in row] for row in rows]
        table = Table(data if data[0] else data[1:], repeatRows=1 if data[0] else 0, hAlign="LEFT")
        table.setStyle(TableStyle([
            ("GRID", (0, 0), (-1, -1), 0.4, colors.HexColor("#b9c7cf")),
            ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#e7f1f5") if data[0] else colors.white),
            ("VALIGN", (0, 0), (-1, -1), "TOP"),
        ]))
        story.append(table)
    totals = [[Paragraph(f"<b>{text(label)}</b>", base), Paragraph(text(value), base)]
              for label, value in context.get("totals") or ()]
    if totals:
        story += [Spacer(1, 4 * mm), Table(totals, colWidths=[45 * mm, 40 * mm], hAlign="RIGHT")]
    if context.get("validity"):
        story += [Spacer(1, 2 * mm), Paragraph(text(context["validity"]), muted)]
    if signatures:
        boxes = Table([[Paragraph(text(label), base) for label in signatures]], rowHeights=[22 * mm])
        boxes.setStyle(TableStyle([("BOX", (0, 0), (-1, -1), 0.4, colors.HexColor("#b9c7cf")),
                                   ("INNERGRID", (0, 0), (-1, -1), 0.4, colors.HexColor("#b9c7cf")),
                                   ("VALIGN", (0, 0), (-1, -1), "TOP")]))
        story += [Spacer(1, 6 * mm), boxes]
    if context.get("footer"):
        story += [Spacer(1, 6 * mm), Paragraph(text(context["footer"]), muted)]
    buffer = io.BytesIO()
    try:
        SimpleDocTemplate(buffer, pagesize=A4, title=str(context.get("title") or "Rapport"),
                          leftMargin=16 * mm, rightMargin=16 * mm, topMargin=16 * mm,
                          bottomMargin=16 * mm).build(story)
    except Exception as error:  # mise en page impossible : le HTML imprimable reste disponible
        logger.warning("[PDF] reportlab a echoue (%s) ; repli HTML imprimable", type(error).__name__)
        return None
    return buffer.getvalue()


def export_document(template: str, context: dict) -> ExportedDocument:
    html = render_html(template, context)
    if pdf := _weasyprint(html):
        return ExportedDocument(pdf, "application/pdf", "pdf", "weasyprint")
    if pdf := _reportlab(context, _signatures(template, context)):
        return ExportedDocument(pdf, "application/pdf", "pdf", "reportlab")
    return ExportedDocument(html.encode("utf-8"), "text/html; charset=utf-8", "html", "html")
