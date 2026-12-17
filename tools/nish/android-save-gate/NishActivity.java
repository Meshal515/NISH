package app.buddy.assistant;

import android.app.Activity;
import android.content.Intent;
import android.graphics.Bitmap;
import android.net.Uri;
import android.os.Bundle;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.HashMap;
import java.util.Locale;
import java.util.Map;

/** TEST APP ONLY. No engine, account, user content, credentials or JS interface. */
public final class NishActivity extends Activity {
    private final NishSave save = new NishSave(this);
    private WebView web;
    private FixtureProbe probe;
    private volatile Uri selected;
    private volatile boolean cancelled;
    private volatile int reads, denials;
    private final Map<String, Integer> bySource = new java.util.concurrent.ConcurrentHashMap<>();

    boolean isSaveView(WebView view) {
        return web == view && !isDestroyed() && !isFinishing();
    }

    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        web = new WebView(this);
        probe = new FixtureProbe(this, web);
        web.getSettings().setJavaScriptEnabled(true);
        web.getSettings().setAllowContentAccess(false);
        web.getSettings().setAllowFileAccess(false);
        web.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
                return !r.getUrl().toString().equals(Nish.URL);
            }
            @Override public void onPageStarted(WebView v, String url, Bitmap favicon) {
                if (web == v) { save.detach(); probe.started(); }
            }
            @Override public void onPageFinished(WebView v, String url) {
                if (web == v) { save.attach(v, url); probe.finished(url); }
            }
            @Override public void onReceivedError(WebView view, WebResourceRequest request, android.webkit.WebResourceError error) {
                probe.failedResource(error.getErrorCode());
            }
            @Override public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) {
                probe.requested(r.getUrl().getPath());
                return reply(r.getUrl());
            }
        });
        setContentView(web);
        web.loadUrl(Nish.URL);
    }

    @Override protected void onActivityResult(int request, int result, Intent data) {
        if (save.result(request, result, data)) {
            probe.pickerResult();
            cancelled = result == RESULT_CANCELED;
            selected = result == RESULT_OK && data != null ? data.getData() : null;
        }
    }

    @Override protected void onDestroy() {
        android.util.Log.i("NishGate", "destroyed config=" + isChangingConfigurations()
                + " flags=" + getChangingConfigurations());
        if (probe != null) probe.stop();
        save.destroy();
        if (web != null) web.destroy();
        web = null;
        super.onDestroy();
    }

    private static String hash(InputStream s) throws Exception {
        if (s == null) throw new IOException();
        try (InputStream input = s) {
            MessageDigest digest = MessageDigest.getInstance("SHA-256");
            int n, total = 0;
            byte[] buf = new byte[8192];
            while ((n = input.read(buf)) != -1) {
                total += n;
                if (total > 1024 * 1024) throw new IOException();
                digest.update(buf, 0, n);
            }
            StringBuilder hex = new StringBuilder();
            for (byte b : digest.digest()) hex.append(String.format(Locale.ROOT, "%02x", b & 255));
            return hex.toString();
        }
    }
    private static WebResourceResponse response(String mime, int code, InputStream stream) {
        Map<String, String> headers = new HashMap<>();
        headers.put("Cache-Control", "no-store");
        headers.put("Content-Security-Policy", "default-src 'none'; script-src 'self'; connect-src 'self'; frame-src 'self'; style-src 'self'");
        return new WebResourceResponse(mime, "UTF-8", code, code == 200 ? "OK" : "Denied", headers, stream);
    }
    private static WebResourceResponse text(int code, String body) {
        return response("text/plain", code, new ByteArrayInputStream(body.getBytes(StandardCharsets.UTF_8)));
    }
    private WebResourceResponse reply(Uri url) {
        try {
            if (!url.toString().startsWith(Nish.URL)) return text(403, "denied");
            String path = url.getPath();
            if (path == null) return text(403, "denied");
            if (path.equals("/")) return response("text/html", 200, getAssets().open("index.html"));
            if (path.equals("/gate.js")) return response("text/javascript", 200, getAssets().open("gate.js"));
            if (path.equals("/gate.css")) return response("text/css", 200, getAssets().open("gate.css"));
            if (path.equals("/cancel")) return text(200, cancelled && selected == null && reads == 0 ? "PASS" : "FAIL");
            if (path.equals("/denied")) { denials++; return text(403, "denied"); }
            if (path.equals("/denial-result")) {
                return text(200, denials == 1 && selected != null && !cancelled ? "PASS" : "FAIL");
            }
            if (path.matches("/bytes/fixture\\.(pdf|html|bin|empty)")) {
                reads++;
                bySource.merge(path.substring(7), 1, Integer::sum);
                return response("application/octet-stream", 200, getAssets().open(path.substring(7)));
            }
            if (path.matches("/verify/fixture\\.(pdf|html|bin|empty)")) {
                if (bySource.getOrDefault(path.substring(8), 0) != 1) return text(403, "source count");
                Uri uri = selected;
                selected = null;
                if (uri == null || !"content".equals(uri.getScheme())) return text(403, "no selection");
                String expected = hash(getAssets().open(path.substring(8)));
                String actual = hash(getContentResolver().openInputStream(uri));
                return text(200, expected.equals(actual) ? "PASS " + actual : "FAIL");
            }
            return text(403, "denied");
        } catch (Exception unavailable) {
            return text(403, "FAIL");
        }
    }
}
