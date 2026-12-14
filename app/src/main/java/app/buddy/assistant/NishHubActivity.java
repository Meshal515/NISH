package app.buddy.assistant;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.Intent;
import android.graphics.Typeface;
import android.content.res.ColorStateList;
import android.content.res.Configuration;
import android.graphics.drawable.GradientDrawable;
import android.graphics.drawable.RippleDrawable;
import android.view.Gravity;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.PowerManager;
import android.provider.Settings;
import android.view.View;
import android.view.WindowInsets;
import android.widget.Button;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.Switch;
import android.widget.TextView;
import android.widget.Toast;

import org.json.JSONObject;

import java.util.Iterator;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicReference;

/** Accounts, what the agents may do with the phone, and the engine. */
public final class NishHubActivity extends Activity {
    private int ink, canvas, muted, surface;
    private boolean dark;
    private LinearLayout page;

    @Override
    protected void onCreate(Bundle saved) {
        super.onCreate(saved);
        dark = (getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK)
                == Configuration.UI_MODE_NIGHT_YES;
        ink = dark ? NishActivity.IVORY : 0xFF12110E;
        canvas = dark ? NishActivity.INK : 0xFFFDF8EE;
        muted = dark ? NishActivity.MUTED : 0xFF665F55;
        surface = dark ? 0xFF171614 : 0xFFF1EADC;
        android.view.WindowInsetsController bars = getWindow().getInsetsController();
        int light = android.view.WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS
                | android.view.WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS;
        if (bars != null) bars.setSystemBarsAppearance(dark ? 0 : light, light);
        ScrollView scroll = new ScrollView(this);
        scroll.setBackgroundColor(canvas);
        scroll.setOnApplyWindowInsetsListener((v, insets) -> {
            android.graphics.Insets i = insets.getInsets(WindowInsets.Type.systemBars()
                    | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
            v.setPadding(i.left, i.top, i.right, i.bottom);
            return WindowInsets.CONSUMED;
        });
        page = new LinearLayout(this);
        page.setOrientation(LinearLayout.VERTICAL);
        page.setPadding(dp(18), dp(18), dp(18), dp(32));
        page.setLayoutDirection(View.LAYOUT_DIRECTION_LOCALE);
        scroll.addView(page);
        setContentView(scroll);
    }

    @Override
    protected void onResume() {
        super.onResume();
        draw(); // switches can change in Android's settings and come back
    }

    private void draw() {
        page.removeAllViews();
        LinearLayout header = rowLayout();
        TextView title = text(getString(R.string.nish_hub), 23, ink);
        title.setTypeface(Typeface.DEFAULT_BOLD);
        title.setAccessibilityHeading(true);
        header.addView(title, new LinearLayout.LayoutParams(0, -2, 1));
        Button close = new Button(this, null, android.R.attr.borderlessButtonStyle);
        close.setText(R.string.nish_done);
        close.setTextColor(ink);
        close.setAllCaps(false);
        close.setMinHeight(dp(48));
        close.setOnClickListener(v -> finish());
        header.addView(close);
        page.addView(header);
        String newer = Updates.pending(this);
        page.addView(button(newer.isEmpty() ? getString(R.string.update_action)
                        : getString(R.string.update_action) + "  ·  " + newer,
                v -> Updates.showSheet(this)));

        boolean ready = Nish.installed(this);
        section(R.string.nish_accounts);
        if (!ready) {
            page.addView(text(getString(R.string.nish_accounts_wait), 13, muted));
        } else {
            JSONObject all = Nish.accounts(this);
            account("Claude", getString(R.string.nish_main_account), "claude auth login");
            for (Iterator<String> ids = all.keys(); ids.hasNext(); ) {
                String id = ids.next();
                JSONObject a = all.optJSONObject(id);
                if (a == null || "claudeAgent".equals(id) || !a.optBoolean("enabled", true)) continue;
                String driver = a.optString("driver"), home = "/root/.nish/accounts/" + id;
                String login = "claudeAgent".equals(driver) ? "CLAUDE_CONFIG_DIR=" + home + " claude auth login"
                        : "codex".equals(driver) ? "CODEX_HOME=" + home + " codex login --device-auth"
                        : "antigravity".equals(driver) ? "HOME=" + home + " /root/.local/bin/agy" : null;
                if (login != null) account(a.optString("displayName", id), driver.replace("Agent", ""), login);
            }
            page.addView(button(getString(R.string.nish_add_account), v -> addAccount()));
        }

        section(R.string.nish_phone);
        row(getString(R.string.nish_control), getString(R.string.nish_control_hint), BuddyService.get() != null,
                on -> accessibility());
        row(getString(R.string.nish_installs), getString(R.string.nish_installs_hint), Prefs.devMode(this), on -> {
            Prefs.setDevMode(this, on);
            draw();
        });
        row(getString(R.string.nish_hidden), getString(R.string.nish_hidden_hint),
                Background.setUp(this) && Prefs.outsideBackground(this), on -> {
                    if (on && !Background.setUp(this)) start(new Intent(this, BackgroundActivity.class));
                    Prefs.setOutsideBackground(this, on);
                    draw();
                });
        row(getString(R.string.nish_shell), getString(R.string.nish_shell_hint),
                Background.setUp(this) && Prefs.phoneShell(this), on -> {
                    if (on && !Background.setUp(this)) start(new Intent(this, BackgroundActivity.class));
                    Prefs.setPhoneShell(this, on);
                    draw();
                });
        boolean unrestricted = getSystemService(PowerManager.class).isIgnoringBatteryOptimizations(getPackageName());
        row(getString(R.string.nish_battery), getString(R.string.nish_battery_hint), unrestricted,
                on -> start(on ? new Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS,
                        Uri.parse("package:" + getPackageName()))
                        : new Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS)));

