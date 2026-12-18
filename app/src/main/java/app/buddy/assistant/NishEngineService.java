package app.buddy.assistant;

import android.net.ConnectivityManager;
import android.net.LinkProperties;
import android.net.Network;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.ServiceInfo;
import android.os.Build;
import android.os.IBinder;
import android.os.PowerManager;
import android.os.SystemClock;
import android.util.Log;

import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;

/**
 * Runs the engine while the user is away: a foreground service that owns the engine's process.
 *
 * Its rules, so it can never wear the phone down by itself:
 * - It is never restarted by Android after its process was killed (START_NOT_STICKY): a kill for memory followed by
 *   an automatic restart that needs the same memory again is how a phone ends up thrashing.
 * - When the engine ends by itself it is started again after a growing pause (3 s, doubling, at most 5 minutes), and
 *   after 5 such ends within 10 minutes not at all, until the user starts it (NishPolicy).
 * - An engine left over from an earlier process of NISH's is ended and replaced by one this service owns, instead of
 *   being watched from afar.
 * - Before an engine starts, whatever a killed one left running is ended: leftovers count towards Android's limit for
 *   child processes, so without this every kill brings the next one closer.
 * - The CPU is kept awake (wake lock) only while NISH's processes are actually working, as the governor measures it,
 *   and for at most 10 minutes per renewal; an idle engine lets the phone sleep.
 * - It does not start in safe mode or after an emergency stop (NishSafety), nor while the governor says Warning or
 *   worse when no one asked.
 */
public final class NishEngineService extends Service {
    /** The exit code with which the engine asks to be started again at once (FREEDOM_RESTART_CODE on its side). */
    static final int FREEDOM_RESTART = 75;
    private long lastPlannedRestart = -60_000;

    private static final String CHANNEL = "nish_engine", ACTION_STOP_SUFFIX = ".STOP_ENGINE";
    private static final int ID = 3773;
    private static final long WAKE_MS = 10 * 60_000L;

    static volatile boolean alive;
    private static volatile NishEngineService running;

    private volatile boolean stopping;
    private volatile Process process;
    private Thread runner;
    private PowerManager.WakeLock lock;
    private ConnectivityManager.NetworkCallback network;

    /**
     * Starts the engine unless NISH is held (safe mode, or stopped until the user starts it). A start the user asked
     * for releases the hold first (NishSafety.release). Returns whether it was asked to start.
     */
    static boolean start(Context c) {
        if (NishSafety.held(c)) {
            NishSafety.log(c, "engine not started: " + (NishSafety.safeMode(c) ? "safe mode" : "stopped by "
                    + NishSafety.stoppedBy(c)));
            return false;
        }
        if (NishBackupActivity.busy) return false;
        Nish.prefs(c).edit().putBoolean("engine_off", false).putString("engine_failures", "").apply();
        c.startForegroundService(new Intent(c, NishEngineService.class));
        NishGovernor.get(c).kick();
        return true;
    }

    static void stop(Context c) {
        c.stopService(new Intent(c, NishEngineService.class));
    }

    /** The governor's measure of work: hold the CPU awake while busy, let it sleep when not. */
    static void keepCpu(Context c, boolean busy) {
        NishEngineService s = running;
        if (s != null) s.wake(busy);
    }

    static boolean cpuHeld() {
        NishEngineService s = running;
        return s != null && s.lock != null && s.lock.isHeld();
    }

