package app.buddy.assistant;

import android.app.ActivityManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.os.BatteryManager;
import android.os.Handler;
import android.os.HandlerThread;
import android.os.Looper;
import android.os.PowerManager;
import android.os.StatFs;
import android.os.SystemClock;
import android.system.Os;
import android.system.OsConstants;

import java.io.File;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.util.List;
import java.util.concurrent.CopyOnWriteArrayList;

/**
 * NISH's resource governor: looks at the phone (memory as Android reports it, the kernel's memory pressure when it may
 * be read, the phone's thermal status, storage, battery) and at everything NISH runs (its Linux processes, their
 * memory and CPU), and sets one level: Normal, Elevated, Warning, Critical, Emergency (see NishPolicy). As the level
 * rises NISH does less, in this order:
 * - Elevated: recorded for diagnostics; WebView rendering and animations stay unaffected.
 * - Warning: no new heavy engine starts (adding an account, restarting the engine by itself).
 * - Critical: orphans, cache daemons, test browsers, and the heaviest build/check worker are shed; the user is told.
 * - Near Android's limit for child processes, at any level: what nothing owns, caches and test browsers are ended
 *   before Android ends the engine (NishPolicy.shed).
 * - Emergency, two looks in a row: everything NISH runs is stopped, gently first, and stays stopped until the user
 *   starts it again.
 * It only acts on NISH's own processes: Android gives an app no say over anything else, and none is claimed.
 *
 * It looks every 10 s (every second or two near the limit for child processes) while the engine runs and the screen is on, every 30 s with the screen off, and not at all
 * when nothing of NISH runs and no NISH screen is open; Android's own calls (memory trims, thermal changes) make it
 * look at once.
 */
final class NishGovernor {
    interface Listener {
        /** On the main thread. */
        void level(NishPolicy.Level level);
    }

    private static NishGovernor instance;

    static synchronized NishGovernor get(Context c) {
        if (instance == null) instance = new NishGovernor(c.getApplicationContext());
        return instance;
    }

    private static final String CHANNEL = "nish_health";
    private static final int NOTE = 3774;

    private final Context app;
    private final Handler handler, main = new Handler(Looper.getMainLooper());
    private final NishPolicy.Hysteresis hysteresis = new NishPolicy.Hysteresis();
    private final CopyOnWriteArrayList<Listener> listeners = new CopyOnWriteArrayList<>();
    private final long clockTick;
    private volatile NishPolicy.Level level = NishPolicy.Level.NORMAL;
    private volatile NishPolicy.Sample last;
    private volatile int peak;
    private volatile List<NishProcs.Info> lastProcs;
    private volatile int trim;
    private volatile long trimAt, busyAt;
    private long lastCpu = -1, lastCpuAt, lastBeat, lastCleanup;
    private int orphanStreak;
    private boolean scheduled, thermalWatched;

    private NishGovernor(Context app) {
        this.app = app;
        HandlerThread t = new HandlerThread("nish-governor", android.os.Process.THREAD_PRIORITY_BACKGROUND);
        t.start();
        handler = new Handler(t.getLooper());
        long tick = 100;
        try {
            tick = Math.max(1, Os.sysconf(OsConstants._SC_CLK_TCK));
        } catch (Throwable ignored) {
        }
        clockTick = tick;
    }

    NishPolicy.Level level() {
        return level;
    }

    /** Most recent telemetry sample, or null before the first look. */
    NishPolicy.Sample latest() {
        return last;
    }

    /** Below Warning: new work may start. */
    boolean allowNewWork() {
        return level.compareTo(NishPolicy.Level.WARNING) < 0;
    }

    /** NISH's processes used CPU in the last 10 minutes (an agent at work, not an idle engine). */
    boolean busy() {
        return busyAt > 0 && SystemClock.elapsedRealtime() - busyAt < 10 * 60_000L;
    }

    void addListener(Listener l) {
        listeners.addIfAbsent(l);
        kick();
    }

    void removeListener(Listener l) {
        listeners.remove(l);
    }

    /** Look now (and keep looking while there is something to look after). */
    void kick() {
        handler.post(this::sample);
    }

    /** Android asked apps to free memory (ComponentCallbacks2 level). */
    void onTrim(int level) {
        trim = level;
        trimAt = SystemClock.elapsedRealtime();
        NishSafety.log(app, "Android asked to free memory, level " + level);
        kick();
    }

    private void watchThermal() {
        if (thermalWatched) return;
        thermalWatched = true;
        try {
            app.getSystemService(PowerManager.class).addThermalStatusListener(app.getMainExecutor(), s -> kick());
        } catch (Exception ignored) {
        }
    }

