package app.buddy.assistant;

import android.animation.ValueAnimator;
import android.content.Context;
import android.content.res.ColorStateList;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Canvas;
import android.graphics.Paint;
import android.graphics.Path;
import android.graphics.PixelFormat;
import android.graphics.Rect;
import android.graphics.RectF;
import android.graphics.drawable.GradientDrawable;
import android.graphics.drawable.RippleDrawable;
import android.os.SystemClock;
import android.text.Editable;
import android.text.InputType;
import android.text.TextUtils;
import android.text.TextWatcher;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.KeyEvent;
import android.view.MotionEvent;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowManager;
import android.view.animation.PathInterpolator;
import android.view.inputmethod.InputMethodManager;
import android.widget.EditText;
import android.widget.FrameLayout;
import android.widget.HorizontalScrollView;
import android.widget.ImageButton;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;

import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * What NISH's circle stretches into when it is tapped: the same black, the model's mark where the circle was, who
 * answers (the account, the model, how hard it thinks), the waves and the microphone, the words of both, and a line to
 * write in. It talks to the chat the person was in last, in NISH's engine (Orb). Small again, the answer goes on as
 * words on the screen. Main thread, except where said.
 */
final class OrbPanel {
    /** The circle this came from, which stands aside while the panel is open. */
    interface Host {
        void opened();

        void closed();

        /** The circle's place now, in screen pixels. */
        Rect circle();

        /** What the chat's agent does (null: nothing), for the rim of the small circle. */
        void work(Act act);

        /** The model that answers has another mark. */
        void logo(int drawing);

        /** It listens while small, or no longer. */
        void ears(boolean on);

        /** How loud the voice is, while small. */
        void level(float v);
    }

    private static final int INK = 0xFF050505, IVORY = 0xFFFAF8F2, SOFT = 0x17FAF8F2;
    private static final int LOGO = 48, MARGIN = 12, WIDTH = 420;
    private static final long SOON = 700, LATER = 2500;
    private static final PathInterpolator EASE = new PathInterpolator(0.22f, 0.9f, 0.24f, 1f);

    private final BuddyService svc;
    private final WindowManager wm;
    private final Host host;
    private final Words words;
    private final ExecutorService net = Executors.newSingleThreadExecutor(r -> new Thread(r, "orb"));

    private Shape win;
    private WindowManager.LayoutParams lp;
    private ImageView logo, whoMark;
    private TextView who, doing, yours, theirs;
    private Bars bars;
    private ImageButton mic, send;
    private EditText input;
    private LinearLayout picker, pics, said;
    private HorizontalScrollView picsScroll;
    private ScrollView saidScroll;
    private boolean open, onRight, muted, listening, reading, sending;
    /** Small and still listening: the person goes on giving orders over the app. */
    private boolean free;
    private Quick last;
    private String heardLast;
    private int keyboardTop, silences;

    private Orb.State state;
    private List<Orb.Account> accounts = new ArrayList<>();
    /** Picked here and not sent yet; null: the chat's own. */
    private String account, model, effort;
    private final List<Orb.Picture> pictures = new ArrayList<>();
    /** What was said last and is waiting for its answer, and since when. */
    private boolean awaiting;
    private long askedAt, workSince;
    private String answered, showing;
    private int tries;

    OrbPanel(BuddyService svc, WindowManager wm, Words words, Host host) {
        this.svc = svc;
        this.wm = wm;
        this.words = words;
        this.host = host;
    }

    boolean isOpen() {
        return open;
    }

    boolean free() {
        return free;
    }

    private void free(boolean on) {
        if (free == on) return;
        free = on;
        host.ears(on);
    }

    /** Its answer is on the screen beside the small circle, or on its way there. */
    boolean speaks() {
        return !open && (awaiting || showing != null);
    }

    /** Asks once who answers, for the logo in the circle. */
    void glance() {
        poll(1500);
    }

    /** What was asked for in the chat shows here as well: the agent's words come beside the small circle. */
    void follow() {
        awaiting = true;
        askedAt = SystemClock.elapsedRealtime();
        answered = state == null ? null : state.wordsId;
        poll(250);
    }

    /** An order written in the chat. True: it was plain, and it is done. With more behind it, its first app is open. */
    boolean order(String s) {
        Quick q = Quick.of(s);
        if (q == null) return false;
        heardLast = s;
        return q.kind == Quick.OPEN || q.kind == Quick.GET ? quick(s) != null : does(q);
    }

    // ------------------------------------------------------------- open and close

    void open() {
        if (open) return;
        open = true;
        free(false);
        words.hide();
        showing = null;
        silences = 0;
        Rect circle = host.circle();
        Rect screen = wm.getCurrentWindowMetrics().getBounds();
        onRight = circle.centerX() > screen.width() / 2;
        build();
        int w = Math.min(screen.width() - dp(MARGIN) * 2, dp(WIDTH));
        lp = new WindowManager.LayoutParams(w, WindowManager.LayoutParams.WRAP_CONTENT,
                WindowManager.LayoutParams.TYPE_ACCESSIBILITY_OVERLAY,
                WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE | WindowManager.LayoutParams.FLAG_NOT_TOUCH_MODAL
                        | WindowManager.LayoutParams.FLAG_WATCH_OUTSIDE_TOUCH
                        | WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN | WindowManager.LayoutParams.FLAG_LAYOUT_NO_LIMITS,
                PixelFormat.TRANSLUCENT);
        lp.softInputMode = WindowManager.LayoutParams.SOFT_INPUT_ADJUST_NOTHING;
        lp.gravity = Gravity.TOP | Gravity.LEFT;
        lp.x = onRight ? screen.width() - dp(MARGIN) - w : dp(MARGIN);
        win.measure(View.MeasureSpec.makeMeasureSpec(w, View.MeasureSpec.EXACTLY),
                View.MeasureSpec.makeMeasureSpec(screen.height(), View.MeasureSpec.AT_MOST));
        lp.y = place(win.getMeasuredHeight(), circle.top);
        win.from.set(circle.left - lp.x, circle.top - lp.y, circle.right - lp.x, circle.bottom - lp.y);
        try {
            wm.addView(win, lp);
        } catch (RuntimeException e) { // the service restarted meanwhile: its window token is gone
            win = null;
            open = false;
            return;
        }
        win.stretch(true, null);
        host.opened();
        if (state != null) show(state);
        poll(0);
        loadChoices();
        if (Voice.micAllowed(svc)) listen();
        else mute(true);
    }

