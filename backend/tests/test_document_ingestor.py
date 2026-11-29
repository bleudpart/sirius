import io

import pytest
from docx import Document
from openpyxl import Workbook
from pypdf import PdfWriter

from document_ingestor import DocumentIngestionError, ingest_document


def test_csv_is_normalized_to_a_table_with_dates_and_references():
    result = ingest_document(
        "facture.csv",
        "text/csv",
        "Référence;Date;Fournisseur\nFA-2026-04;2026-04-03;Metro\n".encode("utf-8"),
    )

    assert result.extractor == "csv"
    assert result.tables[0].headers == ["Référence", "Date", "Fournisseur"]
    assert result.tables[0].rows == [["FA-2026-04", "2026-04-03", "Metro"]]
    assert result.metadata["dates"] == ["2026-04-03"]
    assert result.metadata["references"] == ["FA-2026-04"]


def test_xlsx_keeps_sheet_names_headers_and_cell_values():
    workbook = Workbook()
    sheet = workbook.active
    sheet.title = "Devis"
    sheet.append(["Référence", "Quantité"])
    sheet.append(["DEV-2026-04", 3])
    output = io.BytesIO()
    workbook.save(output)

    result = ingest_document(
        "devis.xlsx",
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        output.getvalue(),
    )

    assert result.extractor == "openpyxl"
    assert result.tables[0].name == "Devis"
    assert result.tables[0].headers == ["Référence", "Quantité"]
    assert result.tables[0].rows == [["DEV-2026-04", "3"]]


def test_docx_preserves_paragraph_order_and_tables():
    document = Document()
    document.add_paragraph("Bon de livraison BL-2026-12")
    table = document.add_table(rows=2, cols=2)
    table.cell(0, 0).text = "Produit"
    table.cell(0, 1).text = "Lot"
    table.cell(1, 0).text = "Saumon"
    table.cell(1, 1).text = "LOT-42"
    output = io.BytesIO()
    document.save(output)

    result = ingest_document(
        "livraison.docx",
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        output.getvalue(),
    )

    assert result.extractor == "python-docx"
    assert "Bon de livraison BL-2026-12" in result.structured_markdown
    assert result.tables[0].rows == [["Saumon", "LOT-42"]]


def test_unsupported_and_malformed_documents_fail_explicitly():
    with pytest.raises(DocumentIngestionError, match="Format non pris en charge"):
        ingest_document("presentation.pptx", "application/vnd.openxmlformats-officedocument.presentationml.presentation",
                        b"not a presentation")

    with pytest.raises(DocumentIngestionError, match="Structure CSV invalide"):
        ingest_document("bad.csv", "text/csv", b'a;b\n"unterminated')


def test_image_is_returned_for_byok_vision_without_docling(monkeypatch):
    monkeypatch.setattr("document_ingestor._docling_extract", lambda *_: None)

    result = ingest_document("photo.png", "image/png", b"\x89PNG\r\n\x1a\nimage")

    assert result.extractor == "vision-byok"
    assert result.vision_pages == (("image/png", b"\x89PNG\r\n\x1a\nimage"),)


def test_scanned_pdf_renders_a_bounded_page_for_byok_vision(monkeypatch):
    monkeypatch.setattr("document_ingestor._docling_extract", lambda *_: None)
    output = io.BytesIO()
    writer = PdfWriter()
    writer.add_blank_page(width=100, height=100)
    writer.write(output)

    result = ingest_document("scan.pdf", "application/pdf", output.getvalue())

    assert result.extractor == "vision-byok"
    assert result.metadata["page_count"] == 1
    assert result.vision_pages[0][0] == "image/png"
    assert result.vision_pages[0][1].startswith(b"\x89PNG\r\n\x1a\n")
