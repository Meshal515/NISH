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
import android.view.WindowInsetsAnimation;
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
public final class NishActivity extends Activity {
    static final int INK = 0xFF000000, IVORY = 0xFFFAF8F2, MUTED = 0xFFA29D92;
    private static final int PICK_FILES = 1, ASK_NOTIFY = 2, ASK_MIC = 3, ASK_DICTATE = 4;

    private FrameLayout root;
    private LinearLayout splash;
    private TextView brandName, status, detail, greeting;
    private NishMarkView mark;
    private Button retry, hub;
    private boolean quiet;
    private WebView web;
    private final NishSave save = new NishSave(this);

    boolean isSaveView(WebView view) {
        return web == view && !isDestroyed() && !isFinishing();
    }

    private ValueCallback<Uri[]> picking;
    private android.webkit.PermissionRequest micRequest;
    private volatile boolean working;
    private boolean repaired, captured;
    private boolean keyboardMoving, keyboardShown;
    private int keyboardOver, keyboardTold;

    @Override
    protected void onCreate(Bundle saved) {
        super.onCreate(saved);
        root = new FrameLayout(this);
        root.setBackgroundColor(NishTheme.bg(this));
        NishTheme.applyWindowBars(this);
        // targetSdk 36 draws edge to edge. The page keeps clear of the bars, but never of the keyboard: the keyboard
        // is a layer over it, and the page lifts only what is being written in (keyboardMotion.ts). Resizing the page
        // with the keyboard laid the whole screen out again at each open and close, and that is what made it jump.
        root.setOnApplyWindowInsetsListener((v, insets) -> {
            android.graphics.Insets bars = insets.getInsets(WindowInsets.Type.systemBars()
                    | WindowInsets.Type.displayCutout());
            if (bars.left != v.getPaddingLeft() || bars.top != v.getPaddingTop()
                    || bars.right != v.getPaddingRight() || bars.bottom != v.getPaddingBottom()) {
                v.setPadding(bars.left, bars.top, bars.right, bars.bottom);
            }
            boolean shown = insets.isVisible(WindowInsets.Type.ime());
            int over = shown ? Math.max(0, insets.getInsets(WindowInsets.Type.ime()).bottom - bars.bottom) : 0;
            // Some keyboards grow and shrink by a row of suggestions while typing. Following each change shakes the
            // composer, so it keeps its height until the keyboard closes or becomes a much lower one.
            if (shown && over < keyboardOver && keyboardOver - over < dp(80)) over = keyboardOver;
            // Whatever closed the keyboard (the back gesture, its own button), the page lets go of the caret with it.
            if (keyboardShown && !shown && web != null) {
                web.evaluateJavascript("window.__nishKeyboardGone&&window.__nishKeyboardGone()", null);
            }
            keyboardShown = shown;
            keyboardOver = over;
            // A keyboard that moves says so in onStart, with its duration; one that does not (a floating keyboard,
            // a turn of the phone) is told here.
            if (!keyboardMoving) tellKeyboard(0);
            return WindowInsets.CONSUMED;
        });
        root.setWindowInsetsAnimationCallback(new WindowInsetsAnimation.Callback(
                WindowInsetsAnimation.Callback.DISPATCH_MODE_STOP) {
            @Override
            public void onPrepare(WindowInsetsAnimation animation) {
                if ((animation.getTypeMask() & WindowInsets.Type.ime()) != 0) keyboardMoving = true;
            }

            @Override
            public WindowInsetsAnimation.Bounds onStart(WindowInsetsAnimation animation,
                                                        WindowInsetsAnimation.Bounds bounds) {
                if ((animation.getTypeMask() & WindowInsets.Type.ime()) != 0) {
                    tellKeyboard(Math.max(0, animation.getDurationMillis()));
                }
                return bounds;
            }

            @Override
            public WindowInsets onProgress(WindowInsets insets, java.util.List<WindowInsetsAnimation> running) {
                return insets;
            }

            @Override
            public void onEnd(WindowInsetsAnimation animation) {
                if ((animation.getTypeMask() & WindowInsets.Type.ime()) == 0) return;
                keyboardMoving = false;
                tellKeyboard(0);
            }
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

    /** Tells the page how far the keyboard reaches over it, in device pixels, and how long it takes to get there. */
    private void tellKeyboard(long ms) {
        if (web == null || keyboardOver == keyboardTold) return;
        keyboardTold = keyboardOver;
        web.evaluateJavascript("window.__nishKeyboardLayer&&window.__nishKeyboardLayer(" + keyboardOver + "," + ms + ")", null);
    }

    private void buildSplash() {
        splash = new LinearLayout(this);
        splash.setBackgroundColor(NishTheme.bg(this)); // the page gets ready behind it
        splash.setClickable(true);
        splash.setClipChildren(false);
        splash.setClipToPadding(false);
        splash.setOrientation(LinearLayout.VERTICAL);
        splash.setGravity(Gravity.CENTER);
        splash.setPadding(dp(32), dp(32), dp(32), dp(32));
        splash.setLayoutDirection(View.LAYOUT_DIRECTION_LOCALE);
        mark = new NishMarkView(this);
        splash.addView(mark, new LinearLayout.LayoutParams(dp(150), dp(168)));
        brandName = text("NISH", 30, NishTheme.ink(this));
        brandName.setLetterSpacing(0.34f);
        brandName.setTypeface(Ui.sans(this, 700));
        brandName.setPadding(0, dp(12), 0, dp(28));
        splash.addView(brandName);
        greeting = text("", 20, NishTheme.ink(this));
        greeting.setPadding(0, 0, 0, dp(8));
        splash.addView(greeting);
        status = text("", 14, NishTheme.muted(this));
        splash.addView(status);
        detail = text("", 12, NishTheme.muted(this));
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
        hub.setTextColor(NishTheme.muted(this));
        hub.setOnClickListener(v -> startActivity(new Intent(this, NishHubActivity.class)));
        splash.addView(hub);
        root.addView(splash, new FrameLayout.LayoutParams(-1, -1));
    }

    private boolean handing;

    private View[] splashWords() {
        return new View[]{brandName, greeting, status, detail, retry, hub};
    }

    private void showSplash() {
        handing = false;
        splash.animate().cancel();
        mark.animate().cancel();
        splash.setAlpha(1);
        mark.setTranslationX(0);
        mark.setTranslationY(0);
        mark.setScaleX(1);
        mark.setScaleY(1);
        for (View v : splashWords()) {
            v.animate().cancel();
            v.setAlpha(1);
        }
        splash.setVisibility(View.VISIBLE);
    }

    /**
     * From the app's logo to the page without a jump: the words fade, the mark travels to where the page shows its
     * own, and the page comes up around it. A page with no logo simply fades in.
     */
    private void handOver(float x, float y, float height) {
        if (handing || splash.getVisibility() != View.VISIBLE) return;
        handing = true;
        mark.settle(200);
        for (View v : splashWords()) v.animate().alpha(0).setDuration(160);
        long arrive = 200;
        float from = mark.markHeight();
        if (height > 0 && from > 0) {
            float scale = height / from;
            mark.animate().translationX(x - (mark.getLeft() + mark.getWidth() / 2f))
                    .translationY(y - (mark.getTop() + mark.getHeight() / 2f))
                    .scaleX(scale).scaleY(scale).setStartDelay(90).setDuration(460)
                    .setInterpolator(new android.view.animation.PathInterpolator(0.3f, 0f, 0f, 1f));
            arrive = 520;
        }
        splash.animate().alpha(0).setStartDelay(arrive).setDuration(260).withEndAction(() -> {
            if (!handing) return;
            splash.setVisibility(View.GONE);
            mark.setLoading(false);
        });
    }

    /** Re-applies NISH Dark/Light tones to the native chrome and splash screen. */
    private void refreshTheme() {
        NishTheme.applyWindowBars(this);
        if (root != null) root.setBackgroundColor(NishTheme.bg(this));
        if (splash != null) splash.setBackgroundColor(NishTheme.bg(this));
        if (mark != null) mark.refreshTheme();
        int ink = NishTheme.ink(this), muted = NishTheme.muted(this);
        if (brandName != null) brandName.setTextColor(ink);
        if (greeting != null) greeting.setTextColor(ink);
        if (status != null) status.setTextColor(muted);
        if (detail != null) detail.setTextColor(muted);
        if (hub != null) hub.setTextColor(muted);
    }

    private TextView text(String s, int sp, int color) {
        TextView t = new TextView(this);
        t.setText(s);
        t.setTextSize(sp);
        t.setTextColor(color);
        t.setGravity(Gravity.CENTER);
        t.setTypeface(Ui.sans(this, 400));
        return t;
    }

    private int dp(int v) {
        return Math.round(v * getResources().getDisplayMetrics().density);
    }

    private boolean waitingForBackup;

    private void begin() {
        if (working) return;
        if (NishSafety.held(this)) {
            held();
            return;
        }
        if (NishBackupActivity.busy) { // back to the screen that shows how it goes
            waitingForBackup = true;
            startActivity(new Intent(this, NishBackupActivity.class));
            return;
        }
        working = true;
        showSplash();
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
        showSplash();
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
        save.detach();
        web.removeCallbacks(repair);
        root.removeView(web);
        web.destroy();
        web = null;
    }

    private void failed(String why) {
        showSplash();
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

                /** Signs in without pasting: listens for the browser's way back and hands it to the page. */
                @JavascriptInterface
                public boolean oauthListen(String authorization) {
                    return NishOAuth.start(NishActivity.this, authorization, url -> runOnUiThread(() -> {
                        if (web == null) return;
                        startActivity(new Intent(NishActivity.this, NishActivity.class)); // back from the tab
                        web.evaluateJavascript("window.dispatchEvent(new CustomEvent('nish-oauth',{detail:"
                                + org.json.JSONObject.quote(url) + "}))", null);
                    }));
                }

                /** Opens backup and restore; {@code settings} is this screen's own, to travel in the backup. */
                @JavascriptInterface
                public void openBackup(String settings) {
                    runOnUiThread(() -> startActivity(new Intent(NishActivity.this, NishBackupActivity.class)
                            .putExtra(NishBackupActivity.EXTRA_WEB, settings)));
                }

                /** The settings a restore brought back, handed to the page once. */
                @JavascriptInterface
                public String restoredSettings() {
                    java.io.File f = new java.io.File(Nish.dir(NishActivity.this), "data/userdata/nish-web.json");
                    if (!Nish.prefs(NishActivity.this).getBoolean("web_restore", false) || !f.isFile()) return "";
                    Nish.prefs(NishActivity.this).edit().remove("web_restore").apply();
                    try {
                        return new String(java.nio.file.Files.readAllBytes(f.toPath()),
                                java.nio.charset.StandardCharsets.UTF_8);
                    } catch (java.io.IOException e) {
                        return "";
                    }
                }

                /** Dictation with the engine chosen for the app: words come back as 'nish-mic' events. */
                @JavascriptInterface
                public void micStart() { micStartSession(""); }

                @JavascriptInterface
                public void micStartSession(String key) {
                    runOnUiThread(() -> {
                        if (mic.active()) stopMic();
                        micKey = key == null ? "" : key;
                        mic.start(micNow());
                        Voice.setHeld(true);
                        dictate();
                    });
                }

                @JavascriptInterface
                public void micFinish() {
                    runOnUiThread(() -> {
                        if (!mic.active() || mic.finishing()) return;
                        if (!mic.finish() || !Voice.engineListening()) {
                            micDone();
                            return;
                        }
                        int run = mic.token();
                        Voice.finishListening();
                        if (web != null) web.postDelayed(() -> {
                            if (mic.owns(run) && mic.finishing()) {
                                micDone();
                                Voice.stopListening();
                            }
                        }, 6000);
                    });
                }

                @JavascriptInterface
                public void micCancel() {
                    runOnUiThread(NishActivity.this::stopMic);
                }

                /** Reads a call's reply aloud in the voice chosen for the app; its end comes back as 'nish-speak'. */
                @JavascriptInterface
                public void speak(String id, String text) {
                    runOnUiThread(() -> startSpeaking(id, text));
                }

                @JavascriptInterface
                public void speakStop() {
                    runOnUiThread(NishActivity.this::stopCallSpeech);
                }

                /** The GitHub sign-in agents push with (gh), for the page to show and drive. */
                @JavascriptInterface
                public String githubState() {
                    try {
                        return new org.json.JSONObject()
                                .put("login", GitHub.login == null ? org.json.JSONObject.NULL : GitHub.login)
                                .put("step", GitHub.step.name())
                                .put("code", GitHub.code)
                                .put("error", GitHub.error)
                                .toString();
                    } catch (org.json.JSONException e) {
                        return "";
                    }
                }

                @JavascriptInterface
                public void githubRefresh() {
                    GitHub.refresh(NishActivity.this);
                }

                @JavascriptInterface
                public void githubSignIn() {
                    GitHub.signIn(NishActivity.this);
                }

                @JavascriptInterface
                public void githubCancel() {
                    GitHub.cancel();
                }

                @JavascriptInterface
                public void githubSignOut() {
                    GitHub.signOut(NishActivity.this);
                }

                /** Copies the one-time code and opens GitHub's page for it: the address is fixed here. */
                @JavascriptInterface
                public void githubOpen() {
                    runOnUiThread(() -> {
                        android.content.ClipboardManager clips = getSystemService(android.content.ClipboardManager.class);
                        clips.setPrimaryClip(android.content.ClipData.newPlainText("GitHub", GitHub.code));
                        try {
                            startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse("https://github.com/login/device")));
                        } catch (android.content.ActivityNotFoundException ignored) {
                        }
                    });
                }

                @JavascriptInterface
                public void addAccount(String kind) {
                    runOnUiThread(() -> startActivity(new Intent(NishActivity.this, NishHubActivity.class)
                            .putExtra(NishHubActivity.ADD, kind)));
                }

                @JavascriptInterface
                public void openHub() {
                    runOnUiThread(() -> startActivity(new Intent(NishActivity.this, NishHubActivity.class)));
                }

                /** The phone and engine settings, for the Account page (see NishPhone). */
                @JavascriptInterface
                public String phoneState() {
                    return NishPhone.state(NishActivity.this);
                }

                @JavascriptInterface
                public void phoneSet(String key, boolean on) {
                    runOnUiThread(() -> {
                        NishPhone.set(NishActivity.this, key, on);
                        phoneChanged();
                    });
                }

                @JavascriptInterface
                public void phoneOpen(String what) {
                    runOnUiThread(() -> NishPhone.open(NishActivity.this, what));
                }

                /** The first screen is drawn, with its logo here (device pixels; no height: it has none). */
                @JavascriptInterface
                public void pageReady(float x, float y, float height) {
                    runOnUiThread(() -> {
                        if (!working) handOver(x, y, height);
                    });
                }

                /** Opening NISH on the user's computers (see NishShare). Changing it restarts the engine. */
                @JavascriptInterface
                public String shareState() {
                    return NishShare.state(NishActivity.this);
                }

                @JavascriptInterface
                public void shareSet(boolean on) {
                    runOnUiThread(() -> {
                        if (working || on == NishShare.on(NishActivity.this)) return;
                        NishShare.set(NishActivity.this, on);
                        engineRestart();
                    });
                }

                /** Stops the engine and starts it again; this screen reloads with it. */
                @JavascriptInterface
                public void engineRestart() {
                    runOnUiThread(() -> {
                        if (working) return;
                        NishEngineService.stop(NishActivity.this);
                        root.postDelayed(() -> {
                            NishSafety.release(NishActivity.this); // the user asked: an earlier stop no longer holds
                            begin();
                        }, 2500);
                    });
                }

                /** Syncs the WebView's active theme ("dark", "light", or "system") into Android native bars & screens. */
                @JavascriptInterface
                public void setThemeMode(String mode) {
                    runOnUiThread(() -> {
                        NishTheme.sync(NishActivity.this, mode);
                        refreshTheme();
                    });
                }

                /** Opens the floating circle's panel; false when the phone does not let NISH draw it yet. */
                @JavascriptInterface
                public boolean orb() {
                    BuddyService svc = BuddyService.get();
                    Bubble bubble = svc == null ? null : svc.bubble();
                    if (bubble == null) return false;
                    runOnUiThread(bubble::openOrb);
                    return true;
                }

                /**
                 * /nishgo as the person typed it: "done" when the phone did the order by itself, "handed" when the agent
                 * goes on with it on the person's own screen, "open" when the circle came for no order at all, and
                 * "" when there is no circle to show.
                 */
                @JavascriptInterface
                public String go(String order) {
                    BuddyService svc = BuddyService.get();
                    if (svc == null) return "";
                    java.util.concurrent.FutureTask<String> said = new java.util.concurrent.FutureTask<>(() -> {
                        Bubble bubble = svc.bubble();
                        return bubble == null ? "" : bubble.go(order == null ? "" : order.trim());
                    });
                    runOnUiThread(said);
                    try {
                        return said.get(1500, java.util.concurrent.TimeUnit.MILLISECONDS);
                    } catch (Exception e) {
                        return "";
                    }
                }

                /** Signs this screen in to the engine again, as on first start. */
                @JavascriptInterface
                public void screenReconnect() {
                    runOnUiThread(() -> {
                        Nish.prefs(NishActivity.this).edit().putBoolean("paired", false).apply();
                        begin();
                    });
                }
            }, "NishNative");
            web.setWebViewClient(new WebViewClient() {
                @Override
                public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                    Uri u = request.getUrl();
                    // Only the engine's own port may take the whole screen (it sees NishNative);
                    // other local servers, such as a dev preview, open in the browser.
                    boolean local = "127.0.0.1".equals(u.getHost()) || "localhost".equals(u.getHost());
                    if (local && (u.getPort() == Nish.PORT || !request.isForMainFrame())) return false;
                    openOutside(u);
                    return true;
                }

                @Override
                public void onPageStarted(WebView view, String url, android.graphics.Bitmap icon) {
                    if (web != view) return;
                    save.detach();
                    keyboardTold = 0; // a new page knows nothing of the keyboard yet
                }

                @Override
                public void onPageFinished(WebView view, String loaded) {
                    if (working || web != view) return;
                    save.attach(view, loaded);
                    view.setVisibility(View.VISIBLE); // behind the splash, until the page says its first screen is drawn
                    splash.postDelayed(() -> {
                        if (!working && web == view) handOver(0, 0, 0);
                    }, 5000);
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
                    if (request.isForMainFrame() && web == view) {
                        save.detach();
                        failed(String.valueOf(error.getDescription()));
                    }
                }

                @Override
                public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail gone) {
                    if (web == view) save.detach();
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
                // The mic button in the composer: the engine's own page only, then Android's prompt.
                @Override
                public void onPermissionRequest(android.webkit.PermissionRequest request) {
                    Uri from = request.getOrigin();
                    boolean engine = "127.0.0.1".equals(from.getHost()) && from.getPort() == Nish.PORT;
                    if (!engine || !java.util.Arrays.asList(request.getResources())
                            .contains(android.webkit.PermissionRequest.RESOURCE_AUDIO_CAPTURE)) {
                        request.deny();
                        return;
                    }
                    if (checkSelfPermission(android.Manifest.permission.RECORD_AUDIO)
                            == android.content.pm.PackageManager.PERMISSION_GRANTED) {
                        request.grant(new String[]{android.webkit.PermissionRequest.RESOURCE_AUDIO_CAPTURE});
                        return;
                    }
                    if (micRequest != null) micRequest.deny();
                    micRequest = request;
                    requestPermissions(new String[]{android.Manifest.permission.RECORD_AUDIO}, ASK_MIC);
                }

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
        save.detach();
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
        if (save.result(request, result, data)) return;
        if (request != PICK_FILES || picking == null) return;
        answer(NishPicker.picked(this, captured, result, data));
    }

