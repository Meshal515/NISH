package app.buddy.assistant;

import android.content.Context;
import android.content.SharedPreferences;

import org.json.JSONException;
import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.security.GeneralSecurityException;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicReference;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;

/** NISH: the engine that runs on this phone, inside the built-in Linux. */
final class Nish {
    static final int PORT = 3773;
    static final String URL = "http://127.0.0.1:" + PORT + "/";
    private static final String[] SCRIPTS = {"setup.sh", "engine.sh", "pair.sh", "phone.sh", "account.sh", "backup.sh", "freedom.sh"};

    /** Told about setup progress; called on the setup thread. */
    interface Progress {
        void step(String name);
    }

    private Nish() {
    }

    static File dir(Context c) {
        return new File(Linux.root(c), "root/.nish");
    }

    static SharedPreferences prefs(Context c) {
        return c.getSharedPreferences("nish", Context.MODE_PRIVATE);
    }

    /** The engine inside this APK; a new one is unpacked over the old. */
    static String assetVersion(Context c) throws IOException {
        try (InputStream in = c.getAssets().open("nish/engine.version")) {
            return BuildInfo.VERSION_CODE + "-" + read(in).trim();
        }
    }

    /** True once NISH has been set up on this phone, whichever version it was. */
    static boolean wasInstalled(Context c) {
        return Linux.installed(c) && new File(dir(c), "installed").exists();
    }

    /** True when the engine this APK carries is the one already unpacked. */
    private static boolean engineUnpacked(Context c) throws IOException {
        File marker = new File(Linux.root(c), "root/nish-engine/.nish-engine");
        if (!marker.exists()) return false;
        try (InputStream in = c.getAssets().open("nish/engine.version")) {
            return new String(Files.readAllBytes(marker.toPath()), StandardCharsets.UTF_8).trim().equals(read(in).trim());
        }
    }

    static boolean installed(Context c) {
        try {
            File marker = new File(dir(c), "installed");
            return Linux.installed(c) && marker.exists()
                    && new String(Files.readAllBytes(marker.toPath()), StandardCharsets.UTF_8).trim().equals(assetVersion(c));
        } catch (IOException e) {
            return false;
        }
    }

    /** Installs Linux, the engine and the tools. Safe to call again after a failure. */
    static synchronized void prepare(Context c, Progress progress) throws Exception {
        stageDefaults(c);
        progress.step("linux");
        Linux.install(c);
        Helper.sync(c);
        writeFiles(c);
        if (installed(c)) return;
        progress.step("copy");
        if (!engineUnpacked(c)) copyAsset(c, "nish-engine.bin", new File(dir(c), "engine.tar.gz"));
        copyAsset(c, "nish-skills.bin", new File(dir(c), "skills.tar.gz"));
        Process p = Linux.builder(c, "/bin/sh", "/root/.nish/bin/setup.sh", assetVersion(c)).start();
        NishProcs.track("setup", p);
        p.getOutputStream().close();
        StringBuilder tail = new StringBuilder();
        boolean ok = false;
        try (BufferedReader out = new BufferedReader(new InputStreamReader(p.getInputStream(), StandardCharsets.UTF_8))) {
            String line;
            while ((line = out.readLine()) != null) {
                if (line.startsWith("STEP ")) progress.step(line.substring(5).trim());
                if (line.equals("NISH_SETUP_OK")) ok = true;
                if (line.equals("NISH_WARN claude")) progress.step("warn_claude");
                tail.append(line).append('\n');
                if (tail.length() > 4000) tail.delete(0, tail.length() - 3000);
            }
        }
        p.waitFor();
        if (!ok) throw new IOException(tail.toString().trim());
    }

    /** First run only: agents may ask to install what they build, and NISH's screens replace Buddy's first guide. */
    private static void stageDefaults(Context c) {
        if (prefs(c).getBoolean("defaults", false)) return;
        Prefs.setDevMode(c, true);
        Prefs.setOnboarded(c, true);
        prefs(c).edit().putBoolean("defaults", true).apply();
    }

    /** Scripts, the agents' instructions and the phone tools' token, refreshed on every start. */
    static void writeFiles(Context c) throws IOException {
        File bin = new File(dir(c), "bin");
        bin.mkdirs();
        for (String s : SCRIPTS) copyAsset(c, "nish/" + s, new File(bin, s));
        copyAsset(c, "nish/agent.md", new File(dir(c), "agent.md"));
        Linux.write(new File(dir(c), "phone.token"), Prefs.token(c));
        Linux.write(new File(dir(c), "ready.key"), readySecret(c));
        NishShare.write(c);
    }

    /** The secret only this app and the engine it starts know, kept in the app's private storage. */
    private static synchronized String readySecret(Context c) {
        String s = prefs(c).getString("ready_secret", null);
        if (s == null) {
            s = randomHex();
            prefs(c).edit().putString("ready_secret", s).commit();
        }
        return s;
    }

    private static String randomHex() {
        byte[] r = new byte[32];
        new SecureRandom().nextBytes(r);
        return hex(r);
    }

    private static String hex(byte[] bytes) {
        StringBuilder out = new StringBuilder(bytes.length * 2);
        for (byte b : bytes) out.append(String.format(Locale.ROOT, "%02x", b));
        return out.toString();
    }

