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
public final class NishActivity extends Activity implements NishGovernor.Listener {
    static final int INK = 0xFF000000, IVORY = 0xFFFAF8F2, MUTED = 0xFFA29D92;
    private static final int PICK_FILES = 1, ASK_NOTIFY = 2, ASK_MIC = 3, ASK_DICTATE = 4;

    private FrameLayout root;
    private LinearLayout splash;
    private TextView status, detail, greeting;
    private NishMarkView mark;
    private Button retry, hub;
    private boolean quiet;
    private WebView web;
    private ValueCallback<Uri[]> picking;
    private android.webkit.PermissionRequest micRequest;
    private volatile boolean working;
    private boolean repaired, captured;
    private boolean keyboardMoving;
    private volatile boolean composerFocused;
    private android.graphics.Insets settled;
    private final Runnable settleLate = this::settle;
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
            boolean opening = keyboardMoving && composerFocused && i.bottom > v.getPaddingBottom()
                    && i.left == v.getPaddingLeft() && i.right == v.getPaddingRight();
            settled = i;
            // The page slides its composer up with the keyboard and is cut only once the keyboard is there:
            // cutting it first makes the composer jump and shows an empty strip.
            if (!opening) settle();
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
                int rise = settled == null ? 0 : settled.bottom - root.getPaddingBottom();
                if (keyboardMoving && rise > 0) {
                    long ms = Math.max(0, animation.getDurationMillis());
                    if (web != null) {
                        web.evaluateJavascript("window.__nishKeyboard&&window.__nishKeyboard(" + rise + "," + ms + ")", null);
                    }
                    root.removeCallbacks(settleLate);
                    root.postDelayed(settleLate, ms + 400); // an animation that never ends must not hide the composer
                }
                return bounds;
            }

            @Override
            public WindowInsets onProgress(WindowInsets insets, java.util.List<WindowInsetsAnimation> running) {
                return insets;
            }

            @Override
            public void onEnd(WindowInsetsAnimation animation) {
                if ((animation.getTypeMask() & WindowInsets.Type.ime()) != 0) settle();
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

    /** Gives the page the room the bars and the keyboard leave. */
    private void settle() {
        root.removeCallbacks(settleLate);
        keyboardMoving = false;
        if (settled != null) root.setPadding(settled.left, settled.top, settled.right, settled.bottom);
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
        name.setTypeface(Ui.sans(this, 700));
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
                /** The page moves its own composer with the keyboard; other fields get the room at once. */
                @JavascriptInterface
                public void composerFocus(boolean focused) {
                    composerFocused = focused;
                }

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
                public void micStart() {
                    runOnUiThread(() -> {
                        micHeard.clear();
                        micFinishing = false;
                        micQuiet = 0;
                        micHeardAt = micNow();
                        Voice.setHeld(true); // only the user's tap ends it: no pause or longest recording
                        dictate();
                    });
                }

                @JavascriptInterface
                public void micFinish() {
                    runOnUiThread(() -> {
                        micFinishing = true;
                        if (!dictating || !Voice.engineListening()) { // (finished between two runs: nothing to wait for)
                            micHeard.settle(null, micNow());
                            Voice.setHeld(false);
                            micDone();
                            return;
                        }
                        Voice.finishListening();
                        // (between two runs no recognizer is left to finish: what was heard still lands)
                        if (web != null) web.postDelayed(() -> {
                            if (dictating && micFinishing) {
                                micHeard.settle(null, micNow()); // (the recognizer never settled: what it showed is what was said)
                                Voice.stopListening();
                                micDone();
                            }
                        }, 6000);
                    });
                }

                @JavascriptInterface
                public void micCancel() {
                    runOnUiThread(() -> {
                        micFinishing = true;
                        micHeard.clear();
                        Voice.setHeld(false);
                        Voice.stopListening();
                    });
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

    private boolean dictating;

    /** Out of sight, the microphone closes. */
    @Override
    protected void onStop() {
        if (dictating) {
            micFinishing = true;
            Voice.setHeld(false);
            Voice.stopListening();
        }
        super.onStop();
    }

    @Override
    protected void onPause() {
        CookieManager.getInstance().flush();
        // out of sight the page's animations and timers stop drawing and waking the phone; the engine works on
        if (web != null) web.onPause();
        NishGovernor.get(this).removeListener(this);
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
    private final DictatedText micHeard = new DictatedText();
    private boolean micFinishing;
    /** Runs in a row that heard nothing, and when words last came: only silence, never length, closes the mic. */
    private int micQuiet;
    private long micHeardAt;
    private static final long MIC_SILENCE_MS = 5 * 60_000;

    private static long micNow() {
        return android.os.SystemClock.uptimeMillis();
    }

    /** Listening again after the recognizer stopped by itself; a run that heard nothing waits longer, so a failing one doesn't spin. */
    private void micAgain() {
        micPartial();
        long wait = micQuiet <= 2 ? 250 : Math.min(2000, 250L << Math.min(micQuiet - 2, 3));
        if (web != null) web.postDelayed(() -> {
            if (dictating && !micFinishing && Voice.held) dictate();
        }, wait);
    }

    private void micHeardWords() {
        micQuiet = 0;
        micHeardAt = micNow();
    }

    /** What was heard, and how much of it is settled: the rest may still change. */
    private void micPartial() {
        micEvent("partial", micHeard.all(), micHeard.keptLength());
    }

    private void micDone() {
        dictating = false;
        Voice.setHeld(false);
        String all = micHeard.all();
        micHeard.clear();
        micEvent(all.isEmpty() ? "end" : "final", all);
    }

    private boolean micGoesOn() {
        // (long talks never end it; only minutes of silence do, so a recognizer that fails at once can't loop forever)
        return !micFinishing && Voice.held && web != null && micNow() - micHeardAt < MIC_SILENCE_MS;
    }

    private void dictate() {
        if (!Voice.micAllowed(this)) {
            requestPermissions(new String[]{android.Manifest.permission.RECORD_AUDIO}, ASK_DICTATE);
            return;
        }
        String error = Voice.listen(this, new Voice.Listener() {
            @Override
            public void onPartial(String text) {
                micHeard.partial(text, micNow());
                if (text != null && !text.trim().isEmpty()) micHeardWords();
                micPartial();
            }

            @Override
            public void onFinal(String text) {
                micHeard.settle(text, micNow());
                micHeardWords();
                if (micGoesOn()) {
                    runOnUiThread(NishActivity.this::micAgain);
                    return;
                }
                micDone();
            }

            @Override
            public void onEnd(String message) {
                // Whatever this run showed stays, and while the mic is still on (a pause, the recognizer's own limit,
                // a passing error) it listens again: only the user's tap ends it.
                micHeard.settle(null, micNow());
                micQuiet++;
                if (micGoesOn()) {
                    runOnUiThread(NishActivity.this::micAgain);
                    return;
                }
                if (!micHeard.isEmpty()) {
                    micDone();
                    return;
                }
                dictating = false;
                Voice.setHeld(false);
                micEvent("end", message);
            }

            @Override
            public void onLevel(float level) {
                micEvent("level", String.valueOf(level));
            }

            @Override
            public void onStatus(String status) {
                micEvent("status", status);
            }
        });
        if (error != null) {
            Voice.setHeld(false);
            dictating = false;
            micEvent("end", error);
        } else dictating = true;
    }

    private void micEvent(String type, String text) {
        micEvent(type, text, -1);
    }

    private void micEvent(String type, String text, int kept) {
        runOnUiThread(() -> {
            if (web == null) return;
            web.evaluateJavascript("window.dispatchEvent(new CustomEvent('nish-mic',{detail:{type:"
                    + org.json.JSONObject.quote(type) + ",text:"
                    + org.json.JSONObject.quote(text == null ? "" : text)
                    + (kept >= 0 ? ",kept:" + kept : "") + "}}))", null);
        });
    }

    @Override
    public void onRequestPermissionsResult(int code, String[] permissions, int[] results) {
        super.onRequestPermissionsResult(code, permissions, results);
        if (code == ASK_DICTATE) {
            if (results.length > 0 && results[0] == android.content.pm.PackageManager.PERMISSION_GRANTED) dictate();
            else micEvent("end", "");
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
        dropWeb(); // the renderer and the page's memory go with the screen, not with the app
        super.onDestroy();
    }

    @Override
    public void level(NishPolicy.Level level) {
        load = level;
        if (web != null) calm(web);
    }

    /**
     * The page draws less as the phone struggles. Elevated (common: the engine's share of memory, a low battery, a
     * warm phone) drops the background blur, the costly part. Warning and up, or when the user asked for it, also stop
     * animations and transitions. Slow transform-only motion (the Extensions logos) costs the compositor next to
     * nothing, so stopping it at the first sign of load only made the app look broken. Put back when the load goes.
     */
    private void calm(WebView view) {
        boolean full = load.compareTo(NishPolicy.Level.WARNING) >= 0 || NishHealthActivity.calm(this);
        boolean light = !full && load.compareTo(NishPolicy.Level.ELEVATED) >= 0;
        String css = full
                ? "*,*::before,*::after{animation-duration:0s!important;animation-iteration-count:1!important;"
                + "transition:none!important;backdrop-filter:none!important;-webkit-backdrop-filter:none!important;"
                + "scroll-behavior:auto!important}"
                : light ? "*,*::before,*::after{backdrop-filter:none!important;-webkit-backdrop-filter:none!important}"
                : "";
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
