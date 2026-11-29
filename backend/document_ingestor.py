"""Extraction locale de documents vers du texte et des tableaux normalises."""
from __future__ import annotations

import csv
import io
import json
import logging
import re
import threading
import unicodedata
import zipfile
from dataclasses import asdict, dataclass, field
from datetime import date, datetime, time
from decimal import Decimal
from pathlib import PurePath
from typing import Any

logger = logging.getLogger(__name__)

MAX_FILE_BYTES = 20 * 1024 * 1024
MAX_TEXT_CHARS = 200_000
MAX_TABLE_ROWS = 2_000
MAX_TABLE_COLUMNS = 100
MAX_TABLES = 20
MAX_TABLE_CHARS = 50_000
MAX_CELL_CHARS = 1_000
MAX_ARCHIVE_BYTES = 100 * 1024 * 1024
MAX_ARCHIVE_FILES = 4_096
MAX_PDF_PAGES = 15
MAX_VISION_PAGES = 5

_DOCX_MIME = "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
_XLSX_MIME = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
_SUPPORTED_IMAGES = {
    ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png",
    ".webp": "image/webp", ".gif": "image/gif",
}
_DATE_PATTERN = re.compile(r"\b(?:\d{4}-\d{2}-\d{2}|\d{2}[/.]\d{2}[/.]\d{4})\b")
_REFERENCE_PATTERN = re.compile(
    r"(?i)\b(?:facture|devis|commande|bon\s+de\s+livraison|référence|reference|réf\.?|ref\.?)"
    r"\s*(?:n[o°]\s*)?[:#-]?\s*([A-Z0-9][A-Z0-9._/-]{2,})"
)

_docling_converter: Any = None
_docling_lock = threading.Lock()


class DocumentIngestionError(ValueError):
    """Le document ne peut pas etre extrait de maniere fiable."""


@dataclass(frozen=True)
class DocumentTable:
    name: str
    headers: list[str]
    rows: list[list[str]]
    source: str
    page: int | None = None


@dataclass(frozen=True)
class IngestedDocument:
    filename: str
    format: str
    extractor: str
    structured_markdown: str
    tables: list[DocumentTable] = field(default_factory=list)
    metadata: dict[str, Any] = field(default_factory=dict)
    warnings: list[str] = field(default_factory=list)
    vision_pages: tuple[tuple[str, bytes], ...] = ()

    def as_dict(self) -> dict[str, Any]:
        return {
            "filename": self.filename,
            "format": self.format,
            "extractor": self.extractor,
            "structured_markdown": self.structured_markdown,
            "tables": [asdict(table) for table in self.tables],
            "metadata": self.metadata,
            "warnings": self.warnings,
        }


def _safe_filename(filename: str) -> str:
    name = str(filename or "").replace("\\", "/").rsplit("/", 1)[-1].strip()
    if not name or name in {".", ".."}:
        raise DocumentIngestionError("Nom de document invalide.")
    return name[:180]


def _text(value: Any) -> str:
    if value is None:
        return ""
    if isinstance(value, (datetime, date, time)):
        return value.isoformat()
    if isinstance(value, Decimal):
        return format(value, "f")
    if isinstance(value, bytes):
        return value.decode("utf-8", errors="replace")
    return str(value).replace("\x00", "").strip()


def _normalise_rows(rows: list[list[Any]]) -> tuple[list[str], list[list[str]], bool]:
    cleaned = [[_text(value)[:MAX_CELL_CHARS] for value in row[:MAX_TABLE_COLUMNS]]
               for row in rows[:MAX_TABLE_ROWS + 1]]
    cleaned = [row for row in cleaned if any(cell for cell in row)]
    if not cleaned:
        return [], [], False
    width = max(map(len, cleaned))
    padded = [row + [""] * (width - len(row)) for row in cleaned]
    output = [padded[0]]
    used = sum(len(cell) for cell in padded[0])
    truncated = False
    for row in padded[1:]:
        row_size = sum(len(cell) for cell in row)
        if used + row_size > MAX_TABLE_CHARS:
            truncated = True
            break
        output.append(row)
        used += row_size
    if len(rows) > MAX_TABLE_ROWS + 1:
        truncated = True
    return output[0], output[1:], truncated


