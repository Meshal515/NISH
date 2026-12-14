package app.buddy.assistant;

import android.app.ActivityManager;
import android.app.ApplicationExitInfo;
import android.content.Context;
import android.content.SharedPreferences;
import android.os.Build;
import android.os.SystemClock;
import android.provider.Settings;
import android.util.Log;

import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.List;
import java.util.Locale;

/**
 * NISH's safety switches and the record they keep:
 * - Safe mode: nothing starts by itself (no engine, agents, hidden screens, scheduled runs or helpers), the screens
 *   that remain use no web view. Switched on by the user, or by itself after repeated crashes (crash-loop protection).
 * - Stopped: the user's emergency stop (or the governor's, under pressure that lasted) ended everything NISH runs,
 *   and nothing starts again until the user says so.
 * - The diagnostics log: why Android ended NISH's process before (its own exit records), restarts of the phone,
 *   renderer losses, the governor's levels. Kept in the app's private storage, bounded, never sent anywhere.
 */
final class NishSafety {
    private static final String TAG = "NishSafety";
    private static final long LOG_MAX = 128 * 1024;

    private NishSafety() {
    }

    static SharedPreferences prefs(Context c) {
        return c.getSharedPreferences("nish_safety", Context.MODE_PRIVATE);
    }

    // ------------------------------------------------------------------ the switches

    static boolean safeMode(Context c) {
        return prefs(c).getBoolean("safe_mode", false);
    }

    static String safeReason(Context c) {
        return prefs(c).getString("safe_reason", "");
    }

    static void setSafeMode(Context c, boolean on, String reason) {
        prefs(c).edit().putBoolean("safe_mode", on).putString("safe_reason", on ? reason : "")
                .putString("crashes", on ? prefs(c).getString("crashes", "") : "").commit();
        log(c, on ? "safe mode on: " + reason : "safe mode off");
    }

    /** "user" or "governor" when everything was stopped and must stay so until the user starts it; else null. */
    static String stoppedBy(Context c) {
        return prefs(c).getString("stopped_by", null);
    }

    static String stoppedWhy(Context c) {
        return prefs(c).getString("stopped_why", "");
    }

    /** Nothing may start by itself: safe mode, or stopped. A start the user asks for clears this first. */
    static boolean held(Context c) {
        return safeMode(c) || stoppedBy(c) != null;
    }

    /** The user asked to start again (or left safe mode): automatic starts are allowed once more. */
    static void release(Context c) {
        prefs(c).edit().remove("stopped_by").remove("stopped_why").commit();
    }

    /**
     * Stops everything NISH runs and keeps it stopped: the engine and its service, every agent, terminal, build and
     * install in NISH's Linux (asked to end first, so the engine can save; ended after a few seconds), the hidden
     * screens and their helper, the wake lock. Blocking: call it off the main thread.
     */
    static void emergencyStop(Context c, String by, String why) {
        Context app = c.getApplicationContext();
        prefs(app).edit().putString("stopped_by", by).putString("stopped_why", why == null ? "" : why).commit();
        Nish.prefs(app).edit().putBoolean("engine_off", true).commit();
        log(app, "emergency stop by " + by + (why == null || why.isEmpty() ? "" : ": " + why));
        try {
            NishEngineService.stop(app);
        } catch (Exception e) {
            Log.w(TAG, "service", e);
        }
        // the hidden screens' helper runs as the shell user, outside the app: it is asked to close them and end
        if (Background.setUp(app)) {
            try {
                HiddenMute.restoreAllNow(app); // while it still runs: apps silenced on a hidden screen are heard again
            } catch (Exception ignored) {
            }
            try {
                Background.call(app, "quit");
            } catch (Exception ignored) { // not running
            }
        }
        int n = NishProcs.stopAll(3000);
        log(app, "stopped " + n + " Linux processes");
    }

    // ------------------------------------------------------------------ crash-loop protection and the record

    /**
     * Called once as the app's process starts: records why Android ended the previous one, notices a restart of the
     * phone while NISH was working, catches this process's own crashes, and turns safe mode on after repeated ones.
     */
    static void appStarted(Context c) {
        final Context app = c.getApplicationContext();
        final Thread.UncaughtExceptionHandler previous = Thread.getDefaultUncaughtExceptionHandler();
        // the crash's own words go in the log; it is counted once, from Android's exit record at the next start
        Thread.setDefaultUncaughtExceptionHandler((t, e) -> {
            try {
                log(app, "crash in " + t.getName() + ": " + e);
            } catch (Throwable ignored) {
            }
            if (previous != null) previous.uncaughtException(t, e);
        });
        try {
            exitReasons(app);
            reboots(app);
        } catch (Throwable t) { // diagnostics never stop NISH from starting
            Log.w(TAG, "diagnostics", t);
        }
    }