    /**
     * True when NISH's own engine is serving: it answers a fresh challenge with the secret. Another app that took the
     * port cannot, and neither can the engine's "starting" page.
     */
    static boolean engineUp(Context c) {
        String challenge = randomHex();
        HttpURLConnection con = null;
        try {
            con = (HttpURLConnection) new URL(URL + ".well-known/t3/desktop-readiness?challenge=" + challenge)
                    .openConnection();
            con.setConnectTimeout(1500);
            con.setReadTimeout(5000);
            con.setInstanceFollowRedirects(false);
            if (con.getResponseCode() != 200) return false;
            Mac mac = Mac.getInstance("HmacSHA256");
            mac.init(new SecretKeySpec(readySecret(c).getBytes(StandardCharsets.UTF_8), "HmacSHA256"));
            byte[] want = hex(mac.doFinal(("t3-desktop-readiness:" + challenge).getBytes(StandardCharsets.UTF_8)))
                    .getBytes(StandardCharsets.UTF_8);
            try (InputStream in = con.getInputStream()) {
                byte[] got = new byte[want.length];
                int n = 0, read;
                while (n < got.length && (read = in.read(got, n, got.length - n)) > 0) n += read;
                return n == want.length && MessageDigest.isEqual(want, got);
            }
        } catch (IOException | GeneralSecurityException e) {
            return false;
        } finally {
            if (con != null) con.disconnect();
        }
    }

    /** True when something other than a starting engine answers on the port. */
    static boolean portTaken() {
        try {
            HttpURLConnection con = (HttpURLConnection) new URL(URL).openConnection();
            con.setConnectTimeout(1500);
            con.setReadTimeout(5000);
            con.setInstanceFollowRedirects(false);
            int code = con.getResponseCode();
            con.disconnect();
            return code > 0 && code != 503;
        } catch (IOException e) {
            return false;
        }
    }

    /** A one-time link that signs this screen in to the engine, or null. */
    static String pairingLink(Context c) throws Exception {
        String out = Linux.exec(c, "sh /root/.nish/bin/pair.sh", 90);
        Matcher m = Pattern.compile("(/pair#token=\\S+)").matcher(out);
        return m.find() ? "http://127.0.0.1:" + PORT + m.group(1) : null;
    }

    /** The accounts in the engine's settings: id to {driver, displayName, config, environment}. */
    static JSONObject accounts(Context c) {
        try {
            File f = new File(dir(c), "data/userdata/settings.json");
            JSONObject all = new JSONObject(new String(Files.readAllBytes(f.toPath()), StandardCharsets.UTF_8))
                    .optJSONObject("providerInstances");
            return all != null ? all : new JSONObject();
        } catch (IOException | JSONException e) {
            return new JSONObject();
        }
    }

    /** Longest an account may take, installing its agent included (Codex is some 400 MB). */
    private static final int ADD_MINUTES = 20;

    /**
     * Adds an account (installing its agent when needed). Returns null, or what went wrong. The running process is put
     * in {@code running}, so the screen can cancel it.
     */
    static String addAccount(Context c, String kind, String id, String name, AtomicReference<Process> running)
            throws Exception {
        if (NishSafety.held(c)) return c.getString(R.string.nish_health_held_run);
        // installing an agent is heavy (Codex is some 400 MB): not while the phone is short of memory, heat or space
        NishGovernor governor = NishGovernor.get(c);
        if (!governor.allowNewWork()) return c.getString(R.string.nish_health_busy, governor.level().name());
        List<String> cmd = new ArrayList<>();
        cmd.add("/bin/sh");
        cmd.add("/root/.nish/bin/account.sh");
        cmd.add(kind);
        cmd.add(id);
        cmd.add(name);
        Process p = Linux.builder(c, cmd.toArray(new String[0])).start();
        NishProcs.track("account " + kind, p);
        running.set(p);
        p.getOutputStream().close();
        // read on a thread of its own: reading here would wait for the process to end, whatever the time limit
        StringBuilder tail = new StringBuilder();
        Thread reader = new Thread(() -> {
            try (InputStream in = p.getInputStream()) {
                byte[] buf = new byte[8192];
                int n;
                while ((n = in.read(buf)) > 0) {
                    synchronized (tail) {
                        tail.append(new String(buf, 0, n, StandardCharsets.UTF_8));
                        if (tail.length() > 4000) tail.delete(0, tail.length() - 2000);
                    }
                }
            } catch (IOException ignored) {
            }
        }, "nish-account-out");
        reader.start();
        boolean done = p.waitFor(ADD_MINUTES, TimeUnit.MINUTES);
        if (!done) Linux.killTree(p);
        reader.join(3000);
        String out;
        synchronized (tail) {
            out = tail.toString().trim();
        }
        if (done && p.exitValue() == 0 && out.contains("NISH_ACCOUNT_OK")) return null;
        if (out.length() > 600) out = out.substring(out.length() - 600);
        return done ? out : c.getString(R.string.nish_timeout) + "\n\n" + out;
    }

    static void copyAsset(Context c, String asset, File to) throws IOException {
        to.getParentFile().mkdirs();
        try (InputStream in = c.getAssets().open(asset); OutputStream out = new FileOutputStream(to)) {
            byte[] buf = new byte[64 * 1024];
            int n;
            while ((n = in.read(buf)) > 0) out.write(buf, 0, n);
        }
    }

    private static String read(InputStream in) throws IOException {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        byte[] buf = new byte[8192];
        int n;
        while ((n = in.read(buf)) > 0) out.write(buf, 0, n);
        return new String(out.toByteArray(), StandardCharsets.UTF_8);
    }
}
