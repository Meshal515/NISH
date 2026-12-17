package app.buddy.assistant;

import android.app.Activity;
import android.content.pm.PackageInfo;
import android.os.Process;
import android.util.Log;
import android.webkit.ConsoleMessage;
import android.webkit.WebChromeClient;
import android.webkit.WebView;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import org.json.JSONArray;
import org.json.JSONObject;

/** Debug-only. Poll a known synthetic page. No URLs, JS exception messages, file
 * names, document content, grants or native nonce in diagnostic output. */
final class FixtureProbe {
    private static final String TAG = "NishGate";
    private final Activity host;
    private final WebView web;
    private final String script;
    private final File directory;
    private String previous = "";
    private boolean stopped;
    private int starts, finishes, consoleLine, resourceError, hookAtFinish = -1;
    private volatile boolean indexRequested, scriptRequested, styleRequested;
    private int consoleKind, pickerReturns;
    private final String browserVersion;

    FixtureProbe(Activity host, WebView web) {
        this.host = host;
        this.web = web;
        directory = host.getFilesDir();
        PackageInfo installed = WebView.getCurrentWebViewPackage();
        browserVersion = installed == null || installed.versionName == null
                ? "unknown" : installed.versionName.replaceAll("[^0-9.]", "");
        try (InputStream in = host.getAssets().open("probe.js");
             ByteArrayOutputStream data = new ByteArrayOutputStream()) {
            byte[] block = new byte[1024];
            int count;
            while ((count = in.read(block)) != -1) data.write(block, 0, count);
            script = data.toString("UTF-8");
        } catch (Exception failure) {
            throw new IllegalStateException("Missing fixture probe");
        }
        web.setWebChromeClient(new WebChromeClient() {
            @Override public boolean onConsoleMessage(ConsoleMessage message) {
                if (message.messageLevel() != ConsoleMessage.MessageLevel.ERROR) return true;
                consoleLine = message.lineNumber();
                String detail = String.valueOf(message.message());
                consoleKind = detail.contains("SyntaxError") ? 1 : detail.contains("TypeError") ? 2
                        : detail.contains("ReferenceError") ? 3 : detail.contains("Security") ? 4
                        : detail.contains("module") ? 5 : 6;
                Log.i(TAG, "script-error kind=" + consoleKind + " line=" + consoleLine);
                return true;
            }
        });
        Log.i(TAG, "created version=" + browserVersion + " enginePort=" + Nish.PORT);
        web.post(this::observe);
    }

    void started() {
        starts++;
        Log.i(TAG, "document-start");
    }
    void requested(String path) {
        if ("/".equals(path)) indexRequested = true;
        if ("/gate.js".equals(path)) scriptRequested = true;
        if ("/gate.css".equals(path)) styleRequested = true;
    }
    void failedResource(int error) {
        resourceError = error;
        Log.i(TAG, "resource-error code=" + error);
    }
    void pickerResult() { pickerReturns++; }
    void finished(String loaded) {
        finishes++;
        boolean exact = Nish.URL.equals(loaded) && Nish.URL.equals(web.getUrl());
        Log.i(TAG, "document-finished exact=" + exact);
        if (exact) web.evaluateJavascript("typeof window.__nishPrepareSave==='function'", value -> {
            hookAtFinish = "true".equals(value) ? 1 : 0;
            Log.i(TAG, "native-finish-observer hook=" + hookAtFinish);
        });
    }
    void stop() { stopped = true; }
    private boolean active() {
        return !stopped && !host.isDestroyed() && !host.isFinishing();
    }

    private void observe() {
        if (!active()) return;
        if (!Nish.URL.equals(web.getUrl())) {
            publish(null);
        } else {
            web.evaluateJavascript(script, this::publish);
        }
    }

    private void publish(String result) {
        if (!active()) return;
        try {
            JSONObject data = new JSONObject();
            data.put("pid", Process.myPid());
            data.put("webVersion", browserVersion);
            data.put("enginePort", Nish.PORT);
            data.put("origin", Nish.URL.equals(web.getUrl()));
            data.put("pages", new JSONArray().put(starts).put(finishes));
            data.put("requests", new JSONArray().put(indexRequested).put(scriptRequested).put(styleRequested));
            data.put("hookAtFinish", hookAtFinish);
            data.put("diagnostic", new JSONArray().put(resourceError).put(consoleKind).put(consoleLine));
            data.put("pickerReturns", pickerReturns);
            int[] screen = new int[2];
            web.getLocationOnScreen(screen);
            data.put("view", new JSONArray().put(screen[0]).put(screen[1]).put(web.getWidth()).put(web.getHeight()));
            data.put("focus", host.hasWindowFocus() && web.isShown());
            if (result != null && result.length() < 4096 && result.startsWith("{") && Nish.URL.equals(web.getUrl()))
                data.put("dom", new JSONObject(result));
            String payload = data.toString();
            if (!previous.equals(payload)) {
                File temp = new File(directory, "probe.tmp");
                try (FileOutputStream out = new FileOutputStream(temp)) {
                    out.write(payload.getBytes(StandardCharsets.UTF_8));
                }
                if (!temp.renameTo(new File(directory, "probe.json")))
                    throw new IllegalStateException("probe rename");
                previous = payload;
            }
        } catch (Exception failure) {
            Log.i(TAG, "observer-error");
        }
        if (active()) web.postDelayed(this::observe, 250);
    }
}
