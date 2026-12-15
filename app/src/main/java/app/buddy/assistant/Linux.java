package app.buddy.assistant;

import android.content.Context;
import android.system.Os;

import java.io.BufferedInputStream;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.concurrent.TimeUnit;
import java.util.zip.GZIPInputStream;

/**
 * Buddy's built-in Linux: an Alpine root filesystem in the app's storage, run through proot.
 * proot and its loader ship inside the APK as native libraries (lib*.so), because Android only lets
 * apps targeting SDK 29+ execute files from the APK's library folder, not from their own storage.
 */
final class Linux {
    /** After the server's address (see Mirrors.alpine): the same file on Alpine's own servers and on every mirror. */
    static final String ALPINE_PATH = "/v3.24/releases/aarch64/alpine-minirootfs-3.24.2-aarch64.tar.gz";
    /** The DNS servers Buddy's Linux asks unless a mirror is chosen (resolv.conf). */
    static final String DNS = "nameserver 8.8.8.8\nnameserver 1.1.1.1\n";
    static final String ALPINE_SHA256 = "9bf70a7f18ea44094cbb5f70c58f9af129c8214745743db0e68e5502cc2ce773";

    private Linux() {
    }

    static File root(Context c) {
        return new File(c.getFilesDir(), "linux/alpine");
    }

    static boolean installed(Context c) {
        File root = root(c);
        // alpine-release, or (that one file gone: an agent's apk, a cut-short upgrade) a Linux that still runs
        return new File(root, "etc/alpine-release").exists()
                || (new File(root, "bin/busybox").exists() && new File(root, "lib/ld-musl-aarch64.so.1").exists());
    }

    /** The user's own part of Linux: home (NISH's chats, accounts and data, projects, skills, agents' settings). */
    private static boolean holdsUserData(File root) {
        String[] home = new File(root, "root").list();
        return home != null && home.length > 0;
    }

    /**
     * A Linux that has to be installed again still holds the user's home: it is set aside, never deleted, and its
     * home moves into the new Linux once that is unpacked. Only the system part (packages) is replaced.
     */
    private static File setAside(Context c, File root) throws IOException {
        if (!root.exists() || !holdsUserData(root)) return null;
        File kept = new File(root.getParentFile(), "alpine.kept-" + System.currentTimeMillis());
        if (!root.renameTo(kept)) throw new IOException("could not set the old Linux aside, so nothing was replaced");
        NishSafety.log(c, "Linux reinstalled: its home was kept in " + kept.getName());
        return kept;
    }

    private static File earlierKept(File root) {
        File[] all = root.getParentFile().listFiles((d, n) -> n.startsWith("alpine.kept-"));
        File newest = null;
        for (File f : all == null ? new File[0] : all) if (newest == null || f.getName().compareTo(newest.getName()) > 0) newest = f;
        return newest;
    }

    /** Moves the kept home into the new Linux; what moved is gone from the kept folder, which goes when empty. */
    private static void restoreHome(Context c, File kept, File root) {
        File oldHome = new File(kept, "root"), newHome = new File(root, "root");
        String[] names = oldHome.list();
        boolean all = true;
        for (String n : names == null ? new String[0] : names) {
            File to = new File(newHome, n);
            if (to.exists()) deleteTree(to); // (a fresh Alpine's own empty dot-files)
            all &= new File(oldHome, n).renameTo(to);
        }
        if (all) deleteTree(kept);
        else NishSafety.log(c, "some of the old home stayed in " + kept.getName());
    }

