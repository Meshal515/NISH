package app.buddy.assistant;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.Context;
import android.content.Intent;
import android.graphics.drawable.GradientDrawable;
import android.net.Uri;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.PowerManager;
import android.os.SystemClock;
import android.provider.DocumentsContract;
import android.text.InputType;
import android.util.Log;
import android.view.Gravity;
import android.view.View;
import android.view.WindowManager;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.ScrollView;
import android.widget.TextView;

import java.io.BufferedInputStream;
import java.io.BufferedOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;

/**
 * Saves the user's chats, projects and settings into one file sealed with a password (NishVault), and puts such a
 * file back. The engine is stopped meanwhile, so the database is copied whole.
 */
public final class NishBackupActivity extends Activity {
    /** The web screen's own settings, handed over to travel inside the backup. */
    static final String EXTRA_WEB = "web";
    private static final int CREATE = 1, OPEN = 2;

    /** While true nothing may start the engine: the database is being read or replaced. */
    static volatile boolean busy;
    private static volatile int outcome;
    private static volatile String why = "";
    private static volatile boolean restored;

    private final Handler main = new Handler(Looper.getMainLooper());
    private TextView status;
    private ProgressBar spinner;
    private View save, restore;
    private final Runnable watch = this::refresh;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        NishTheme.applyWindowBars(this);
        int bg = NishTheme.bg(this), surface = NishTheme.surface(this),
                ink = NishTheme.ink(this), muted = NishTheme.muted(this);
        LinearLayout page = new LinearLayout(this);
        page.setOrientation(LinearLayout.VERTICAL);
        page.setLayoutDirection(View.LAYOUT_DIRECTION_LOCALE);
        page.setPadding(dp(20), dp(14), dp(20), dp(32));
        page.addView(NishTheme.header(this, getString(R.string.nish_backup_title)));
        page.addView(text(R.string.nish_backup_about, 15, muted, 6));
        page.addView(text(R.string.nish_backup_out, 13, muted, 8));
        save = button(R.string.nish_backup_save, ink, bg, 28, v -> pick(CREATE));
        restore = button(R.string.nish_backup_restore, surface, ink, 12, v -> pick(OPEN));
        page.addView(save);
        page.addView(restore);
        spinner = new ProgressBar(this);
        page.addView(spinner, params(LinearLayout.LayoutParams.WRAP_CONTENT, 24));
        status = text(0, 15, ink, 12);
        page.addView(status);
        ScrollView scroll = new ScrollView(this);
        scroll.setBackgroundColor(bg);
        NishTheme.applyEdgeToEdgeInsets(scroll, true);
        scroll.addView(page);
        setContentView(scroll);
    }

    @Override
    protected void onResume() {
        super.onResume();
        refresh();
    }

    @Override
    protected void onPause() {
        main.removeCallbacks(watch);
        super.onPause();
    }

    /** The work runs on its own thread and outlives this screen, so the screen reads its state. */
    private void refresh() {
        main.removeCallbacks(watch);
        boolean now = busy;
        save.setEnabled(!now);
        restore.setEnabled(!now);
        save.setAlpha(now ? 0.4f : 1);
        restore.setAlpha(now ? 0.4f : 1);
        spinner.setVisibility(now ? View.VISIBLE : View.GONE);
        if (now) {
            getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
            status.setText(R.string.nish_backup_working);
            main.postDelayed(watch, 500);
            return;
        }
        getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        if (outcome == 0) {
            status.setText("");
        } else if (outcome == R.string.nish_backup_failed) {
            status.setText(getString(outcome, why));
        } else {
            status.setText(outcome);
            if (restored) { // a fresh screen signs in again against the restored database
                restored = false;
                main.postDelayed(() -> {
                    startActivity(new Intent(this, NishActivity.class)
                            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TASK));
                    finish();
                }, 1500);
            }
        }
    }

    private void pick(int what) {
        outcome = 0;
        status.setText("");
        Intent i = new Intent(what == CREATE ? Intent.ACTION_CREATE_DOCUMENT : Intent.ACTION_OPEN_DOCUMENT)
                .addCategory(Intent.CATEGORY_OPENABLE)
                .setType(what == CREATE ? "application/octet-stream" : "*/*");
        if (what == CREATE) {
            i.putExtra(Intent.EXTRA_TITLE,
                    "NISH-" + new SimpleDateFormat("yyyy-MM-dd-HHmm", Locale.US).format(new Date()) + ".nishbk");
        }
        startActivityForResult(i, what);
    }

    @Override
    protected void onActivityResult(int request, int result, Intent data) {
        if (result != RESULT_OK || data == null || data.getData() == null) return;
        askPassword(request, data.getData());
    }

    private void askPassword(int what, Uri uri) {
        LinearLayout box = new LinearLayout(this);
        box.setOrientation(LinearLayout.VERTICAL);
        box.setPadding(dp(24), dp(8), dp(24), 0);
        EditText first = field(R.string.nish_backup_password), second = field(R.string.nish_backup_again);
        box.addView(first);
        if (what == CREATE) box.addView(second);
        AlertDialog dialog = new AlertDialog.Builder(this, android.R.style.Theme_DeviceDefault_Dialog_Alert)
                .setTitle(what == CREATE ? R.string.nish_backup_save : R.string.nish_backup_restore)
                .setMessage(what == CREATE ? R.string.nish_backup_forget : R.string.nish_backup_replaces)
                .setView(box)
                .setPositiveButton(android.R.string.ok, null)
                .setNegativeButton(android.R.string.cancel, (d, w) -> discard(what, uri))
                .setOnCancelListener(d -> discard(what, uri))
                .create();
        dialog.show();
        // checked here, so a short or mistyped password keeps the dialog open
        dialog.getButton(AlertDialog.BUTTON_POSITIVE).setOnClickListener(v -> {
            String password = first.getText().toString();
            if (what == CREATE && password.length() < 8) {
                first.setError(getString(R.string.nish_backup_short));
            } else if (what == CREATE && !password.equals(second.getText().toString())) {
                second.setError(getString(R.string.nish_backup_differs));
            } else {
                dialog.dismiss();
                start(what, uri, password.toCharArray());
            }
        });
    }

    /** A backup the user backed out of would be left as an empty file. */
    private void discard(int what, Uri uri) {
        if (what == CREATE) delete(getApplicationContext(), uri);
    }

    private static void delete(Context c, Uri uri) {
        try {
            DocumentsContract.deleteDocument(c.getContentResolver(), uri);
        } catch (Exception e) {
            Log.w("Nish", "backup file left behind", e);
        }
    }

    private void start(int what, Uri uri, char[] password) {
        if (busy) return;
        busy = true;
        outcome = 0;
        Context app = getApplicationContext();
        String web = getIntent().getStringExtra(EXTRA_WEB);
        new Thread(() -> {
            PowerManager.WakeLock lock = app.getSystemService(PowerManager.class)
                    .newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "nish:backup");
            lock.acquire(60 * 60_000L);
            boolean done = false;
            try {
                stopEngine(app);
                Nish.writeFiles(app);
                if (what == CREATE) {
                    pack(app, uri, password, web);
                    outcome = R.string.nish_backup_saved;
                } else {
                    unpack(app, uri, password);
                    Nish.prefs(app).edit().putBoolean("paired", false)
                            .putBoolean("web_restore", true).apply();
                    restored = true;
                    outcome = R.string.nish_backup_restored;
                }
                done = true;
            } catch (NishVault.Refused e) {
                outcome = R.string.nish_backup_wrong;
            } catch (Exception e) {
                Log.w("Nish", "backup", e);
                why = String.valueOf(e.getMessage());
                outcome = R.string.nish_backup_failed;
            } finally {
                if (!done && what == CREATE) delete(app, uri);
                java.util.Arrays.fill(password, ' ');
                // a restore starts the engine from the fresh screen it opens
                boolean replaced = done && what == OPEN;
                busy = false;
                if (!replaced) {
                    main.post(() -> {
                        try {
                            NishEngineService.start(app);
                        } catch (IllegalStateException e) { // in the background: NISH starts it when opened
                            Log.w("Nish", "engine not restarted", e);
                        }
                    });
                }
                if (lock.isHeld()) lock.release();
            }
        }, "nish-backup").start();
        refresh();
    }

    private static void stopEngine(Context c) throws Exception {
        NishEngineService.stop(c);
        for (int i = 0; i < 100 && (NishEngineService.alive || Nish.portTaken()); i++) SystemClock.sleep(200);
        if (NishEngineService.alive || Nish.portTaken()) {
            throw new IOException(c.getString(R.string.nish_backup_engine));
        }
    }

    private static Process script(Context c, File log, String... args) throws IOException {
        String[] cmd = new String[args.length + 2];
        cmd[0] = "/bin/sh";
        cmd[1] = "/root/.nish/bin/backup.sh";
        System.arraycopy(args, 0, cmd, 2, args.length);
        Process p = Linux.builder(c, cmd).redirectErrorStream(false).redirectError(log).start();
        p.getOutputStream().close();
        return p;
    }

    private static void pack(Context c, Uri uri, char[] password, String web) throws Exception {
        File data = new File(Nish.dir(c), "data/userdata");
        if (web != null && !web.isEmpty() && data.isDirectory()) Linux.write(new File(data, "nish-web.json"), web);
        File log = new File(c.getCacheDir(), "nish-backup.log");
        Process p = script(c, log, "pack");
        try (InputStream in = new BufferedInputStream(p.getInputStream());
             OutputStream out = new BufferedOutputStream(c.getContentResolver().openOutputStream(uri, "w"))) {
            NishVault.seal(in, out, password);
        } finally {
            if (p.isAlive() && !p.waitFor(30, java.util.concurrent.TimeUnit.SECONDS)) Linux.killTree(p);
        }
        check(p.waitFor(), log);
    }

    private static void unpack(Context c, Uri uri, char[] password) throws Exception {
        // opened whole (and every piece checked) before anything on the phone is touched
        File plain = new File(Linux.root(c), "tmp/nish-restore.tgz");
        File log = new File(c.getCacheDir(), "nish-backup.log");
        try {
            try (InputStream in = new BufferedInputStream(c.getContentResolver().openInputStream(uri));
                 OutputStream out = new BufferedOutputStream(new FileOutputStream(plain))) {
                NishVault.open(in, out, password);
            }
            Process p = script(c, log, "restore", "/tmp/nish-restore.tgz");
            try (InputStream in = p.getInputStream()) {
                byte[] buf = new byte[8192];
                while (in.read(buf) > 0) {
                    // nothing to read: only drained so the script can't block
                }
            }
            check(p.waitFor(), log);
        } finally {
            if (plain.exists() && !plain.delete()) Log.w("Nish", "restore file left in tmp");
        }
    }

    private static void check(int exit, File log) throws IOException {
        if (exit == 0) return;
        String said = "";
        try (InputStream in = new FileInputStream(log)) {
            byte[] buf = new byte[600];
            int n = in.read(buf);
            if (n > 0) said = new String(buf, 0, n, StandardCharsets.UTF_8);
        }
        throw new IOException("(" + exit + ") " + said);
    }

    private int dp(int v) {
        return Math.round(v * getResources().getDisplayMetrics().density);
    }

    private LinearLayout.LayoutParams params(int width, int top) {
        LinearLayout.LayoutParams p = new LinearLayout.LayoutParams(width, LinearLayout.LayoutParams.WRAP_CONTENT);
        p.topMargin = dp(top);
        return p;
    }

    private TextView text(int id, int sp, int color, int top) {
        TextView t = new TextView(this);
        if (id != 0) t.setText(id);
        t.setTextSize(sp);
        t.setTextColor(color);
        t.setLayoutParams(params(LinearLayout.LayoutParams.MATCH_PARENT, top));
        t.setTypeface(Ui.sans(this, 400));
        return t;
    }

    private View button(int id, int fill, int color, int top, View.OnClickListener click) {
        TextView b = text(id, 16, color, top);
        b.setGravity(Gravity.CENTER);
        b.setPadding(dp(16), dp(16), dp(16), dp(16));
        GradientDrawable bg = new GradientDrawable();
        bg.setColor(fill);
        bg.setCornerRadius(dp(14));
        b.setBackground(bg);
        b.setClickable(true);
        b.setFocusable(true);
        b.setOnClickListener(click);
        return b;
    }

    private EditText field(int hint) {
        EditText e = new EditText(this);
        e.setHint(hint);
        e.setSingleLine(true);
        e.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_PASSWORD);
        return e;
    }
}
