package app.buddy.assistant;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.os.PowerManager;
import android.provider.Settings;
import android.widget.Toast;

import org.json.JSONException;
import org.json.JSONObject;

/**
 * What the agents may do with the phone, and the engine's controls: one place, read and changed by the web
 * screen's Account page (through NishNative) and by the native Hub that stands in while the engine is down.
 */
final class NishPhone {
    private NishPhone() {
    }

    /** Everything the page shows, read fresh each time (switches can change in Android's own settings). */
    static String state(Activity a) {
        try {
            boolean background = Background.setUp(a);
            return new JSONObject()
                    .put("control", BuddyService.get() != null)
                    .put("installs", Prefs.devMode(a))
                    .put("hidden", background && Prefs.outsideBackground(a))
                    .put("shell", background && Prefs.phoneShell(a))
                    .put("battery", a.getSystemService(PowerManager.class)
                            .isIgnoringBatteryOptimizations(a.getPackageName()))
                    .put("engine", NishEngineService.alive)
                    .put("load", NishGovernor.get(a).level().name())
                    .put("version", Updates.installed(a))
                    .toString();
        } catch (JSONException e) {
            return "";
        }
    }

    /** The three switches NISH keeps itself. Hidden screen and system commands need the background set up first. */
    static void set(Activity a, String key, boolean on) {
        switch (key) {
            case "installs":
                Prefs.setDevMode(a, on);
                break;
            case "hidden":
                if (on && !Background.setUp(a)) start(a, new Intent(a, BackgroundActivity.class));
                Prefs.setOutsideBackground(a, on);
                break;
            case "shell":
                if (on && !Background.setUp(a)) start(a, new Intent(a, BackgroundActivity.class));
                Prefs.setPhoneShell(a, on);
                break;
            case "control":
                control(a);
                break;
            case "battery":
                start(a, on ? new Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS,
                        Uri.parse("package:" + a.getPackageName()))
                        : new Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS));
                break;
            default:
                break;
        }
    }

    /** The native screens these settings lead to. Only these names: the page cannot open anything else. */
    static void open(Activity a, String what) {
        switch (what) {
            case "appRules":
                start(a, new Intent(a, AppPermissionsActivity.class));
                break;
            case "buttonRules":
                start(a, new Intent(a, AppPermissionsActivity.class).putExtra("page", "rules"));
                break;
            case "notificationRules":
                start(a, new Intent(a, RulesActivity.class));
                break;
            case "health":
                start(a, new Intent(a, NishHealthActivity.class));
                break;
            case "terminal":
                start(a, new Intent(a, TerminalActivity.class));
                break;
            default:
                break;
        }
    }

    /** Screen control is Android's own switch. Apps installed from a file see it greyed out until "Allow restricted settings". */
    static void control(Activity a) {
        Intent settings = new Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS);
        if (Build.VERSION.SDK_INT < 33 || BuddyService.get() != null) {
            start(a, settings);
            return;
        }
        new AlertDialog.Builder(a)
                .setTitle(R.string.nish_control)
                .setMessage(R.string.onboarding_access_restricted_steps)
                .setPositiveButton(R.string.nish_open_access, (d, w) -> start(a, settings))
                .setNeutralButton(R.string.nish_app_info, (d, w) -> start(a, new Intent(
                        Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + a.getPackageName()))))
                .show();
    }

    static void start(Activity a, Intent i) {
        try {
            a.startActivity(i);
        } catch (android.content.ActivityNotFoundException e) {
            Toast.makeText(a, String.valueOf(e.getMessage()), Toast.LENGTH_LONG).show();
        }
    }
}
