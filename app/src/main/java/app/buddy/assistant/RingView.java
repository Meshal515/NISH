package app.buddy.assistant;

import android.content.Context;
import android.graphics.Canvas;
import android.graphics.Paint;
import android.graphics.RectF;
import android.os.SystemClock;
import android.view.View;

/**
 * What NISH is doing, told on the rim of its circle and outside it, so the model's mark in the middle never moves:
 * waves while someone speaks, one line going round while it thinks or works, in the colour of that work. Every line
 * has a dark edge under it, so it shows on any wallpaper.
 */
final class RingView extends View {
    static final int REST = 0, LISTEN = 1, SPEAK = 2, WORK = 3, DONE = 4;
    private static final int IVORY = 0xFFFAF8F2, INK = 0x8C050505;
    private static final int RAYS = 40;
    private final Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final RectF box = new RectF();
    private final float dp;
    private int mode = REST, color = IVORY;
    private boolean calm;
    private float level, target;
    private long start;

    RingView(Context c) {
        super(c);
        dp = c.getResources().getDisplayMetrics().density;
        paint.setStyle(Paint.Style.STROKE);
        paint.setStrokeCap(Paint.Cap.ROUND);
    }

    void show(int mode, int color) {
        if (this.mode == mode && this.color == color) return;
        if (this.mode != mode) start = SystemClock.uptimeMillis();
        this.mode = mode;
        this.color = color;
        setVisibility(mode == REST ? GONE : VISIBLE);
        if (mode != REST) postInvalidateOnAnimation();
    }

    int mode() {
        return mode;
    }

    /** Fainter and slower: at work off the screen, the phone is the user's. */
    void setCalm(boolean on) {
        if (calm == on) return;
        calm = on;
        invalidate();
    }

    /** How loud the voice is, 0..1. */
    void level(float v) {
        target = Math.max(target, Math.min(1f, v));
    }

    @Override
    protected void onDraw(Canvas c) {
        if (mode == REST) return;
        float cx = getWidth() / 2f, cy = getHeight() / 2f, t = (SystemClock.uptimeMillis() - start) / 1000f;
        float rim = 28f * dp; // the circle's own edge
        if (mode == LISTEN || mode == SPEAK) waves(c, cx, cy, rim + 3f * dp, t);
        else line(c, cx, cy, rim + 4.5f * dp, t);
        postInvalidateOnAnimation();
    }

    private void waves(Canvas c, float cx, float cy, float from, float t) {
        level += (target - level) * (target > level ? 0.5f : 0.14f); // quick to rise, slower to fall
        target *= mode == SPEAK ? 0.96f : 0.86f;
        if (mode == SPEAK) target = Math.max(target, 0.35f + 0.25f * (float) Math.sin(t * 5.3f));
        float room = Math.min(cx, cy) - from - 2f * dp;
        for (int pass = 0; pass < 2; pass++) {
            paint.setStrokeWidth((pass == 0 ? 4f : 2f) * dp);
            paint.setColor(pass == 0 ? INK : color);
            for (int i = 0; i < RAYS; i++) {
                double a = i * 2 * Math.PI / RAYS;
                double swing = Math.abs(Math.sin(t * 5.1 + i * 0.7) * Math.sin(t * 2.3 + i * 1.9));
                float len = room * (float) (0.08 + (0.12 + 0.88 * level) * swing);
                float x = (float) Math.cos(a), y = (float) Math.sin(a);
                c.drawLine(cx + x * from, cy + y * from, cx + x * (from + len), cy + y * (from + len), paint);
            }
        }
    }

    private void line(Canvas c, float cx, float cy, float r, float t) {
        box.set(cx - r, cy - r, cx + r, cy + r);
        paint.setStrokeWidth(4.8f * dp);
        paint.setColor(INK);
        c.drawCircle(cx, cy, r, paint);
        paint.setStrokeWidth(2.6f * dp);
        paint.setColor(Theme.withAlpha(color, 0x40));
        c.drawCircle(cx, cy, r, paint);
        paint.setColor(Theme.withAlpha(color, calm ? 0x99 : 0xFF));
        if (mode == DONE) c.drawArc(box, -90, 360 * Math.min(1f, t / 0.35f), false, paint);
        else c.drawArc(box, t * (calm ? 70f : 165f) % 360f - 90f, 105f + 28f * (float) Math.sin(t * 1.7f), false, paint);
    }
}
