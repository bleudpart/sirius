package fr.sirius_assistant.app;

import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertThrows;
import static org.junit.Assert.assertTrue;

import android.graphics.Bitmap;

import org.junit.Test;

public class HaccpLabelRendererTest {
    private static final String HEADER = "ΣIRIUS · PREPARATION #123";
    private static final String FOOTER = "Europe/Paris · Respecter la duree et les conditions PMS declarees au registre.";

    @Test public void fitsARealisticPreparationWithoutOmittingItsFields() {
        String body = HaccpPrinterRules.labelBody(true, "PREP-20261207-001", "07/12/2026 18:20:00 +0100",
            "10/12/2026 18:20:00 +0100", "Cuisine",
            "Entre 0 et +3 °C, en bac fermé, à l'abri des contaminations.");
        Bitmap bitmap = HaccpLabelRenderer.render(HEADER, "Sauté de veau aux champignons - 19 portions", body, FOOTER, true);
        Bitmap changed = null;
        try {
            changed = HaccpLabelRenderer.render(HEADER, "Sauté de veau aux champignons - 19 portions",
                body.replace("contaminations.", "contaminations!"), FOOTER, true);
            assertFalse(bitmap.sameAs(changed));
        } finally {
            bitmap.recycle();
            if (changed != null) changed.recycle();
        }
    }

    @Test public void rejectsContentThatCannotFitRatherThanTruncatingIt() {
        StringBuilder oversized = new StringBuilder();
        for (int i = 0; i < 80; i++) oversized.append("conditions ");
        IllegalArgumentException error = assertThrows(IllegalArgumentException.class,
            () -> HaccpLabelRenderer.render(HEADER, "Produit", oversized.toString(), FOOTER, true));
        assertTrue(error.getMessage().contains("aucune troncature"));
    }
}
