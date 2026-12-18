package fr.sirius_assistant.app;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.ClipData;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.widget.TextView;

import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

public class HaccpShareActivity extends Activity {
    private static final long MAX_BYTES = 20L * 1024 * 1024;
    private final ExecutorService worker = Executors.newSingleThreadExecutor();

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        TextView message = new TextView(this);
        message.setPadding(32, 48, 32, 48);
        message.setText("Préparation des photos pour ΣIRIUS…");
        setContentView(message);
        Intent intent = getIntent();
        worker.execute(() -> {
            try {
                copyPhotos(intent);
                runOnUiThread(this::chooseDestination);
            } catch (Exception error) {
                runOnUiThread(() -> new AlertDialog.Builder(this).setTitle("Partage impossible")
                    .setMessage(error.getMessage() == null ? "Impossible de lire les photos. Réessayez." : error.getMessage())
                    .setPositiveButton("Fermer", (dialog, which) -> finish()).setCancelable(false).show());
            }
        });
    }

    private void copyPhotos(Intent intent) throws Exception {
        if (intent == null || (!Intent.ACTION_SEND.equals(intent.getAction()) && !Intent.ACTION_SEND_MULTIPLE.equals(intent.getAction()))) {
            throw new IllegalArgumentException("Aucune photo reçue.");
        }
        LinkedHashSet<Uri> uris = new LinkedHashSet<>();
        if (Intent.ACTION_SEND.equals(intent.getAction())) {
            Uri uri = intent.getParcelableExtra(Intent.EXTRA_STREAM);
            if (uri != null) uris.add(uri);
        } else {
            ArrayList<Uri> streams = intent.getParcelableArrayListExtra(Intent.EXTRA_STREAM);
            if (streams != null) uris.addAll(streams);
        }
        ClipData clips = intent.getClipData();
        if (clips != null) for (int i = 0; i < clips.getItemCount(); i++) {
            Uri uri = clips.getItemAt(i).getUri();
            if (uri != null) uris.add(uri);
        }
        if (uris.isEmpty() || uris.size() > 20) throw new IllegalArgumentException("Partagez entre 1 et 20 photos à la fois.");
        File directory = new File(getFilesDir(), "haccp-shares");
        if (!directory.exists() && !directory.mkdirs()) throw new IllegalStateException("Stockage des photos indisponible.");
        String batchId = UUID.randomUUID().toString();
        File batch = new File(directory, batchId + ".pending");
        if (!batch.mkdir()) throw new IllegalStateException("Stockage des photos indisponible.");
        List<File> temporary = new ArrayList<>();
        try {
            for (Uri uri : uris) {
                if (!"content".equals(uri.getScheme())) throw new IllegalArgumentException("Cette source de photo n'est pas prise en charge.");
                String type = getContentResolver().getType(uri);
                String extension = "image/jpeg".equals(type) ? "jpg" : "image/png".equals(type) ? "png" : "image/webp".equals(type) ? "webp" : null;
                if (extension == null) throw new IllegalArgumentException("Utilisez des photos JPEG, PNG ou WebP.");
                File temp = new File(batch, UUID.randomUUID().toString() + "." + extension);
                temporary.add(temp);
                try (InputStream input = getContentResolver().openInputStream(uri);
                     FileOutputStream output = new FileOutputStream(temp)) {
                    if (input == null) throw new IllegalStateException("Impossible de lire une photo.");
                    byte[] buffer = new byte[65536];
                    long total = 0;
                    int count;
                    while ((count = input.read(buffer)) != -1) {
                        total += count;
                        if (total > MAX_BYTES) throw new IllegalArgumentException("Chaque photo doit faire 20 Mo au maximum.");
                        output.write(buffer, 0, count);
                    }
                    if (total == 0) throw new IllegalArgumentException("Une photo est vide.");
                    output.getFD().sync();
                }
            }
            if (!batch.renameTo(new File(directory, batchId))) throw new IllegalStateException("Enregistrement des photos impossible.");
        } catch (Exception error) {
            boolean cleaned = true;
            for (File file : temporary) if (file.exists() && !file.delete()) cleaned = false;
            if (batch.exists() && !batch.delete()) cleaned = false;
            if (!cleaned) throw new IllegalStateException("Partage interrompu. Une copie temporaire n'a pas pu être effacée du stockage privé.", error);
            throw error;
        }
    }

    private void chooseDestination() {
        new AlertDialog.Builder(this).setTitle("Photos prêtes")
            .setMessage("Où voulez-vous traiter ces photos ? Votre écran ΣIRIUS actuel sera rouvert ; enregistrez d'abord toute saisie en cours.")
            .setPositiveButton("Cuisine QR", (dialog, which) -> open("cuisine"))
            .setNegativeButton("Compte ΣIRIUS", (dialog, which) -> open("haccp"))
            .setNeutralButton("Plus tard", (dialog, which) -> finish())
            .setCancelable(false).show();
    }

    private void open(String destination) {
        Intent intent = new Intent(this, MainActivity.class);
        intent.putExtra("sirius_share_destination", destination);
        intent.addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        startActivity(intent);
        finish();
    }

    @Override protected void onDestroy() {
        worker.shutdown();
        super.onDestroy();
    }
}
