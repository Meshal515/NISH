package app.buddy.assistant;

import android.content.Context;
import android.graphics.Canvas;
import android.graphics.Paint;
import android.graphics.drawable.Drawable;
import android.view.View;

/**
 * What an agent does right now: its colour and its small drawing, the same as in NISH's chats (ActivityIcon.tsx), so
 * one language says it on every screen.
 */
enum Act {
    THINK(0xFFC4A0FF, R.drawable.act_think),
    READ(0xFF60BFFF, R.drawable.act_read),
    SEARCH(0xFF7AAEFF, R.drawable.act_search),
    EDIT(0xFFF5B759, R.drawable.act_edit),
    RUN(0xFF6BD69B, R.drawable.act_run),
    WEB(0xFF96A5FF, R.drawable.act_web),
    TAP(0xFFFAF8F2, R.drawable.act_tap),
    ASK(0xFFF2C56B, R.drawable.act_ask),
    DONE(0xFF7ED8A0, R.drawable.act_done);

    final int color;
    private final int drawing;

    Act(int color, int drawing) {
        this.color = color;
        this.drawing = drawing;
    }

    /** What one of the phone's tools, or an agent's own, amounts to. */
    static Act of(String tool) {
        if (tool == null) return THINK;
        switch (tool) {
            case "read_screen": case "screenshot": case "device_status": case "notifications": case "list_apps":
            case "clipboard_read": case "calendar_events": case "location": case "media": case "Read":
                return READ;
            case "find": case "collect": case "wait_for": case "Grep": case "Glob": case "WebSearch":
                return SEARCH;
            case "type_text": case "clipboard_write": case "add_calendar_event": case "Edit": case "Write":
                return EDIT;
            case "phone_shell": case "run_on_computer": case "install_apk": case "routine": case "Bash":
                return RUN;
            case "ask": case "confirm": case "point_out":
                return ASK;
            case "open_url": case "WebFetch":
                return WEB;
            default:
                return tool.startsWith("browser_") ? WEB : TAP;
        }
    }

    /** The drawing in a small ink disc with the work's colour round it: stands on the edge of NISH's circle. */
    static final class Badge extends View {
        private final Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG);
        private final float dp;
        private Act act;
        private Drawable drawing;

        Badge(Context c) {
            super(c);
            dp = c.getResources().getDisplayMetrics().density;
            setVisibility(GONE);
        }

        void show(Act next) {
            if (act == next) return;
            boolean was = act != null;
            act = next;
            animate().cancel();
            if (next == null) {
                animate().scaleX(0.3f).scaleY(0.3f).alpha(0f).setDuration(140).withEndAction(() -> setVisibility(GONE)).start();
                return;
            }
            drawing = getContext().getDrawable(next.drawing).mutate();
            drawing.setTint(next.color);
            setVisibility(VISIBLE);
            if (!was) {
                setScaleX(0.3f);
                setScaleY(0.3f);
                setAlpha(0f);
            }
            animate().scaleX(1f).scaleY(1f).alpha(1f).setDuration(180).start();
            invalidate();
        }

        @Override
        protected void onDraw(Canvas c) {
            if (act == null) return;
            float cx = getWidth() / 2f, cy = getHeight() / 2f, r = Math.min(cx, cy) - dp;
            paint.setStyle(Paint.Style.FILL);
            paint.setColor(0xFF050505);
            c.drawCircle(cx, cy, r, paint);
            paint.setStyle(Paint.Style.STROKE);
            paint.setStrokeWidth(1.8f * dp);
            paint.setColor(act.color);
            c.drawCircle(cx, cy, r - 0.9f * dp, paint);
            int half = Math.round(r * 0.6f), x = Math.round(cx), y = Math.round(cy);
            drawing.setBounds(x - half, y - half, x + half, y + half);
            drawing.draw(c);
        }
    }
}
