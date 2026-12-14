package app.buddy.assistant;

import android.app.Activity;
import android.app.Dialog;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Handler;
import android.os.Looper;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;
import android.widget.Toast;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;

import static app.buddy.assistant.Ui.*;

/**
 * Buddy's own updates, only ever from its official GitHub release (Android also refuses an APK that isn't signed
 * like the installed one). Used by the update_buddy tool, the daily check behind the "update available"
 * notification (Settings → Update notices), and the sheet that notification opens.
 */
public final class Updates extends BroadcastReceiver {
    static final String REPO = "https://github.com/Meshal515/NISH";
    /** For the agent (update_buddy), so English; the sheet shows R.string.update_failed_manual instead. */
    static final String MANUAL = "You can also get it at " + REPO + "/releases/latest  (the NISH APK).";
    private static final String API = "https://api.github.com/repos/Meshal515/NISH/releases/latest";
    private static final String CHANNEL = "updates", ACTION_MUTE = "app.buddy.assistant.MUTE_UPDATES";
    private static final int ID = 3;
    private static final long DAY = 24 * 3600_000L;

    /** The latest release. */
    static final class Release {
        final String version, notes, apkUrl;

        Release(String version, String notes, String apkUrl) {
            this.version = version;
            this.notes = notes;
            this.apkUrl = apkUrl;
        }

        boolean newer(Context c) {
            return compare(version, installed(c)) > 0;
        }
    }

    /** The NISH that is installed, as "1.0.N" (BuildInfo.VERSION is the Buddy base's, not the release's). */
    static String installed(Context c) {
        try {
            return c.getPackageManager().getPackageInfo(c.getPackageName(), 0).versionName;
        } catch (android.content.pm.PackageManager.NameNotFoundException e) {
            return "0";
        }
    }

    private static final long HOUR = 3600_000L;

    private static long installedCode(Context c) {
        try {
            return c.getPackageManager().getPackageInfo(c.getPackageName(), 0).getLongVersionCode();
        } catch (android.content.pm.PackageManager.NameNotFoundException e) {
            return 0;
        }
    }

    /** The newer version last seen on GitHub, or "" when this one is the newest. */
    static String pending(Context c) {
        String latest = Nish.prefs(c).getString("latest_version", "");
        return !latest.isEmpty() && compare(latest, installed(c)) > 0 ? latest : "";
    }

    /** Looks for a newer release, at most once an hour; {@code found} runs when there is one. */
    static void check(Context app, Runnable found) {
        long now = System.currentTimeMillis();
        if (now - Nish.prefs(app).getLong("latest_checked", 0) < HOUR) return;
        new Thread(() -> {
            try {
                remember(app, latest());
                if (!pending(app).isEmpty()) found.run();
            } catch (Exception ignored) {
                // offline: try again the next time NISH is opened
            }
        }, "nish-update-check").start();
    }

    private static void remember(Context c, Release r) {
        Nish.prefs(c).edit().putString("latest_version", r.apkUrl == null ? "" : r.version)
                .putLong("latest_checked", System.currentTimeMillis()).apply();
    }

    /** Asks GitHub (network: call off the main thread). */
    static Release latest() throws Exception {
        JSONObject rel = new JSONObject(get(API));
        String apk = null;
        JSONArray assets = rel.optJSONArray("assets");
        for (int i = 0; assets != null && i < assets.length(); i++) {
            JSONObject a = assets.getJSONObject(i);
            String url = a.optString("browser_download_url");
            String name = a.optString("name");
            if (name.startsWith("NISH-") && name.endsWith(".apk") && url.startsWith(REPO + "/releases/download/")) apk = url;
        }
        String notes = rel.optString("body").trim();
        if (notes.length() > 1200) notes = notes.substring(0, 1200) + "…";
        return new Release(rel.optString("tag_name").replaceFirst("^app-", "1.0."), notes, apk);
    }

    /** Result of {@link #install}: the installer is open, or Android's "allow installs" page is (then try again). */
    static final String OPENED = "opened", NEEDS_PERMISSION = "permission";

    /**
     * Downloads the release's buddy.apk, checks it's a newer Buddy, and opens Android's installer (network: off the
     * main thread). Returns OPENED, NEEDS_PERMISSION, or what went wrong (in English, for the agent).
     */
    static String install(Context c, Release r) {
        return install(c, r, false);
    }

    /** What Android's pm said when installing through the helper didn't work (the installer opens then): for the sheet. */
    private static volatile String quietSaid;
    /** Told how much of the APK has arrived while the sheet is downloading it. */
    private static volatile java.util.function.IntConsumer progress;

