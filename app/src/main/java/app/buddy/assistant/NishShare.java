package app.buddy.assistant;

import android.content.Context;
import android.net.wifi.WifiManager;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.io.File;
import java.io.IOException;
import java.net.Inet4Address;
import java.net.InetAddress;
import java.net.NetworkInterface;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;

/**
 * NISH opened on the user's own computers: the engine on this phone also listens on the phone's Wi-Fi, hotspot and
 * Tailscale addresses, so NISH on a computer shows these same chats and files as they happen. Off by default. A
 * computer still needs a one-time code made on this phone, and can be removed here.
 *
 * Android does not let the engine list the phone's addresses, so they are kept in a file for it (nishShare.ts). It
 * refuses a connection through any other, mobile data included, and writes beside it how many other devices are
 * connected: while there is one, the phone stays awake enough to answer.
 */
final class NishShare {
    private static WifiManager.WifiLock wifi;

    private NishShare() {
    }

    static boolean on(Context c) {
        return Nish.prefs(c).getBoolean("share", false);
    }

    /** Counts from the engine's next start. Its sign-in goes by how it listens, so this screen signs in anew. */
    static void set(Context c, boolean on) {
        Nish.prefs(c).edit().putBoolean("share", on).putBoolean("paired", false).commit();
        write(c);
        hold(c, false);
    }

    private static File file(Context c) {
        return new File(Nish.dir(c), "share");
    }

    /** One address the phone can be reached at: its kind (NishPolicy.shareKind), interface and number. */
    private static List<String[]> addresses() {
        List<String[]> out = new ArrayList<>();
        try {
            for (NetworkInterface n : Collections.list(NetworkInterface.getNetworkInterfaces())) {
                if (!n.isUp() || n.isLoopback()) continue;
                for (InetAddress a : Collections.list(n.getInetAddresses())) {
                    String kind = a instanceof Inet4Address ? NishPolicy.shareKind(n.getName(), a.getAddress()) : null;
                    if (kind != null) out.add(new String[]{kind, n.getName(), a.getHostAddress()});
                }
            }
        } catch (IOException | NullPointerException ignored) { // no network at all
        }
        out.sort((x, y) -> x[0].compareTo(y[0])); // lan, tailnet, vpn
        return out;
    }

    /** The engine's list, as the phone's networks are now. No file: the engine listens on this phone only. */
    static synchronized void write(Context c) {
        File f = file(c);
        if (!on(c)) {
            f.delete();
            devicesFile(c).delete();
            return;
        }
        StringBuilder b = new StringBuilder();
        for (String[] a : addresses()) b.append(a[1]).append(' ').append(a[2]).append('\n');
        try {
            byte[] want = b.toString().getBytes(StandardCharsets.UTF_8);
            if (f.isFile() && java.util.Arrays.equals(want, Files.readAllBytes(f.toPath()))) return;
            File next = new File(f.getPath() + ".next"); // swapped in whole: the engine may be reading it
            f.getParentFile().mkdirs();
            Files.write(next.toPath(), want);
            if (!next.renameTo(f)) throw new IOException("could not replace " + f.getName());
        } catch (IOException e) {
            android.util.Log.w("Nish", "shared addresses not written", e);
        }
    }

    private static File devicesFile(Context c) {
        return new File(file(c).getPath() + ".devices");
    }

    /** How many connections other devices hold to the engine now. */
    private static int devices(Context c) {
        if (!on(c) || !NishEngineService.alive) return 0;
        try {
            return Integer.parseInt(new String(Files.readAllBytes(devicesFile(c).toPath()), StandardCharsets.UTF_8).trim());
        } catch (IOException | NumberFormatException e) {
            return 0;
        }
    }

    /** At each of the governor's looks: keeps the list current. True while another device is connected. */
    static boolean look(Context c) {
        if (!on(c)) return false;
        write(c);
        boolean connected = devices(c) > 0;
        hold(c, connected);
        return connected;
    }

    @SuppressWarnings("deprecation") // the newer modes only count while the app is on the screen
    private static synchronized void hold(Context c, boolean connected) {
        if (wifi == null) {
            if (!connected) return;
            wifi = c.getApplicationContext().getSystemService(WifiManager.class)
                    .createWifiLock(WifiManager.WIFI_MODE_FULL_HIGH_PERF, "nish:share");
            wifi.setReferenceCounted(false);
        }
        if (connected) wifi.acquire();
        else if (wifi.isHeld()) wifi.release();
    }

    /** What the page shows (components/nish/LinkDevices.tsx). */
    static String state(Context c) {
        try {
            write(c);
            JSONArray at = new JSONArray();
            if (on(c)) {
                for (String[] a : addresses()) {
                    at.put(new JSONObject().put("kind", a[0]).put("address", a[2] + ":" + Nish.PORT));
                }
            }
            return new JSONObject().put("on", on(c)).put("addresses", at).put("devices", devices(c)).toString();
        } catch (JSONException e) {
            return "";
        }
    }
}