    private void sample() {
        handler.removeCallbacksAndMessages(null);
        scheduled = false;
        watchThermal();
        NishPolicy.Sample s = new NishPolicy.Sample();
        ActivityManager am = app.getSystemService(ActivityManager.class);
        ActivityManager.MemoryInfo mi = new ActivityManager.MemoryInfo();
        am.getMemoryInfo(mi);
        s.totalMem = mi.totalMem;
        s.availMem = mi.availMem;
        s.threshold = mi.threshold;
        s.lowMemory = mi.lowMemory;
        if (SystemClock.elapsedRealtime() - trimAt < 60_000) s.trim = trim;
        psi(s);
        swap(s);
        List<NishProcs.Info> procs = NishProcs.scan();
        long[] t = NishProcs.totals(procs);
        s.processes = (int) t[0];
        s.zombies = (int) t[1];
        s.treeRssKb = t[2];
        s.threads = NishProcs.totalThreads(procs);
        s.childLimit = childLimit(app);
        peak = Math.max(peak, s.processes);
        if (s.childLimit > 0 && s.processes >= NishPolicy.SHED_AT) {
            int n = NishProcs.shed(procs, NishPolicy.SHED_TO);
            NishSafety.log(app, s.processes + " processes, Android allows " + s.childLimit + ": ended " + n);
            if (n > 0) {
                procs = NishProcs.scan();
                t = NishProcs.totals(procs);
                s.processes = (int) t[0];
                s.zombies = (int) t[1];
                s.treeRssKb = t[2];
                s.threads = NishProcs.totalThreads(procs);
            }
        }
        // Reap orphaned Linux processes (PPid=1 / detached from our process tree) proactively after 2 consecutive looks
        // so cancelled heavy commands (like tsgo/vitest) cannot leak gigabytes of RAM while total processes < SHED_AT.
        int orphanCount = NishProcs.reapOrphansIfPersistent(procs, orphanStreak);
        if (orphanCount < 0) {
            orphanStreak++;
        } else {
            orphanStreak = 0;
            if (orphanCount > 0) {
                NishSafety.log(app, "ended " + orphanCount + " orphaned Linux process(es) left outside NISH's tree");
                procs = NishProcs.scan();
                t = NishProcs.totals(procs);
                s.processes = (int) t[0];
                s.zombies = (int) t[1];
                s.treeRssKb = t[2];
                s.threads = NishProcs.totalThreads(procs);
            }
        }
        cpu(t[3]);
        PowerManager pm = app.getSystemService(PowerManager.class);
        try {
            s.thermal = pm.getCurrentThermalStatus();
            s.headroom = pm.getThermalHeadroom(10);
        } catch (Exception ignored) {
        }
        try {
            StatFs fs = new StatFs(app.getFilesDir().getPath());
            s.storageFree = fs.getAvailableBytes();
            s.storageTotal = fs.getTotalBytes();
        } catch (Exception ignored) {
        }
        Intent battery = app.registerReceiver(null, new IntentFilter(Intent.ACTION_BATTERY_CHANGED));
        if (battery != null) {
            int lvl = battery.getIntExtra(BatteryManager.EXTRA_LEVEL, -1), scale = battery.getIntExtra(BatteryManager.EXTRA_SCALE, 100);
            if (lvl >= 0 && scale > 0) s.battery = lvl * 100 / scale;
            s.charging = battery.getIntExtra(BatteryManager.EXTRA_PLUGGED, 0) != 0;
        }
        NishPolicy.Level seen = NishPolicy.level(s);
        NishPolicy.Level was = level, now = hysteresis.step(seen);
        last = s;
        lastProcs = procs;
        level = now;
        if (now != was) changed(was, now, s);
        act(now, s, procs);
        boolean visited = NishShare.look(app); // one of the user's computers is connected
        NishEngineService.keepCpu(app, busy() || visited);
        long el = SystemClock.elapsedRealtime();
        if (el - lastBeat > 60_000) {
            lastBeat = el;
            NishSafety.heartbeat(app, now.name(), NishEngineService.alive, s.treeRssKb / 1024);
        }
        next(s);
    }

    /** CPU time of all of NISH's processes since the last look: above 5 % of one core counts as busy. */
    private void cpu(long ticks) {
        long now = SystemClock.elapsedRealtime();
        if (lastCpu >= 0 && now > lastCpuAt) {
            double perSecond = Math.max(0, ticks - lastCpu) * 1000.0 / (now - lastCpuAt);
            if (perSecond >= clockTick * 0.05) busyAt = now;
        }
        lastCpu = ticks;
        lastCpuAt = now;
    }