    void close() {
        close(false);
    }

    /** The phone was locked, or the circle is gone: nothing listens any more. */
    void rest() {
        close(false);
        free(false);
        stopListening();
    }

    /** ears: small again, but it goes on listening for the next order. */
    private void close(boolean ears) {
        if (!open) return;
        open = false;
        if (ears && !muted) free(true);
        else stopListening();
        keyboard(false);
        final Shape gone = win;
        Rect circle = host.circle();
        gone.from.set(circle.left - lp.x, circle.top - lp.y, circle.right - lp.x, circle.bottom - lp.y);
        gone.stretch(false, () -> {
            host.closed();
            try {
                wm.removeView(gone);
            } catch (RuntimeException ignored) {
            }
            if (win == gone) win = null;
            if (state != null) small(state);
        });
    }

    /** The service ends: nothing of this stays on the screen. */
    void remove() {
        svc.mainHandler().removeCallbacks(poll);
        stopListening();
        if (win != null) {
            try {
                wm.removeView(win);
            } catch (RuntimeException ignored) {
            }
        }
        win = null;
        open = false;
        net.shutdownNow();
    }

    /** The top that keeps a panel this high between the bars, and above the keyboard while it is up. */
    private int place(int height, int wanted) {
        android.view.WindowMetrics m = wm.getCurrentWindowMetrics();
        android.graphics.Insets bars = m.getWindowInsets().getInsetsIgnoringVisibility(
                android.view.WindowInsets.Type.systemBars() | android.view.WindowInsets.Type.displayCutout());
        int bottom = (keyboardTop > 0 ? keyboardTop : m.getBounds().height() - bars.bottom) - dp(8);
        return Math.max(bars.top + dp(6), Math.min(wanted, bottom - height));
    }

    private void settle() {
        if (!open || win == null) return;
        int y = place(win.getHeight(), host.circle().top);
        if (y == lp.y) return;
        lp.y = y;
        wm.updateViewLayout(win, lp);
    }

    /** Where the keyboard's top is on the screen (0: it is down). */
    void onKeyboardTop(int top) {
        if (keyboardTop == top) return;
        keyboardTop = top;
        settle();
    }

    /** The window takes keys only while the person writes, so the app underneath keeps its own field until then. */
    private void keyboard(boolean on) {
        if (win == null) return;
        int was = lp.flags;
        if (on) lp.flags &= ~WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE;
        else lp.flags |= WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE;
        if (was != lp.flags) wm.updateViewLayout(win, lp);
        InputMethodManager imm = svc.getSystemService(InputMethodManager.class);
        if (on) input.postDelayed(() -> {
            input.requestFocus();
            imm.showSoftInput(input, 0);
        }, 60);
        else {
            imm.hideSoftInputFromWindow(win.getWindowToken(), 0);
            input.clearFocus();
        }
    }

    // ------------------------------------------------------------- what it is made of

