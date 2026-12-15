package app.buddy.assistant;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Context;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.view.View;
import android.view.WindowInsets;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.Switch;
import android.widget.TextView;
import android.widget.Toast;

/**
 * NISH Health: the governor's level and what it is based on, every process NISH runs, the diagnostics log, and the
 * switches that keep the phone safe: Emergency stop, Safe mode, starting after a restart of the phone, calm effects.
 * Plain views and no web view, so it works in safe mode and on a phone that is struggling.
 */
public final class NishHealthActivity extends Activity implements NishGovernor.Listener {
    private static final int CARD = 0xFF131210, LINE = 0x24FAF8F2, RED = 0xFFE5484D;
    private final Handler main = new Handler(Looper.getMainLooper());
    private LinearLayout page;
    private TextView state, log;

    /** The user's own choice: the engine's screen without animations, transitions or blur, whatever the load. */
    static boolean calm(Context c) {
        return Nish.prefs(c).getBoolean("calm", false);
    }

    @Override
    protected void onCreate(Bundle saved) {
        super.onCreate(saved);
        ScrollView scroll = new ScrollView(this);
        scroll.setBackgroundColor(NishActivity.INK);
        scroll.setOnApplyWindowInsetsListener((v, insets) -> {
            android.graphics.Insets i = insets.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout());
            v.setPadding(i.left, i.top, i.right, i.bottom);
            return WindowInsets.CONSUMED;
        });
        page = new LinearLayout(this);
        page.setOrientation(LinearLayout.VERTICAL);
        page.setPadding(dp(18), dp(18), dp(18), dp(32));
        page.setLayoutDirection(View.LAYOUT_DIRECTION_LOCALE);
        scroll.addView(page);
        setContentView(scroll);
        draw();
    }

    @Override
    protected void onResume() {
        super.onResume();
        NishGovernor.get(this).addListener(this);
        refresh.run();
    }

    @Override
    protected void onPause() {
        NishGovernor.get(this).removeListener(this);
        main.removeCallbacks(refresh);
        super.onPause();
    }

    @Override
    public void level(NishPolicy.Level level) {
        fill();
    }

    /** While open, the numbers follow the governor's looks (it looks every 10–15 s; this only reads its last). */
    private final Runnable refresh = new Runnable() {
        @Override
        public void run() {
            fill();
            main.postDelayed(this, 5000);
        }
    };

    private void draw() {
        page.removeAllViews();
        TextView title = text(getString(R.string.nish_health_title), 24, NishActivity.IVORY);
        title.setTypeface(Typeface.DEFAULT_BOLD);
        page.addView(title);
        page.addView(text(getString(R.string.nish_health_intro), 13, NishActivity.MUTED));

        Button stop = button(getString(R.string.nish_emergency_stop), v -> confirmStop());
        stop.setTextColor(RED);
        page.addView(stop);
        if (NishSafety.stoppedBy(this) != null) {
            page.addView(text(getString(R.string.nish_held_user) + "\n" + NishSafety.stoppedWhy(this), 13, NishActivity.MUTED));
            page.addView(button(getString(R.string.nish_start_again), v -> {
                NishSafety.release(this);
                if (!NishEngineService.start(this)) {
                    Toast.makeText(this, R.string.nish_health_held_run, Toast.LENGTH_LONG).show();
                }
                draw();
            }));
        }

        section(R.string.nish_health_switches);
        row(getString(R.string.nish_safe_title), getString(R.string.nish_safe_hint), NishSafety.safeMode(this), on -> {
            if (on) {
                NishSafety.setSafeMode(this, true, getString(R.string.nish_safe_by_user));
                new Thread(() -> NishSafety.emergencyStop(getApplicationContext(), "user", getString(R.string.nish_safe_by_user)),
                        "nish-safe").start();
            } else {
                NishSafety.setSafeMode(this, false, "");
            }
            main.postDelayed(this::draw, 300);
        });
        row(getString(R.string.nish_autostart), getString(R.string.nish_autostart_hint), NishBoot.autostart(this),
                on -> NishBoot.setAutostart(this, on));
        row(getString(R.string.nish_calm), getString(R.string.nish_calm_hint), calm(this),
                on -> Nish.prefs(this).edit().putBoolean("calm", on).apply());

        if (android.os.Build.VERSION.SDK_INT >= 31) {
            section(R.string.nish_limit_title);
            int limit = NishGovernor.childLimit(this);
            page.addView(text(limit == 0 ? getString(R.string.nish_limit_off)
                    : getString(R.string.nish_limit_body, NishProcs.scan().size(), limit), 13, NishActivity.MUTED));
            if (limit > 0) page.addView(button(getString(R.string.nish_limit_open), v -> developerOptions()));
        }

        section(R.string.nish_health_now);
        state = mono();
        page.addView(state, spaced());
        page.addView(button(getString(R.string.nish_health_copy), v -> copy()));

        section(R.string.nish_health_log);
        log = mono();
        page.addView(log, spaced());
        fill();
    }

    private void fill() {
        if (state == null) return;
        NishGovernor.get(this).kick();
        state.setText(NishGovernor.get(this).describe());
        String tail = NishSafety.tail(this, 6000);
        log.setText(tail.isEmpty() ? getString(R.string.nish_health_log_empty) : tail);
    }

    /** Android's own switch for its limit on child processes; the owner sets it, NISH only opens the page. */
    private void developerOptions() {
        try {
            startActivity(new android.content.Intent(android.provider.Settings.ACTION_APPLICATION_DEVELOPMENT_SETTINGS));
        } catch (android.content.ActivityNotFoundException e) { // hidden until it is unlocked
            Toast.makeText(this, R.string.nish_limit_unlock, Toast.LENGTH_LONG).show();
            startActivity(new android.content.Intent(android.provider.Settings.ACTION_DEVICE_INFO_SETTINGS));
        }
    }

    private void confirmStop() {
        new AlertDialog.Builder(this)
                .setTitle(R.string.nish_emergency_stop)
                .setMessage(R.string.nish_emergency_stop_body)
                .setPositiveButton(R.string.nish_stop, (d, w) -> {
                    Toast.makeText(this, R.string.nish_stopping, Toast.LENGTH_SHORT).show();
                    Context app = getApplicationContext();
                    new Thread(() -> {
                        NishSafety.emergencyStop(app, "user", getString(R.string.nish_stopped_by_you));
                        main.post(() -> {
                            if (!isDestroyed()) draw();
                        });
                    }, "nish-emergency-stop").start();
                })
                .setNegativeButton(android.R.string.cancel, null)
                .show();
    }

    /** Copied only when the user taps it, to paste where they choose. It holds no tokens or keys. */
    private void copy() {
        getSystemService(ClipboardManager.class).setPrimaryClip(ClipData.newPlainText("NISH diagnostics",
                NishSafety.report(this)));
        Toast.makeText(this, R.string.nish_health_copied, Toast.LENGTH_SHORT).show();
    }

    // ------------------------------------------------------------------ views (as NISH Hub's)

    private interface Toggle {
        void set(boolean on);
    }

    private void row(String name, String hint, boolean checked, Toggle toggle) {
        LinearLayout card = new LinearLayout(this);
        card.setOrientation(LinearLayout.HORIZONTAL);
        card.setGravity(android.view.Gravity.CENTER_VERTICAL);
        card.setPadding(dp(16), dp(12), dp(12), dp(12));
        card.setBackground(box());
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

    private TextView mono() {
        TextView t = text("", 11, NishActivity.IVORY);
        t.setTypeface(Typeface.MONOSPACE);
        t.setTextIsSelectable(true);
        t.setTextDirection(View.TEXT_DIRECTION_LTR);
        t.setTextAlignment(View.TEXT_ALIGNMENT_VIEW_START);
        t.setLayoutDirection(View.LAYOUT_DIRECTION_LTR);
        t.setPadding(dp(12), dp(10), dp(12), dp(10));
        t.setBackground(box());
        return t;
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