    /** Downloads, verifies and unpacks Alpine. Safe to call again; it starts over if a previous try didn't finish. */
    static synchronized void install(Context c) throws IOException {
        if (installed(c)) return;
        File root = root(c);
        File kept = setAside(c, root); // (the user's files are never deleted here)
        if (kept == null) kept = earlierKept(root); // a reinstall that failed half way set it aside before
        deleteTree(root);
        root.mkdirs();
        File tgz = new File(c.getCacheDir(), "alpine.tar.gz");
        download(Mirrors.alpine(c) + ALPINE_PATH, tgz);
        String sum = sha256(tgz);
        if (!ALPINE_SHA256.equals(sum)) {
            tgz.delete();
            throw new IOException(c.getString(R.string.linux_download_corrupt, sum));
        }
        File staging = new File(root.getParentFile(), "alpine.partial");
        deleteTree(staging);
        staging.mkdirs();
        try (InputStream in = new GZIPInputStream(new BufferedInputStream(new FileInputStream(tgz)))) {
            untar(in, staging);
        }
        write(new File(staging, "etc/resolv.conf"), DNS);
        write(new File(staging, "etc/hosts"), "127.0.0.1 localhost\n::1 localhost\n");
        new File(staging, "root").mkdirs();
        new File(staging, "tmp").mkdirs();
        tgz.delete();
        deleteTree(root);
        if (!staging.renameTo(root)) throw new IOException(c.getString(R.string.linux_move_failed));
        if (kept != null) restoreHome(c, kept, root);
    }

    /** The proot command line for running {@code cmd} inside Alpine. */
    static List<String> command(Context c, String... cmd) {
        String lib = c.getApplicationInfo().nativeLibraryDir;
        List<String> a = new ArrayList<>(Arrays.asList(lib + "/libproot.so",
                "--kill-on-exit", "--link2symlink", "-0",
                "-r", root(c).getAbsolutePath(),
                "-b", "/dev", "-b", "/proc", "-b", "/sys",
                // one sound card, "Buddy microphone" (Android hides its own): programs then try to record, and
                // recording goes through Buddy's stand-in arecord/rec (MicServer)
                "-b", root(c).getAbsolutePath() + "/etc/buddy/asound-cards:/proc/asound/cards",
                "-w", "/root"));
        // the phone's own fonts, for every script and emoji: the background browser shows pages in any language
        // without a big font download (Alpine's Chromium only brings a Latin one)
        if (new File("/system/fonts").isDirectory()) a.addAll(Arrays.asList("-b", "/system/fonts:/usr/share/fonts/android"));
        a.addAll(Arrays.asList("/usr/bin/env", "-i", "HOME=/root", "LANG=C.UTF-8", "TERM=xterm-256color", "COLORTERM=truecolor",
                // Git moves objects into place with a hard link. Here a hard link is a symlink to a file that is then
                // deleted, which left repositories with unreadable commits; a rename is safe.
                "GIT_CONFIG_COUNT=1", "GIT_CONFIG_KEY_0=core.createObject", "GIT_CONFIG_VALUE_0=rename",
                // the engine's name for this machine; Alpine only knows "localhost"
                "T3CODE_ENVIRONMENT_LABEL=" + phoneName(c),
                "PATH=/root/.local/bin:/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin"));
        a.addAll(Arrays.asList(cmd));
        return a;
    }

    /** The name the owner gave the phone, or its model. */
    private static String phoneName(Context c) {
        String name = android.provider.Settings.Global.getString(c.getContentResolver(),
                android.provider.Settings.Global.DEVICE_NAME);
        return name == null || name.trim().isEmpty() ? android.os.Build.MODEL : name.trim();
    }

    static ProcessBuilder builder(Context c, String... cmd) {
        String lib = c.getApplicationInfo().nativeLibraryDir;
        File tmp = new File(c.getCacheDir(), "proot");
        tmp.mkdirs();
        ProcessBuilder pb = new ProcessBuilder(command(c, cmd));
        pb.environment().put("PROOT_LOADER", lib + "/libproot-loader.so");
        pb.environment().put("PROOT_TMP_DIR", tmp.getAbsolutePath());
        pb.environment().put("LD_LIBRARY_PATH", lib);
        pb.redirectErrorStream(true);
        return pb;
    }

