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
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.TimeUnit;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** NISH: the engine that runs on this phone, inside the built-in Linux. */
final class Nish {
    static final int PORT = 3773;
    static final String URL = "http://127.0.0.1:" + PORT + "/";
    private static final String[] SCRIPTS = {"setup.sh", "engine.sh", "pair.sh", "phone.sh", "account.sh"};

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
        p.getOutputStream().close();
        StringBuilder tail = new StringBuilder();
        boolean ok = false;
        try (BufferedReader out = new BufferedReader(new InputStreamReader(p.getInputStream(), StandardCharsets.UTF_8))) {
            String line;
            while ((line = out.readLine()) != null) {
                if (line.startsWith("STEP ")) progress.step(line.substring(5).trim());
                if (line.equals("NISH_SETUP_OK")) ok = true;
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
    }

    static boolean serverUp() {
        try {
            HttpURLConnection con = (HttpURLConnection) new URL(URL).openConnection();
            con.setConnectTimeout(1500);
            con.setReadTimeout(5000);
            int code = con.getResponseCode();
            con.disconnect();
            return code > 0;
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

    /** Adds an account (installing its agent when needed). Returns null, or what went wrong. */
    static String addAccount(Context c, String kind, String id, String name) throws Exception {
        List<String> cmd = new ArrayList<>();
        cmd.add("/bin/sh");
        cmd.add("/root/.nish/bin/account.sh");
        cmd.add(kind);
        cmd.add(id);
        cmd.add(name);
        Process p = Linux.builder(c, cmd.toArray(new String[0])).start();
        p.getOutputStream().close();
        String out;
        try (InputStream in = p.getInputStream()) {
            out = read(in);
        }
        if (!p.waitFor(30, TimeUnit.SECONDS)) Linux.killTree(p);
        if (out.contains("NISH_ACCOUNT_OK")) return null;
        return out.length() > 600 ? out.substring(out.length() - 600) : out;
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