    private static void countCrash(Context c, String what) {
        SharedPreferences p = prefs(c);
        long now = System.currentTimeMillis();
        String list = NishPolicy.pushTime(p.getString("crashes", ""), now, 8);
        p.edit().putString("crashes", list).commit();
        log(c, what);
        if (!safeMode(c) && NishPolicy.crashLoop(NishPolicy.times(list), now)) {
            setSafeMode(c, true, "auto: " + NishPolicy.CRASH_LOOP + " crashes within "
                    + NishPolicy.CRASH_WINDOW_MS / 60_000 + " minutes");
        }
    }

    /** Android's own record of how NISH's earlier processes ended (Android 11+), read once per entry. */
    private static void exitReasons(Context c) {
        ActivityManager am = c.getSystemService(ActivityManager.class);
        List<ApplicationExitInfo> all = am.getHistoricalProcessExitReasons(null, 0, 16);
        SharedPreferences p = prefs(c);
        long seen = p.getLong("exit_seen", 0), newest = seen;
        for (int i = all.size() - 1; i >= 0; i--) { // oldest first
            ApplicationExitInfo e = all.get(i);
            if (e.getTimestamp() <= seen) continue;
            newest = Math.max(newest, e.getTimestamp());
            String line = "process ended " + time(e.getTimestamp()) + ": " + reason(e.getReason())
                    + (e.getDescription() == null ? "" : " (" + e.getDescription() + ")")
                    + " importance=" + e.getImportance() + " pss=" + e.getPss() / 1024 + "MB rss=" + e.getRss() / 1024 + "MB";
            log(c, line);
            if (bad(e)) {
                countCrash(c, "counted as a crash: " + reason(e.getReason()));
                saveTrace(c, e);
            }
        }
        if (newest != seen) p.edit().putLong("exit_seen", newest).apply();
    }

    /** Crashes, hangs and kills that mean NISH misbehaved (not the ordinary kills of an app in the background). */
    private static boolean bad(ApplicationExitInfo e) {
        switch (e.getReason()) {
            case ApplicationExitInfo.REASON_CRASH:
            case ApplicationExitInfo.REASON_CRASH_NATIVE:
            case ApplicationExitInfo.REASON_ANR:
            case ApplicationExitInfo.REASON_INITIALIZATION_FAILURE:
            case ApplicationExitInfo.REASON_EXCESSIVE_RESOURCE_USAGE:
                return true;
            case ApplicationExitInfo.REASON_LOW_MEMORY: // ended for memory while in front or serving the user
                return e.getImportance() <= ActivityManager.RunningAppProcessInfo.IMPORTANCE_FOREGROUND_SERVICE;
            default:
                return false;
        }
    }

    static String reason(int r) {
        switch (r) {
            case ApplicationExitInfo.REASON_ANR: return "ANR (not responding)";
            case ApplicationExitInfo.REASON_CRASH: return "crash";
            case ApplicationExitInfo.REASON_CRASH_NATIVE: return "native crash";
            case ApplicationExitInfo.REASON_DEPENDENCY_DIED: return "dependency died";
            case ApplicationExitInfo.REASON_EXCESSIVE_RESOURCE_USAGE: return "excessive resource use";
            case ApplicationExitInfo.REASON_EXIT_SELF: return "exited itself";
            case ApplicationExitInfo.REASON_INITIALIZATION_FAILURE: return "initialization failure";
            case ApplicationExitInfo.REASON_LOW_MEMORY: return "low memory killer";
            case ApplicationExitInfo.REASON_OTHER: return "other";
            case ApplicationExitInfo.REASON_PERMISSION_CHANGE: return "permission change";
            case ApplicationExitInfo.REASON_SIGNALED: return "signaled";
            case ApplicationExitInfo.REASON_USER_REQUESTED: return "user requested (force stop / update)";
            case ApplicationExitInfo.REASON_USER_STOPPED: return "user stopped";
            default: return "reason " + r;
        }
    }

    /** The start of an ANR's thread dump or a native crash's tombstone, kept beside the log (one of each, bounded). */
    private static void saveTrace(Context c, ApplicationExitInfo e) {
        boolean anr = e.getReason() == ApplicationExitInfo.REASON_ANR;
        if (!anr && e.getReason() != ApplicationExitInfo.REASON_CRASH_NATIVE) return;
        try (InputStream in = e.getTraceInputStream()) {
            if (in == null) return;
            byte[] buf = new byte[32 * 1024];
            int n = 0, r;
            while (n < buf.length && (r = in.read(buf, n, buf.length - n)) > 0) n += r;
            File f = new File(dir(c), anr ? "last-anr.txt" : "last-native-crash.bin");
            try (FileOutputStream out = new FileOutputStream(f)) {
                out.write(buf, 0, n);
            }
            log(c, "saved the start of its trace: " + f.getName());
        } catch (Exception ignored) {
        }
    }

