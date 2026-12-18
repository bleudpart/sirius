package fr.sirius_assistant.app;

import android.content.pm.PackageManager;
import android.content.Intent;
import android.net.Uri;
import android.os.SystemClock;
import android.os.Bundle;
import android.view.WindowManager;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
	private int lastPermissionRequestCode = Integer.MIN_VALUE;
	private long lastPermissionResultAt;

	@Override
	public void onCreate(Bundle savedInstanceState) {
		registerPlugin(SiriusSpeechPlugin.class);
		registerPlugin(SiriusAudioPlugin.class);
		registerPlugin(SiriusPlaybackPlugin.class);
		registerPlugin(SiriusHaccpPrinterPlugin.class);
		registerPlugin(SiriusHaccpSharePlugin.class);
		super.onCreate(savedInstanceState);
		getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
		openKitchen(getIntent());
		openSharedPhotos(getIntent());
	}

	@Override
	public void onNewIntent(Intent intent) {
		super.onNewIntent(intent);
		setIntent(intent);
		openKitchen(intent);
		openSharedPhotos(intent);
	}

	private void openSharedPhotos(Intent intent) {
		if (intent == null) return;
		String destination = intent.getStringExtra("sirius_share_destination");
		if (!"cuisine".equals(destination) && !"haccp".equals(destination)) return;
		intent.removeExtra("sirius_share_destination");
		getBridge().getWebView().loadUrl(getBridge().getLocalUrl() + "/" + destination);
	}

	private void openKitchen(Intent intent) {
		Uri uri = intent == null ? null : intent.getData();
		if (uri == null || !Intent.ACTION_VIEW.equals(intent.getAction())
				|| !"sirius-cuisine".equals(uri.getScheme()) || !"cuisine".equals(uri.getHost())
				|| (uri.getPath() != null && !uri.getPath().isEmpty() && !"/".equals(uri.getPath()))) return;
		String token = uri.getQueryParameter("k");
		if (token == null || !token.matches("[A-Za-z0-9_-]{20,200}")) return;
		getBridge().getWebView().loadUrl(getBridge().getLocalUrl() + "/cuisine#k=" + token);
	}

	@Override
	public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grantResults) {
		long now = SystemClock.uptimeMillis();
		boolean duplicate = requestCode == lastPermissionRequestCode
			&& now - lastPermissionResultAt < 1000
			&& permissions != null
			&& permissions.length > 0
			&& grantResults != null
			&& grantResults.length == permissions.length;
		if (duplicate) return;
		lastPermissionRequestCode = requestCode;
		lastPermissionResultAt = now;
		super.onRequestPermissionsResult(requestCode, permissions, grantResults);
	}
}
