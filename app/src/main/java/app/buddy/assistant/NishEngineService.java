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

/**
 * Keeps the engine running while the user is away: a foreground service with a wake lock, so agents go on working
 * with the screen off or with another app in front.
 */
public final class NishEngineService extends Service {
    private static final String CHANNEL = "nish_engine", ACTION_STOP = "app.nish.hub.STOP_ENGINE";
    private static final int ID = 3773;

    static volatile boolean alive;

    private volatile boolean stopping;
    private volatile Process process;
    private Thread runner;
    private PowerManager.WakeLock lock;
    private ConnectivityManager.NetworkCallback network;

    static void start(Context c) {
        if (NishBackupActivity.busy) return;
        Nish.prefs(c).edit().putBoolean("engine_off", false).apply();
        c.startForegroundService(new Intent(c, NishEngineService.class));
    }

    static void stop(Context c) {
        c.stopService(new Intent(c, NishEngineService.class));
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        if (intent != null && ACTION_STOP.equals(intent.getAction())) {
            Nish.prefs(this).edit().putBoolean("engine_off", true).apply();
            stopSelf();
            return START_NOT_STICKY;
        }
        NotificationManager nm = getSystemService(NotificationManager.class);
        nm.createNotificationChannel(new NotificationChannel(CHANNEL, getString(R.string.nish_engine_channel),
                NotificationManager.IMPORTANCE_LOW));
        PendingIntent open = PendingIntent.getActivity(this, 0, new Intent(this, NishActivity.class),
                PendingIntent.FLAG_IMMUTABLE);
        PendingIntent halt = PendingIntent.getService(this, 1,
                new Intent(this, NishEngineService.class).setAction(ACTION_STOP), PendingIntent.FLAG_IMMUTABLE);
        Notification n = new Notification.Builder(this, CHANNEL)
                .setSmallIcon(R.drawable.ic_nish_mark)
                .setContentTitle(getString(R.string.nish_engine_running))
                .setContentIntent(open)
                .setOngoing(true)
                .addAction(new Notification.Action.Builder(null, getString(R.string.nish_stop), halt).build())
                .build();
        try {
            if (Build.VERSION.SDK_INT >= 34) startForeground(ID, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE);
            else startForeground(ID, n);
        } catch (IllegalStateException e) { // Android would not let it restart from the background
            Log.w("Nish", "engine not started", e);
            stopSelf();
            return START_NOT_STICKY;
        }
        alive = true;
        if (lock == null) {
            lock = getSystemService(PowerManager.class).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "nish:engine");
            lock.acquire();
        }
        if (runner == null || !runner.isAlive()) {
            stopping = false;
            runner = new Thread(this::run, "nish-engine");
            runner.start();
        }
        if (network == null) watchNetwork();
        return START_STICKY;
    }

    /** Linux's DNS follows the phone: moving between Wi-Fi and mobile data would leave it asking the old network's. */
    private void watchNetwork() {
        network = new ConnectivityManager.NetworkCallback() {
            @Override
            public void onLinkPropertiesChanged(Network n, LinkProperties p) {
                new Thread(() -> Mirrors.apply(getApplicationContext()), "nish-dns").start();
            }
        };
        try {
            getSystemService(ConnectivityManager.class).registerDefaultNetworkCallback(network);
        } catch (RuntimeException e) {
            Log.w("Nish", "network not watched", e);
        }
    }

    private void run() {
        int quickExits = 0;
        while (!stopping && quickExits < 4) {
            long began = SystemClock.elapsedRealtime();
            try {
                if (!Nish.installed(this)) {
                    if (!Nish.wasInstalled(this)) break; // the screen sets it up the first time
                    Nish.prepare(this, step -> { }); // NISH was updated: finish it without being opened
                }
                if (Nish.engineUp(this)) { // an engine from before is still serving
                    Thread.sleep(15_000);
                    continue;
                }
                Nish.writeFiles(this);
                Mirrors.apply(this);
                Process p = Linux.builder(this, "/bin/sh", "/root/.nish/bin/engine.sh").start();
                process = p;
                p.getOutputStream().close();
                File log = new File(getCacheDir(), "nish-engine.log");
                try (InputStream in = p.getInputStream(); OutputStream out = new FileOutputStream(log)) {
                    byte[] buf = new byte[8192];
                    long written = 0;
                    int count;
                    while ((count = in.read(buf)) > 0) {
                        if (written < 400_000) out.write(buf, 0, count);
                        written += count;
                    }
                }
                p.waitFor();
            } catch (InterruptedException e) {
                break;
            } catch (Exception e) {
                Log.w("Nish", "engine", e);
            }
            quickExits = SystemClock.elapsedRealtime() - began < 60_000 ? quickExits + 1 : 0;
            try {
                if (!stopping) Thread.sleep(3000);
            } catch (InterruptedException e) {
                break;
            }
        }
        if (!stopping) stopSelf();
    }

    @Override
    public void onDestroy() {
        stopping = true;
        alive = false;
        Process p = process;
        if (p != null && p.isAlive()) Linux.killTree(p);
        if (runner != null) runner.interrupt();
        if (network != null) {
            try {
                getSystemService(ConnectivityManager.class).unregisterNetworkCallback(network);
            } catch (RuntimeException ignored) { // never registered
            }
            network = null;
        }
        if (lock != null && lock.isHeld()) lock.release();
        lock = null;
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }
}