    /** Runs a shell command inside Alpine and returns its output (stdout and stderr), with the exit code. */
    static String exec(Context c, String shell, int timeoutSec) throws Exception {
        Process p = builder(c, "/bin/sh", "-c", shell).start();
        p.getOutputStream().close();
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        Thread reader = new Thread(() -> {
            try (InputStream in = p.getInputStream()) {
                byte[] buf = new byte[8192];
                int n;
                while ((n = in.read(buf)) > 0) {
                    synchronized (out) {
                        if (out.size() < 200_000) out.write(buf, 0, n);
                    }
                }
            } catch (IOException ignored) {
            }
        });
        reader.start();
        boolean done = p.waitFor(timeoutSec, TimeUnit.SECONDS);
        if (!done) killTree(p);
        reader.join(2000);
        String text;
        synchronized (out) {
            text = new String(out.toByteArray(), StandardCharsets.UTF_8);
        }
        return text + (done ? "\n[exit " + p.exitValue() + "]" : "\n[timed out after " + timeoutSec + "s]");
    }

    /**
     * Ends a command that ran out of time, with everything it started. Ending proot alone leaves the programs it ran
     * going: on a phone whose kernel hangs them, one kept a CPU core busy until Buddy was force-stopped (issue #111),
     * and a package install left that way holds apk's lock (issue #107).
     */
    static void killTree(Process p) {
        java.util.List<Integer> below = new java.util.ArrayList<>();
        int root = -1;
        try {
            java.lang.reflect.Field f = p.getClass().getDeclaredField("pid");
            f.setAccessible(true);
            root = f.getInt(p);
        } catch (Exception ignored) {
        }
        if (root > 0) { // who descends from it, read while they still hang together
            java.util.Map<Integer, Integer> parent = new java.util.HashMap<>();
            File[] procs = new File("/proc").listFiles();
            for (File d : procs == null ? new File[0] : procs) {
                if (!d.getName().matches("\\d+")) continue;
                try { // (only Buddy's own processes can be read: the rest aren't ours to end anyway)
                    String stat = new String(java.nio.file.Files.readAllBytes(new File(d, "stat").toPath()), StandardCharsets.UTF_8);
                    String[] after = stat.substring(stat.lastIndexOf(')') + 1).trim().split(" ");
                    parent.put(Integer.parseInt(d.getName()), Integer.parseInt(after[1]));
                } catch (Exception ignored) {
                }
            }
            int me = android.os.Process.myPid();
            for (java.util.Map.Entry<Integer, Integer> e : parent.entrySet()) {
                int up = e.getValue();
                for (int hops = 0; up > 1 && hops < 64; hops++) {
                    if (up == root) {
                        if (e.getKey() != me) below.add(e.getKey());
                        break;
                    }
                    Integer next = parent.get(up);
                    if (next == null) break;
                    up = next;
                }
            }
        }
        p.destroyForcibly();
        for (int pid : below) {
            try {
                android.os.Process.killProcess(pid);
            } catch (Exception ignored) {
            }
        }
    }

    /**
     * "apk " that waits up to that many seconds for another install in Buddy's Linux to end. apk takes one install at
     * a time and otherwise fails at once with "Unable to lock database" (the background browser's Chromium, an agent's
     * tools or an agent's own apk add may be at it: issue #107). Keep the wait under the caller's own time limit.
     */
    static String apk(int waitSec) {
        return "apk --wait " + waitSec + " ";
    }

    /** apk's words when that wait ran out too, after a line that says what they mean. */
    static String lockNote(Context c, String out) {
        return out != null && out.contains("Unable to lock database")
                ? c.getString(R.string.linux_install_busy) + "\n" + out : out;
    }

    // ------------------------------------------------------------------ helpers

