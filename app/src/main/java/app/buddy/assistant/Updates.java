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
        /** What GitHub says the file is: its size and SHA-256 ("" when it doesn't say), checked after the download. */
        long size = -1;
        String sha256 = "";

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
        String apk = null, sha = "";
        long size = -1;
        JSONArray assets = rel.optJSONArray("assets");
        for (int i = 0; assets != null && i < assets.length(); i++) {
            JSONObject a = assets.getJSONObject(i);
            String url = a.optString("browser_download_url");
            String name = a.optString("name");
            // NISH's own file only ("NISH-1.0.N.apk"): not a test-key build, a Beta, or a checksum
            if (name.matches("NISH-1\\.0\\.\\d+\\.apk") && url.startsWith(REPO + "/releases/download/")) {
                apk = url;
                size = a.optLong("size", -1);
                String digest = a.optString("digest");
                sha = digest.startsWith("sha256:") ? digest.substring(7).toLowerCase(java.util.Locale.ROOT) : "";
            }
        }
        String notes = rel.optString("body").trim();
        if (notes.length() > 1200) notes = notes.substring(0, 1200) + "…";
        Release r = new Release(rel.optString("tag_name").replaceFirst("^app-", "1.0."), notes, apk);
        r.size = size;
        r.sha256 = sha;
        return r;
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

    /** {@link #install(Context, Release)}; with user, what went wrong is in the user's language (for the sheet). */
    private static String install(Context c, Release r, boolean user) {
        if (r.apkUrl == null) return user ? c.getString(R.string.update_error_no_apk) : "The release has no APK yet.";
        File out = FilesProvider.apkFile(c);
        try {
            HttpURLConnection h = (HttpURLConnection) new URL(r.apkUrl).openConnection();
            h.setConnectTimeout(10000);
            h.setReadTimeout(60000);
            try (InputStream in = h.getInputStream(); OutputStream o = new FileOutputStream(out)) {
                copy(in, o);
            } finally {
                h.disconnect();
            }
        } catch (IOException e) {
            return user ? c.getString(R.string.update_error_download, e.getMessage())
                    : "The download failed (" + e.getMessage() + ").";
        }
        String why = compatible(c, out, r);
        if (why != null) {
            out.delete(); // (a damaged or foreign file is not left to be opened by hand)
            NishSafety.log(c, "update " + r.version + " not offered to Android: " + why);
            return user ? c.getString(R.string.nish_update_incompatible, why) : "Not installed: " + why;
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

    /**
     * Would Android install this file over the NISH that runs? Everything its package manager checks, said plainly,
     * before its installer can only say "App not installed": the whole file arrived (size, SHA-256 from GitHub), it
     * is NISH, signed by the same key as this one, and newer. Null when it would; else why not.
     */
    static String compatible(Context c, File apk, Release r) {
        if (r.size > 0 && apk.length() != r.size) {
            return c.getString(R.string.nish_update_why_cut, apk.length(), r.size);
        }
        if (!r.sha256.isEmpty()) {
            String got = sha256(apk);
            if (!r.sha256.equals(got)) return c.getString(R.string.nish_update_why_damaged);
        }
        android.content.pm.PackageManager pm = c.getPackageManager();
        android.content.pm.PackageInfo pi = pm.getPackageArchiveInfo(apk.getPath(),
                android.content.pm.PackageManager.GET_SIGNING_CERTIFICATES);
        if (pi == null) return c.getString(R.string.nish_update_why_unreadable);
        if (!c.getPackageName().equals(pi.packageName)) return c.getString(R.string.nish_update_why_other_app, pi.packageName);
        if (pi.getLongVersionCode() <= installedCode(c)) {
            return c.getString(R.string.nish_update_why_older, pi.getLongVersionCode(), installedCode(c));
        }
        try {
            android.content.pm.PackageInfo mine = pm.getPackageInfo(c.getPackageName(),
                    android.content.pm.PackageManager.GET_SIGNING_CERTIFICATES);
            if (!sameSigner(mine.signingInfo, pi.signingInfo)) {
                return c.getString(R.string.nish_update_why_other_key);
            }
        } catch (android.content.pm.PackageManager.NameNotFoundException ignored) {
        }
        return null;
    }

    private static boolean sameSigner(android.content.pm.SigningInfo a, android.content.pm.SigningInfo b) {
        if (a == null || b == null) return false;
        android.content.pm.Signature[] x = a.getApkContentsSigners(), y = b.getApkContentsSigners();
        return x != null && y != null && x.length > 0 && java.util.Arrays.equals(x, y);
    }

    private static String sha256(File f) {
        try (InputStream in = new java.io.FileInputStream(f)) {
            java.security.MessageDigest md = java.security.MessageDigest.getInstance("SHA-256");
            byte[] buf = new byte[64 * 1024];
            int n;
            while ((n = in.read(buf)) > 0) md.update(buf, 0, n);
            StringBuilder b = new StringBuilder();
            for (byte x : md.digest()) b.append(String.format(java.util.Locale.ROOT, "%02x", x));
            return b.toString();
        } catch (Exception e) {
            return "";
        }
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

    private static void sheet(Activity a, Release r) {
        LinearLayout c = column(a);
        c.addView(title(a, a.getString(R.string.update_available_title, r.version), 18));
        TextView sub = text(a, a.getString(R.string.update_sheet_text, installed(a)), 13, MUTED);
        sub.setPaddingRelative(0, dp(a, 4), 0, dp(a, 12));
        c.addView(sub);
        if (!r.notes.isEmpty()) {
            ScrollView sv = new ScrollView(a);
            TextView notes = text(a, r.notes.replace("**", "").replace("## ", "").replace("### ", ""), 14, TEXT);
            notes.setPaddingRelative(dp(a, 12), dp(a, 10), dp(a, 12), dp(a, 10));
            sv.addView(notes);
            sv.setBackground(rounded(a, BG, 12));
            c.addView(sv, new LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT,
                    Math.min(dp(a, 280), (int) (a.getResources().getDisplayMetrics().heightPixels * 0.4f))));
        }
        LinearLayout btns = row(a);
        Button later = button(a, a.getString(R.string.update_later), false);
        Button update = button(a, a.getString(R.string.update_action), true);
        btns.addView(later, new LinearLayout.LayoutParams(0, dp(a, 44), 1));
        LinearLayout.LayoutParams up = new LinearLayout.LayoutParams(0, dp(a, 44), 1);
        up.setMarginStart(dp(a, 10));
        btns.addView(update, up);
        LinearLayout.LayoutParams bp = full();
        bp.topMargin = dp(a, 14);
        c.addView(btns, bp);
        Dialog d = bottomSheet(a, c);
        later.setOnClickListener(v -> d.dismiss());
        Handler main = new Handler(Looper.getMainLooper());
        update.setOnClickListener(v -> {
            update.setEnabled(false);
            update.setText(R.string.update_downloading);
            new Thread(() -> {
                String res = install(a, r, true);
                main.post(() -> {
                    if (OPENED.equals(res)) {
                        // (the helper couldn't install it: Android's own reason, and its installer is open now)
                        if (quietSaid != null) Toast.makeText(a, quietSaid, Toast.LENGTH_LONG).show();
                        d.dismiss();
                    } else if (NEEDS_PERMISSION.equals(res)) {
                        Toast.makeText(a, R.string.update_needs_permission, Toast.LENGTH_LONG).show();
                        update.setEnabled(true);
                        update.setText(R.string.update_action);
                    } else {
                        Toast.makeText(a, a.getString(R.string.update_failed_manual, res, REPO + "/releases/latest",
                                REPO + "#updating"), Toast.LENGTH_LONG).show();
                        update.setEnabled(true);
                        update.setText(R.string.update_action);
                    }
                });
            }).start();
        });
        d.show();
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
