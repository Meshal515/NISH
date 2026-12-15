package app.buddy.assistant;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.Intent;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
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
    private static final int CARD = 0xFF131210, LINE = 0x24FAF8F2;
    private LinearLayout page;
    /** Extra: add an account of this kind at once, then go back. */
    static final String ADD = "add";
    private boolean onlyAdding;

    @Override
    protected void onCreate(Bundle saved) {
        super.onCreate(saved);
        ScrollView scroll = new ScrollView(this);
        scroll.setBackgroundColor(NishActivity.INK);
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
        String kind = getIntent().getStringExtra(ADD);
        if (saved == null && kind != null && Nish.installed(this)) addAnother(kind);
    }

    /** One more account of a kind: ask what to call it, add it, go back. */
    private void addAnother(String kind) {
        String label = "claude".equals(kind) ? "Claude" : "codex".equals(kind) ? "Codex"
                : "antigravity".equals(kind) ? "Antigravity" : null;
        if (label == null) return;
        JSONObject all = Nish.accounts(this);
        int have = 1;
        for (Iterator<String> ids = all.keys(); ids.hasNext(); ) {
            if (ids.next().startsWith(kind + "-")) have++;
        }
        onlyAdding = true;
        String numbered = label + " " + (have + 1);
        EditText name = new EditText(this);
        name.setHint(R.string.nish_account_name);
        name.setSingleLine(true);
        new AlertDialog.Builder(this)
                .setTitle(R.string.nish_add_account)
                .setView(name)
                .setNegativeButton(android.R.string.cancel, (d, w) -> finish())
                .setOnCancelListener(d -> finish())
                .setPositiveButton(R.string.nish_add, (d, w) -> {
                    String typed = name.getText().toString().trim();
                    add(kind, kind + "-" + (System.currentTimeMillis() / 1000), typed.isEmpty() ? numbered : typed);
                })
                .show();
    }

    @Override
    protected void onResume() {
        super.onResume();
        draw(); // switches can change in Android's settings and come back
    }

    private void draw() {
        page.removeAllViews();
        TextView title = text("NISH Hub", 24, NishActivity.IVORY);
        title.setTypeface(Typeface.DEFAULT_BOLD);
        page.addView(title);
        String newer = Updates.pending(this);
        page.addView(button(newer.isEmpty() ? getString(R.string.update_action)
                        : getString(R.string.update_action) + "  ❗ " + newer,
                v -> Updates.showSheet(this)));

        boolean ready = Nish.installed(this);
        section(R.string.nish_accounts);
        if (!ready) {
            page.addView(text(getString(R.string.nish_accounts_wait), 13, NishActivity.MUTED));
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

        // what an agent must ask about before it does it
        page.addView(button(getString(R.string.nish_app_rules),
                v -> start(new Intent(this, AppPermissionsActivity.class))));
        page.addView(button(getString(R.string.nish_button_rules),
                v -> start(new Intent(this, AppPermissionsActivity.class).putExtra("page", "rules"))));
        page.addView(button(getString(R.string.nish_notification_rules),
                v -> start(new Intent(this, RulesActivity.class))));

        section(R.string.nish_engine);
        page.addView(button(getString(R.string.nish_health_title) + "  ·  " + NishGovernor.get(this).level(),
                v -> start(new Intent(this, NishHealthActivity.class))));
        page.addView(text(getString(NishEngineService.alive ? R.string.nish_engine_running : R.string.nish_engine_off),
                13, NishActivity.MUTED));
        page.addView(button(getString(R.string.nish_restart), v -> {
            NishEngineService.stop(this);
            page.postDelayed(() -> {
                NishSafety.release(this); // the user asked for it: an earlier stop no longer holds
                if (ready && !NishEngineService.start(this)) {
                    Toast.makeText(this, R.string.nish_health_held_run, Toast.LENGTH_LONG).show();
                }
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
        TextView about = text("NISH " + Updates.installed(this) + " · " + getString(R.string.nish_credits), 11, NishActivity.MUTED);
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
        LinearLayout card = card();
        LinearLayout words = new LinearLayout(this);
        words.setOrientation(LinearLayout.VERTICAL);
        words.addView(text(name, 15, NishActivity.IVORY));
        words.addView(text(kind, 12, NishActivity.MUTED));
        card.addView(words, new LinearLayout.LayoutParams(0, -2, 1));
        Button in = new Button(this, null, android.R.attr.borderlessButtonStyle);
        in.setText(R.string.nish_sign_in);
        in.setTextColor(NishActivity.IVORY);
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
                    String display = typed.isEmpty() ? labels[chosen[0]] : typed;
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
                    if (onlyAdding) finish();
                    else draw();
                    return;
                }
                if (failed != null) new AlertDialog.Builder(this).setMessage(failed)
                        .setPositiveButton(android.R.string.ok, null).show();
                else Toast.makeText(this, R.string.nish_added, Toast.LENGTH_LONG).show();
                if (failed == null && onlyAdding) finish();
                else draw();
            });
        }, "nish-account").start();
    }

    private interface Toggle {
        void set(boolean on);
    }

    private void row(String name, String hint, boolean checked, Toggle toggle) {
        LinearLayout card = card();
        LinearLayout words = new LinearLayout(this);
        words.setOrientation(LinearLayout.VERTICAL);
        words.addView(text(name, 15, NishActivity.IVORY));
        words.addView(text(hint, 12, NishActivity.MUTED));
        card.addView(words, new LinearLayout.LayoutParams(0, -2, 1));
        Switch s = new Switch(this);
        s.setChecked(checked);
        s.setContentDescription(name);
        s.setOnCheckedChangeListener((v, on) -> toggle.set(on));
        card.addView(s);
        page.addView(card, spaced());
    }

    private void section(int title) {
        TextView t = text(getString(title), 13, NishActivity.MUTED);
        t.setPadding(0, dp(26), 0, dp(4));
        page.addView(t);
    }

    private Button button(String label, View.OnClickListener click) {
        Button b = new Button(this);
        b.setText(label);
        b.setAllCaps(false);
        b.setTextColor(NishActivity.IVORY);
        b.setBackground(box());
        b.setOnClickListener(click);
        b.setLayoutParams(spaced());
        return b;
    }

    private LinearLayout card() {
        LinearLayout card = new LinearLayout(this);
        card.setOrientation(LinearLayout.HORIZONTAL);
        card.setGravity(android.view.Gravity.CENTER_VERTICAL);
        card.setPadding(dp(16), dp(12), dp(12), dp(12));
        card.setBackground(box());
        return card;
    }

    private GradientDrawable box() {
        GradientDrawable g = new GradientDrawable();
        g.setColor(CARD);
        g.setCornerRadius(dp(14));
        g.setStroke(Math.max(1, dp(1)), LINE);
        return g;
    }

    private LinearLayout.LayoutParams spaced() {
        LinearLayout.LayoutParams p = new LinearLayout.LayoutParams(-1, -2);
        p.topMargin = dp(8);
        return p;
    }

    private TextView text(String s, int sp, int color) {
        TextView t = new TextView(this);
        t.setText(s);
        t.setTextSize(sp);
        t.setTextColor(color);
        t.setTextAlignment(View.TEXT_ALIGNMENT_VIEW_START);
        t.setTypeface(Ui.sans(this, 400));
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