def _markdown_table(name: str, headers: list[str], rows: list[list[str]]) -> str:
    if not headers:
        return ""

    def row_text(values: list[str]) -> str:
        return "| " + " | ".join(value.replace("|", r"\|").replace("\n", " ") for value in values) + " |"

    return "\n".join([f"### {name}", row_text(headers),
                      row_text(["---"] * len(headers)),
                      *(row_text(row) for row in rows)])


def _tables_from_markdown(markdown: str, source: str) -> list[DocumentTable]:
    tables: list[DocumentTable] = []
    lines = markdown.splitlines()
    block: list[str] = []

    def flush() -> None:
        if len(block) < 2:
            block.clear()
            return
        rows: list[list[str]] = []
        for line in block:
            cells = line.strip().strip("|").replace(r"\|", "\0").split("|")
            rows.append([cell.replace("\0", "|").strip() for cell in cells])
        if len(rows) > 1 and all(re.fullmatch(r":?-{3,}:?", cell.replace(" ", "")) for cell in rows[1]):
            rows.pop(1)
        headers, body, _ = _normalise_rows(rows)
        if headers and len(tables) < MAX_TABLES:
            tables.append(DocumentTable(f"Tableau {len(tables) + 1}", headers, body, source))
        block.clear()

    for line in lines:
        if line.strip().startswith("|") and line.strip().endswith("|"):
            block.append(line)
        else:
            flush()
    flush()
    return tables


def _metadata(filename: str, text: str, *, tables: list[DocumentTable] | None = None,
              **extra: Any) -> dict[str, Any]:
    dates = list(dict.fromkeys(_DATE_PATTERN.findall(text)))
    references = list(dict.fromkeys(match.strip(".,;:") for match in _REFERENCE_PATTERN.findall(text)))
    for table in tables or []:
        for column, header in enumerate(table.headers):
            normalized = unicodedata.normalize("NFKD", header).encode("ascii", "ignore").decode().lower()
            if not re.search(r"\b(ref|reference|numero|number|invoice|facture|devis)\b", normalized):
                continue
            references.extend(row[column] for row in table.rows if column < len(row) and row[column])
    references = list(dict.fromkeys(references))
    return {"filename": filename, "dates": dates[:50], "references": references[:50], **extra}


def _validate_archive(content: bytes) -> None:
    try:
        with zipfile.ZipFile(io.BytesIO(content)) as archive:
            entries = archive.infolist()
            if len(entries) > MAX_ARCHIVE_FILES or sum(item.file_size for item in entries) > MAX_ARCHIVE_BYTES:
                raise DocumentIngestionError("Archive bureautique trop volumineuse apres decompression.")
    except zipfile.BadZipFile as error:
        raise DocumentIngestionError("Archive bureautique invalide.") from error


def _docling_extract(filename: str, content: bytes) -> tuple[str, list[DocumentTable], dict[str, Any]] | None:
    global _docling_converter
    try:
        from docling.datamodel.base_models import DocumentStream
        from docling.document_converter import DocumentConverter
    except ImportError:
        return None

    with _docling_lock:
        if _docling_converter is None:
            _docling_converter = DocumentConverter()
        result = _docling_converter.convert(DocumentStream(name=filename, stream=io.BytesIO(content)))
    document = result.document
    markdown = str(document.export_to_markdown() or "").strip()
    if not markdown:
        return None
    pages = getattr(document, "pages", None)
    page_count = len(pages) if pages is not None else None
    tables = _tables_from_markdown(markdown, "docling")
    return markdown[:MAX_TEXT_CHARS], tables, {
        "page_count": page_count,
    }