    /**
     * The phone restarted since NISH last ran: said in the log, and whether NISH was busy shortly before (its last
     * heartbeat). This is the only trace of a full restart an app can see without root.
     */
    private static void reboots(Context c) {
        int boot = Settings.Global.getInt(c.getContentResolver(), Settings.Global.BOOT_COUNT, -1);
        SharedPreferences p = prefs(c);
        int was = p.getInt("boot", -1);
        if (boot >= 0 && was >= 0 && boot != was) {
            long bootAt = System.currentTimeMillis() - SystemClock.elapsedRealtime();
            long beat = p.getLong("beat", 0);
            String level = p.getString("beat_level", "?");
            String busy = beat > 0 && bootAt - beat < 3 * 60_000L
                    ? " NISH was running " + Math.max(0, (bootAt - beat) / 1000) + " s before (level " + level + ", engine "
                    + (p.getBoolean("beat_engine", false) ? "on" : "off") + ", " + p.getLong("beat_rss", 0) + " MB in Linux)"
                    : " NISH was not running shortly before";
            log(c, "the phone restarted (boot " + was + " → " + boot + ", at " + time(bootAt) + ")." + busy);
        }
        if (boot >= 0 && boot != was) p.edit().putInt("boot", boot).apply();
    }

    /** Written by the governor now and then: what NISH was doing, for the next start to compare with a restart. */
    static void heartbeat(Context c, String level, boolean engine, long rssMb) {
        prefs(c).edit().putLong("beat", System.currentTimeMillis()).putString("beat_level", level)
                .putBoolean("beat_engine", engine).putLong("beat_rss", rssMb).apply();
    }

    /** The screen's renderer went away: true while NISH may still rebuild it by itself. */
    static boolean rendererGone(Context c, boolean crashed, int priority) {
        SharedPreferences p = prefs(c);
        long now = System.currentTimeMillis();
        String list = NishPolicy.pushTime(p.getString("renderer", ""), now, 6);
        p.edit().putString("renderer", list).apply();
        boolean again = !NishPolicy.rendererGivesUp(NishPolicy.times(list), now);
        log(c, "web view renderer " + (crashed ? "crashed" : "was killed (memory)") + ", priority " + priority
                + (again ? ", rebuilding" : ", not rebuilt: too many times lately"));
        return again;
    }

    // ------------------------------------------------------------------ the log

    static File dir(Context c) {
        File d = new File(c.getFilesDir(), "nish-diag");
        d.mkdirs();
        return d;
    }

    private static String time(long t) {
        return new SimpleDateFormat("yyyy-MM-dd HH:mm:ss", Locale.ROOT).format(new Date(t));
    }

    /** One line in the diagnostics log; the log is kept under 128 KB (the older half moves aside). */
    static synchronized void log(Context c, String line) {
        Log.i(TAG, line);
        try {
            File f = new File(dir(c), "log.txt");
            if (f.length() > LOG_MAX) {
                File old = new File(dir(c), "log.1.txt");
                old.delete();
                f.renameTo(old);
            }
            try (FileOutputStream out = new FileOutputStream(f, true)) {
                out.write((time(System.currentTimeMillis()) + "  " + line + "\n").getBytes(StandardCharsets.UTF_8));
            }
        } catch (IOException ignored) {
        }
    }

    /** The newest part of the log, for the diagnostics screen and to copy. */
    static String tail(Context c, int max) {
        try {
            byte[] all = Files.readAllBytes(new File(dir(c), "log.txt").toPath());
            String s = new String(all, StandardCharsets.UTF_8);
            return s.length() > max ? s.substring(s.length() - max) : s;
        } catch (IOException e) {
            return "";
        }
    }

    /** What to copy for whoever investigates: the device, NISH's state and the log. No tokens or keys are in it. */
    static String report(Context c) {
        StringBuilder b = new StringBuilder();
        b.append("NISH ").append(BuildInfo.VERSION).append(" · ").append(Build.MANUFACTURER).append(' ')
                .append(Build.MODEL).append(" · Android ").append(Build.VERSION.RELEASE).append(" (SDK ")
                .append(Build.VERSION.SDK_INT).append(")\n");
        b.append("safe mode: ").append(safeMode(c)).append(' ').append(safeReason(c))
                .append(" · stopped by: ").append(stoppedBy(c)).append(' ').append(stoppedWhy(c)).append('\n');
        b.append(NishGovernor.get(c).describe()).append('\n');
        b.append(tail(c, 24_000));
        return b.toString();
    }
}