    private static void download(String url, File to) throws IOException {
        HttpURLConnection con = (HttpURLConnection) new URL(url).openConnection();
        con.setConnectTimeout(20000);
        con.setReadTimeout(60000);
        try (InputStream in = openOk(con); OutputStream out = new FileOutputStream(to)) {
            byte[] buf = new byte[64 * 1024];
            int n;
            while ((n = in.read(buf)) > 0) out.write(buf, 0, n);
        } finally {
            con.disconnect();
        }
    }

    private static InputStream openOk(HttpURLConnection con) throws IOException {
        try {
            if (con.getResponseCode() != 200) {
                throw new IOException(BuddyApp.str(R.string.linux_download_failed_http, con.getResponseCode()));
            }
            return con.getInputStream();
        } catch (IOException e) {
            con.disconnect();
            throw e;
        }
    }

    private static String sha256(File f) throws IOException {
        try (InputStream in = new FileInputStream(f)) {
            MessageDigest md = MessageDigest.getInstance("SHA-256");
            byte[] buf = new byte[64 * 1024];
            int n;
            while ((n = in.read(buf)) > 0) md.update(buf, 0, n);
            StringBuilder sb = new StringBuilder();
            for (byte b : md.digest()) sb.append(String.format("%02x", b));
            return sb.toString();
        } catch (java.security.NoSuchAlgorithmException e) {
            throw new IOException(e);
        }
    }

    /** Minimal tar reader: files, directories, symlinks, hard links, GNU long names and pax paths. */
    private static void untar(InputStream in, File dest) throws IOException {
        byte[] h = new byte[512];
        String longName = null, longLink = null;
        while (readFully(in, h)) {
            if (isZero(h)) break;
            String name = longName != null ? longName : str(h, 0, 100);
            String prefix = str(h, 345, 155);
            if (longName == null && !prefix.isEmpty()) name = prefix + "/" + name;
            String link = longLink != null ? longLink : str(h, 157, 100);
            longName = null;
            longLink = null;
            int mode = (int) octal(h, 100, 8);
            long size = octal(h, 124, 12);
            char type = (char) h[156];
            if (type == 'L' || type == 'K' || type == 'x' || type == 'g') {
                byte[] data = readData(in, size);
                if (type == 'L') longName = cstr(data);
                else if (type == 'K') longLink = cstr(data);
                else if (type == 'x') {
                    String[] pax = paxPathAndLink(data);
                    longName = pax[0];
                    longLink = pax[1];
                }
                continue;
            }
            while (name.startsWith("./")) name = name.substring(2);
            if (name.isEmpty() || name.equals(".")) {
                skip(in, size);
                continue;
            }
            if (name.startsWith("/") || ("/" + name + "/").contains("/../")) {
                throw new IOException(BuddyApp.str(R.string.linux_unsafe_path, name));
            }
            File f = new File(dest, name);
            f.getParentFile().mkdirs();
            switch (type) {
                case '5':
                    f.mkdirs();
                    chmod(f, mode == 0 ? 0755 : mode);
                    skip(in, size);
                    break;
                case '2':
                    f.delete();
                    try {
                        Os.symlink(link, f.getPath());
                    } catch (Exception e) {
                        throw new IOException(BuddyApp.str(R.string.linux_symlink_failed, name, e.getMessage()));
                    }
                    skip(in, size);
                    break;
                case '1': {
                    File src = new File(dest, link.startsWith("./") ? link.substring(2) : link);
                    copy(src, f);
                    chmod(f, mode);
                    skip(in, size);
                    break;
                }
                case '0':
                case '\0':
                case '7': {
                    try (OutputStream out = new FileOutputStream(f)) {
                        long left = size;
                        byte[] buf = new byte[64 * 1024];
                        while (left > 0) {
                            int n = in.read(buf, 0, (int) Math.min(buf.length, left));
                            if (n < 0) throw new IOException(BuddyApp.str(R.string.linux_truncated_archive));
                            out.write(buf, 0, n);
                            left -= n;
                        }
                    }
                    skipPadding(in, size);
                    chmod(f, mode);
                    break;
                }
                default:
                    skip(in, size); // devices, fifos: not needed
            }
        }
    }

