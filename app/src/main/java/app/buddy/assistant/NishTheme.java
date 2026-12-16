package app.buddy.assistant;

import android.app.Activity;
import android.content.Context;
import android.graphics.Color;
import android.graphics.drawable.ColorDrawable;
import android.graphics.drawable.GradientDrawable;
import android.view.Gravity;
import android.view.View;
import android.view.Window;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.widget.ImageButton;
import android.widget.LinearLayout;
import android.widget.TextView;

/**
 * Shared OLED Dark / Warm Ivory Light palette, modern WindowInsetsController system bars,
 * edge-to-edge inset helper, and NISH native header/card builders for Android shell activities.
 * Syncs with {@link Prefs#themeMode(Context)} and {@link Theme} so WebView and native screens
 * always share one appearance.
 */
final class NishTheme {
    private static final int DARK_BG = 0xFF080808;
    private static final int DARK_SURFACE = 0xFF151515;
    private static final int DARK_RAISED = 0xFF202020;
    private static final int DARK_INK = 0xFFFAF8F2;
    private static final int DARK_MUTED = 0xFFA29D92;
    private static final int DARK_LINE = 0x22FAF8F2;
    private static final int DARK_MARK_GHOST = 0xFF1C1C1B;

    private static final int LIGHT_BG = 0xFFFAF8F2;
    private static final int LIGHT_SURFACE = 0xFFF0ECE1;
    private static final int LIGHT_RAISED = 0xFFE9E5DA;
    private static final int LIGHT_INK = 0xFF12110E;
    private static final int LIGHT_MUTED = 0xFF6B655B;
    private static final int LIGHT_LINE = 0x1F12110E;
    private static final int LIGHT_MARK_GHOST = 0xFFDFDBD0;

    static final int OK_DARK = 0xFF5CC08A, OK_LIGHT = 0xFF1F8A55;
    static final int WARN_DARK = 0xFFF5B759, WARN_LIGHT = 0xFFB86E00;
    static final int ERR_DARK = 0xFFE5484D, ERR_LIGHT = 0xFFC53030;

    private NishTheme() {
    }

    static boolean isDark(Context c) {
        return Theme.isDark(c);
    }

    static int bg(Context c) {
        return isDark(c) ? DARK_BG : LIGHT_BG;
    }

    static int surface(Context c) {
        return isDark(c) ? DARK_SURFACE : LIGHT_SURFACE;
    }

    static int raised(Context c) {
        return isDark(c) ? DARK_RAISED : LIGHT_RAISED;
    }

    static int ink(Context c) {
        return isDark(c) ? DARK_INK : LIGHT_INK;
    }

    static int muted(Context c) {
        return isDark(c) ? DARK_MUTED : LIGHT_MUTED;
    }

    static int line(Context c) {
        return isDark(c) ? DARK_LINE : LIGHT_LINE;
    }

    static int markGhost(Context c) {
        return isDark(c) ? DARK_MARK_GHOST : LIGHT_MARK_GHOST;
    }

    static int ok(Context c) {
        return isDark(c) ? OK_DARK : OK_LIGHT;
    }

    static int warn(Context c) {
        return isDark(c) ? WARN_DARK : WARN_LIGHT;
    }

    static int err(Context c) {
        return isDark(c) ? ERR_DARK : ERR_LIGHT;
    }

    /** Persists a WebView-driven appearance ("dark", "light", or "system") and syncs Theme/Bubble. */
    static void sync(Context c, String mode) {
        String normalized = "light".equals(mode) ? "light"
                : "dark".equals(mode) ? "dark"
                : "system";
        if (normalized.equals(Prefs.themeMode(c))) return;
        Prefs.setThemeMode(c, normalized);
        Theme.changed(c);
    }

    /** Configures edge-to-edge window background and system bar icon contrast using WindowInsetsController. */
    static void applyWindowBars(Activity a) {
        applyWindowBars(a, isDark(a), bg(a));
    }

    /** Variant for activities with a fixed background (e.g. dark TerminalActivity). */
    static void applyWindowBars(Activity a, boolean darkBackground, int backgroundColor) {
        Window w = a.getWindow();
        if (w == null) return;
        w.setBackgroundDrawable(new ColorDrawable(backgroundColor));
        View decor = w.getDecorView();
        if (decor == null) return;
        WindowInsetsController ctrl = w.getInsetsController();
        if (ctrl == null) return;
        int mask = WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS
                | WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS;
        ctrl.setSystemBarsAppearance(darkBackground ? 0 : mask, mask);
    }

    /** Applies modern WindowInsets padding (system bars + cutout, plus optional IME). */
    static void applyEdgeToEdgeInsets(View v, boolean includeIme) {
        int types = WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout()
                | (includeIme ? WindowInsets.Type.ime() : 0);
        v.setOnApplyWindowInsetsListener((view, insets) -> {
            android.graphics.Insets i = insets.getInsets(types);
            view.setPadding(i.left, i.top, i.right, i.bottom);
            return WindowInsets.CONSUMED;
        });
        v.requestApplyInsets();
    }

    static GradientDrawable card(Context c, float radiusDp) {
        GradientDrawable g = new GradientDrawable();
        g.setColor(surface(c));
        g.setCornerRadius(radiusDp * c.getResources().getDisplayMetrics().density);
        g.setStroke(Math.max(1, Ui.dp(c, 1)), line(c));
        return g;
    }

    static GradientDrawable pill(Context c, int fillColor, int strokeColor) {
        GradientDrawable g = new GradientDrawable();
        g.setColor(fillColor);
        g.setCornerRadius(Ui.dp(c, 999));
        if (strokeColor != Color.TRANSPARENT) g.setStroke(Math.max(1, Ui.dp(c, 1)), strokeColor);
        return g;
    }

    /** Clean RTL-aware NISH top bar with a 44dp circular back button and weighted title. */
    static LinearLayout header(Activity a, String titleText) {
        LinearLayout bar = new LinearLayout(a);
        bar.setOrientation(LinearLayout.HORIZONTAL);
        bar.setGravity(Gravity.CENTER_VERTICAL);
        bar.setLayoutDirection(View.LAYOUT_DIRECTION_LOCALE);
        bar.setPaddingRelative(0, Ui.dp(a, 2), 0, Ui.dp(a, 12));

        ImageButton back = new ImageButton(a);
        back.setImageResource(R.drawable.ms_arrow_back);
        back.setColorFilter(ink(a));
        back.setBackground(pill(a, surface(a), line(a)));
        back.setContentDescription(a.getString(R.string.perms_back));
        back.setScaleType(ImageButton.ScaleType.CENTER_INSIDE);
        back.setPadding(Ui.dp(a, 10), Ui.dp(a, 10), Ui.dp(a, 10), Ui.dp(a, 10));
        back.setOnClickListener(v -> a.finish());
        LinearLayout.LayoutParams bp = new LinearLayout.LayoutParams(Ui.dp(a, 42), Ui.dp(a, 42));
        bp.setMarginEnd(Ui.dp(a, 12));
        bar.addView(back, bp);

        TextView title = new TextView(a);
        title.setText(titleText);
        title.setTextSize(22);
        title.setTextColor(ink(a));
        title.setTypeface(Ui.sans(a, 600));
        bar.addView(title, new LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1));
        return bar;
    }
}
