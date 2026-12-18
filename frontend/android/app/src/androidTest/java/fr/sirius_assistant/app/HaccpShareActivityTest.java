package fr.sirius_assistant.app;

import static org.junit.Assert.assertArrayEquals;
import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertNotNull;
import static org.junit.Assert.assertTrue;

import android.app.Instrumentation;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;

import androidx.core.content.FileProvider;
import androidx.test.core.app.ApplicationProvider;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import androidx.test.platform.app.InstrumentationRegistry;

import org.junit.Test;
import org.junit.runner.RunWith;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Comparator;

@RunWith(AndroidJUnit4.class)
public class HaccpShareActivityTest {
    @Test public void acceptsSingleAndMultipleImagesIntoPrivateStorage() throws Exception {
        verifyShare(1);
        verifyShare(2);
    }

    private void verifyShare(int count) throws Exception {
        Context context = ApplicationProvider.getApplicationContext();
        Instrumentation instrumentation = InstrumentationRegistry.getInstrumentation();
        File root = new File(context.getFilesDir(), "haccp-shares");
        assertTrue(!root.exists() || root.list().length == 0);
        ArrayList<Uri> uris = new ArrayList<>();
        ArrayList<File> originals = new ArrayList<>();
        byte[] content = new byte[] { 1, 2, 3, 4, 5 };
        for (int i = 0; i < count; i++) {
            File source = new File(context.getCacheDir(), "haccp-share-test-" + i + ".png");
            try (FileOutputStream stream = new FileOutputStream(source)) { stream.write(content); }
            originals.add(source);
            uris.add(FileProvider.getUriForFile(context, context.getPackageName() + ".fileprovider", source));
        }
        Intent share = new Intent(count == 1 ? Intent.ACTION_SEND : Intent.ACTION_SEND_MULTIPLE);
        share.setType("image/png");
        share.setPackage(context.getPackageName());
        assertTrue(context.getPackageManager().queryIntentActivities(share, 0).stream()
            .anyMatch(result -> HaccpShareActivity.class.getName().equals(result.activityInfo.name)));
        Intent intent = new Intent(context, HaccpShareActivity.class);
        intent.setAction(count == 1 ? Intent.ACTION_SEND : Intent.ACTION_SEND_MULTIPLE);
        intent.setType("image/png");
        if (count == 1) intent.putExtra(Intent.EXTRA_STREAM, uris.get(0));
        else intent.putParcelableArrayListExtra(Intent.EXTRA_STREAM, uris);
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_GRANT_READ_URI_PERMISSION);
        HaccpShareActivity activity = (HaccpShareActivity) instrumentation.startActivitySync(intent);
        File[] batches = null;
        try {
            long deadline = System.currentTimeMillis() + 15000;
            while (System.currentTimeMillis() < deadline) {
                batches = root.listFiles(file -> file.isDirectory() && !file.getName().endsWith(".pending"));
                if (batches != null && batches.length == 1) break;
                Thread.sleep(100);
            }
            assertNotNull(batches);
            assertEquals(1, batches.length);
            File[] files = batches[0].listFiles();
            assertNotNull(files);
            assertEquals(count, files.length);
            Arrays.sort(files, Comparator.comparing(File::getName));
            for (File file : files) {
                ByteArrayOutputStream read = new ByteArrayOutputStream();
                try (FileInputStream input = new FileInputStream(file)) {
                    int next;
                    while ((next = input.read()) != -1) read.write(next);
                }
                assertArrayEquals(content, read.toByteArray());
            }
        } finally {
            instrumentation.runOnMainSync(activity::finish);
            if (batches != null) for (File batch : batches) {
                File[] files = batch.listFiles();
                if (files != null) for (File file : files) assertTrue(file.delete());
                assertTrue(batch.delete());
            }
            for (File original : originals) assertTrue(original.delete());
        }
    }
}
