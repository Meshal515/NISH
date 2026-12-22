package app.buddy.assistant;

import android.content.Context;
import android.graphics.Canvas;
import android.graphics.LinearGradient;
import android.graphics.Matrix;
import android.graphics.Paint;
import android.graphics.Path;
import android.graphics.PixelFormat;
import android.graphics.Shader;
import android.os.SystemClock;
import android.view.Gravity;
import android.view.View;
import android.view.WindowManager;

/**
 * While an agent has the phone: the edges glow in its model's colour, and NISH's own cursor flies to each place it
 * touches, so the person sees where the next tap lands before it does. Touches go through it. Main thread, except
 * where said.
 */
final class Flight {
    private final BuddyService svc;
    private final WindowManager wm;
    private Sky sky;
    private boolean active, locked;
    private volatile int color = 0xFFFAF8F2;

    Flight(BuddyService svc) {
        this.svc = svc;
        wm = svc.getSystemService(WindowManager.class);
    }

    void tint(int next) {
        color = next;
        if (sky != null) sky.tint(next);
    }

    void active(boolean on) {
        active = on;
        sync();
    }

    void locked(boolean on) {
        locked = on;
        sync();
    }

    /** From any thread, just before a touch at this place (or a stroke that ends there). */
    void to(float x, float y) {
        svc.mainHandler().post(() -> {
            if (sky != null) sky.fly(x, y);
        });
    }

    private void sync() {
        boolean show = active && !locked;
        if (show == (sky != null)) return;
        if (!show) {
            final Sky gone = sky;
            sky = null;
            gone.animate().alpha(0f).setDuration(200).withEndAction(() -> {
                try {
                    wm.removeView(gone);
                } catch (RuntimeException ignored) {
                }
            }).start();
            return;
        }
        Sky next = new Sky(svc);
        next.tint(color);
        WindowManager.LayoutParams lp = new WindowManager.LayoutParams(WindowManager.LayoutParams.MATCH_PARENT,
                WindowManager.LayoutParams.MATCH_PARENT, WindowManager.LayoutParams.TYPE_ACCESSIBILITY_OVERLAY,
                WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE | WindowManager.LayoutParams.FLAG_NOT_TOUCHABLE
                        | WindowManager.LayoutParams.FLAG_LAYOUT_NO_LIMITS | WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN,
                PixelFormat.TRANSLUCENT);
        lp.gravity = Gravity.TOP | Gravity.LEFT;
        lp.layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
        try {
            next.setAlpha(0f);
            wm.addView(next, lp);
            next.animate().alpha(1f).setDuration(240).start();
            sky = next;
        } catch (RuntimeException ignored) { // the service restarted meanwhile: its window token is gone
        }
    }

    private static final class Sky extends View {
        private static final long FLY = 220, STAY = 2600, RIPPLE = 460;
        private final float d;
        private final Paint edge = new Paint(), ripplePaint = new Paint(Paint.ANTI_ALIAS_FLAG);
        private final Paint cursorFill = new Paint(Paint.ANTI_ALIAS_FLAG), cursorStroke = new Paint(Paint.ANTI_ALIAS_FLAG);
        private final Paint cursorIvory = new Paint(Paint.ANTI_ALIAS_FLAG), cursorSlash = new Paint(Paint.ANTI_ALIAS_FLAG);
        private final Path outerPath = new Path(), wingPath = new Path(), slashPath = new Path();
        private final Matrix place = new Matrix();
        private LinearGradient glow;
        private int accent;
        private boolean out;
        private float fromX, fromY, toX, toY, curX, curY;
        private long at;

        Sky(Context c) {
            super(c);
            d = c.getResources().getDisplayMetrics().density;
            ripplePaint.setStyle(Paint.Style.STROKE);
            ripplePaint.setStrokeWidth(2.8f * d);
            cursorFill.setColor(0xFF050505);
            cursorStroke.setStyle(Paint.Style.STROKE);
            cursorStroke.setStrokeWidth(2.2f * d);
            cursorStroke.setStrokeJoin(Paint.Join.ROUND);
            cursorStroke.setColor(0xFFFAF8F2);
            cursorIvory.setColor(0xFFFAF8F2);
        }

        void tint(int color) {
            accent = color;
            cursorSlash.setColor(color);
            // one gradient, turned to each edge: nothing is made while drawing
            glow = new LinearGradient(0, 0, 0, 1, new int[]{withAlpha(color, 170), withAlpha(color, 56), withAlpha(color, 0)},
                    new float[]{0f, 0.42f, 1f}, Shader.TileMode.CLAMP);
            edge.setShader(glow);
            invalidate();
        }