    @Override
    protected void onResume() {
        super.onResume();
        refreshTheme();
        NishGovernor.get(this).kick();
        if (web != null) {
            web.onResume();
            calm(web);
        }
        boolean after = waitingForBackup && !NishBackupActivity.busy;
        if (after) waitingForBackup = false;
        if (NishSafety.held(this) && !working) held();
        else if ((after || web != null && !NishEngineService.alive) && !working) begin();
        if (web != null) checkForUpdate();
        phoneChanged(); // back from Android's settings: a switch there may have changed
    }

    /** Tells the Account page to read the phone's settings again. */
    private void phoneChanged() {
        if (web != null) web.evaluateJavascript("window.dispatchEvent(new Event('nish-phone'))", null);
    }

    private String speaking;

    /** The engines tell no one when they end, so they are asked: quiet for half a second is the end. */
    private void startSpeaking(String id, String text) {
        stopCallSpeech();
        if (web == null || id == null || text == null) return;
        speaking = id;
        Voice.speak(this, text);
        final long began = micNow();
        web.postDelayed(new Runnable() {
            private boolean heard;
            private int quiet;

            @Override
            public void run() {
                if (web == null || !id.equals(speaking)) return;
                if (Voice.isSpeaking()) {
                    heard = true;
                    quiet = 0;
                } else if (heard ? ++quiet >= 3 : micNow() - began > 12_000) {
                    speaking = null;
                    web.evaluateJavascript("window.dispatchEvent(new CustomEvent('nish-speak',{detail:{id:"
                            + org.json.JSONObject.quote(id) + ",type:'" + (heard ? "end" : "error") + "'}}))", null);
                    return;
                }
                web.postDelayed(this, 170);
            }
        }, 170);
    }

