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
    private final Handler main = new Handler(Looper.getMainLooper());
    private ScrollView scroll;
    private LinearLayout page;
    private TextView metricLevel, metricRam, metricSwap, metricProcs;
    private TextView state, log;

    /** The user's own choice: the engine's screen without animations, transitions or blur, whatever the load. */
    static boolean calm(Context c) {
        return Nish.prefs(c).getBoolean("calm", false);
    }

    @Override
    protected void onCreate(Bundle saved) {
        super.onCreate(saved);
        NishTheme.applyWindowBars(this);
        scroll = new ScrollView(this);
        scroll.setBackgroundColor(NishTheme.bg(this));
        NishTheme.applyEdgeToEdgeInsets(scroll, false);
        page = new LinearLayout(this);
        page.setOrientation(LinearLayout.VERTICAL);
        page.setPadding(dp(18), dp(14), dp(18), dp(32));
        page.setLayoutDirection(View.LAYOUT_DIRECTION_LOCALE);
        scroll.addView(page);
        setContentView(scroll);
        draw();
    }

    @Override
    protected void onResume() {
        super.onResume();
        NishTheme.applyWindowBars(this);
        if (scroll != null) scroll.setBackgroundColor(NishTheme.bg(this));
        NishGovernor.get(this).addListener(this);
        draw();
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
        page.addView(NishTheme.header(this, getString(R.string.nish_health_title)));
        page.addView(text(getString(R.string.nish_health_intro), 13, NishTheme.muted(this)));

        // 2x2 structured live metrics grid (Governor status, RAM, ZRAM, Linux processes)
        boolean ar = "ar".equals(Ui.locale(this).getLanguage());
        LinearLayout topRow = new LinearLayout(this);
        topRow.setOrientation(LinearLayout.HORIZONTAL);
        metricLevel = metricCard(topRow, ar ? "حالة الجهاز" : "Governor", true);
        metricRam = metricCard(topRow, ar ? "الذاكرة المتاحة" : "Available RAM", false);
        page.addView(topRow, spaced());

        LinearLayout botRow = new LinearLayout(this);
        botRow.setOrientation(LinearLayout.HORIZONTAL);
        metricSwap = metricCard(botRow, ar ? "الضغط (ZRAM)" : "ZRAM Swap", true);
        metricProcs = metricCard(botRow, ar ? "عمليات Linux" : "Linux Processes", false);
        page.addView(botRow, spaced());

        Button stop = button(getString(R.string.nish_emergency_stop), v -> confirmStop());
        stop.setTextColor(NishTheme.err(this));
        page.addView(stop);
        if (NishSafety.stoppedBy(this) != null) {
            page.addView(text(getString(R.string.nish_held_user) + "\n" + NishSafety.stoppedWhy(this), 13, NishTheme.muted(this)));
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
                    : getString(R.string.nish_limit_body, NishProcs.scan().size(), limit), 13, NishTheme.muted(this)));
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

    private TextView metricCard(LinearLayout parent, String label, boolean firstInRow) {
        LinearLayout card = new LinearLayout(this);
        card.setOrientation(LinearLayout.VERTICAL);
        card.setPadding(dp(14), dp(12), dp(14), dp(12));
        card.setBackground(box());
        TextView cap = text(label, 11, NishTheme.muted(this));
        card.addView(cap);
        TextView val = text("—", 16, NishTheme.ink(this));
        val.setTypeface(Ui.sans(this, 600));
        val.setPadding(0, dp(4), 0, 0);
        card.addView(val);
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(0, -2, 1);
        if (firstInRow) lp.setMarginEnd(dp(8));
        parent.addView(card, lp);
        return val;
    }

    private void fill() {
        if (state == null) return;
        NishGovernor gov = NishGovernor.get(this);
        gov.kick();
        NishPolicy.Level lv = gov.level();
        NishPolicy.Sample s = gov.latest();
        boolean ar = "ar".equals(Ui.locale(this).getLanguage());
        if (metricLevel != null) {
            String lvText = lv == NishPolicy.Level.NORMAL ? (ar ? "مستقر" : "Steady")
                    : lv == NishPolicy.Level.ELEVATED ? (ar ? "نشط" : "Elevated")
                    : lv == NishPolicy.Level.WARNING ? (ar ? "تحت ضغط" : "Warning")
                    : lv == NishPolicy.Level.CRITICAL ? (ar ? "حرج" : "Critical")
                    : (ar ? "طوارئ" : "Emergency");
            metricLevel.setText(lvText);
            metricLevel.setTextColor(lv == NishPolicy.Level.NORMAL ? NishTheme.ok(this)
                    : lv.compareTo(NishPolicy.Level.CRITICAL) >= 0 ? NishTheme.err(this)
                    : NishTheme.warn(this));
        }
        if (metricRam != null) {
            metricRam.setText(s != null && s.availMem >= 0 && s.totalMem > 0
                    ? (s.availMem >> 20) + " / " + (s.totalMem >> 20) + " MB" : "—");
        }
        if (metricSwap != null) {
            metricSwap.setText(s != null && s.swapTotal > 0 && s.swapFree >= 0
                    ? ((s.swapTotal - s.swapFree) >> 20) + " / " + (s.swapTotal >> 20) + " MB"
                    : (ar ? "غير متاح" : "N/A"));
        }
        if (metricProcs != null) {
            metricProcs.setText(s != null
                    ? s.processes + (s.childLimit > 0 ? " / " + s.childLimit : "")
                    : "—");
        }
        state.setText(gov.describe());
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
        card.setPadding(dp(16), dp(14), dp(14), dp(14));
        card.setBackground(box());
        LinearLayout words = new LinearLayout(this);
        words.setOrientation(LinearLayout.VERTICAL);
        words.addView(text(name, 15, NishTheme.ink(this)));
        words.addView(text(hint, 12, NishTheme.muted(this)));
        card.addView(words, new LinearLayout.LayoutParams(0, -2, 1));
        Switch s = new Switch(this);
        s.setChecked(checked);
        s.setContentDescription(name);
        s.setOnCheckedChangeListener((v, on) -> toggle.set(on));
        card.addView(s);
        page.addView(card, spaced());
    }

    private void section(int title) {
        TextView t = text(getString(title), 13, NishTheme.muted(this));
        t.setTypeface(Ui.sans(this, 600));
        t.setPadding(0, dp(24), 0, dp(4));
        page.addView(t);
    }

    private TextView mono() {
        TextView t = text("", 11, NishTheme.ink(this));
        t.setTypeface(Ui.mono(this, 400));
        t.setTextIsSelectable(true);
        t.setTextDirection(View.TEXT_DIRECTION_LTR);
        t.setTextAlignment(View.TEXT_ALIGNMENT_VIEW_START);
        t.setLayoutDirection(View.LAYOUT_DIRECTION_LTR);
        t.setPadding(dp(14), dp(12), dp(14), dp(12));
        t.setBackground(box());
        return t;
    }

    private Button button(String label, View.OnClickListener click) {
        Button b = new Button(this);
        b.setText(label);
        b.setAllCaps(false);
        b.setTypeface(Ui.sans(this, 600));
        b.setTextColor(NishTheme.ink(this));
        b.setBackground(box());
        b.setOnClickListener(click);
        b.setLayoutParams(spaced());
        return b;
    }

    private GradientDrawable box() {
        return NishTheme.card(this, 18);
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