    /** {@link #install(Context, Release)}; with user, what went wrong is in the user's language (for the sheet). */
    private static String install(Context c, Release r, boolean user) {
        if (r.apkUrl == null) return user ? c.getString(R.string.update_error_no_apk) : "The release has no APK yet.";
        File out = FilesProvider.apkFile(c);
        try {
            HttpURLConnection h = (HttpURLConnection) new URL(r.apkUrl).openConnection();
            h.setConnectTimeout(10000);
            h.setReadTimeout(60000);
            try (InputStream in = h.getInputStream(); OutputStream o = new FileOutputStream(out)) {
                long total = h.getContentLengthLong(), done = 0;
                byte[] buf = new byte[64 * 1024];
                int n, shown = -1;
                while ((n = in.read(buf)) > 0) {
                    o.write(buf, 0, n);
                    done += n;
                    java.util.function.IntConsumer tell = user ? progress : null;
                    int percent = total > 0 ? (int) (done * 100 / total) : -1;
                    if (tell != null && percent != shown) tell.accept(shown = percent);
                }
            } finally {
                h.disconnect();
            }
        } catch (IOException e) {
            return user ? c.getString(R.string.update_error_download, e.getMessage())
                    : "The download failed (" + e.getMessage() + ").";
        }
        android.content.pm.PackageInfo pi = c.getPackageManager().getPackageArchiveInfo(out.getPath(), 0);
        if (pi == null || !c.getPackageName().equals(pi.packageName) || pi.getLongVersionCode() <= installedCode(c)) {
            return user ? c.getString(R.string.update_error_not_newer)
                    : "The downloaded file isn't a newer NISH, so it wasn't opened.";
        }
        // the user's own tap on Update, and they chose installs without Android's dialog: the helper installs it and
        // opens Buddy again. That only comes back when it didn't install; Android's installer is then the way, as ever.
        // (an agent's update_buddy still opens the installer: its word that the user said yes isn't the user's tap)
        quietSaid = null;
        if (user && Prefs.quietInstall(c) && Background.alive(c)) {
            cancel(c); // (the "update available" notice: Buddy is replaced before it could take it down)
            quietSaid = Background.installSelf(c, out);
        }
        if (!c.getPackageManager().canRequestPackageInstalls()) {
            Background.startOnUserScreen(c, new Intent(android.provider.Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                    Uri.parse("package:" + c.getPackageName())).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
            return NEEDS_PERMISSION;
        }
        Tools.installerOpened(c, out);
        Background.startOnUserScreen(c, new Intent(Intent.ACTION_VIEW)
                .setDataAndType(FilesProvider.apkUri(), "application/vnd.android.package-archive")
                // (CLEAR_TASK: a fresh installer, not the last one left in Recents with this same intent; see Tools.installApk)
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TASK | Intent.FLAG_GRANT_READ_URI_PERMISSION));
        cancel(c);
        return OPENED;
    }

    // ------------------------------------------------------------ daily check

    /** At most once a day (if Update notices is on): notify once per new version. */
    static void maybeCheck(Context c) {
        if (!Prefs.updateNotices(c)) return;
        long now = System.currentTimeMillis();
        if (now - Prefs.updateCheckedAt(c) < DAY) return;
        new Thread(() -> {
            try {
                Release r = latest();
                Prefs.setUpdateCheckedAt(c, now);
                if (r.newer(c) && r.apkUrl != null && !r.version.equals(Prefs.updateNotified(c))) {
                    notify(c, r);
                    Prefs.setUpdateNotified(c, r.version);
                }
            } catch (Exception ignored) {
                // offline: try again at the next check
            }
        }).start();
    }

