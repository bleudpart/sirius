package fr.sirius_assistant.app;

import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Typeface;
import android.text.Layout;
import android.text.StaticLayout;
import android.text.TextPaint;

final class HaccpLabelRenderer {
    private HaccpLabelRenderer() {}

    static Bitmap render(String header, String product, String body, String footer, boolean preparation) {
        // Les minima sont les anciennes tailles : aucun texte n'est tronque.
        for (int reduction = 0; reduction <= 10; reduction++) {
            StaticLayout headerLayout = layout(header, Math.max(30, 36 - reduction), true);
            StaticLayout productLayout = layout(product, Math.max(40, 50 - reduction), true);
            StaticLayout bodyLayout = layout(body,
                Math.max(preparation ? 30 : 34, (preparation ? 38 : 42) - reduction), false);
            StaticLayout footerLayout = layout(footer, Math.max(28, 34 - reduction), false);
            int bottom = 18 + headerLayout.getHeight() + 6 + productLayout.getHeight()
                + 8 + bodyLayout.getHeight() + 8 + footerLayout.getHeight();
            if (bottom > 573) continue;

            Bitmap bitmap = Bitmap.createBitmap(696, 591, Bitmap.Config.ARGB_8888);
            bitmap.setDensity(300);
            try {
                Canvas canvas = new Canvas(bitmap);
                canvas.drawColor(Color.WHITE);
                int y = draw(canvas, headerLayout, 18);
                y = draw(canvas, productLayout, y + 6);
                y = draw(canvas, bodyLayout, y + 8);
                draw(canvas, footerLayout, y + 8);
                return bitmap;
            } catch (RuntimeException error) {
                bitmap.recycle();
                throw error;
            }
        }
        throw new IllegalArgumentException("Etiquette trop longue pour 62 x 50 mm : aucune impression, aucune troncature.");
    }

    private static StaticLayout layout(String text, int size, boolean bold) {
        TextPaint paint = new TextPaint(TextPaint.ANTI_ALIAS_FLAG);
        paint.setColor(Color.BLACK);
        paint.setTextSize(size);
        paint.setTypeface(bold ? Typeface.create(Typeface.SANS_SERIF, Typeface.BOLD) : Typeface.SANS_SERIF);
        return StaticLayout.Builder.obtain(text, 0, text.length(), paint, 660)
            .setAlignment(Layout.Alignment.ALIGN_NORMAL).setIncludePad(false).build();
    }

    private static int draw(Canvas canvas, StaticLayout layout, int top) {
        canvas.save();
        canvas.translate(18, top);
        layout.draw(canvas);
        canvas.restore();
        return top + layout.getHeight();
    }
}