        void fly(float x, float y) {
            long now = SystemClock.uptimeMillis();
            if (!out || now - at > STAY) { // it comes in from the middle, not from nowhere
                curX = getWidth() / 2f;
                curY = getHeight() * 0.62f;
                out = true;
            }
            fromX = curX;
            fromY = curY;
            toX = x;
            toY = y;
            at = now;
            postInvalidateOnAnimation();
        }

        private void side(Canvas c, float degrees, float x, float y, float long_, float band) {
            c.save();
            c.translate(x, y);
            c.rotate(degrees);
            place.setScale(1, band);
            glow.setLocalMatrix(place);
            c.drawRect(0, 0, long_, band, edge);
            c.restore();
        }

        @Override
        protected void onDraw(Canvas c) {
            int w = getWidth(), h = getHeight();
            long now = SystemClock.uptimeMillis(), since = now - at;
            float breath = 0.5f + 0.5f * (float) Math.sin(now % 2600L / 2600f * Math.PI * 2);
            float band = (18f + 8f * breath) * d;
            edge.setAlpha((int) (190 + 60 * breath));
            side(c, 0, 0, 0, w, band);
            side(c, 180, w, h, w, band);
            side(c, -90, 0, h, h, band);
            side(c, 90, w, 0, h, band);
            boolean moving = out && since < Math.max(FLY, RIPPLE + FLY);
            if (out && since < STAY + 400) {
                float t = Math.min(1f, since / (float) FLY), ease = 1f - (1f - t) * (1f - t) * (1f - t);
                curX = fromX + (toX - fromX) * ease;
                curY = fromY + (toY - fromY) * ease;
                long rip = since - FLY;
                if (rip >= 0 && rip < RIPPLE) {
                    ripplePaint.setColor(withAlpha(accent, (int) (220 * (1f - rip / (float) RIPPLE))));
                    c.drawCircle(toX, toY, (10f + 34f * rip / RIPPLE) * d, ripplePaint);
                }
                drawNishCursor(c, curX, curY, since < STAY ? 1f : 1f - (since - STAY) / 400f);
            } else out = false;
            // smooth while it flies; the slow breath of the edges needs no more than this, and the phone stays cool
            if (moving) postInvalidateOnAnimation();
            else postInvalidateDelayed(66);
        }

        private static int withAlpha(int color, int alpha) {
            return Math.max(0, Math.min(255, alpha)) << 24 | color & 0x00FFFFFF;
        }

        /** Draws a folded-ribbon geometric cursor inspired directly by ic_nish_mark.xml. */
        private void drawNishCursor(Canvas canvas, float tipX, float tipY, float alpha) {
            int a = (int) (255 * alpha);
            float s = 0.56f * d; // ~36dp cursor height

            canvas.save();
            // Offset so apex (8, 6) in 64x74 viewBox lands precisely on (tipX, tipY)
            canvas.translate(tipX - 8f * s, tipY - 6f * s);
            canvas.scale(s, s);

            // Soft colored aura under the cursor
            ripplePaint.setStyle(Paint.Style.FILL);
            ripplePaint.setColor(withAlpha(accent, (int) (55 * alpha)));
            canvas.drawCircle(26f, 34f, 24f, ripplePaint);
            ripplePaint.setStyle(Paint.Style.STROKE);

            outerPath.reset();
            outerPath.moveTo(8f, 6f);
            outerPath.lineTo(56f, 31f);
            outerPath.lineTo(56f, 41f);
            outerPath.lineTo(37f, 46f);
            outerPath.lineTo(51f, 64f);
            outerPath.lineTo(41f, 70f);
            outerPath.lineTo(25f, 49f);
            outerPath.lineTo(15f, 58f);
            outerPath.lineTo(8f, 53f);
            outerPath.close();

            wingPath.reset();
            wingPath.moveTo(12f, 12f);
            wingPath.lineTo(51f, 33f);
            wingPath.lineTo(46f, 37f);
            wingPath.lineTo(17f, 22f);
            wingPath.lineTo(17f, 48f);
            wingPath.lineTo(12f, 45f);
            wingPath.close();

            slashPath.reset();
            slashPath.moveTo(22f, 28f);
            slashPath.lineTo(41f, 39f);
            slashPath.lineTo(37f, 43f);
            slashPath.lineTo(22f, 34f);
            slashPath.close();

            cursorFill.setAlpha(a);
            cursorStroke.setAlpha(a);
            cursorIvory.setAlpha(a);
            cursorSlash.setAlpha(a);

            canvas.drawPath(outerPath, cursorFill);
            canvas.drawPath(outerPath, cursorStroke);
            canvas.drawPath(wingPath, cursorIvory);
            canvas.drawPath(slashPath, cursorSlash);

            canvas.restore();
        }
    }
}