    private static void notify(Context c, Release r) {
        NotificationManager nm = c.getSystemService(NotificationManager.class);
        nm.createNotificationChannel(new NotificationChannel(CHANNEL, c.getString(R.string.update_channel_name),
                NotificationManager.IMPORTANCE_DEFAULT));
        PendingIntent open = PendingIntent.getActivity(c, 30,
                new Intent(c, MainActivity.class).putExtra("update", true).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK),
                PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        PendingIntent mute = PendingIntent.getBroadcast(c, 31,
                new Intent(c, Updates.class).setAction(ACTION_MUTE),
                PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        String text = c.getString(R.string.update_notification_text, installed(c));
        Notification n = new Notification.Builder(c, CHANNEL)
                .setSmallIcon(R.drawable.ic_launcher_monochrome)
                .setContentTitle(c.getString(R.string.update_available_title, r.version))
                .setContentText(text)
                .setStyle(new Notification.BigTextStyle().bigText(text))
                .setContentIntent(open)
                .addAction(new Notification.Action.Builder(null, c.getString(R.string.update_action), open).build())
                .addAction(new Notification.Action.Builder(null, c.getString(R.string.update_mute), mute).build())
                .setAutoCancel(true)
                .build();
        try {
            nm.notify(ID, n);
        } catch (SecurityException ignored) {
            // notifications not allowed
        }
    }

    static void cancel(Context c) {
        c.getSystemService(NotificationManager.class).cancel(ID);
    }

    @Override
    public void onReceive(Context c, Intent intent) {
        if (!ACTION_MUTE.equals(intent.getAction())) return;
        Prefs.setUpdateNotices(c, false);
        cancel(c);
        Toast.makeText(c, R.string.update_muted, Toast.LENGTH_LONG).show();
    }

    // ------------------------------------------------------------ the sheet

    /** "Buddy X is available": what's new, and Update. Checks GitHub first; says so if Buddy is up to date. */
    static void showSheet(Activity a) {
        Handler main = new Handler(Looper.getMainLooper());
        Toast checking = Toast.makeText(a, R.string.update_checking, Toast.LENGTH_SHORT);
        checking.show();
        new Thread(() -> {
            Release r;
            try {
                r = latest();
                remember(a.getApplicationContext(), r);
            } catch (Exception e) {
                main.post(() -> Toast.makeText(a, R.string.update_check_failed, Toast.LENGTH_LONG).show());
                return;
            }
            main.post(() -> {
                checking.cancel();
                if (a.isFinishing() || a.isDestroyed()) return;
                if (!r.newer(a)) {
                    Toast.makeText(a, a.getString(R.string.update_up_to_date, installed(a)), Toast.LENGTH_LONG).show();
                    cancel(a);
                    return;
                }
                sheet(a, r);
            });
        }).start();
    }

    private static final int SURFACE = 0xFF121110, IVORY = 0xFFF5F3ED, INK = 0xFF080808,
            QUIET = 0xFF999999, HAIRLINE = 0x1FF5F3ED;

    /** NISH's own sheet: the mark, the versions, what changed, one clear button. */
    private static void sheet(Activity a, Release r) {
        LinearLayout c = column(a);

        LinearLayout head = row(a);
        head.setGravity(android.view.Gravity.CENTER_VERTICAL);
        NishMarkView mark = new NishMarkView(a);
        mark.setLoading(false);
        head.addView(mark, new LinearLayout.LayoutParams(dp(a, 40), dp(a, 44)));
        LinearLayout names = column(a);
        TextView title = text(a, a.getString(R.string.nish_update_title), 20, IVORY);
        title.setTypeface(sans(a, 600));
        names.addView(title);
        TextView versions = monoText(a, installed(a) + "  \u2192  " + r.version, 13, QUIET);
        versions.setTextDirection(android.view.View.TEXT_DIRECTION_LTR);
        versions.setPaddingRelative(0, dp(a, 3), 0, 0);
        names.addView(versions);
        LinearLayout.LayoutParams np = new LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1);
        np.setMarginStart(dp(a, 14));
        head.addView(names, np);
        c.addView(head);

        if (!r.notes.isEmpty()) {
            LinearLayout list = column(a);
            list.setPaddingRelative(0, dp(a, 8), 0, dp(a, 8));
            for (String line : r.notes.replace("**", "").split("\n")) {
                String t = line.trim().replaceFirst("^(#+|[-*\u2022])\\s*", "");
                if (t.isEmpty()) continue;
                list.addView(change(a, t));
            }
            ScrollView sv = new ScrollView(a);
            sv.setVerticalFadingEdgeEnabled(true);
            sv.setFadingEdgeLength(dp(a, 24));
            sv.addView(list);
            LinearLayout.LayoutParams sp = full();
            sp.topMargin = dp(a, 18);
            c.addView(rule(a), sp);
            // never taller than a third of the screen, never padded out when there is little to say
            int most = (int) (a.getResources().getDisplayMetrics().heightPixels * 0.34f);
            list.measure(android.view.View.MeasureSpec.makeMeasureSpec(
                    a.getResources().getDisplayMetrics().widthPixels - dp(a, 40), android.view.View.MeasureSpec.EXACTLY), 0);
            c.addView(sv, new LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT,
                    Math.min(list.getMeasuredHeight(), most)));
            c.addView(rule(a), full());
        }

        TextView keeps = text(a, a.getString(R.string.nish_update_keeps), 12, QUIET);
        keeps.setGravity(android.view.Gravity.CENTER);
        keeps.setPaddingRelative(0, dp(a, 14), 0, dp(a, 10));
        c.addView(keeps, full());

