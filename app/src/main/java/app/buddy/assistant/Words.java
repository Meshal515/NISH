package app.buddy.assistant;

import android.content.Context;
import android.graphics.Canvas;
import android.graphics.PixelFormat;
import android.graphics.Rect;
import android.text.Layout;
import android.text.StaticLayout;
import android.text.TextPaint;
import android.view.Gravity;
import android.view.View;
import android.view.WindowManager;
import android.view.accessibility.AccessibilityNodeInfo;
import android.view.accessibility.AccessibilityWindowInfo;

import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * What the agent says while the person is in another app: plain words on the screen, no box, in the place that hides the
 * least of what is there. Touches go through. It reads the screen for its free places off the main thread, and draws
 * ivory letters with an ink edge, which stay readable on any app. Main thread, except where said.
 */
final class Words {
    private static final int MARGIN = 14, MAX_NODES = 400;
    private final BuddyService svc;
    private final WindowManager wm;
    private final ExecutorService looker = Executors.newSingleThreadExecutor(r -> new Thread(r, "words-spot"));
    private final float dp;
    private Letters view;
    private WindowManager.LayoutParams lp;
    private String text;
    private int turn;

    Words(BuddyService svc, WindowManager wm) {
        this.svc = svc;
        this.wm = wm;
        dp = svc.getResources().getDisplayMetrics().density;
    }

    /** Shows words; avoid: the circle, in screen pixels (null: nothing to keep away from). */
    void say(String said, Rect avoid) {
        String next = said == null ? "" : said.trim();
        if (next.isEmpty()) {
            hide();
            return;
        }
        if (next.equals(text)) return;
        text = next;
        final int mine = ++turn;
        final Rect screen = wm.getCurrentWindowMetrics().getBounds();
        final android.graphics.Insets bars = wm.getCurrentWindowMetrics().getWindowInsets()
                .getInsetsIgnoringVisibility(android.view.WindowInsets.Type.systemBars());
        final Rect free = new Rect(px(MARGIN), bars.top + px(6), screen.width() - px(MARGIN), screen.height() - bars.bottom - px(MARGIN));
        final TextPaint paint = paint();
        looker.execute(() -> {
            List<int[]> things = look();
            if (avoid != null) things.add(new int[]{avoid.left, avoid.top, avoid.right, avoid.bottom, 60});
            StaticLayout best = null;
            int[] at = null;
            double least = Double.MAX_VALUE;
            float line = Layout.getDesiredWidth(next, paint);
            for (float part : new float[]{0.86f, 0.66f, 0.48f}) {
                int w = Math.min(free.width(), Math.min((int) Math.ceil(line) + px(2), (int) (screen.width() * part)));
                StaticLayout l = StaticLayout.Builder.obtain(next, 0, next.length(), paint, w)
                        .setTextDirection(android.text.TextDirectionHeuristics.FIRSTSTRONG_LTR)
                        .setLineSpacing(0, 1.12f).setMaxLines(6).setEllipsize(android.text.TextUtils.TruncateAt.END).build();
                double[] cost = new double[1];
                int[] p = spot(free, w, l.getHeight(), things, screen, cost, 12 * dp);
                if (cost[0] < least - 1) {
                    least = cost[0];
                    best = l;
                    at = p;
                }
                if (w >= Math.ceil(line)) break; // one line already: narrower only stacks it
            }
            final StaticLayout chosen = best;
            final int[] place = at;
            svc.mainHandler().post(() -> {
                if (mine == turn && chosen != null) put(chosen, place[0], place[1]);
            });
        });
    }

    void hide() {
        if (text == null && view == null) return;
        text = null;
        turn++;
        final View gone = view;
        view = null;
        if (gone == null) return;
        gone.animate().alpha(0f).setDuration(160).withEndAction(() -> {
            try {
                wm.removeView(gone);
            } catch (Exception ignored) {
            }
        }).start();
    }

    /**
     * The left and top of the place for w × h that covers the least: things are {left, top, right, bottom, weight}.
     * Pure, so it can be tested without a phone.
     */
    static int[] spot(Rect free, int w, int h, List<int[]> things, Rect screen, double[] cost, double step) {
        int[] best = {free.left, free.top};
        double least = Double.MAX_VALUE;
        double cx = screen.width() / 2.0, cy = screen.height() * 0.62;
        for (double y = free.top; y <= Math.max(free.top, free.bottom - h); y += step) {
            for (double x = free.left; x <= Math.max(free.left, free.right - w); x += step) {
                double c = Math.hypot(x + w / 2.0 - cx, y + h / 2.0 - cy) * 0.12; // free places being equal, a calm middle
                for (int[] t : things) {
                    double ox = Math.min(x + w, t[2]) - Math.max(x, t[0]), oy = Math.min(y + h, t[3]) - Math.max(y, t[1]);
                    if (ox > 0 && oy > 0) c += ox * oy / 90.0 * t[4];
                }
                if (c < least) {
                    least = c;
                    best = new int[]{(int) x, (int) y};
                }
            }
        }
        cost[0] = least;
        return best;
    }