    /** The kernel's memory pressure, where the phone lets an app read it (many don't: then it counts for nothing). */
    private static void psi(NishPolicy.Sample s) {
        try {
            String all = new String(Files.readAllBytes(new File("/proc/pressure/memory").toPath()), StandardCharsets.UTF_8);
            for (String line : all.split("\n")) {
                int at = line.indexOf("avg10=");
                if (at < 0) continue;
                int end = line.indexOf(' ', at);
                float v = Float.parseFloat(line.substring(at + 6, end < 0 ? line.length() : end));
                if (line.startsWith("some")) s.psiSome = v;
                else if (line.startsWith("full")) s.psiFull = v;
            }
        } catch (Exception ignored) {
        }
    }

    /**
     * How many child processes Android lets live, or 0 where it does not count them: before Android 12, and where the
     * owner turned the limit off (Developer options, "Disable child process restrictions").
     */
    static int childLimit(Context c) {
        if (android.os.Build.VERSION.SDK_INT < 31) return 0;
        try {
            String v = android.provider.Settings.Global.getString(c.getContentResolver(), "settings_enable_monitor_phantom_procs");
            if ("false".equals(v) || "0".equals(v)) return 0;
        } catch (RuntimeException hidden) { // Android does not let apps read it: assume the limit holds
        }
        return NishPolicy.CHILD_LIMIT;
    }

    /** The most processes seen since the last call: what the log says when the engine was killed. */
    int takePeak() {
        int p = peak;
        peak = 0;
        return p;
    }

    /** Reads ZRAM / swap totals from /proc/meminfo so swap thrashing is visible before Android flags lowMemory. */
    private static void swap(NishPolicy.Sample s) {
        try {
            String all = new String(Files.readAllBytes(new File("/proc/meminfo").toPath()), StandardCharsets.UTF_8);
            for (String line : all.split("\n")) {
                if (line.startsWith("SwapTotal:")) s.swapTotal = parseMeminfoBytes(line);
                else if (line.startsWith("SwapFree:")) s.swapFree = parseMeminfoBytes(line);
            }
        } catch (Exception ignored) {
        }
    }

    private static long parseMeminfoBytes(String line) {
        String[] parts = line.trim().split("\\s+");
        if (parts.length < 2) return -1;
        return Long.parseLong(parts[1]) * 1024L;
    }

    private void next(NishPolicy.Sample s) {
        boolean engine = NishEngineService.alive;
        if (!engine && listeners.isEmpty() && s.processes == 0) return; // nothing to look after until kicked
        boolean screenOn = app.getSystemService(PowerManager.class).isInteractive();
        long delay = engine ? (screenOn ? 10_000 : 30_000) : 15_000;
        if (level.compareTo(NishPolicy.Level.WARNING) >= 0) delay = Math.min(delay, screenOn ? 3_000 : 10_000);
        if (s.childLimit > 0 && s.processes >= s.childLimit - 8) delay = 1000;
        else if (s.childLimit > 0 && s.processes >= s.childLimit - 14) delay = Math.min(delay, 2500);
        scheduled = true;
        handler.postDelayed(this::sample, delay);
    }

    private void changed(NishPolicy.Level was, NishPolicy.Level now, NishPolicy.Sample s) {
        NishSafety.log(app, "load " + was + " → " + now + (s.why.isEmpty() ? "" : ": " + s.why));
        main.post(() -> {
            for (Listener l : listeners) l.level(now);
        });
        if (now.compareTo(NishPolicy.Level.CRITICAL) >= 0) notifyUser(now, s);
        else cancelNote();
    }

    private void act(NishPolicy.Level now, NishPolicy.Sample s, List<NishProcs.Info> procs) {
        if (now.compareTo(NishPolicy.Level.CRITICAL) >= 0) {
            long el = SystemClock.elapsedRealtime();
            if (el - lastCleanup > 20_000) {
                lastCleanup = el;
                int n = NishProcs.shedPressure(procs);
                if (n > 0) NishSafety.log(app, "shed " + n + " heavy/orphan process(es) under " + now + " pressure");
            }
        }
        if (hysteresis.emergencyStreak() >= 2 && (NishEngineService.alive || s.processes > 0)
                && NishSafety.stoppedBy(app) == null) {
            NishSafety.emergencyStop(app, "governor", s.why);
            notifyUser(NishPolicy.Level.EMERGENCY, s);
        }
    }

