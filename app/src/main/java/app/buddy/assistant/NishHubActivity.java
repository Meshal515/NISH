package app.buddy.assistant;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.Intent;
import android.graphics.drawable.GradientDrawable;
import android.os.Bundle;
import android.os.PowerManager;
import android.view.View;
import android.view.WindowInsets;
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

/** What the agents may do with the phone, and the engine; also adds an account when asked (ADD). */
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

    /**
     * Seen while the engine is down (from the start screen): what the agents may do with the phone, and the
     * engine. With the engine up, the same settings live on the Account page, beside accounts and updates.
     */
    private void draw() {
        page.removeAllViews();
        TextView title = text(getString(R.string.nish_phone), 24, NishActivity.IVORY);
        title.setTypeface(Ui.sans(this, 600));
        page.addView(title);
        boolean ready = Nish.installed(this);

        row(getString(R.string.nish_control), getString(R.string.nish_control_hint), BuddyService.get() != null,
                on -> NishPhone.control(this));
        row(getString(R.string.nish_installs), getString(R.string.nish_installs_hint), Prefs.devMode(this), on -> {
            NishPhone.set(this, "installs", on);
            draw();
        });
        row(getString(R.string.nish_hidden), getString(R.string.nish_hidden_hint),
                Background.setUp(this) && Prefs.outsideBackground(this), on -> {
                    NishPhone.set(this, "hidden", on);
                    draw();
                });
        row(getString(R.string.nish_shell), getString(R.string.nish_shell_hint),
                Background.setUp(this) && Prefs.phoneShell(this), on -> {
                    NishPhone.set(this, "shell", on);
                    draw();
                });
        boolean unrestricted = getSystemService(PowerManager.class).isIgnoringBatteryOptimizations(getPackageName());
        row(getString(R.string.nish_battery), getString(R.string.nish_battery_hint), unrestricted,
                on -> NishPhone.set(this, "battery", on));

        // what an agent must ask about before it does it
        section(R.string.nish_ask_first);
        link(getString(R.string.nish_app_rules), v -> NishPhone.open(this, "appRules"));
        link(getString(R.string.nish_button_rules), v -> NishPhone.open(this, "buttonRules"));
        link(getString(R.string.nish_notification_rules), v -> NishPhone.open(this, "notificationRules"));

        section(R.string.nish_engine);
        page.addView(text(getString(NishEngineService.alive ? R.string.nish_engine_running : R.string.nish_engine_off),
                13, NishActivity.MUTED));
        link(getString(R.string.nish_health_title) + "  ·  " + NishGovernor.get(this).level(),
                v -> NishPhone.open(this, "health"));
        link(getString(R.string.nish_restart), v -> {
            NishEngineService.stop(this);
            page.postDelayed(() -> {
                NishSafety.release(this); // the user asked for it: an earlier stop no longer holds
                if (ready && !NishEngineService.start(this)) {
                    Toast.makeText(this, R.string.nish_health_held_run, Toast.LENGTH_LONG).show();
                }
                draw();
            }, 2500);
        });
        link(getString(R.string.nish_repair), v -> {
            Nish.prefs(this).edit().putBoolean("paired", false).apply();
            startActivity(new Intent(this, NishActivity.class)
                    .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TASK));
        });
        link(getString(R.string.nish_terminal), v -> NishPhone.open(this, "terminal"));
        TextView about = text("NISH " + Updates.installed(this), 11, NishActivity.MUTED);
        about.setPadding(0, dp(28), 0, 0);
        page.addView(about);
    }

    /** A line that leads somewhere: its label, and an arrow that points the way the language reads. */
    private void link(String label, View.OnClickListener click) {
        LinearLayout line = new LinearLayout(this);
        line.setGravity(android.view.Gravity.CENTER_VERTICAL);
        line.setMinimumHeight(dp(52));
        line.setPadding(dp(16), 0, dp(14), 0);
        line.setBackground(box());
        line.setClickable(true);
        line.setOnClickListener(click);
        line.addView(text(label, 15, NishActivity.IVORY), new LinearLayout.LayoutParams(0, -2, 1));
        boolean rtl = getResources().getConfiguration().getLayoutDirection() == View.LAYOUT_DIRECTION_RTL;
        line.addView(text(rtl ? "‹" : "›", 20, NishActivity.MUTED));
        page.addView(line, spaced());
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
}
