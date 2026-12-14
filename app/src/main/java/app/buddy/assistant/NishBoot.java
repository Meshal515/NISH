package app.buddy.assistant;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.util.Log;

/**
 * Brings the engine back after the phone restarts or NISH is updated, only when the user turned that on in NISH
 * Health (off by default): a phone that restarts must not find NISH's Linux and agents running before anyone asked.
 * Never in safe mode or after an emergency stop.
 */
public final class NishBoot extends BroadcastReceiver {
    static boolean autostart(Context c) {
        return Nish.prefs(c).getBoolean("autostart", false);
    }

    static void setAutostart(Context c, boolean on) {
        Nish.prefs(c).edit().putBoolean("autostart", on).apply();
    }

    @Override
    public void onReceive(Context c, Intent intent) {
        String a = intent.getAction();
        if (!Intent.ACTION_BOOT_COMPLETED.equals(a) && !Intent.ACTION_MY_PACKAGE_REPLACED.equals(a)) return;
        if (!autostart(c) || !Nish.wasInstalled(c) || Nish.prefs(c).getBoolean("engine_off", false)) return;
        try {
            NishEngineService.start(c); // (refuses by itself in safe mode or after an emergency stop)
        } catch (IllegalStateException e) { // Android would not start it from the background: opening NISH will
            Log.w("Nish", "engine not started", e);
        }
    }
}