    private void notifyUser(NishPolicy.Level now, NishPolicy.Sample s) {
        NotificationManager nm = app.getSystemService(NotificationManager.class);
        nm.createNotificationChannel(new NotificationChannel(CHANNEL, app.getString(R.string.nish_health_channel),
                NotificationManager.IMPORTANCE_DEFAULT));
        PendingIntent open = PendingIntent.getActivity(app, 7, new Intent(app, NishHealthActivity.class)
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK), PendingIntent.FLAG_IMMUTABLE);
        String title = app.getString(NishSafety.stoppedBy(app) != null ? R.string.nish_health_stopped_note
                : s.childLimit > 0 && s.processes >= s.childLimit - 4 ? R.string.nish_limit_note
                : R.string.nish_health_pressure_note);
        String body = formatNotificationBody(now, s);
        Notification n = new Notification.Builder(app, CHANNEL)
                .setSmallIcon(R.drawable.ic_nish_mark)
                .setContentTitle(title)
                .setContentText(body)
                .setStyle(new Notification.BigTextStyle().bigText(body))
                .setContentIntent(open)
                .setOnlyAlertOnce(true)
                .setAutoCancel(true)
                .build();
        try {
            nm.notify(NOTE, n);
        } catch (Exception ignored) { // notifications not allowed
        }
    }

    private String formatNotificationBody(NishPolicy.Level now, NishPolicy.Sample s) {
        boolean ar = "ar".equals(Ui.locale(app).getLanguage());
        if (!ar) return now + (s.why.isEmpty() ? "" : ": " + s.why);
        String levelLabel = now == NishPolicy.Level.EMERGENCY ? "طوارئ"
                : now == NishPolicy.Level.CRITICAL ? "ضغط حرج"
                : now == NishPolicy.Level.WARNING ? "تنبيه"
                : "مستقر";
        StringBuilder b = new StringBuilder(levelLabel);
        if (s.availMem >= 0 && s.totalMem > 0) {
            b.append(" · المتاح ").append(s.availMem >> 20).append(" MB من ").append(s.totalMem >> 20).append(" MB");
        }
        if (s.processes > 0) {
            b.append(" · ").append(s.processes).append(" عملية");
        }
        return b.toString();
    }

    private void cancelNote() {
        if (NishSafety.stoppedBy(app) != null) return; // the note that says why it stopped stays
        app.getSystemService(NotificationManager.class).cancel(NOTE);
    }

    /** The latest look, for the diagnostics screen and the report. */
    String describe() {
        NishPolicy.Sample s = last;
        if (s == null) return "governor: no look yet";
        StringBuilder b = new StringBuilder();
        b.append("level ").append(level).append(s.why.isEmpty() ? "" : " (" + s.why + ")").append('\n');
        b.append("memory: ").append(s.availMem >> 20).append(" MB free of ").append(s.totalMem >> 20)
                .append(" MB, Android's low mark ").append(s.threshold >> 20).append(" MB").append(s.lowMemory ? ", LOW" : "")
                .append(s.swapTotal > 0 && s.swapFree >= 0 ? ", swap " + ((s.swapTotal - s.swapFree) >> 20) + "/" + (s.swapTotal >> 20) + " MB" : "")
                .append(s.psiSome >= 0 ? ", pressure " + s.psiSome + "% / " + s.psiFull + "%" : "").append('\n');
        b.append("NISH Linux: ").append(s.processes).append(s.childLimit > 0 ? " of " + s.childLimit : "")
                .append(" processes, ").append(s.threads).append(" threads, ").append(s.zombies).append(" zombies, ")
                .append(s.treeRssKb / 1024).append(" MB resident, ").append(busy() ? "busy" : "idle").append('\n');
        b.append("engine service: ").append(NishEngineService.alive ? "on" : "off").append(", wake lock: ")
                .append(NishEngineService.cpuHeld() ? "held" : "not held").append('\n');
        b.append("thermal status ").append(s.thermal).append(Float.isNaN(s.headroom) ? "" : ", headroom " + s.headroom)
                .append(" · storage ").append(s.storageFree >> 20).append(" MB free · battery ").append(s.battery)
                .append(s.charging ? "% charging" : "%").append('\n');
        List<NishProcs.Info> procs = lastProcs;
        if (procs != null) {
            int shown = 0;
            for (NishProcs.Info i : NishProcs.byMemory(procs)) {
                if (shown++ >= 12) break;
                b.append("  ").append(i.pid).append(" ").append(i.state).append(" ").append(i.rssKb / 1024).append(" MB  ")
                        .append(i.label != null ? "[" + i.label + "] " : "")
                        .append(i.cmd == null || i.cmd.isEmpty() ? i.name : i.cmd.length() > 90 ? i.cmd.substring(0, 90) + "…" : i.cmd)
                        .append('\n');
            }
        }
        return b.toString();
    }
}
