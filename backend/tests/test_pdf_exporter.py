import pytest

import pdf_exporter

CONTEXT = {
    "title": "Rapport ΣIRIUS", "subtitle": "Essai", "generated_at": "20/11/2026 10:00 UTC",
    "meta": [("Cible", "<script>alert(1)</script>")], "notice": "Données publiques.",
    "sections": [
        {"heading": "Lignes", "columns": ["Produit", "Prix"], "rows": [["Jambon & <b>cuit</b>", "12,50 €"]]},
        {"heading": "Vide", "columns": ["A"], "rows": [], "empty": "Rien à signaler."},
    ],
    "footer": "Pied", "totals": [("Total TTC", "12,50 €")], "responsible": "Chef",
}


@pytest.mark.parametrize("template", pdf_exporter.TEMPLATES)
def test_every_template_renders_escaped_shared_context(template):
    html = pdf_exporter.render_html(template, CONTEXT)
    assert "&lt;script&gt;alert(1)&lt;/script&gt;" in html and "<script>" not in html
    assert "Rien à signaler." in html and "Rapport ΣIRIUS" in html


def test_unknown_template_is_refused():
    with pytest.raises(ValueError):
        pdf_exporter.render_html("../../secret.html", CONTEXT)


def test_missing_weasyprint_falls_back_to_a_real_reportlab_pdf(monkeypatch):
    monkeypatch.setattr(pdf_exporter, "_weasyprint", lambda html: None)
    document = pdf_exporter.export_document("haccp_register.html", CONTEXT)
    assert (document.engine, document.media_type, document.extension) == ("reportlab", "application/pdf", "pdf")
    assert document.content.startswith(b"%PDF")


def test_weasyprint_import_failure_is_not_an_error(monkeypatch):
    import builtins

    real_import = builtins.__import__

    def refuse(name, *args, **kwargs):
        if name == "weasyprint":
            raise OSError("cannot load library 'gobject-2.0-0'")
        return real_import(name, *args, **kwargs)

    monkeypatch.setattr(builtins, "__import__", refuse)
    assert pdf_exporter._weasyprint("<p>x</p>") is None
