package app.buddy.assistant;

import android.content.Context;
import android.graphics.Canvas;
import android.graphics.Paint;
import android.graphics.RectF;
import android.os.SystemClock;
import android.view.View;

/**
 * One line going round NISH's bubble while it works; fainter and slower while the agent works only in the background
 * and the phone is free (see Bubble.refreshStatus). It is drawn over a dark edge, so it shows on any wallpaper.
 */
final class RingView extends View {
    private static final int IVORY = 0xFFFAF8F2;
    private final Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final RectF box = new RectF();
    private final float dp;
    private boolean spinning, calm;
    private long start;

    RingView(Context c) {
        super(c);
        dp = c.getResources().getDisplayMetrics().density;
        paint.setStyle(Paint.Style.STROKE);
        paint.setStrokeCap(Paint.Cap.ROUND);
    }

    void setSpinning(boolean on) {
        if (spinning == on) return;
        spinning = on;
        start = SystemClock.uptimeMillis();
        setVisibility(on ? VISIBLE : GONE);
        if (on) postInvalidateOnAnimation();
    }

    void setCalm(boolean on) {
        if (calm == on) return;
        calm = on;
        start = SystemClock.uptimeMillis(); // the new speed starts where the line is drawn from, not mid-turn
        invalidate();
    }

    @Override
    protected void onDraw(Canvas c) {
        if (!spinning) return;
        float turn = (SystemClock.uptimeMillis() - start) / 1000f * (calm ? 60f : 150f) % 360f - 90f;
        float cx = getWidth() / 2f, cy = getHeight() / 2f, r = Math.min(cx, cy) - 3f * dp;
        box.set(cx - r, cy - r, cx + r, cy + r);
        paint.setStrokeWidth(4.6f * dp);
        paint.setColor(0x66080808);
        c.drawCircle(cx, cy, r, paint);
        paint.setStrokeWidth(2.4f * dp);
        paint.setColor(Theme.withAlpha(IVORY, 0x33));
        c.drawCircle(cx, cy, r, paint);
        paint.setColor(Theme.withAlpha(IVORY, calm ? 0x80 : 0xFF));
        c.drawArc(box, turn, 88f, false, paint);
        postInvalidateOnAnimation();
    }
}