def _native_pdf(filename: str, content: bytes) -> IngestedDocument:
    from pypdf import PdfReader

    from pypdf.errors import PdfReadError

    try:
        reader = PdfReader(io.BytesIO(content), strict=False)
    except (OSError, ValueError, PdfReadError) as error:
        raise DocumentIngestionError("PDF invalide ou illisible.") from error
    if reader.is_encrypted:
        raise DocumentIngestionError("Le PDF est chiffre et ne peut pas etre extrait.")
    page_count = len(reader.pages)
    page_limit = min(page_count, MAX_PDF_PAGES)
    pages = [(reader.pages[index].extract_text() or "").strip() for index in range(page_limit)]
    text = "\n\n".join(f"## Page {index + 1}\n{page}" for index, page in enumerate(pages) if page)
    warnings = []
    if page_count > page_limit:
        warnings.append(f"Extraction limitee aux {page_limit} premieres pages sur {page_count}.")
    text = text[:MAX_TEXT_CHARS]
    if text.strip():
        return IngestedDocument(
            filename, "pdf", "pypdf", text, metadata=_metadata(filename, text, page_count=page_count),
            warnings=warnings,
        )

    vision_pages = _render_pdf_pages(content, page_limit)
    warnings.append("PDF scanne : lecture OCR par Vision BYOK requise.")
    if page_limit > MAX_VISION_PAGES:
        warnings.append(f"OCR limitee aux {MAX_VISION_PAGES} premieres pages.")
    return IngestedDocument(
        filename, "pdf", "vision-byok", "", metadata=_metadata(filename, "", page_count=page_count),
        warnings=warnings, vision_pages=vision_pages,
    )


def _render_pdf_pages(content: bytes, page_limit: int) -> tuple[tuple[str, bytes], ...]:
    try:
        import pypdfium2 as pdfium
    except ImportError as error:
        raise DocumentIngestionError(
            "PDF scanne : installez pypdfium2 ou Docling, ou deposez les pages en images."
        ) from error

    try:
        pdf = pdfium.PdfDocument(content)
    except pdfium.PdfiumError as error:
        raise DocumentIngestionError("Le PDF scanne ne peut pas etre rendu.") from error
    limit = min(page_limit, MAX_VISION_PAGES)
    rendered: list[tuple[str, bytes]] = []
    try:
        for index in range(limit):
            page = pdf[index]
            bitmap = None
            try:
                bitmap = page.render(scale=1.5)
                image = bitmap.to_pil().convert("RGB")
                output = io.BytesIO()
                image.save(output, format="PNG")
                rendered.append(("image/png", output.getvalue()))
            finally:
                if bitmap is not None:
                    bitmap.close()
                page.close()
    finally:
        pdf.close()
    if page_limit > limit:
        logger.info("OCR PDF limite a %s pages pour %s", limit, page_limit)
    return tuple(rendered)


def _native_docx(filename: str, content: bytes) -> IngestedDocument:
    from docx import Document
    from docx.opc.exceptions import PackageNotFoundError
    from docx.table import Table
    from docx.text.paragraph import Paragraph

    _validate_archive(content)
    try:
        document = Document(io.BytesIO(content))
    except (OSError, ValueError, KeyError, PackageNotFoundError) as error:
        raise DocumentIngestionError("Document Word invalide ou illisible.") from error
    blocks: list[str] = []
    tables: list[DocumentTable] = []
    warnings: list[str] = []
    for item in document.iter_inner_content():
        if isinstance(item, Paragraph):
            if item.text.strip():
                blocks.append(item.text.strip())
        elif isinstance(item, Table):
            headers, rows, truncated = _normalise_rows([[cell.text for cell in row.cells] for row in item.rows])
            if headers:
                table = DocumentTable(f"Tableau {len(tables) + 1}", headers, rows, "python-docx")
                tables.append(table)
                blocks.append(_markdown_table(table.name, headers, rows))
                if truncated:
                    warnings.append(f"Tableau « {table.name} » tronque pour limiter sa taille.")
                if len(tables) >= MAX_TABLES:
                    warnings.append(f"Document limite a {MAX_TABLES} tableaux.")
                    break
    text = "\n\n".join(blocks)[:MAX_TEXT_CHARS]
    if not text:
        raise DocumentIngestionError("Aucun texte ou tableau lisible dans le document Word.")
    return IngestedDocument(filename, "docx", "python-docx", text, tables,
                            _metadata(filename, text, tables=tables, page_count=None), warnings)