    private static String[] paxPathAndLink(byte[] data) {
        String path = null, link = null;
        String s = new String(data, StandardCharsets.UTF_8);
        int i = 0;
        while (i < s.length()) {
            int sp = s.indexOf(' ', i);
            if (sp < 0) break;
            int len = Integer.parseInt(s.substring(i, sp));
            String rec = s.substring(sp + 1, Math.min(s.length(), i + len - 1));
            if (rec.startsWith("path=")) path = rec.substring(5);
            else if (rec.startsWith("linkpath=")) link = rec.substring(9);
            i += len;
        }
        return new String[]{path, link};
    }

    private static void chmod(File f, int mode) {
        try {
            Os.chmod(f.getPath(), mode & 07777);
        } catch (Exception ignored) {
        }
    }

    private static void copy(File src, File dst) throws IOException {
        try (InputStream in = new FileInputStream(src); OutputStream out = new FileOutputStream(dst)) {
            byte[] buf = new byte[64 * 1024];
            int n;
            while ((n = in.read(buf)) > 0) out.write(buf, 0, n);
        }
    }

    private static byte[] readData(InputStream in, long size) throws IOException {
        byte[] d = new byte[(int) size];
        if (!readFully(in, d)) throw new IOException(BuddyApp.str(R.string.linux_truncated_archive));
        skipPadding(in, size);
        return d;
    }

    private static void skip(InputStream in, long size) throws IOException {
        long total = size + ((512 - size % 512) % 512);
        while (total > 0) {
            long n = in.skip(total);
            if (n <= 0) {
                if (in.read() < 0) throw new IOException(BuddyApp.str(R.string.linux_truncated_archive));
                n = 1;
            }
            total -= n;
        }
    }

    private static void skipPadding(InputStream in, long size) throws IOException {
        long pad = (512 - size % 512) % 512;
        while (pad > 0) {
            long n = in.skip(pad);
            if (n <= 0) {
                if (in.read() < 0) return;
                n = 1;
            }
            pad -= n;
        }
    }

    private static boolean readFully(InputStream in, byte[] b) throws IOException {
        int off = 0;
        while (off < b.length) {
            int n = in.read(b, off, b.length - off);
            if (n < 0) return false;
            off += n;
        }
        return true;
    }

    private static boolean isZero(byte[] b) {
        for (byte x : b) if (x != 0) return false;
        return true;
    }

    private static String str(byte[] b, int off, int len) {
        int end = off;
        while (end < off + len && b[end] != 0) end++;
        return new String(b, off, end - off, StandardCharsets.UTF_8);
    }

    private static String cstr(byte[] b) {
        int end = 0;
        while (end < b.length && b[end] != 0) end++;
        return new String(b, 0, end, StandardCharsets.UTF_8);
    }

    private static long octal(byte[] b, int off, int len) {
        long v = 0;
        for (int i = off; i < off + len; i++) {
            byte x = b[i];
            if (x == 0 || x == ' ') {
                if (v > 0) break;
                continue;
            }
            if (x < '0' || x > '7') break;
            v = v * 8 + (x - '0');
        }
        return v;
    }

    static void write(File f, String s) throws IOException {
        f.getParentFile().mkdirs();
        if (f.exists() || isLink(f)) f.delete();
        try (OutputStream out = new FileOutputStream(f)) {
            out.write(s.getBytes(StandardCharsets.UTF_8));
        }
    }

    static boolean isLink(File f) {
        try {
            return android.system.OsConstants.S_ISLNK(Os.lstat(f.getPath()).st_mode);
        } catch (Exception e) {
            return false;
        }
    }

    static void deleteTree(File f) {
        if (!f.exists() && !isLink(f)) return;
        if (f.isDirectory() && !isLink(f)) {
            File[] kids = f.listFiles();
            if (kids != null) for (File k : kids) deleteTree(k);
        }
        f.delete();
    }
}