    private void stopCallSpeech() {
        if (speaking == null) return;
        speaking = null;
        Voice.stopSpeaking();
    }

    private final DictationSession mic = new DictationSession();
    private String micKey = "";
    private boolean askingDictate;

    private void stopMic() {
        if (!mic.active()) return;
        boolean running = !mic.waiting();
        mic.clear(); // stopListening can synchronously report the old listener's end
        Voice.setHeld(false);
        if (running) Voice.stopListening();
    }

    /** Leaving the app keeps the visible draft but never restarts the microphone. */
    @Override
    protected void onStop() {
        if (speaking != null) { // the page's timers stop out of sight: the call must not talk on alone
            String id = speaking;
            stopCallSpeech();
            if (web != null) web.evaluateJavascript("window.dispatchEvent(new CustomEvent('nish-speak',{detail:{id:"
                    + org.json.JSONObject.quote(id) + ",type:'end'}}))", null);
        }
        if (mic.active()) {
            stopMic();
            micEvent("end", "");
        }
        super.onStop();
    }

    @Override
    protected void onPause() {
        CookieManager.getInstance().flush();
        // out of sight the page's animations and timers stop drawing and waking the phone; the engine works on
        if (web != null) web.onPause();
        super.onPause();
    }

    /** Sends Escape to the topmost open drawer, sheet, dialog or menu; says whether there was one. */
    private static final String CLOSE_TOP = "(function(){var o=[].filter.call(document.querySelectorAll("
            + "'[data-open]:is([role=dialog],[role=alertdialog],[role=menu],[role=listbox])'),"
            + "function(e){return e.getClientRects().length>0});if(!o.length){"
            + "var b=document.querySelector('[data-nish-back]');if(!b||!b.getClientRects().length)return false;b.click();return true}"
            + "var t=o[o.length-1];"
            + "(t.contains(document.activeElement)?document.activeElement:t).dispatchEvent("
            + "new KeyboardEvent('keydown',{key:'Escape',code:'Escape',bubbles:true,cancelable:true}));return true})()";