def _native_xlsx(filename: str, content: bytes) -> IngestedDocument:
    from openpyxl import load_workbook

    _validate_archive(content)
    try:
        workbook = load_workbook(io.BytesIO(content), read_only=True, data_only=False)
    except (OSError, ValueError, KeyError, zipfile.BadZipFile) as error:
        raise DocumentIngestionError("Classeur Excel invalide ou illisible.") from error
    tables: list[DocumentTable] = []
    blocks: list[str] = []
    warnings: list[str] = []
    try:
        sheet_count = len(workbook.worksheets)
        for sheet in workbook.worksheets[:MAX_TABLES]:
            max_columns = min(sheet.max_column or 1, MAX_TABLE_COLUMNS)
            rows = list(sheet.iter_rows(max_row=MAX_TABLE_ROWS + 1, max_col=max_columns, values_only=True))
            headers, values, truncated = _normalise_rows([list(row) for row in rows])
            if not headers:
                continue
            table = DocumentTable(sheet.title[:120], headers, values, "openpyxl")
            tables.append(table)
            blocks.append(_markdown_table(table.name, headers, values))
            if truncated:
                warnings.append(f"Feuille « {sheet.title} » tronquee pour limiter sa taille.")
            if sheet.max_row and sheet.max_row > MAX_TABLE_ROWS + 1:
                warnings.append(f"Feuille « {sheet.title} » limitee a {MAX_TABLE_ROWS} lignes.")
            if sheet.max_column and sheet.max_column > MAX_TABLE_COLUMNS:
                warnings.append(f"Feuille « {sheet.title} » limitee a {MAX_TABLE_COLUMNS} colonnes.")
        if sheet_count > MAX_TABLES:
            warnings.append(f"Classeur limite aux {MAX_TABLES} premieres feuilles.")
    finally:
        workbook.close()
    text = "\n\n".join(blocks)[:MAX_TEXT_CHARS]
    if not text:
        raise DocumentIngestionError("Aucune cellule lisible dans le classeur Excel.")
    return IngestedDocument(filename, "xlsx", "openpyxl", text, tables,
                            _metadata(filename, text, tables=tables, sheet_count=sheet_count), warnings)


def _native_csv(filename: str, content: bytes) -> IngestedDocument:
    try:
        text = content.decode("utf-8-sig")
    except UnicodeDecodeError:
        text = content.decode("cp1252")
    sample = text[:8192]
    try:
        delimiter = csv.Sniffer().sniff(sample, delimiters=",;\t|").delimiter
    except csv.Error:
        delimiter = ";"
    try:
        rows = list(csv.reader(io.StringIO(text, newline=""), delimiter=delimiter, strict=True))
    except csv.Error as error:
        raise DocumentIngestionError("Structure CSV invalide.") from error
    if len(rows) > MAX_TABLE_ROWS + 1:
        rows = rows[:MAX_TABLE_ROWS + 1]
        warnings = [f"CSV limite a {MAX_TABLE_ROWS} lignes."]
    else:
        warnings = []
    headers, values, truncated = _normalise_rows(rows)
    if not headers:
        raise DocumentIngestionError("Aucune ligne lisible dans le CSV.")
    table = DocumentTable("CSV", headers, values, "csv")
    markdown = _markdown_table(table.name, headers, values)[:MAX_TEXT_CHARS]
    if truncated:
        warnings.append("CSV tronque pour limiter la taille de l'extraction.")
    return IngestedDocument(filename, "csv", "csv", markdown, [table],
                            _metadata(filename, text[:MAX_TEXT_CHARS], tables=[table], delimiter=delimiter), warnings)


