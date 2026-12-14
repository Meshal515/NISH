package app.buddy.assistant;

import android.Manifest;
import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.graphics.Typeface;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.view.Gravity;
import android.view.View;
import android.view.WindowInsets;
import android.webkit.CookieManager;
import android.webkit.JavascriptInterface;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.ValueCallback;
import android.webkit.WebResourceError;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.TextView;
import android.window.OnBackInvokedDispatcher;

/** NISH's front door: sets the phone up the first time, then shows the engine's screen. */
public final class NishActivity extends Activity implements NishGovernor.Listener {
    static final int INK = 0xFF000000, IVORY = 0xFFFAF8F2, MUTED = 0xFFA29D92;
    private static final int PICK_FILES = 1, ASK_NOTIFY = 2;

    private FrameLayout root;
    private LinearLayout splash;
    private TextView status, detail, greeting;
    private NishMarkView mark;
    private Button retry, hub;
    private boolean quiet;
    private WebView web;
    private ValueCallback<Uri[]> picking;
    private volatile boolean working;
    private boolean repaired, captured;
    /** The governor's level when last told; the screen drops animations and blur from Elevated up. */
    private NishPolicy.Level load = NishPolicy.Level.NORMAL;

    @Override
    protected void onCreate(Bundle saved) {
        super.onCreate(saved);
        root = new FrameLayout(this);
        root.setBackgroundColor(INK);
        // targetSdk 36 draws edge to edge: keep the screen clear of the bars and the keyboard
        root.setOnApplyWindowInsetsListener((v, insets) -> {
            android.graphics.Insets i = insets.getInsets(WindowInsets.Type.systemBars()
                    | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
            v.setPadding(i.left, i.top, i.right, i.bottom);
            return WindowInsets.CONSUMED;
        });
        buildSplash();
        setContentView(root);
        if (Build.VERSION.SDK_INT >= 33) {
            getOnBackInvokedDispatcher().registerOnBackInvokedCallback(OnBackInvokedDispatcher.PRIORITY_DEFAULT, this::back);
            if (checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
                requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS}, ASK_NOTIFY);
            }
        }
        begin();
    }

    private void buildSplash() {
        splash = new LinearLayout(this);
        splash.setOrientation(LinearLayout.VERTICAL);
        splash.setGravity(Gravity.CENTER);
        splash.setPadding(dp(32), dp(32), dp(32), dp(32));
        splash.setLayoutDirection(View.LAYOUT_DIRECTION_LOCALE);
        mark = new NishMarkView(this);
        splash.addView(mark, new LinearLayout.LayoutParams(dp(150), dp(168)));
        TextView name = text("NISH", 30, IVORY);
        name.setLetterSpacing(0.34f);
        name.setTypeface(Typeface.create("sans-serif", Typeface.BOLD));
        name.setPadding(0, dp(12), 0, dp(28));
        splash.addView(name);
        greeting = text("", 20, IVORY);
        greeting.setPadding(0, 0, 0, dp(8));
        splash.addView(greeting);
        status = text("", 14, MUTED);
        splash.addView(status);
        detail = text("", 12, MUTED);
        detail.setPadding(0, dp(16), 0, dp(16));
        detail.setTextIsSelectable(true);
        splash.addView(detail);
        retry = new Button(this);
        retry.setText(R.string.nish_retry);
        retry.setVisibility(View.GONE);
        retry.setOnClickListener(v -> begin());
        splash.addView(retry);
        hub = new Button(this, null, android.R.attr.borderlessButtonStyle);
        hub.setText(R.string.nish_hub);
        hub.setTextColor(MUTED);
        hub.setOnClickListener(v -> startActivity(new Intent(this, NishHubActivity.class)));
        splash.addView(hub);
        root.addView(splash, new FrameLayout.LayoutParams(-1, -1));
    }

    private TextView text(String s, int sp, int color) {
        TextView t = new TextView(this);
        t.setText(s);
        t.setTextSize(sp);
        t.setTextColor(color);
        t.setGravity(Gravity.CENTER);
        return t;
    }

    private int dp(int v) {
        return Math.round(v * getResources().getDisplayMetrics().density);
    }

    private void begin() {
        if (working) return;
        if (NishSafety.held(this)) {
            held();
            return;
        }
        working = true;
        splash.setVisibility(View.VISIBLE);
        if (web != null) web.setVisibility(View.INVISIBLE);
        retry.setVisibility(View.GONE);
        mark.setLoading(true);
        detail.setText("");
        greeting.setText(Nish.wasInstalled(this) ? R.string.nish_welcome_back : R.string.nish_welcome);
        show("start");
        // Already set up: the mark and a greeting. The step is named only if it takes long.
        hush(Nish.installed(this));
        if (quiet) splash.postDelayed(() -> {
            if (working) status.setVisibility(View.VISIBLE);
        }, 2500);
        android.content.Context app = getApplicationContext();
        new Thread(() -> {
            try {
                Nish.prepare(app, step -> runOnUiThread(() -> show(step)));
                runOnUiThread(() -> show("engine_start"));
                if (!NishEngineService.start(app)) throw new java.io.IOException(getString(R.string.nish_health_held_run));
                for (int i = 0; i < 600 && !Nish.engineUp(app); i++) {
                    if (i > 30 && !NishEngineService.alive) break; // it gave up: say why now
                    Thread.sleep(300);
                }
                if (!Nish.engineUp(app)) {
                    throw new java.io.IOException(Nish.portTaken() ? getString(R.string.nish_port_taken) : engineLog());
                }
                String url = Nish.URL;
                if (!Nish.prefs(app).getBoolean("paired", false)) {
                    url = Nish.pairingLink(app);
                    if (url == null) throw new java.io.IOException(getString(R.string.nish_no_link));
                }
                final String open = url;
                runOnUiThread(() -> openWeb(open));
            } catch (Exception e) {
                runOnUiThread(() -> failed(String.valueOf(e.getMessage())));
            } finally {
                working = false;
            }
        }, "nish-start").start();
    }

    private String engineLog() {
        try {
            byte[] all = java.nio.file.Files.readAllBytes(new java.io.File(getCacheDir(), "nish-engine.log").toPath());
            String s = new String(all, java.nio.charset.StandardCharsets.UTF_8);
            return s.length() > 800 ? s.substring(s.length() - 800) : s;
        } catch (java.io.IOException e) {
            return getString(R.string.nish_engine_silent);
        }
    }

    private void hush(boolean on) {
        quiet = on;
        int v = on ? View.GONE : View.VISIBLE;
        status.setVisibility(v);
        detail.setVisibility(v);
        hub.setVisibility(v);
    }

    private void show(String step) {
        if (step.equals("warn_claude")) {
            android.widget.Toast.makeText(this, R.string.nish_claude_later, android.widget.Toast.LENGTH_LONG).show();
            return;
        }
        // real setup work is never silent
        if (quiet && (step.equals("copy") || step.equals("packages") || step.equals("engine"))) {
            hush(false);
        }
        int id;
        switch (step) {
            case "linux": id = R.string.nish_step_linux; break;
            case "copy": id = R.string.nish_step_copy; break;
            case "packages": id = R.string.nish_step_packages; break;
            case "engine": id = R.string.nish_step_engine; break;
            case "skills": id = R.string.nish_step_skills; break;
            case "claude": id = R.string.nish_step_claude; break;
            case "engine_start": id = R.string.nish_step_start; break;
            default: id = R.string.nish_step_wait; break;
        }
        status.setText(id);
    }

    /**
     * Safe mode, or everything was stopped (by the user, or by the governor under pressure that lasted): nothing
     * starts until the user says so here. No web view meanwhile: its renderer and memory are given back.
     */
    private void held() {
        dropWeb();
        splash.setVisibility(View.VISIBLE);
        hush(false);
        mark.setLoading(false);
        boolean safe = NishSafety.safeMode(this);
        String by = NishSafety.stoppedBy(this);
        greeting.setText(safe ? R.string.nish_safe_title : R.string.nish_held_title);
        status.setText(safe ? getString(R.string.nish_safe_body)
                : getString("governor".equals(by) ? R.string.nish_held_governor : R.string.nish_held_user));
        String why = safe ? NishSafety.safeReason(this) : NishSafety.stoppedWhy(this);
        detail.setText(why);
        retry.setText(R.string.nish_start_again);
        retry.setVisibility(View.VISIBLE);
        retry.setOnClickListener(v -> {
            NishSafety.release(this);
            if (NishSafety.safeMode(this)) NishSafety.setSafeMode(this, false, "");
            retry.setText(R.string.nish_retry);
            retry.setOnClickListener(x -> begin());
            hub.setText(R.string.nish_hub);
            hub.setOnClickListener(x -> startActivity(new Intent(this, NishHubActivity.class)));
            begin();
        });
        hub.setText(R.string.nish_health_title);
        hub.setOnClickListener(v -> startActivity(new Intent(this, NishHealthActivity.class)));
    }

    private void dropWeb() {
        if (web == null) return;
        web.removeCallbacks(repair);
        root.removeView(web);
        web.destroy();
        web = null;
    }

    private void failed(String why) {
        splash.setVisibility(View.VISIBLE);
        hush(false);
        mark.setLoading(false);
        greeting.setText("");
        status.setText(R.string.nish_failed);
        detail.setText(why);
        retry.setVisibility(View.VISIBLE);
    }

    private void openWeb(String url) {
        if (isDestroyed()) return;
        if (web == null) {
            web = new WebView(this);
            web.setBackgroundColor(Color.TRANSPARENT);
            WebSettings s = web.getSettings();
            s.setJavaScriptEnabled(true);
            s.setDomStorageEnabled(true);
            s.setAllowFileAccess(false);
            s.setMediaPlaybackRequiresUserGesture(false);
            CookieManager.getInstance().setAcceptCookie(true);
            web.addJavascriptInterface(new Object() {
                @JavascriptInterface
                public String updateVersion() {
                    return Updates.pending(NishActivity.this);
                }

                @JavascriptInterface
                public void update() {
                    runOnUiThread(() -> Updates.showSheet(NishActivity.this));
                }

                @JavascriptInterface
                public void openHub() {
                    runOnUiThread(() -> startActivity(new Intent(NishActivity.this, NishHubActivity.class)));
                }
            }, "NishNative");
            web.setWebViewClient(new WebViewClient() {
                @Override
                public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                    Uri u = request.getUrl();
                    if ("127.0.0.1".equals(u.getHost()) || "localhost".equals(u.getHost())) return false;
                    openOutside(u);
                    return true;
                }

                @Override
                public void onPageFinished(WebView view, String loaded) {
                    if (working || web != view) return;
                    splash.setVisibility(View.GONE);
                    mark.setLoading(false); // (its animation draws nothing hidden, but it ends here for good)
                    view.setVisibility(View.VISIBLE);
                    calm(view);
                    signedIn(view);
                    checkForUpdate();
                }

                // the engine's screen changes pages itself, without loading them
                @Override
                public void doUpdateVisitedHistory(WebView view, String url, boolean isReload) {
                    calm(view);
                    signedIn(view);
                }

                @Override
                public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                    if (request.isForMainFrame()) failed(String.valueOf(error.getDescription()));
                }

                @Override
                public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail gone) {
                    root.removeView(view); // the screen's renderer crashed, or Android reclaimed its memory
                    view.destroy();
                    if (web == view) web = null;
                    // built again by itself only a few times: a renderer that keeps going must not become a loop of
                    // new renderers (each one GPU and memory) on a phone that is already struggling
                    if (NishSafety.rendererGone(NishActivity.this, gone.didCrash(), gone.rendererPriorityAtExit())) {
                        begin();
                    } else {
                        failed(getString(R.string.nish_renderer_gave_up));
                    }
                    return true;
                }
            });
            web.setWebChromeClient(new WebChromeClient() {
                @Override
                public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> result, FileChooserParams params) {
                    if (picking != null) picking.onReceiveValue(null);
                    picking = result;
                    captured = params.isCaptureEnabled() && NishPicker.imagesOnly(params);
                    if (!NishPicker.anything(params)) return pick(NishPicker.intent(NishActivity.this, params));
                    askSource(params.getMode() == FileChooserParams.MODE_OPEN_MULTIPLE);
                    return true;
                }
            });
            root.addView(web, 0, new FrameLayout.LayoutParams(-1, -1));
        }
        web.loadUrl(url);
    }

    /** Where to attach from: the phone's pictures, the camera, or files. */
    private void askSource(boolean many) {
        CharSequence[] from = {getString(R.string.nish_pick_photos), getString(R.string.nish_pick_camera),
                getString(R.string.nish_pick_files)};
        boolean[] chosen = {false};
        new android.app.AlertDialog.Builder(this)
                .setItems(from, (d, which) -> {
                    chosen[0] = true;
                    captured = which == 1;
                    pick(which == 0 ? NishPicker.photos(many)
                            : which == 1 ? NishPicker.camera(this)
                            : NishPicker.files(new String[0], many));
                })
                .setOnDismissListener(d -> {
                    if (!chosen[0]) answer(null); // or the page waits for this input for ever
                })
                .show();
    }

    private boolean pick(Intent intent) {
        try {
            startActivityForResult(intent, PICK_FILES);
            return true;
        } catch (ActivityNotFoundException | SecurityException e) {
            android.widget.Toast.makeText(this, String.valueOf(e.getMessage()), android.widget.Toast.LENGTH_LONG).show();
            answer(null);
            return true;
        }
    }

    private void answer(Uri[] files) {
        if (picking != null) picking.onReceiveValue(files);
        picking = null;
    }

    /** Tells the web screen when there is a newer NISH, so it can mark its Update button. */
    private void checkForUpdate() {
        Updates.check(getApplicationContext(), () -> runOnUiThread(() -> {
            if (web != null) web.evaluateJavascript("window.dispatchEvent(new Event('nish-update'))", null);
        }));
    }

    private static boolean onPairPage(String url) {
        String path = url == null ? null : Uri.parse(url).getPath();
        return path != null && path.startsWith("/pair");
    }

    /**
     * Remembers that this screen is signed in. Left on the pairing page for a while (the session was lost, or the
     * link did not take), it signs in again, once.
     */
    private void signedIn(WebView view) {
        String url = view.getUrl();
        if (url == null || !url.startsWith(Nish.URL)) return;
        view.removeCallbacks(repair);
        if (onPairPage(url)) view.postDelayed(repair, 15_000);
        else Nish.prefs(this).edit().putBoolean("paired", true).apply();
        CookieManager.getInstance().flush();
    }

    private final Runnable repair = () -> {
        if (web == null || repaired || working || !onPairPage(web.getUrl())) return;
        repaired = true;
        Nish.prefs(this).edit().putBoolean("paired", false).apply();
        begin();
    };

    private void openOutside(Uri u) {
        try {
            startActivity(new Intent(Intent.ACTION_VIEW, u));
        } catch (ActivityNotFoundException ignored) {
        }
    }

    @Override
    protected void onActivityResult(int request, int result, Intent data) {
        if (request != PICK_FILES || picking == null) return;
        answer(NishPicker.picked(this, captured, result, data));
    }

    @Override
    protected void onResume() {
        super.onResume();
        NishGovernor.get(this).addListener(this);
        if (web != null) web.onResume();
        if (NishSafety.held(this) && !working) held();
        else if (web != null && !NishEngineService.alive && !working) begin();
        if (web != null) checkForUpdate();
    }

    @Override
    protected void onPause() {
        CookieManager.getInstance().flush();
        // out of sight the page's animations and timers stop drawing and waking the phone; the engine works on
        if (web != null) web.onPause();
        NishGovernor.get(this).removeListener(this);
        super.onPause();
    }

    @Override
    protected void onDestroy() {
        dropWeb(); // the renderer and the page's memory go with the screen, not with the app
        super.onDestroy();
    }

    @Override
    public void level(NishPolicy.Level level) {
        load = level;
        if (web != null) calm(web);
    }

    /**
     * Under load (Elevated and up) or when the user asked for it, the page drops its animations, transitions and
     * background blur: drawing less is what a struggling phone needs first. Put back when the load is gone.
     */
    private void calm(WebView view) {
        boolean on = load.compareTo(NishPolicy.Level.ELEVATED) >= 0 || NishHealthActivity.calm(this);
        view.evaluateJavascript("(function(on){var e=document.getElementById('nish-calm');"
                + "if(on&&!e){e=document.createElement('style');e.id='nish-calm';e.textContent="
                + "'*,*::before,*::after{animation-duration:0s!important;animation-iteration-count:1!important;"
                + "transition:none!important;backdrop-filter:none!important;-webkit-backdrop-filter:none!important;"
                + "scroll-behavior:auto!important}';(document.head||document.documentElement).appendChild(e);}"
                + "else if(!on&&e){e.remove();}})(" + on + ")", null);
    }

    private void back() {
        if (web != null && web.canGoBack()) web.goBack();
        else moveTaskToBack(true);
    }

    @Override
    @SuppressWarnings("deprecation")
    public void onBackPressed() {
        back();
    }
}
