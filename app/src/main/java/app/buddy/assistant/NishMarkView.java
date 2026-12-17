package app.buddy.assistant;

import android.animation.ValueAnimator;
import android.content.Context;
import android.graphics.Canvas;
import android.graphics.Paint;
import android.graphics.Path;
import android.graphics.PorterDuff;
import android.graphics.PorterDuffXfermode;
import android.os.SystemClock;
import android.view.View;
import android.view.animation.PathInterpolator;

/**
 * NISH's mark as its loading animation: the shape stays put while diagonal strips slide into it,
 * close the gaps between them until it is solid, and leave. Draws nothing once hidden.
 */
final class NishMarkView extends View {
    private static final int STRIPS = 18;
    private static final float CYCLE_MS = 2800, STAGGER_MS = 35, THIN = 0.34f, FULL = 1.06f;
    /** The part of ic_nish_mark's coordinates that is shown, with room around the shape. */
    private static final float LEFT = 332, TOP = 307, WIDTH = 590, HEIGHT = 660;
    private static final float CX = 627, CY = 636;

    private final Path mark = new Path();
    private final Paint ghost = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final Paint strip = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final PathInterpolator ease = new PathInterpolator(0.65f, 0f, 0.25f, 1f);
    private long since;
    private boolean loading = true;
    /** 0..1: how far the moving strips have given way to the whole mark (see settle). */
    private float whole;
    /** The mark's height within {@link #HEIGHT}, as the page's own logo is cut. */
    static final float MARK = 618;

    NishMarkView(Context c) {
        super(c);
        shape(362, 401, 486, 327, 765, 508, 765, 602, 486, 411, 435, 443, 435, 812, 549, 885, 484, 928, 362, 852);
        shape(704, 371, 771, 327, 892, 401, 892, 851, 739, 945, 490, 784, 490, 700, 739, 862, 817, 812, 817, 443);
        shape(490, 571, 537, 540, 765, 695, 765, 744, 730, 766, 490, 609);
        refreshTheme();
        strip.setXfermode(new PorterDuffXfermode(PorterDuff.Mode.SRC_ATOP));
    }

    /** Re-reads NISH's active Dark/Light ink & ghost tones. */
    void refreshTheme() {
        ghost.setColor(NishTheme.markGhost(getContext()));
        strip.setColor(NishTheme.ink(getContext()));
        invalidate();
    }

    private void shape(float... p) {
        mark.moveTo(p[0], p[1]);
        for (int i = 2; i < p.length; i += 2) mark.lineTo(p[i], p[i + 1]);
        mark.close();
    }

    /** Off leaves the mark whole and still, for when there is nothing left to wait for. */
    void setLoading(boolean on) {
        whole = 0;
        if (on && !loading) since = 0;
        loading = on;
        invalidate();
    }

    /** The strips fade into the whole mark instead of snapping to it. */
    void settle(long ms) {
        ValueAnimator a = ValueAnimator.ofFloat(0, 1);
        a.setDuration(ms);
        a.addUpdateListener(v -> {
            whole = (float) v.getAnimatedValue();
            if (whole >= 1) loading = false;
            invalidate();
        });
        a.start();
    }

    /** Pixels the drawn mark is high, before any scaling of the view. */
    float markHeight() {
        return MARK * Math.min(getWidth() / WIDTH, getHeight() / HEIGHT);
    }

    @Override
    protected void onDraw(Canvas canvas) {
        float scale = Math.min(getWidth() / WIDTH, getHeight() / HEIGHT);
        canvas.translate((getWidth() - WIDTH * scale) / 2, (getHeight() - HEIGHT * scale) / 2);
        canvas.scale(scale, scale);
        canvas.translate(-LEFT, -TOP);
        int ghostColor = NishTheme.markGhost(getContext());
        int inkColor = NishTheme.ink(getContext());
        ghost.setColor(ghostColor);
        strip.setColor(inkColor);
        if (!loading || !ValueAnimator.areAnimatorsEnabled()) {
            ghost.setColor(inkColor);
            canvas.drawPath(mark, ghost);
            ghost.setColor(ghostColor);
            return;
        }
        if (since == 0) since = SystemClock.uptimeMillis();
        float time = SystemClock.uptimeMillis() - since;
        // the strips only paint where the mark already is, so its edges stay smooth
        int layer = canvas.saveLayer(LEFT, TOP, LEFT + WIDTH, TOP + HEIGHT, null);
        canvas.drawPath(mark, ghost);
        canvas.rotate(33, CX, CY);
        for (int i = 0; i < STRIPS; i++) {
            float t = ((time - i * STAGGER_MS) / CYCLE_MS % 1 + 1) % 1;
            float from = i % 2 == 0 ? -1050 : 1050;
            float x = 0, height = THIN;
            if (t < 0.34f) {
                x = from * (1 - ease.getInterpolation(t / 0.34f));
            } else if (t < 0.52f) {
                height = THIN + (FULL - THIN) * ease.getInterpolation((t - 0.34f) / 0.18f);
            } else if (t < 0.76f) {
                height = FULL;
            } else {
                float out = ease.getInterpolation((t - 0.76f) / 0.24f);
                x = -from * out;
                height = FULL + (THIN - FULL) * out;
            }
            float middle = 211 + i * 50, half = 25 * height;
            canvas.drawRect(127 + x, middle - half, 1127 + x, middle + half, strip);
        }
        canvas.restoreToCount(layer);
        if (whole > 0) {
            ghost.setColor(inkColor);
            ghost.setAlpha(Math.round(255 * whole));
            canvas.drawPath(mark, ghost);
            ghost.setColor(ghostColor);
        }
        postInvalidateOnAnimation();
    }
}