def _native_json(filename: str, content: bytes) -> IngestedDocument:
    try:
        data = json.loads(content.decode("utf-8-sig"))
    except (UnicodeDecodeError, json.JSONDecodeError) as error:
        raise DocumentIngestionError("Document JSON invalide.") from error
    text = json.dumps(data, ensure_ascii=False, indent=2, default=_text)[:MAX_TEXT_CHARS]
    return IngestedDocument(filename, "json", "json", text, metadata=_metadata(filename, text))


def _native_text(filename: str, content: bytes, extension: str) -> IngestedDocument:
    try:
        text = content.decode("utf-8-sig")
    except UnicodeDecodeError:
        text = content.decode("cp1252")
    text = text.replace("\x00", "").strip()
    if not text:
        raise DocumentIngestionError("Le document texte est vide.")
    warnings = ["Texte limite a 200 000 caracteres."] if len(text) > MAX_TEXT_CHARS else []
    text = text[:MAX_TEXT_CHARS]
    return IngestedDocument(filename, "text" if extension not in {".md"} else "markdown", "text",
                            text, metadata=_metadata(filename, text), warnings=warnings)


def ingest_document(filename: str, content_type: str, content: bytes) -> IngestedDocument:
    """Extrait localement les formats bureautiques courants sans appeler de fournisseur IA."""
    filename = _safe_filename(filename)
    if not isinstance(content, bytes) or not content:
        raise DocumentIngestionError("Le document est vide ou invalide.")
    if len(content) > MAX_FILE_BYTES:
        raise DocumentIngestionError("Le document depasse la limite de 20 Mo.")

    extension = PurePath(filename).suffix.lower()
    mime = (content_type or "").split(";", 1)[0].strip().lower()
    if extension in _SUPPORTED_IMAGES or mime.startswith("image/"):
        try:
            docling = _docling_extract(filename, content)
        except (ImportError, OSError, ValueError) as error:
            logger.warning("Docling indisponible pour %s (%s) ; recours a Vision BYOK.",
                           extension or mime, type(error).__name__)
            docling = None
        if docling:
            markdown, tables, metadata = docling
            return IngestedDocument(filename, "image", "docling", markdown, tables,
                                    _metadata(filename, markdown, tables=tables, **metadata))
        image_mime = _SUPPORTED_IMAGES.get(extension) or mime or "image/png"
        return IngestedDocument(filename, "image", "vision-byok", "",
                                metadata=_metadata(filename, ""),
                                warnings=["Lecture Vision BYOK requise."],
                                vision_pages=((image_mime, content),))

    if extension == ".pdf" or mime == "application/pdf":
        try:
            docling = _docling_extract(filename, content)
        except (ImportError, OSError, ValueError) as error:
            logger.warning("Docling indisponible pour PDF (%s) ; recours au parseur natif.",
                           type(error).__name__)
            docling = None
        if docling:
            markdown, tables, metadata = docling
            return IngestedDocument(filename, "pdf", "docling", markdown, tables,
                                    _metadata(filename, markdown, tables=tables, **metadata))
        return _native_pdf(filename, content)

    if extension == ".docx" or mime == _DOCX_MIME:
        try:
            docling = _docling_extract(filename, content)
        except (ImportError, OSError, ValueError) as error:
            logger.warning("Docling indisponible pour DOCX (%s) ; recours a python-docx.",
                           type(error).__name__)
            docling = None
        if docling:
            markdown, tables, metadata = docling
            return IngestedDocument(filename, "docx", "docling", markdown, tables,
                                    _metadata(filename, markdown, tables=tables, **metadata))
        return _native_docx(filename, content)

    if extension == ".xlsx" or mime == _XLSX_MIME:
        return _native_xlsx(filename, content)
    if extension == ".csv" or mime == "text/csv":
        return _native_csv(filename, content)
    if extension == ".json" or mime == "application/json":
        return _native_json(filename, content)
    if extension in {".txt", ".md", ".log"} or mime.startswith("text/"):
        return _native_text(filename, content, extension)
    raise DocumentIngestionError(
        "Format non pris en charge. Utilisez PDF, DOCX, XLSX, CSV, JSON, TXT, Markdown ou une image."
    )