    /**
     * The composer's mic: it listens until the user taps to finish. A recognizer that ends on its own (a pause, its
     * own time limit) is started again, and what it heard is kept, so a silence never cuts the user off.
     */
    private static long micNow() {
        return android.os.SystemClock.uptimeMillis();
    }

    private void micPartial() {
        micEvent("partial", mic.words.all(), mic.words.keptLength());
    }

    private void micDone() {
        String all = mic.words.all();
        mic.clear();
        Voice.setHeld(false);
        micEvent(all.isEmpty() ? "end" : "final", all);
    }

    private void micError(String message) {
        mic.clear();
        Voice.setHeld(false);
        micEvent("end", message);
    }

    private void micSettled(int run, String text, String error) {
        if (!mic.owns(run)) return;
        if (mic.settle(text, micNow()) && Voice.held && web != null) {
            micPartial();
            micEvent("status", "");
            int gap = mic.token();
            web.postDelayed(() -> {
                if (!mic.owns(gap)) return;
                if (Voice.held && web != null) dictate();
                else micDone();
            }, mic.delayMs());
        } else if (mic.words.isEmpty() && !mic.finishing()) micError(error);
        else micDone();
    }

    private void dictate() {
        if (!mic.waiting()) return;
        if (!Voice.micAllowed(this)) {
            if (!askingDictate) {
                askingDictate = true;
                requestPermissions(new String[]{android.Manifest.permission.RECORD_AUDIO}, ASK_DICTATE);
            }
            return;
        }
        final int run = mic.listen();
        String error = Voice.listen(this, new Voice.Listener() {
            @Override
            public void onPartial(String text) {
                runOnUiThread(() -> {
                    if (!mic.owns(run)) return;
                    mic.partial(text, micNow());
                    micPartial();
                });
            }

            @Override
            public void onFinal(String text) {
                runOnUiThread(() -> micSettled(run, text, null));
            }

            @Override
            public void onEnd(String message) {
                runOnUiThread(() -> micSettled(run, null, message));
            }

            @Override
            public void onLevel(float level) {
                runOnUiThread(() -> {
                    if (mic.owns(run)) micEvent("level", String.valueOf(level));
                });
            }

            @Override
            public void onStatus(String status) {
                runOnUiThread(() -> {
                    if (mic.owns(run)) micEvent("status", status);
                });
            }
        });
        if (error != null && mic.owns(run)) micError(error);
    }

