package fr.sirius_assistant.app;

import android.util.Base64;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.File;
import java.io.IOException;
import java.io.RandomAccessFile;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

@CapacitorPlugin(name = "SiriusHaccpShare")
public class SiriusHaccpSharePlugin extends Plugin {
    private final ExecutorService worker = Executors.newSingleThreadExecutor();
    private static final String ID = "[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}";

    private File directory() { return new File(getContext().getFilesDir(), "haccp-shares"); }

    private File find(String id) throws IOException {
        if (id == null || !id.matches(ID)) throw new IOException("Identifiant de photo invalide.");
        File dir = directory();
        File[] batches = dir.listFiles();
        if (batches == null && dir.exists()) throw new IOException("Lecture des photos impossible.");
        if (batches != null) for (File batch : batches) {
            if (!batch.isDirectory() || !batch.getName().matches(ID)) continue;
            for (String extension : new String[] { "jpg", "png", "webp" }) {
                File file = new File(batch, id + "." + extension);
                if (file.isFile()) return file;
            }
        }
        throw new IOException("Photo partagée introuvable.");
    }

    @PluginMethod public void list(PluginCall call) {
        worker.execute(() -> {
            JSArray photos = new JSArray();
            File dir = directory();
            File[] batches = dir.listFiles();
            if (batches == null && dir.exists()) { call.reject("Lecture des photos impossible."); return; }
            if (batches != null) for (File batch : batches) {
                if (!batch.isDirectory() || !batch.getName().matches(ID)) continue;
                File[] files = batch.listFiles();
                if (files == null) { call.reject("Lecture des photos impossible."); return; }
                for (File file : files) {
                    String name = file.getName();
                    if (!file.isFile() || !name.matches(ID + "\\.(jpg|png|webp)")) continue;
                    int dot = name.lastIndexOf('.');
                    String ext = name.substring(dot + 1);
                    JSObject photo = new JSObject();
                    photo.put("id", name.substring(0, dot));
                    photo.put("extension", ext);
                    photo.put("type", "jpg".equals(ext) ? "image/jpeg" : "image/" + ext);
                    photo.put("created", file.lastModified());
                    photo.put("size", file.length());
                    photos.put(photo);
                }
            }
            JSObject result = new JSObject();
            result.put("photos", photos);
            call.resolve(result);
        });
    }

    @PluginMethod public void read(PluginCall call) {
        worker.execute(() -> {
            try {
                File file = find(call.getString("id"));
                if (file.length() <= 0 || file.length() > 20L * 1024 * 1024) throw new IOException("Taille de photo invalide.");
                Integer offset = call.getInt("offset");
                Integer length = call.getInt("length");
                if (offset == null || length == null || offset < 0 || length <= 0
                        || length > 512 * 1024 || (long) offset + length > file.length()) {
                    throw new IOException("Lecture de photo invalide.");
                }
                byte[] bytes = new byte[length];
                try (RandomAccessFile input = new RandomAccessFile(file, "r")) {
                    input.seek(offset);
                    input.readFully(bytes);
                }
                JSObject result = new JSObject();
                result.put("data", Base64.encodeToString(bytes, Base64.NO_WRAP));
                call.resolve(result);
            } catch (IOException error) { call.reject(error.getMessage(), error); }
        });
    }

    @PluginMethod public void remove(PluginCall call) {
        worker.execute(() -> {
            try {
                File file = find(call.getString("id"));
                if (!file.delete()) throw new IOException("Suppression de la copie temporaire impossible.");
                File batch = file.getParentFile();
                String[] remaining = batch.list();
                if (remaining != null && remaining.length == 0) batch.delete();
                call.resolve();
            } catch (IOException error) { call.reject(error.getMessage(), error); }
        });
    }

    @Override protected void handleOnDestroy() { worker.shutdown(); }
}