        section(R.string.nish_rules);
        // what an agent must ask about before it does it
        page.addView(button(getString(R.string.nish_app_rules),
                v -> start(new Intent(this, AppPermissionsActivity.class))));
        page.addView(button(getString(R.string.nish_button_rules),
                v -> start(new Intent(this, AppPermissionsActivity.class).putExtra("page", "rules"))));
        page.addView(button(getString(R.string.nish_notification_rules),
                v -> start(new Intent(this, RulesActivity.class))));

        section(R.string.nish_engine);
        page.addView(text(getString(NishEngineService.alive ? R.string.nish_engine_running : R.string.nish_engine_off),
                13, muted));
        page.addView(button(getString(R.string.nish_restart), v -> {
            NishEngineService.stop(this);
            page.postDelayed(() -> {
                if (ready) NishEngineService.start(this);
                draw();
            }, 2500);
        }));
        page.addView(button(getString(R.string.nish_repair), v -> {
            Nish.prefs(this).edit().putBoolean("paired", false).apply();
            startActivity(new Intent(this, NishActivity.class)
                    .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TASK));
        }));
        page.addView(button(getString(R.string.nish_terminal), v -> start(new Intent(this, TerminalActivity.class))));
        // the licences of what NISH is built from ask to be named where it is used
        TextView about = text("NISH " + Updates.installed(this) + " · " + getString(R.string.nish_credits), 12, muted);
        about.setPadding(0, dp(28), 0, 0);
        page.addView(about);
    }

    /** Android greys the switch out for apps installed from a file until "Allow restricted settings": say how. */
    private void accessibility() {
        Intent settings = new Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS);
        if (Build.VERSION.SDK_INT < 33 || BuddyService.get() != null) {
            start(settings);
            return;
        }
        new AlertDialog.Builder(this)
                .setTitle(R.string.nish_control)
                .setMessage(R.string.onboarding_access_restricted_steps)
                .setPositiveButton(R.string.nish_open_access, (d, w) -> start(settings))
                .setNeutralButton(R.string.nish_app_info, (d, w) -> start(new Intent(
                        Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + getPackageName()))))
                .setOnCancelListener(d -> draw())
                .show();
    }

    private void account(String name, String kind, String login) {
        LinearLayout card = rowLayout();
        LinearLayout words = new LinearLayout(this);
        words.setOrientation(LinearLayout.VERTICAL);
        words.addView(text(name, 16, ink));
        words.addView(text(kind, 13, muted));
        card.addView(words, new LinearLayout.LayoutParams(0, -2, 1));
        Button in = new Button(this, null, android.R.attr.borderlessButtonStyle);
        in.setText(R.string.nish_sign_in);
        in.setTextColor(ink);
        in.setContentDescription(getString(R.string.nish_sign_in) + " · " + name);
        in.setMinHeight(dp(48));
        in.setAllCaps(false);
        in.setOnClickListener(v -> start(new Intent(this, TerminalActivity.class).putExtra("run", login)));
        card.addView(in);
        page.addView(card, spaced());
    }

    private void addAccount() {
        String[] kinds = {"claude", "codex", "antigravity"};
        String[] labels = {"Claude", "Codex", "Antigravity"};
        int[] chosen = {0};
        EditText name = new EditText(this);
        name.setHint(R.string.nish_account_name);
        name.setSingleLine(true);
        new AlertDialog.Builder(this)
                .setTitle(R.string.nish_add_account)
                .setSingleChoiceItems(labels, 0, (d, which) -> chosen[0] = which)
                .setView(name)
                .setNegativeButton(android.R.string.cancel, null)
                .setPositiveButton(R.string.nish_add, (d, w) -> {
                    String kind = kinds[chosen[0]];
                    String typed = name.getText().toString().trim();
                    String display = typed.isEmpty() ? labels[chosen[0]] : labels[chosen[0]] + " · " + typed;
                    add(kind, kind + "-" + (System.currentTimeMillis() / 1000), display);
                })
                .show();
    }

    private void add(String kind, String id, String display) {
        AtomicReference<Process> running = new AtomicReference<>();
        AtomicBoolean cancelled = new AtomicBoolean();
        AlertDialog wait = new AlertDialog.Builder(this).setMessage(R.string.nish_adding).setCancelable(false)
                .setNegativeButton(android.R.string.cancel, (d, w) -> {
                    cancelled.set(true);
                    Process p = running.get();
                    if (p != null) new Thread(() -> Linux.killTree(p), "nish-cancel").start();
                }).show();
        android.content.Context app = getApplicationContext();
        new Thread(() -> {
            String error;
            try {
                error = Nish.addAccount(app, kind, id, display, running);
            } catch (Exception e) {
                error = String.valueOf(e.getMessage());
            }
            String failed = error;
            runOnUiThread(() -> {
                if (isDestroyed()) return;
                wait.dismiss();
                if (cancelled.get()) {
                    draw();
                    return;
                }
                if (failed != null) new AlertDialog.Builder(this).setMessage(failed)
                        .setPositiveButton(android.R.string.ok, null).show();
                else Toast.makeText(this, R.string.nish_added, Toast.LENGTH_LONG).show();
                draw();
            });
        }, "nish-account").start();
    }

    private interface Toggle {
        void set(boolean on);
    }

    private void row(String name, String hint, boolean checked, Toggle toggle) {
        LinearLayout card = rowLayout();
        LinearLayout words = new LinearLayout(this);
        words.setOrientation(LinearLayout.VERTICAL);
        words.addView(text(name, 16, ink));
        words.addView(text(hint, 13, muted));
        card.addView(words, new LinearLayout.LayoutParams(0, -2, 1));
        Switch s = new Switch(this);
        s.setMinWidth(dp(48));
        s.setMinHeight(dp(48));
        s.setChecked(checked);
        int[][] states = {{android.R.attr.state_checked}, {}};
        s.setTrackTintList(new ColorStateList(states, new int[]{ink, dark ? 0xFF514F49 : 0xFFBDB6AA}));
        s.setThumbTintList(new ColorStateList(states, new int[]{canvas, dark ? 0xFFE8E5DA : 0xFFFFFFFF}));
        s.setContentDescription(name + ". " + hint);
        words.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_NO_HIDE_DESCENDANTS);
        s.setOnCheckedChangeListener((v, on) -> toggle.set(on));
        card.addView(s);
        card.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_NO);
        card.setOnClickListener(v -> s.performClick());
        page.addView(card, spaced());
    }

    private void section(int title) {
        TextView heading = text(getString(title), 18, ink);
        heading.setAccessibilityHeading(true);
        heading.setTypeface(Typeface.create("sans-serif-medium", Typeface.NORMAL));
        heading.setPaddingRelative(0, dp(28), 0, dp(6));
        page.addView(heading);
    }

    private Button button(String label, View.OnClickListener click) {
        Button action = new Button(this);
        action.setText(label);
        action.setAllCaps(false);
        action.setTextSize(15);
        action.setTextColor(ink);
        action.setGravity(Gravity.START | Gravity.CENTER_VERTICAL);
        action.setPaddingRelative(dp(16), dp(12), dp(16), dp(12));
        action.setMinHeight(dp(50));
        GradientDrawable shape = new GradientDrawable();
        shape.setColor(surface);
        shape.setCornerRadius(dp(14));
        action.setBackground(new RippleDrawable(ColorStateList.valueOf(
                dark ? 0x22FFFFFF : 0x18000000), shape, null));
        action.setStateListAnimator(null);
        action.setElevation(0);
        action.setOnClickListener(click);
        action.setLayoutParams(spaced());
        return action;
    }

    private LinearLayout rowLayout() {
        LinearLayout row = new LinearLayout(this);
        row.setOrientation(LinearLayout.HORIZONTAL);
        row.setGravity(Gravity.CENTER_VERTICAL);
        row.setPaddingRelative(0, dp(6), 0, dp(6));
        return row;
    }

    private LinearLayout.LayoutParams spaced() {
        LinearLayout.LayoutParams p = new LinearLayout.LayoutParams(-1, -2);
        p.topMargin = dp(6);
        return p;
    }

    private TextView text(String s, int sp, int color) {
        TextView t = new TextView(this);
        t.setText(s);
        t.setTextSize(sp);
        t.setLineSpacing(0, 1.12f);
        t.setTextColor(color);
        t.setTextAlignment(View.TEXT_ALIGNMENT_VIEW_START);
        return t;
    }

    private int dp(int v) {
        return Math.round(v * getResources().getDisplayMetrics().density);
    }

    private void start(Intent i) {
        try {
            startActivity(i);
        } catch (android.content.ActivityNotFoundException e) {
            Toast.makeText(this, String.valueOf(e.getMessage()), Toast.LENGTH_LONG).show();
        }
    }
}