    private void micEvent(String type, String text) {
        micEvent(type, text, -1);
    }

    private void micEvent(String type, String text, int kept) {
        runOnUiThread(() -> {
            if (web == null) return;
            web.evaluateJavascript("window.dispatchEvent(new CustomEvent('nish-mic',{detail:{type:"
                    + org.json.JSONObject.quote(type) + ",session:" + org.json.JSONObject.quote(micKey) + ",text:"
                    + org.json.JSONObject.quote(text == null ? "" : text)
                    + (kept >= 0 ? ",kept:" + kept : "") + "}}))", null);
        });
    }

    @Override
    public void onRequestPermissionsResult(int code, String[] permissions, int[] results) {
        super.onRequestPermissionsResult(code, permissions, results);
        if (code == ASK_DICTATE) {
            askingDictate = false;
            if (!mic.waiting()) return;
            if (results.length > 0 && results[0] == android.content.pm.PackageManager.PERMISSION_GRANTED) dictate();
            else micError(getString(R.string.voice_mic_needed));
            return;
        }
        if (code != ASK_MIC || micRequest == null) return;
        if (results.length > 0 && results[0] == android.content.pm.PackageManager.PERMISSION_GRANTED) {
            micRequest.grant(new String[]{android.webkit.PermissionRequest.RESOURCE_AUDIO_CAPTURE});
        } else {
            micRequest.deny();
        }
        micRequest = null;
    }

    @Override
    protected void onDestroy() {
        save.destroy();
        dropWeb(); // the renderer and the page's memory go with the screen, not with the app
        super.onDestroy();
    }

    /**
     * Applies only the user's explicit Calm screen toggle from NISH Health. Resource-governor memory/load
     * warnings manage background processes independently and never disable WebView animations or transitions.
     */
    private void calm(WebView view) {
        String css = NishPolicy.calmCss(NishHealthActivity.calm(this));
        view.evaluateJavascript("(function(css){var e=document.getElementById('nish-calm');"
                + "if(css){if(!e){e=document.createElement('style');e.id='nish-calm';"
                + "(document.head||document.documentElement).appendChild(e);}if(e.textContent!==css)e.textContent=css;}"
                + "else if(e){e.remove();}})(" + org.json.JSONObject.quote(css) + ")", null);
    }

    private void back() {
        if (web == null) {
            moveTaskToBack(true);
            return;
        }
        web.evaluateJavascript(CLOSE_TOP, closed -> {
            if ("true".equals(closed)) return;
            if (web.canGoBack()) web.goBack();
            else moveTaskToBack(true);
        });
    }

    @Override
    @SuppressWarnings("deprecation")
    public void onBackPressed() {
        back();
    }
}