    private synchronized void wake(boolean busy) {
        if (stopping) return;
        if (lock == null) {
            lock = getSystemService(PowerManager.class).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "nish:engine");
            lock.setReferenceCounted(false);
        }
        if (busy) lock.acquire(WAKE_MS); // renewed by every busy look; lapses by itself if the looks stop
        else if (lock.isHeld()) lock.release();
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        String actionStop = getPackageName() + ACTION_STOP_SUFFIX;
        if (intent != null && (actionStop.equals(intent.getAction())
                || "app.nish.hub.STOP_ENGINE".equals(intent.getAction()))) {
            Nish.prefs(this).edit().putBoolean("engine_off", true).apply();
            NishSafety.log(this, "engine stopped from its notification");
            stopSelf();
            return START_NOT_STICKY;
        }
        NotificationManager nm = getSystemService(NotificationManager.class);
        nm.createNotificationChannel(new NotificationChannel(CHANNEL, getString(R.string.nish_engine_channel),
                NotificationManager.IMPORTANCE_LOW));
        PendingIntent open = PendingIntent.getActivity(this, 0, new Intent(this, NishActivity.class),
                PendingIntent.FLAG_IMMUTABLE);
        PendingIntent halt = PendingIntent.getService(this, 1,
                new Intent(this, NishEngineService.class).setAction(actionStop), PendingIntent.FLAG_IMMUTABLE);
        PendingIntent health = PendingIntent.getActivity(this, 2, new Intent(this, NishHealthActivity.class),
                PendingIntent.FLAG_IMMUTABLE);
        String appName = getString(R.string.app_name);
        String runningTitle = getString(R.string.nish_engine_running);
        if (!"NISH".equals(appName) && runningTitle.contains("NISH")) {
            runningTitle = runningTitle.replace("NISH", appName);
        }
        Notification n = new Notification.Builder(this, CHANNEL)
                .setSmallIcon(R.drawable.ic_nish_mark)
                .setContentTitle(runningTitle)
                .setContentIntent(open)
                .setOngoing(true)
                .setOnlyAlertOnce(true)
                .addAction(new Notification.Action.Builder(null, getString(R.string.nish_stop), halt).build())
                .addAction(new Notification.Action.Builder(null, getString(R.string.nish_health_title), health).build())
                .build();
        try {
            if (Build.VERSION.SDK_INT >= 34) startForeground(ID, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE);
            else startForeground(ID, n);
        } catch (IllegalStateException e) { // Android would not let it start from the background
            Log.w("Nish", "engine not started", e);
            stopSelf();
            return START_NOT_STICKY;
        }
        if (NishSafety.held(this)) { // (a start already queued when the hold came)
            stopSelf();
            return START_NOT_STICKY;
        }
        alive = true;
        running = this;
        if (runner == null || !runner.isAlive()) {
            stopping = false;
            runner = new Thread(this::run, "nish-engine");
            runner.start();
        }
        if (network == null) watchNetwork();
        NishGovernor.get(this).kick();
        return START_NOT_STICKY;
    }

    /** Linux's DNS follows the phone: moving between Wi-Fi and mobile data would leave it asking the old network's. */
    private void watchNetwork() {
        network = new ConnectivityManager.NetworkCallback() {
            @Override
            public void onLinkPropertiesChanged(Network n, LinkProperties p) {
                new Thread(() -> {
                    Mirrors.apply(getApplicationContext());
                    NishShare.write(getApplicationContext());
                }, "nish-dns").start();
            }
        };
        try {
            getSystemService(ConnectivityManager.class).registerDefaultNetworkCallback(network);
        } catch (RuntimeException e) {
            Log.w("Nish", "network not watched", e);
        }
    }

    private void run() {
        SharedPreferences prefs = Nish.prefs(this);
        cleanProotTmp();
        while (!stopping) {
            long began = SystemClock.elapsedRealtime();
            try {
                if (!Nish.installed(this)) {
                    if (!Nish.wasInstalled(this)) break; // the screen sets it up the first time
                    Nish.prepare(this, step -> { }); // NISH was updated: finish it without being opened
                }
                if (Nish.engineUp(this) && !endLeftover()) {
                    NishSafety.log(this, "another engine holds the port and is not NISH's to end: stopping");
                    break;
                }
                int left = NishProcs.endOrphans(2000);
                if (left > 0) NishSafety.log(this, "ended " + left + " processes an earlier engine left running");
                Nish.writeFiles(this);
                Mirrors.apply(this);
                Process p = Linux.builder(this, "/bin/sh", "/root/.nish/bin/engine.sh").start();
                process = p;
                NishProcs.track("engine", p);
                NishSafety.log(this, "engine started (pid " + NishProcs.pid(p) + ")");
                p.getOutputStream().close();
                File log = new File(getCacheDir(), "nish-engine.log");
                File prev = new File(getCacheDir(), "nish-engine.prev.log");
                if (log.exists()) {
                    prev.delete();
                    log.renameTo(prev); // the last run's output stays, for when this one fails
                }
                try (InputStream in = p.getInputStream(); OutputStream out = new FileOutputStream(log)) {
                    byte[] buf = new byte[8192];
                    long written = 0;
                    int count;
                    while ((count = in.read(buf)) > 0) {
                        if (written < 400_000) out.write(buf, 0, count);
                        written += count;
                    }
                }
                int code = p.waitFor();
                if (stopping) break;
                // Freedom: the engine asked to be started again (a build applied, or a return to the official one).
                // Planned, so it neither counts as a failure nor waits.
                // A second ask within 30 s is treated as a failure, so a build that keeps asking cannot spin.
                if (code == FREEDOM_RESTART && SystemClock.elapsedRealtime() - lastPlannedRestart > 30_000) {
                    lastPlannedRestart = SystemClock.elapsedRealtime();
                    NishSafety.log(this, "engine restarts as asked (Freedom)");
                    continue;
                }
                int most = NishGovernor.get(this).takePeak(), limit = NishGovernor.childLimit(this);
                boolean killed = code == 137 || code == 9;
                NishSafety.log(this, (killed ? "engine was killed (" : "engine ended by itself with (") + code + ") after "
                        + (SystemClock.elapsedRealtime() - began) / 1000 + " s; at most " + most + " processes ran"
                        + (killed && limit > 0 && most >= limit - 8 ? ": Android's limit of " + limit + " child processes" : ""));
            } catch (InterruptedException e) {
                break;
            } catch (Exception e) {
                Log.w("Nish", "engine", e);
                NishSafety.log(this, "engine failed: " + e);
            }
            if (stopping) break;
            long now = System.currentTimeMillis();
            String list = NishPolicy.pushTime(prefs.getString("engine_failures", ""), now, 8);
            prefs.edit().putString("engine_failures", list).apply();
            long[] failures = NishPolicy.times(list);
            if (NishPolicy.engineGivesUp(failures, now)) {
                NishSafety.log(this, "engine failed " + NishPolicy.ENGINE_MAX_FAILURES + " times within "
                        + NishPolicy.ENGINE_WINDOW_MS / 60_000 + " minutes: not started again until the user does");
                prefs.edit().putBoolean("engine_off", true).putBoolean("engine_gave_up", true).apply();
                break;
            }
            if (!waitForRoom()) break;
            long wait = NishPolicy.restartDelayMs(NishPolicy.within(failures, now, NishPolicy.ENGINE_WINDOW_MS));
            try {
                Thread.sleep(wait);
            } catch (InterruptedException e) {
                break;
            }
        }
        if (!stopping) stopSelf();
    }

    /**
     * The phone is under pressure: wait for it to pass, at most 10 minutes. Giving up at once left NISH without an
     * engine until the user opened it, after a pressure that lasted seconds. False: stop.
     */
    private boolean waitForRoom() {
        NishGovernor g = NishGovernor.get(this);
        if (g.allowNewWork()) return true;
        NishSafety.log(this, "engine waits: the phone is under pressure (" + g.level() + ")");
        for (int i = 0; i < 120 && !stopping; i++) {
            try {
                Thread.sleep(5000);
            } catch (InterruptedException e) {
                return false;
            }
            if (g.allowNewWork()) return true;
        }
        if (!stopping) NishSafety.log(this, "engine not restarted: the pressure did not pass (" + g.level() + ")");
        return false;
    }

    /**
     * proot's temporary files outlive a process that was killed: removed when no Linux process runs at all (so none
     * is in use), and only those older than an hour. Nothing of the user's is there: it is proot's own scratch folder.
     */
    private void cleanProotTmp() {
        File[] old = new File(getCacheDir(), "proot").listFiles();
        if (old == null || old.length == 0 || !NishProcs.scan().isEmpty()) return;
        long before = System.currentTimeMillis() - 3600_000L;
        int n = 0;
        for (File f : old) {
            if (f.lastModified() < before) {
                Linux.deleteTree(f);
                n++;
            }
        }
        if (n > 0) NishSafety.log(this, "removed " + n + " stale proot temporary files");
    }

    /**
     * An engine from an earlier process of NISH's still serves: end it (it is NISH's own process, named in its pid
     * file), so this service owns the one that runs. False when the port is someone else's.
     */
    private boolean endLeftover() {
        try {
            File pidFile = new File(Nish.dir(this), "engine.pid");
            int pid = Integer.parseInt(new String(Files.readAllBytes(pidFile.toPath()), StandardCharsets.UTF_8).trim());
            File proc = new File("/proc/" + pid);
            if (android.system.Os.stat(proc.getPath()).st_uid != android.os.Process.myUid()) return false;
            String cmd = new String(Files.readAllBytes(new File(proc, "cmdline").toPath()), StandardCharsets.UTF_8);
            // (under proot the command line is the engine's own; its environment names the readiness secret either way)
            if (!cmd.contains("nish-engine") && !new String(Files.readAllBytes(new File(proc, "environ").toPath()),
                    StandardCharsets.UTF_8).contains("NISH_READINESS_SECRET=")) return false;
            NishSafety.log(this, "ending an engine left by an earlier NISH process (pid " + pid + ")");
            android.os.Process.sendSignal(pid, 15);
            for (int i = 0; i < 30 && new File("/proc/" + pid).exists(); i++) Thread.sleep(100);
            if (new File("/proc/" + pid).exists()) android.os.Process.killProcess(pid);
            for (int i = 0; i < 20 && Nish.engineUp(this); i++) Thread.sleep(150);
            return !Nish.engineUp(this);
        } catch (Exception e) { // no pid file, or not ours to read: not NISH's
            return false;
        }
    }

    @Override
    public void onDestroy() {
        stopping = true;
        alive = false;
        running = null;
        final Process p = process;
        if (runner != null) runner.interrupt();
        synchronized (this) {
            if (lock != null && lock.isHeld()) lock.release();
            lock = null;
        }
        if (p != null && p.isAlive()) { // asked to end first, so it can close its database; ended after 4 s
            new Thread(() -> NishProcs.stopTree(p, 4000), "nish-engine-stop").start();
        }
        if (network != null) {
            try {
                getSystemService(ConnectivityManager.class).unregisterNetworkCallback(network);
            } catch (RuntimeException ignored) { // never registered
            }
            network = null;
        }
        NishSafety.log(this, "engine service stopped");
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }
}