    /** Everything a person looks at or presses on the screen now, with how much it matters. Off the main thread. */
    private List<int[]> look() {
        List<int[]> out = new ArrayList<>();
        try {
            int[] left = {MAX_NODES};
            for (AccessibilityWindowInfo w : svc.getWindows()) {
                if (w.getType() == AccessibilityWindowInfo.TYPE_ACCESSIBILITY_OVERLAY) continue;
                AccessibilityNodeInfo root = w.getRoot();
                if (root != null) add(root, out, left, 0);
            }
        } catch (RuntimeException ignored) { // the app in front changed while it was read: what was seen will do
        }
        return out;
    }

    private static void add(AccessibilityNodeInfo n, List<int[]> out, int[] left, int depth) {
        if (n == null || depth > 40 || left[0]-- <= 0 || !n.isVisibleToUser()) return;
        boolean leaf = n.getChildCount() == 0;
        boolean said = n.getText() != null && n.getText().length() > 0;
        if (said || leaf && (n.isClickable() || n.getContentDescription() != null)) {
            Rect r = new Rect();
            n.getBoundsInScreen(r);
            if (!r.isEmpty()) out.add(new int[]{r.left, r.top, r.right, r.bottom, n.isClickable() || n.isEditable() ? 6 : said ? 4 : 1});
        }
        for (int i = 0; i < n.getChildCount(); i++) add(n.getChild(i), out, left, depth + 1);
    }

    private TextPaint paint() {
        TextPaint p = new TextPaint(TextPaint.ANTI_ALIAS_FLAG);
        p.setTextSize(Prefs.wordsSize(svc) * svc.getResources().getDisplayMetrics().scaledDensity);
        p.setTypeface(Ui.sans(svc, 600));
        return p;
    }

    private void put(StaticLayout l, int x, int y) {
        int edge = px(6);
        boolean fresh = view == null;
        if (fresh) {
            view = new Letters(svc);
            lp = new WindowManager.LayoutParams(0, 0, WindowManager.LayoutParams.TYPE_ACCESSIBILITY_OVERLAY,
                    WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE | WindowManager.LayoutParams.FLAG_NOT_TOUCHABLE
                            | WindowManager.LayoutParams.FLAG_LAYOUT_NO_LIMITS | WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN,
                    PixelFormat.TRANSLUCENT);
            lp.gravity = Gravity.TOP | Gravity.LEFT;
        }
        view.show(l, edge, Prefs.wordsColor(svc));
        lp.width = l.getWidth() + edge * 2;
        lp.height = l.getHeight() + edge * 2;
        lp.x = x - edge;
        lp.y = y - edge;
        try {
            if (fresh) {
                view.setAlpha(0f);
                wm.addView(view, lp);
                view.animate().alpha(1f).setDuration(200).start();
            } else wm.updateViewLayout(view, lp);
            view.announceForAccessibility(text);
        } catch (RuntimeException e) { // the service restarted meanwhile: its window token is gone
            view = null;
        }
    }

    private int px(float v) {
        return Math.round(v * dp);
    }

    /** The letters with an edge of ink round them. */
    private static final class Letters extends View {
        private StaticLayout layout;
        private int edge, color;

        Letters(Context c) {
            super(c);
        }

        void show(StaticLayout l, int edge, int color) {
            layout = l;
            this.edge = edge;
            this.color = color;
            invalidate();
        }

        @Override
        protected void onDraw(Canvas c) {
            if (layout == null) return;
            c.translate(edge, edge);
            TextPaint p = layout.getPaint();
            p.setStyle(TextPaint.Style.STROKE);
            p.setStrokeJoin(TextPaint.Join.ROUND);
            p.setStrokeWidth(edge * 0.9f);
            p.setColor(0xE6050505);
            layout.draw(c);
            p.setStyle(TextPaint.Style.FILL);
            p.setColor(color);
            layout.draw(c);
        }
    }
}