    private void build() {
        int dir = onRight ? View.LAYOUT_DIRECTION_RTL : View.LAYOUT_DIRECTION_LTR;
        win = new Shape(svc);
        LinearLayout col = new LinearLayout(svc);
        col.setOrientation(LinearLayout.VERTICAL);

        // one: the mark where the circle was, who answers, the waves, the microphone
        LinearLayout top = new LinearLayout(svc);
        top.setLayoutDirection(dir);
        top.setGravity(Gravity.CENTER_VERTICAL);
        top.setPaddingRelative(dp(4), dp(4), dp(6), dp(4));
        logo = new ImageView(svc);
        logo.setPadding(dp(12), dp(12), dp(12), dp(12));
        logo.setImageResource(Orb.logo(null, null));
        logo.setContentDescription(svc.getString(R.string.orb_make_small));
        logo.setOnClickListener(v -> close());
        top.addView(logo, new LinearLayout.LayoutParams(dp(LOGO), dp(LOGO)));
        LinearLayout chip = new LinearLayout(svc);
        chip.setGravity(Gravity.CENTER_VERTICAL);
        chip.setPaddingRelative(dp(12), 0, dp(7), 0);
        chip.setBackground(press(SOFT, 20));
        who = text(13.5f, IVORY, 500);
        who.setMaxLines(1);
        who.setEllipsize(TextUtils.TruncateAt.END);
        who.setMaxWidth(dp(132));
        chip.addView(who);
        whoMark = new ImageView(svc);
        whoMark.setImageResource(R.drawable.ms_expand_more);
        whoMark.setImageTintList(ColorStateList.valueOf(0xB3FAF8F2));
        chip.addView(whoMark, new LinearLayout.LayoutParams(dp(18), dp(18)));
        chip.setContentDescription(svc.getString(R.string.orb_choose_model));
        chip.setOnClickListener(v -> togglePicker());
        top.addView(chip, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, dp(40)));
        FrameLayout middle = new FrameLayout(svc);
        bars = new Bars(svc);
        middle.addView(bars, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, dp(30), Gravity.CENTER));
        doing = text(14, IVORY, 500);
        doing.setMaxLines(1);
        doing.setEllipsize(TextUtils.TruncateAt.END);
        doing.setAlpha(0f);
        middle.addView(doing, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT, Gravity.CENTER));
        LinearLayout.LayoutParams mp = new LinearLayout.LayoutParams(0, dp(LOGO), 1);
        mp.setMarginStart(dp(12));
        mp.setMarginEnd(dp(12));
        top.addView(middle, mp);
        mic = button(R.drawable.ic_mic, R.string.orb_mute);
        mic.setOnClickListener(v -> {
            silences = 0;
            if (!Voice.micAllowed(svc)) {
                close();
                svc.startActivity(new android.content.Intent(svc, MainActivity.class)
                        .addFlags(android.content.Intent.FLAG_ACTIVITY_NEW_TASK).putExtra("askMic", true));
                return;
            }
            mute(!muted);
            if (muted) stopListening();
            else listen();
        });
        top.addView(mic, new LinearLayout.LayoutParams(dp(44), dp(44)));
        col.addView(top);

        // the accounts, their models and how hard they think, when asked for
        picker = new LinearLayout(svc);
        picker.setOrientation(LinearLayout.VERTICAL);
        picker.setPadding(dp(12), dp(2), dp(12), dp(10));
        picker.setVisibility(View.GONE);
        col.addView(picker);

        // two: the words, yours and its
        said = new LinearLayout(svc);
        said.setOrientation(LinearLayout.VERTICAL);
        said.setPadding(dp(18), dp(2), dp(18), dp(10));
        yours = text(14.5f, 0xB8FAF8F2, 400);
        yours.setVisibility(View.GONE);
        said.addView(yours);
        theirs = text(Prefs.wordsSize(svc), Prefs.wordsColor(svc), 500);
        theirs.setVisibility(View.GONE);
        theirs.setTextIsSelectable(false);
        said.addView(theirs);
        final int most = Math.round(wm.getCurrentWindowMetrics().getBounds().height() * 0.34f);
        saidScroll = new ScrollView(svc) {
            @Override
            protected void onMeasure(int w, int h) {
                super.onMeasure(w, MeasureSpec.makeMeasureSpec(most, MeasureSpec.AT_MOST));
            }
        };
        saidScroll.setVerticalScrollBarEnabled(false);
        saidScroll.setVisibility(View.GONE);
        saidScroll.addView(said);
        col.addView(saidScroll);

        // three: pictures that wait, seen, and the line to write in
        pics = new LinearLayout(svc);
        pics.setPadding(dp(14), dp(2), dp(14), dp(8));
        picsScroll = new HorizontalScrollView(svc);
        picsScroll.setHorizontalScrollBarEnabled(false);
        picsScroll.setVisibility(View.GONE);
        picsScroll.addView(pics);
        col.addView(picsScroll);
        LinearLayout row = new LinearLayout(svc);
        row.setGravity(Gravity.BOTTOM);
        row.setBackground(round(SOFT, 22));
        ImageButton add = button(R.drawable.ms_add, R.string.orb_add_picture);
        add.setOnClickListener(v -> pickPicture());
        row.addView(add, new LinearLayout.LayoutParams(dp(44), dp(44)));
        input = new EditText(svc);
        input.setBackground(null);
        input.setTextColor(IVORY);
        input.setHintTextColor(0x99FAF8F2);
        input.setHint(R.string.orb_write);
        input.setTextSize(TypedValue.COMPLEX_UNIT_SP, 16);
        input.setTypeface(Ui.sans(svc, 400));
        input.setPadding(dp(4), dp(10), dp(4), dp(10));
        input.setMaxLines(4);
        input.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_FLAG_MULTI_LINE | InputType.TYPE_TEXT_FLAG_CAP_SENTENCES);
        input.setTextDirection(View.TEXT_DIRECTION_FIRST_STRONG);
        Ui.caret(input);
        input.setOnTouchListener((v, e) -> {
            if (e.getActionMasked() == MotionEvent.ACTION_UP) keyboard(true);
            return false;
        });
        input.addTextChangedListener(new TextWatcher() {
            @Override
            public void beforeTextChanged(CharSequence s, int a, int b, int c) {
            }

            @Override
            public void onTextChanged(CharSequence s, int a, int b, int c) {
            }

            @Override
            public void afterTextChanged(Editable e) {
                paintSend();
            }
        });
        row.addView(input, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1));
        send = button(R.drawable.ms_arrow_upward, R.string.orb_send);
        send.setOnClickListener(v -> say(input.getText().toString(), true));
        row.addView(send, new LinearLayout.LayoutParams(dp(44), dp(44)));
        LinearLayout.LayoutParams rp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        rp.setMargins(dp(6), 0, dp(6), dp(6));
        col.addView(row, rp);
        win.addView(col, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));
        win.addOnLayoutChangeListener((v, l, t, r, b, ol, ot, or, ob) -> {
            if (b - t != ob - ot) v.post(this::settle);
        });
        paintWho();
        paintSend();
        paintPictures();
    }

    private TextView text(float sp, int color, int weight) {
        TextView t = new TextView(svc);
        t.setTextSize(TypedValue.COMPLEX_UNIT_SP, sp);
        t.setTextColor(color);
        t.setTypeface(Ui.sans(svc, weight));
        t.setLineSpacing(0, 1.15f);
        t.setTextDirection(View.TEXT_DIRECTION_FIRST_STRONG);
        return t;
    }

    private ImageButton button(int icon, int label) {
        ImageButton b = new ImageButton(svc);
        b.setImageResource(icon);
        b.setScaleType(ImageView.ScaleType.CENTER_INSIDE);
        b.setPadding(dp(11), dp(11), dp(11), dp(11));
        b.setImageTintList(ColorStateList.valueOf(IVORY));
        b.setBackground(press(0, 22));
        b.setContentDescription(svc.getString(label));
        return b;
    }

    private GradientDrawable round(int color, int radius) {
        GradientDrawable d = new GradientDrawable();
        d.setColor(color);
        d.setCornerRadius(dp(radius));
        return d;
    }

    private RippleDrawable press(int color, int radius) {
        return new RippleDrawable(ColorStateList.valueOf(0x29FAF8F2), color == 0 ? null : round(color, radius), round(0xFFFFFFFF, radius));
    }

    private int dp(float v) {
        return Math.round(v * svc.getResources().getDisplayMetrics().density);
    }

    // ------------------------------------------------------------- who answers

    private void loadChoices() {
        net.execute(() -> {
            try {
                final List<Orb.Account> got = Orb.choices(svc);
                svc.mainHandler().post(() -> {
                    accounts = got;
                    if (!open) return;
                    paintWho();
                    if (picker.getVisibility() == View.VISIBLE) paintPicker();
                });
            } catch (Exception ignored) { // the engine is away: the chat's own model stays, and the next opening asks again
            }
        });
    }

    private Orb.Account account(String id) {
        for (Orb.Account a : accounts) if (a.id.equals(id)) return a;
        return null;
    }

    private Orb.Model model(Orb.Account a, String id) {
        if (a != null) for (Orb.Model m : a.models) if (m.id.equals(id)) return m;
        return null;
    }

    private String accountNow() {
        return account != null ? account : state == null ? null : state.account;
    }

    private String modelNow() {
        return account != null ? model : state == null ? null : state.model;
    }

    private void togglePicker() {
        boolean on = picker.getVisibility() != View.VISIBLE;
        if (on) paintPicker();
        picker.setVisibility(on ? View.VISIBLE : View.GONE);
        whoMark.animate().rotation(on ? 180 : 0).setDuration(160).start();
        if (on && accounts.isEmpty()) loadChoices();
    }

    private void paintWho() {
        Orb.Account a = account(accountNow());
        Orb.Model m = model(a, modelNow());
        int mark = Orb.logo(a != null ? a.driver : state == null ? null : state.driver, modelNow());
        host.logo(mark);
        if (!open) return;
        String name = m != null ? m.name : modelNow() != null ? modelNow() : svc.getString(R.string.orb_no_chat);
        String hard = account == null ? null : effortName(m, effort);
        who.setText(hard == null ? name : name + "، " + hard);
        logo.setImageResource(mark);
    }

    private static String effortName(Orb.Model m, String id) {
        if (m != null) for (Orb.Named e : m.efforts) if (e.id.equals(id)) return e.name;
        return null;
    }

    private void paintPicker() {
        picker.removeAllViews();
        if (accounts.isEmpty()) {
            TextView t = text(14, 0xB8FAF8F2, 400);
            t.setText(R.string.orb_no_accounts);
            t.setPadding(dp(6), dp(8), dp(6), dp(8));
            picker.addView(t);
            return;
        }
        Orb.Account a = account(accountNow());
        if (a == null) a = accounts.get(0);
        final Orb.Account chosen = a;
        LinearLayout line = new LinearLayout(svc);
        for (Orb.Account one : accounts) {
            View tile = tile(one.name, Orb.logo(one.driver, null), one == chosen, v -> {
                account = one.id;
                Orb.Model first = model(one, modelNow());
                choose(one, first != null ? first : one.models.get(0), null);
            });
            LinearLayout.LayoutParams p = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, dp(48));
            p.setMarginEnd(dp(4));
            line.addView(tile, p);
        }
        HorizontalScrollView across = new HorizontalScrollView(svc);
        across.setHorizontalScrollBarEnabled(false);
        across.addView(line);
        picker.addView(across);
        Orb.Model now = model(chosen, modelNow());
        List<View> tiles = new ArrayList<>();
        for (Orb.Model m : chosen.models) tiles.add(tile(m.name, 0, m == now, v -> choose(chosen, m, null)));
        grid(tiles, 2);
        if (now == null || now.efforts.isEmpty()) return;
        String hard = account != null && effort != null ? effort : now.effort;
        List<View> levels = new ArrayList<>();
        for (Orb.Named e : now.efforts) levels.add(tile(e.name, 0, e.id.equals(hard), v -> choose(chosen, now, e.id)));
        grid(levels, 3);
    }

    private void choose(Orb.Account a, Orb.Model m, String hard) {
        account = a.id;
        model = m.id;
        effort = hard != null ? hard : m.effort;
        tick();
        paintWho();
        paintPicker();
    }

    /** Equal tiles, so many beside each other, under a thin line. */
    private void grid(List<View> tiles, int across) {
        View rule = new View(svc);
        rule.setBackgroundColor(0x21FAF8F2);
        LinearLayout.LayoutParams rp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, Math.max(1, dp(1)));
        rp.setMargins(dp(4), dp(8), dp(4), dp(8));
        picker.addView(rule, rp);
        for (int i = 0; i < tiles.size(); i += across) {
            LinearLayout row = new LinearLayout(svc);
            for (int k = i; k < i + across; k++)
                row.addView(k < tiles.size() ? tiles.get(k) : new View(svc), new LinearLayout.LayoutParams(0, dp(44), 1));
            picker.addView(row);
        }
    }

    private View tile(String name, int mark, boolean on, View.OnClickListener l) {
        LinearLayout t = new LinearLayout(svc);
        t.setGravity(Gravity.CENTER);
        t.setPadding(dp(12), 0, dp(12), 0);
        t.setBackground(press(on ? IVORY : 0, 15));
        if (mark != 0) {
            ImageView i = new ImageView(svc);
            i.setImageResource(mark);
            i.setImageTintList(ColorStateList.valueOf(on ? INK : IVORY));
            LinearLayout.LayoutParams p = new LinearLayout.LayoutParams(dp(18), dp(18));
            p.setMarginEnd(dp(8));
            t.addView(i, p);
        }
        TextView label = text(13.5f, on ? INK : IVORY, 500);
        label.setText(name);
        label.setMaxLines(1);
        label.setEllipsize(TextUtils.TruncateAt.END);
        t.addView(label);
        t.setSelected(on);
        t.setContentDescription(name);
        t.setOnClickListener(l);
        return t;
    }

    // ------------------------------------------------------------- listening

    private void mute(boolean on) {
        muted = on;
        mic.setBackground(press(on ? IVORY : SOFT, 22));
        mic.setImageTintList(ColorStateList.valueOf(on ? INK : IVORY));
        mic.setContentDescription(svc.getString(on ? R.string.orb_unmute : R.string.orb_mute));
        bars.setAlpha(on ? 0.32f : 1f);
    }

    private final Voice.Listener ears = new Voice.Listener() {
        @Override
        public void onPartial(String heard) {
            if (heard.isEmpty() || !listening) return;
            if (open) yours(heard);
            else if (free) words.say(heard, host.circle());
            heardLast = heard;
            svc.mainHandler().removeCallbacks(early);
            Quick q = Quick.of(heard);
            // a name may still be growing ("open Google…"), so those wait a little longer than "back" or "down"
            if (q != null && q.soon()) svc.mainHandler().postDelayed(early, q.kind == Quick.OPEN || q.kind == Quick.TAP ? 650 : 320);
        }

        @Override
        public void onFinal(String heard) {
            svc.mainHandler().removeCallbacks(early);
            if (!listening) return; // done already, or stopped
            listening = false;
            silences = 0;
            if (free && !open) words.hide();
            if (Voice.takeInterrupted()) { // cut off by a call or another app: kept to look at, not sent
                if (open) input.setText(heard);
                return;
            }
            say(heard, false);
            again();
        }

        @Override
        public void onEnd(String message) {
            if (!listening) return;
            listening = false;
            silences++;
            if (message != null && silences > 2 && open) yours(message);
            again();
        }

        @Override
        public void onLevel(float level) {
            if (open) bars.level(level);
            else if (free) host.level(level);
        }
    };

    /** The order is plain and nothing more came: it is done while the person still draws breath. */
    private final Runnable early = this::soon;

    private void soon() {
        Quick q = heardLast == null ? null : Quick.of(heardLast);
        if (!listening || q == null || !q.soon() || !does(q)) return;
        if (open) yours(heardLast);
        listening = false;
        Voice.stopListening();
        if (!open) words.hide();
        silences = 0;
        again();
    }

    private void listen() {
        if (!open && !free || muted || listening) return;
        mute(false);
        String error = Voice.listen(svc, ears);
        listening = error == null;
        if (error != null) {
            yours(error);
            mute(true);
            free(false);
        }
    }

    /** It goes on listening while it is open; after three silences it stops, so an open panel does not record a room. */
    private void again() {
        if (!open && !free || muted) return;
        if (silences >= 3) {
            mute(true);
            free(false);
        }
        else svc.mainHandler().postDelayed(this::listen, 260);
    }

    private void stopListening() {
        if (!listening) return;
        listening = false;
        svc.mainHandler().removeCallbacks(early);
        Voice.stopListening();
    }

    // ------------------------------------------------------------- saying

    private void yours(String s) {
        if (!open) return;
        yours.setText(s);
        yours.setVisibility(View.VISIBLE);
        saidScroll.setVisibility(View.VISIBLE);
        toEnd();
    }

    private void theirs(String s) {
        boolean any = s != null && !s.trim().isEmpty();
        theirs.setText(any ? s.trim() : "");
        theirs.setVisibility(any ? View.VISIBLE : View.GONE);
        if (any) saidScroll.setVisibility(View.VISIBLE);
        toEnd();
    }

    private void toEnd() {
        saidScroll.post(() -> saidScroll.scrollTo(0, said.getHeight()));
    }

    private void paintSend() {
        boolean on = !sending && (!input.getText().toString().trim().isEmpty() || !pictures.isEmpty());
        send.setEnabled(on);
        send.setBackground(press(on ? IVORY : 0, 22));
        send.setImageTintList(ColorStateList.valueOf(on ? INK : 0x7AFAF8F2));
    }

    private void say(String what, boolean written) {
        String s = what.trim();
        if (s.isEmpty() && pictures.isEmpty() || sending) return;
        if (pictures.isEmpty() && ownWords(s)) {
            if (written) input.setText("");
            return;
        }
        if (s.isEmpty()) s = svc.getString(R.string.orb_look_at_picture);
        if (pictures.isEmpty()) {
            Quick plain = Quick.of(s);
            heardLast = s;
            if (plain != null && plain.kind != Quick.OPEN && plain.kind != Quick.GET ? does(plain) : quick(s) != null) {
                if (written) input.setText("");
                return;
            }
        }
        final String send = s, id = UUID.randomUUID().toString();
        final List<Orb.Picture> with = new ArrayList<>(pictures);
        final String chat = state == null ? null : state.chat, a = account, m = model, e = effort;
        yours(send);
        theirs(null);
        sending = true;
        paintSend();
        answered = state == null ? null : state.wordsId;
        net.execute(() -> {
            int code;
            try {
                code = Orb.say(svc, id, chat, send, a, m, e, with);
            } catch (Exception x) {
                code = 0;
            }
            final int got = code;
            svc.mainHandler().post(() -> sent(got, send, written, with));
        });
    }

    private void sent(int code, String what, boolean written, List<Orb.Picture> with) {
        sending = false;
        if (code == Orb.OK) {
            awaiting = true;
            askedAt = SystemClock.elapsedRealtime();
            pictures.removeAll(with);
            if (open) {
                if (written && input.getText().toString().trim().equals(what)) input.setText("");
                if (written) keyboard(false);
                if (picker.getVisibility() == View.VISIBLE) togglePicker();
                paintPictures();
            }
            tick();
            poll(250);
        } else {
            // nothing is lost: what was said waits in the line to be sent again
            if (code == Orb.GONE) account = null;
            if (open) {
                if (!written) input.setText(what);
                theirs(svc.getString(code == Orb.GONE ? R.string.orb_model_gone : code == Orb.NO_CHAT
                        ? R.string.orb_open_chat_first : R.string.orb_engine_away));
                paintWho();
                if (code == Orb.GONE) loadChoices();
            }
        }
        if (open) paintSend();
    }

    /**
     * "Open Google Play": done here, at once, with nobody to wait for. Not null when that was all of it. With more
     * behind it the app opens now all the same, and the agent finds it there.
     */
    private String quick(String s) {
        Quick q = Quick.of(s);
        if (q == null) return null;
        android.content.Intent go = null;
        String label = q.name;
        android.content.pm.PackageManager pm = svc.getPackageManager();
        if (q.kind == Quick.OPEN) {
            int best = 0, same = 0;
            for (android.content.pm.ResolveInfo r : pm.queryIntentActivities(new android.content.Intent(
                    android.content.Intent.ACTION_MAIN).addCategory(android.content.Intent.CATEGORY_LAUNCHER), 0)) {
                String l = String.valueOf(r.loadLabel(pm));
                int fit = Quick.fits(q.name, l);
                if (fit == 0 || fit < best) continue;
                same = fit > best ? 1 : same + 1;
                best = fit;
                label = l;
                go = pm.getLaunchIntentForPackage(r.activityInfo.packageName);
            }
            if (same != 1 || go == null) return null; // none, or two of that name: the agent asks
        } else {
            go = new android.content.Intent(android.content.Intent.ACTION_VIEW, android.net.Uri.parse(
                    "market://search?c=apps&q=" + android.net.Uri.encode(q.name)));
            Tools.toPlay(svc, go);
        }
        try {
            svc.startActivity(go.addFlags(android.content.Intent.FLAG_ACTIVITY_NEW_TASK));
        } catch (RuntimeException e) {
            return null;
        }
        tick();
        // finding an app is only the start of getting it: the agent presses install
        if (q.more || q.kind == Quick.GET) return null;
        yours(s);
        close(true);
        return label;
    }

    /** Does an order that needs nobody to think. False: it could not, and the agent takes it. */
    private boolean does(Quick q) {
        switch (q.kind) {
            case Quick.OPEN:
                return quick(heardLast) != null;
            case Quick.STOP:
                stop();
                return true;
            case Quick.AGAIN:
                return last != null && does(last);
            case Quick.BACK:
                return system(q, android.accessibilityservice.AccessibilityService.GLOBAL_ACTION_BACK);
            case Quick.HOME:
                return system(q, android.accessibilityservice.AccessibilityService.GLOBAL_ACTION_HOME);
            case Quick.RECENTS:
                return system(q, android.accessibilityservice.AccessibilityService.GLOBAL_ACTION_RECENTS);
            case Quick.SHADE:
                return system(q, android.accessibilityservice.AccessibilityService.GLOBAL_ACTION_NOTIFICATIONS);
            case Quick.DOWN:
            case Quick.UP:
                close(true);
                last = q;
                scroll(q.kind == Quick.DOWN);
                return true;
            case Quick.TAP:
                return tap(q.name);
            default:
                return false;
        }
    }

    private boolean system(Quick q, int action) {
        close(true);
        last = q;
        tick();
        return svc.performGlobalAction(action);
    }

    private void stop() {
        tick();
        awaiting = false;
        showing = null;
        words.hide();
        host.work(null);
        if (svc.controlActive()) svc.takeBackControl();
        final String chat = state == null ? null : state.chat;
        net.execute(() -> {
            try {
                Orb.stop(svc, chat);
            } catch (Exception ignored) { // nothing was running, or the engine is away: the phone is the person's already
            }
        });
        if (open) theirs(svc.getString(R.string.orb_stopped));
    }

    private void scroll(boolean down) {
        Rect screen = wm.getCurrentWindowMetrics().getBounds();
        float x = screen.width() / 2f, low = screen.height() * 0.72f, high = screen.height() * 0.3f;
        android.graphics.Path way = new android.graphics.Path();
        way.moveTo(x, down ? low : high);
        way.lineTo(x, down ? high : low);
        svc.autoPauser().ownGesture(260);
        svc.dispatchGesture(new android.accessibilityservice.GestureDescription.Builder().addStroke(
                new android.accessibilityservice.GestureDescription.StrokeDescription(way, 0, 220)).build(), null, null);
    }

    /**
     * Presses what is on the screen under that very name. What sends, pays or deletes is left to the agent, which asks
     * first, and so is a name that two things have.
     */
    private boolean tap(String name) {
        android.view.accessibility.AccessibilityNodeInfo root = svc.getRootInActiveWindow(), hit = null;
        if (root == null) return false;
        String wanted = Quick.plain(name);
        for (android.view.accessibility.AccessibilityNodeInfo n : root.findAccessibilityNodeInfosByText(name)) {
            boolean same = n.getText() != null && Quick.plain(n.getText().toString()).equals(wanted)
                    || n.getContentDescription() != null && Quick.plain(n.getContentDescription().toString()).equals(wanted);
            if (!same || !n.isVisibleToUser()) continue;
            android.view.accessibility.AccessibilityNodeInfo button = n;
            for (int i = 0; button != null && !button.isClickable() && i < 5; i++) button = button.getParent();
            if (button == null) continue;
            if (hit != null && !hit.equals(button)) return false;
            hit = button;
        }
        if (hit == null || Guard.riskyLabel(hit) != null || Guard.offLimits(svc, hit)) return false;
        close(true);
        Rect at = new Rect();
        hit.getBoundsInScreen(at);
        svc.flight().to(at.exactCenterX(), at.exactCenterY());
        tick();
        return hit.performAction(android.view.accessibility.AccessibilityNodeInfo.ACTION_CLICK);
    }

    /** "Bigger words", "red words": about how this looks, so it is done here and at once. */
    private boolean ownWords(String s) {
        int[] now = {Prefs.wordsSize(svc), Prefs.wordsColor(svc)};
        int[] next = WordsLook.of(s, now[0], now[1]);
        if (next == null) return false;
        Prefs.setWords(svc, next[0], next[1]);
        yours(s);
        theirs.setTextSize(TypedValue.COMPLEX_UNIT_SP, next[0]);
        theirs.setTextColor(next[1]);
        theirs(svc.getString(R.string.orb_words_changed));
        tick();
        return true;
    }

    private void tick() {
        android.os.Vibrator v = svc.getSystemService(android.os.Vibrator.class);
        if (v != null) v.vibrate(android.os.VibrationEffect.createPredefined(android.os.VibrationEffect.EFFECT_TICK));
    }

    // ------------------------------------------------------------- pictures

    private void pickPicture() {
        stopListening();
        keyboard(false);
        win.setVisibility(View.GONE); // the picker is an app's screen: this would lie over it
        new Thread(() -> {
            Object got = null;
            try {
                got = PhoneToolActivity.run(svc, PhoneToolActivity.PICTURE, null, 300);
            } catch (InterruptedException ignored) {
            }
            final byte[] jpeg = got instanceof byte[] ? (byte[]) got : null;
            svc.mainHandler().post(() -> {
                if (jpeg != null && pictures.size() < 4) pictures.add(new Orb.Picture("picture-" + (pictures.size() + 1) + ".jpg", jpeg));
                if (!open || win == null) return;
                win.setVisibility(View.VISIBLE);
                paintPictures();
                paintSend();
                listen();
            });
        }, "orb-picture").start();
    }

    private void paintPictures() {
        pics.removeAllViews();
        picsScroll.setVisibility(pictures.isEmpty() ? View.GONE : View.VISIBLE);
        for (Orb.Picture p : new ArrayList<>(pictures)) {
            FrameLayout f = new FrameLayout(svc);
            ImageView i = new ImageView(svc);
            BitmapFactory.Options o = new BitmapFactory.Options();
            o.inSampleSize = 8;
            Bitmap b = BitmapFactory.decodeByteArray(p.jpeg, 0, p.jpeg.length, o);
            i.setImageBitmap(b);
            i.setScaleType(ImageView.ScaleType.CENTER_CROP);
            i.setBackground(round(SOFT, 14));
            i.setClipToOutline(true);
            f.addView(i, new FrameLayout.LayoutParams(dp(60), dp(60), Gravity.BOTTOM | Gravity.START));
            ImageButton x = button(R.drawable.ms_close, R.string.orb_remove_picture);
            x.setPadding(dp(15), dp(15), dp(15), dp(15));
            x.setBackground(new android.graphics.drawable.InsetDrawable(round(IVORY, 14), dp(9)));
            x.setImageTintList(ColorStateList.valueOf(INK));
            x.setOnClickListener(v -> {
                pictures.remove(p);
                paintPictures();
                paintSend();
            });
            f.addView(x, new FrameLayout.LayoutParams(dp(42), dp(42), Gravity.TOP | Gravity.END));
            pics.addView(f, new LinearLayout.LayoutParams(dp(74), dp(74)));
        }
    }

    // ------------------------------------------------------------- what the agent does and says

    private final Runnable poll = this::ask;

    private void poll(long in) {
        svc.mainHandler().removeCallbacks(poll);
        svc.mainHandler().postDelayed(poll, in);
    }

    private void ask() {
        if (reading) return;
        reading = true;
        final String chat = state == null || open && !awaiting ? null : state.chat;
        net.execute(() -> {
            Orb.State got = null;
            try {
                got = Orb.read(svc, chat);
            } catch (Exception ignored) {
            }
            final Orb.State s = got;
            svc.mainHandler().post(() -> {
                reading = false;
                if (s == null) tries++;
                else {
                    tries = 0;
                    if (state == null || !java.util.Objects.equals(state.chat, s.chat)) account = null;
                    boolean busy = s.work != null;
                    if (busy && workSince == 0) workSince = SystemClock.elapsedRealtime();
                    if (!busy) workSince = 0;
                    state = s;
                    if (open) show(s);
                    else small(s);
                }
                boolean live = awaiting || open && state != null && state.work != null;
                if (live && tries < 20) poll(SOON);
                else if (open && tries < 5) poll(LATER);
            });
        });
    }

    /** It answered what was said last, and is done. */
    private boolean done(Orb.State s) {
        long since = SystemClock.elapsedRealtime() - askedAt;
        boolean spoke = s.wordsId != null && !s.wordsId.equals(answered);
        return s.work == null && !s.writing && (spoke || s.failed) && since > 1200 || s.work == null && since > 90_000;
    }

    private String fresh(Orb.State s) {
        if (awaiting && (s.wordsId == null || s.wordsId.equals(answered))) return null; // still the answer before
        return s.words;
    }

    private void show(Orb.State s) {
        paintWho();
        Act act = Orb.act(s.work);
        doing.setText(act == null ? "" : svc.getString(label(s.work)));
        doing.setTextColor(act == null ? IVORY : act.color);
        doing.animate().alpha(act == null ? 0f : 1f).setDuration(160).start();
        bars.animate().alpha(act != null ? 0f : muted ? 0.32f : 1f).setDuration(160).start();
        if (awaiting) {
            String now = fresh(s);
            if (now != null) theirs(WordsLook.plain(now));
            if (s.failed && s.work == null && now == null) theirs(svc.getString(R.string.orb_failed));
            if (done(s)) awaiting = false;
        }
        host.work(act);
    }

    /** The panel is small: the answer goes on beside the circle, and stays long enough to be read. */
    private void small(Orb.State s) {
        paintWho();
        Act act = awaiting ? Orb.act(s.work) : null; // work nobody asked for from here has its own places to show
        host.work(act);
        if (!awaiting) return;
        String now = fresh(s);
        String line = act == null ? null : svc.getString(label(s.work)) + "  " + clock();
        if (now != null) showing = WordsLook.tail(WordsLook.plain(now));
        if (showing != null) words.say(showing, line, host.circle());
        else if (line != null) words.say(line, host.circle());
        if (!done(s)) return;
        awaiting = false;
        host.work(null);
        if (showing == null) {
            words.hide();
            return;
        }
        words.say(showing, null, host.circle());
        final String last = showing;
        svc.mainHandler().postDelayed(() -> {
            if (!open && !awaiting && last.equals(showing)) {
                words.hide();
                showing = null;
            }
        }, Math.min(20_000, 3_500 + last.length() * 55L));
    }

    private String clock() {
        long s = workSince == 0 ? 0 : (SystemClock.elapsedRealtime() - workSince) / 1000;
        return String.format(java.util.Locale.ROOT, "%d:%02d", s / 60, s % 60);
    }

    private static int label(String work) {
        switch (work == null ? "" : work) {
            case "searching": return R.string.orb_searching;
            case "reading": return R.string.orb_reading;
            case "editing": return R.string.orb_editing;
            case "writing": return R.string.orb_writing;
            case "testing": return R.string.orb_testing;
            case "running": return R.string.orb_running;
            case "planning": return R.string.orb_planning;
            case "waiting": return R.string.orb_waiting;
            case "delegating": case "handoff": return R.string.orb_delegating;
            case "summarizing": return R.string.orb_summarizing;
            default: return R.string.orb_thinking;
        }
    }

    // ------------------------------------------------------------- the stretch

    /** One black shape: a circle that grows into the panel and back, with everything in it cut to its edge. */
    private final class Shape extends FrameLayout {
        final RectF from = new RectF();
        private final RectF now = new RectF();
        private final Path path = new Path();
        private final Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG);
        private float part;
        private ValueAnimator run;

        Shape(Context c) {
            super(c);
            setWillNotDraw(false);
        }

        void stretch(boolean out, Runnable after) {
            if (run != null) run.cancel();
            run = ValueAnimator.ofFloat(part, out ? 1f : 0f);
            run.setDuration(ValueAnimator.areAnimatorsEnabled() ? out ? 340 : 240 : 0);
            run.setInterpolator(EASE);
            run.addUpdateListener(a -> {
                part = (float) a.getAnimatedValue();
                place();
                invalidate();
            });
            run.addListener(new android.animation.AnimatorListenerAdapter() {
                @Override
                public void onAnimationEnd(android.animation.Animator a) {
                    if (after != null) post(after);
                }
            });
            run.start();
        }

        /** The mark goes from the middle of the circle to its place in the first line; the rest comes in after it. */
        private void place() {
            float in = Math.max(0f, Math.min(1f, (part - 0.45f) / 0.55f));
            ViewGroup col = (ViewGroup) getChildAt(0), top = (ViewGroup) col.getChildAt(0);
            for (int i = 1; i < col.getChildCount(); i++) col.getChildAt(i).setAlpha(in);
            for (int i = 1; i < top.getChildCount(); i++) top.getChildAt(i).setAlpha(in);
            if (logo.getWidth() == 0) return;
            float x = logo.getLeft() + logo.getWidth() / 2f, y = logo.getTop() + logo.getHeight() / 2f;
            logo.setTranslationX((from.centerX() - x) * (1 - part));
            logo.setTranslationY((from.centerY() - y) * (1 - part));
            float size = 1.18f + (1f - 1.18f) * part;
            logo.setScaleX(size);
            logo.setScaleY(size);
        }

        @Override
        protected void onLayout(boolean changed, int l, int t, int r, int b) {
            super.onLayout(changed, l, t, r, b);
            place();
        }

        private float edge(float a, float b) {
            return a + (b - a) * part;
        }

        @Override
        public void draw(Canvas c) {
            now.set(edge(from.left, 0), edge(from.top, 0), edge(from.right, getWidth()), edge(from.bottom, getHeight()));
            float r = edge(from.width() / 2f, dp(28));
            paint.setStyle(Paint.Style.FILL);
            paint.setColor(INK);
            c.drawRoundRect(now, r, r, paint);
            int saved = c.save();
            path.rewind();
            path.addRoundRect(now, r, r, Path.Direction.CW);
            c.clipPath(path);
            super.draw(c);
            c.restoreToCount(saved);
            float line = dp(1) / 2f;
            paint.setStyle(Paint.Style.STROKE);
            paint.setStrokeWidth(dp(1));
            paint.setColor(0x2EFFFFFF); // an edge, for black apps
            now.inset(line, line);
            c.drawRoundRect(now, r - line, r - line, paint);
        }

        @Override
        public boolean dispatchTouchEvent(MotionEvent e) {
            if (e.getActionMasked() == MotionEvent.ACTION_OUTSIDE) {
                if (getVisibility() == VISIBLE && !sending) close();
                return true;
            }
            return super.dispatchTouchEvent(e);
        }

        @Override
        public boolean dispatchKeyEvent(KeyEvent e) {
            if (e.getKeyCode() == KeyEvent.KEYCODE_BACK || e.getKeyCode() == KeyEvent.KEYCODE_ESCAPE) {
                if (e.getAction() == KeyEvent.ACTION_UP) {
                    if (keyboardTop > 0) keyboard(false);
                    else close();
                }
                return true;
            }
            return super.dispatchKeyEvent(e);
        }
    }

    /** The voice as thin upright waves, glued to how loud it is. */
    private static final class Bars extends View {
        private final Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG);
        private final float dp;
        private float level, target;

        Bars(Context c) {
            super(c);
            dp = c.getResources().getDisplayMetrics().density;
            paint.setColor(IVORY);
            paint.setStrokeCap(Paint.Cap.ROUND);
            paint.setStrokeWidth(3 * dp);
        }

        void level(float v) {
            target = Math.max(target, Math.min(1f, v));
            postInvalidateOnAnimation();
        }

        @Override
        protected void onDraw(Canvas c) {
            level += (target - level) * (target > level ? 0.5f : 0.16f);
            target *= 0.86f;
            float t = SystemClock.uptimeMillis() / 1000f, step = 7 * dp, mid = getHeight() / 2f;
            int n = (int) (getWidth() / step);
            float start = (getWidth() - (n - 1) * step) / 2f;
            for (int i = 0; i < n; i++) {
                double swing = Math.abs(Math.sin(t * 6.1 + i * 0.9) * Math.sin(t * 2.7 + i * 1.7));
                float half = (mid - 2 * dp) * (float) (0.05 + 0.95 * level * (0.25 + 0.75 * swing));
                c.drawLine(start + i * step, mid - half, start + i * step, mid + half, paint);
            }
            if (level > 0.01f || target > 0.01f) postInvalidateOnAnimation();
        }
    }
}