        Button update = button(a, a.getString(R.string.nish_update_now), true);
        update.setTextColor(INK);
        update.setTextSize(16);
        update.setBackground(rounded(a, IVORY, 16));
        c.addView(update, new LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, dp(a, 52)));
        Button later = button(a, a.getString(R.string.update_later), false);
        later.setTextColor(QUIET);
        later.setBackground(rounded(a, 0x00000000, 16));
        c.addView(later, new LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, dp(a, 48)));

        Dialog d = bottomSheet(a, c);
        ((android.view.View) c.getParent().getParent()).setBackground(Ui.corners(a, SURFACE, 28, 28, 0, 0));
        if (d.getWindow() != null) d.getWindow().setWindowAnimations(R.style.NishSheet);
        later.setOnClickListener(v -> d.dismiss());
        Handler main = new Handler(Looper.getMainLooper());
        d.setOnDismissListener(x -> progress = null);
        Runnable idle = () -> {
            mark.setLoading(false);
            update.setEnabled(true);
            update.setAlpha(1f);
            update.setText(R.string.nish_update_now);
        };
        update.setOnClickListener(v -> {
            update.setEnabled(false);
            update.setAlpha(0.7f);
            update.setText(R.string.update_downloading);
            mark.setLoading(true);
            progress = percent -> main.post(() -> {
                if (percent >= 0 && !update.isEnabled())
                    update.setText(a.getString(R.string.nish_update_percent, percent));
            });
            new Thread(() -> {
                String res = install(a, r, true);
                main.post(() -> {
                    if (OPENED.equals(res)) {
                        // (the helper couldn't install it: Android's own reason, and its installer is open now)
                        if (quietSaid != null) Toast.makeText(a, quietSaid, Toast.LENGTH_LONG).show();
                        d.dismiss();
                    } else if (NEEDS_PERMISSION.equals(res)) {
                        Toast.makeText(a, R.string.update_needs_permission, Toast.LENGTH_LONG).show();
                        idle.run();
                    } else {
                        Toast.makeText(a, a.getString(R.string.update_failed_manual, res, REPO + "/releases/latest",
                                REPO + "#updating"), Toast.LENGTH_LONG).show();
                        idle.run();
                    }
                });
            }).start();
        });
        d.show();
    }

    /** One change: the text, led by a small slanted stroke (the mark's cut). */
    private static LinearLayout change(Activity a, String s) {
        LinearLayout line = row(a);
        line.setPaddingRelative(0, dp(a, 7), 0, dp(a, 7));
        android.view.View cut = new android.view.View(a);
        cut.setBackground(rounded(a, IVORY, 1));
        cut.setRotation(33);
        LinearLayout.LayoutParams cp = new LinearLayout.LayoutParams(dp(a, 3), dp(a, 11));
        cp.topMargin = dp(a, 5);
        cp.setMarginEnd(dp(a, 12));
        line.addView(cut, cp);
        TextView t = text(a, s, 14, IVORY);
        t.setLineSpacing(0, 1.2f);
        t.setTextDirection(android.view.View.TEXT_DIRECTION_FIRST_STRONG);
        line.addView(t, new LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1));
        return line;
    }

    private static android.view.View rule(Activity a) {
        android.view.View v = new android.view.View(a);
        v.setBackgroundColor(HAIRLINE);
        v.setMinimumHeight(Math.max(1, dp(a, 1)));
        return v;
    }

    // ------------------------------------------------------------ helpers

    private static String get(String url) throws IOException {
        HttpURLConnection h = (HttpURLConnection) new URL(url).openConnection();
        h.setConnectTimeout(10000);
        h.setReadTimeout(20000);
        h.setRequestProperty("Accept", "application/vnd.github+json");
        try (InputStream in = h.getInputStream()) {
            ByteArrayOutputStream b = new ByteArrayOutputStream();
            copy(in, b);
            return b.toString("UTF-8");
        } finally {
            h.disconnect();
        }
    }

    static void copy(InputStream in, OutputStream o) throws IOException {
        byte[] buf = new byte[64 * 1024];
        int n;
        while ((n = in.read(buf)) > 0) o.write(buf, 0, n);
    }

    /** "2.1.10" vs "2.1.9": compares number by number. */
    static int compare(String a, String b) {
        String[] x = a.split("\\."), y = b.split("\\.");
        for (int i = 0; i < Math.max(x.length, y.length); i++) {
            int p = i < x.length ? num(x[i]) : 0, q = i < y.length ? num(y[i]) : 0;
            if (p != q) return Integer.compare(p, q);
        }
        return 0;
    }

    private static int num(String s) {
        try {
            return Integer.parseInt(s.replaceAll("\\D.*", ""));
        } catch (NumberFormatException e) {
            return 0;
        }
    }
}
