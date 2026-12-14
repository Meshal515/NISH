package app.buddy.assistant;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.util.Log;

/** Brings the engine back after the phone restarts or NISH is updated, so opening NISH is instant. */
public final class NishBoot extends BroadcastReceiver {
    @Override
    public void onReceive(Context c, Intent intent) {
        String a = intent.getAction();
        if (!Intent.ACTION_BOOT_COMPLETED.equals(a) && !Intent.ACTION_MY_PACKAGE_REPLACED.equals(a)) return;
        if (!Nish.wasInstalled(c) || Nish.prefs(c).getBoolean("engine_off", false)) return;
        try {
            NishEngineService.start(c);
        } catch (IllegalStateException e) { // Android would not start it from the background: opening NISH will
            Log.w("Nish", "engine not started", e);
        }
    }
}
