package app.buddy.assistant;

import android.system.Os;

import java.io.File;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
import java.util.Iterator;
import java.util.List;
import java.util.Map;

/**
 * NISH's process registry. Everything NISH runs in its Linux (the engine, the agents it starts, terminals, builds,
 * installs) is a process of this app's own Linux user, so /proc lists all of it, also what lost its parent: the
 * registry is that list, plus the name NISH gave each process it started itself. Any of them can be found, measured
 * and stopped from here. Android lets an app read and signal only its own processes, and that is all this touches.
 */
final class NishProcs {
    private NishProcs() {
    }

    /** One of NISH's processes as /proc shows it now. */
    static final class Info {
        int pid, ppid, threads;
        char state;
        String name, cmd, label;
        long rssKb, cpuTicks;
    }

    private static final class Tracked {
        final String label;
        final Process process;
        final long since = System.currentTimeMillis();

        Tracked(String label, Process process) {
            this.label = label;
            this.process = process;
        }
    }

    private static final List<Tracked> tracked = new ArrayList<>();

    /** Names a process NISH started (engine, setup, account), so the registry can show what it is. */
    static void track(String label, Process p) {
        synchronized (tracked) {
            for (Iterator<Tracked> i = tracked.iterator(); i.hasNext(); ) if (!i.next().process.isAlive()) i.remove();
            tracked.add(new Tracked(label, p));
        }
    }

    /** The named processes still running: label → seconds running. */
    static Map<String, Long> named() {
        Map<String, Long> out = new HashMap<>();
        long now = System.currentTimeMillis();
        synchronized (tracked) {
            for (Iterator<Tracked> i = tracked.iterator(); i.hasNext(); ) {
                Tracked t = i.next();
                if (!t.process.isAlive()) i.remove();
                else out.put(t.label, (now - t.since) / 1000);
            }
        }
        return out;
    }

    static int pid(Process p) {
        try {
            java.lang.reflect.Field f = p.getClass().getDeclaredField("pid");
            f.setAccessible(true);
            return f.getInt(p);
        } catch (Exception e) {
            return -1;
        }
    }

    private static final long PAGE_KB = pageKb();

    private static long pageKb() {
        try {
            return Math.max(1, Os.sysconf(android.system.OsConstants._SC_PAGESIZE) / 1024);
        } catch (Throwable t) {
            return 4;
        }
    }

    /** Every process of this app's user except the app itself: the whole of what NISH runs, orphans included. */
    static List<Info> scan() {
        List<Info> out = new ArrayList<>();
        int me = android.os.Process.myPid(), uid = android.os.Process.myUid();
        Map<Integer, String> labels = new HashMap<>();
        synchronized (tracked) {
            for (Tracked t : tracked) if (t.process.isAlive()) labels.put(pid(t.process), t.label);
        }
        File[] procs = new File("/proc").listFiles();
        if (procs == null) return out;
        for (File d : procs) {
            String n = d.getName();
            if (n.isEmpty() || !Character.isDigit(n.charAt(0))) continue;
            try {
                int pid = Integer.parseInt(n);
                if (pid == me || Os.stat(d.getPath()).st_uid != uid) continue;
                NishPolicy.Stat s = NishPolicy.parseStat(read(new File(d, "stat"), 1024));
                if (s == null) continue;
                Info i = new Info();
                i.pid = pid;
                i.ppid = s.ppid;
                i.state = s.state;
                i.name = s.name;
                i.threads = s.threads;
                i.cpuTicks = s.cpuTicks;
                String[] statm = read(new File(d, "statm"), 256).trim().split("\\s+");
                if (statm.length > 1) i.rssKb = Long.parseLong(statm[1]) * PAGE_KB;
                i.cmd = NishPolicy.redact(read(new File(d, "cmdline"), 512).replace('\0', ' ').trim());
                i.label = labels.get(pid);
                out.add(i);
            } catch (Exception ignored) { // it ended while being read, or isn't ours
            }
        }
        return out;
    }

    private static List<NishPolicy.Proc> plain(List<Info> all) {
        List<NishPolicy.Proc> out = new ArrayList<>();
        for (Info i : all) out.add(new NishPolicy.Proc(i.pid, i.ppid, i.state, i.cmd, i.rssKb));
        return out;
    }

    /**
     * Ends what no engine or screen of NISH's owns any more (see NishPolicy.orphans), gently first. Called before an
     * engine starts: whatever the last one ran ended with it, or should have. Returns how many there were.
     */
    static int endOrphans(long graceMs) {
        List<Integer> left = NishPolicy.orphans(plain(scan()), android.os.Process.myPid());
        end(left, graceMs);
        return left.size();
    }

    /**
     * Ends leaked orphan processes discovered in an already-scanned list once they persist across consecutive looks.
     * Returns 0 when no orphans exist, -1 on first sight (caller increments streak), or count ended when reaped.
     */
    static int reapOrphansIfPersistent(List<Info> all, int streak) {
        List<Integer> left = NishPolicy.orphans(plain(all), android.os.Process.myPid());
        if (left.isEmpty()) return 0;
        if (streak < 1) return -1;
        end(left, 1500);
        return left.size();
    }

    /** Makes room below Android's limit for child processes (see NishPolicy.shed). Returns how many were ended. */
    static int shed(List<Info> all, int target) {
        List<Integer> chosen = NishPolicy.shed(plain(all), android.os.Process.myPid(), target);
        end(chosen, 800);
        return chosen.size();
    }

    /** Sheds orphans, cache daemons, test browsers, and the heaviest disposable build worker under critical pressure. */
    static int shedPressure(List<Info> all) {
        List<Integer> chosen = NishPolicy.shedPressure(plain(all), android.os.Process.myPid());
        if (chosen.isEmpty()) return 0;
        end(chosen, 1500);
        return chosen.size();
    }

    /** Total OS threads across all scanned NISH Linux processes. */
    static int totalThreads(List<Info> all) {
        int sum = 0;
        for (Info i : all) sum += Math.max(1, i.threads);
        return sum;
    }

    private static void end(List<Integer> pids, long graceMs) {
        for (int pid : pids) signal(pid, 15);
        long until = System.currentTimeMillis() + graceMs;
        while (System.currentTimeMillis() < until && anyAlive(pids)) {
            try {
                Thread.sleep(100);
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
                break;
            }
        }
        for (int pid : pids) if (new File("/proc/" + pid).exists()) signal(pid, 9);
    }

    /** Totals for the governor: [processes, zombies, resident KB, CPU ticks]. */
    static long[] totals(List<Info> all) {
        long rss = 0, cpu = 0, zombies = 0;
        for (Info i : all) {
            rss += i.rssKb;
            cpu += i.cpuTicks;
            if (i.state == 'Z') zombies++;
        }
        return new long[]{all.size(), zombies, rss, cpu};
    }

    /** The biggest first, for the diagnostics screen. */
    static List<Info> byMemory(List<Info> all) {
        List<Info> sorted = new ArrayList<>(all);
        Collections.sort(sorted, (a, b) -> Long.compare(b.rssKb, a.rssKb));
        return sorted;
    }

    /**
     * Stops every process NISH runs: asks each to end (SIGTERM, so the engine can close its database and save what
     * it can), waits up to graceMs, then ends whatever is left (SIGKILL). Returns how many were found.
     */
    static int stopAll(long graceMs) {
        List<Info> all = scan();
        for (Info i : all) signal(i.pid, 15);
        synchronized (tracked) {
            for (Tracked t : tracked) t.process.destroy();
        }
        long until = System.currentTimeMillis() + graceMs;
        while (System.currentTimeMillis() < until && !scan().isEmpty()) {
            try {
                Thread.sleep(150);
            } catch (InterruptedException e) {
                break;
            }
        }
        for (Info i : scan()) signal(i.pid, 9);
        synchronized (tracked) {
            for (Tracked t : tracked) t.process.destroyForcibly();
            tracked.clear();
        }
        return all.size();
    }

    /**
     * Ends a process and everything below it, gently first (see stopAll). The tree is read before anything is
     * signalled, while it still hangs together.
     */
    static void stopTree(Process p, long graceMs) {
        int root = pid(p);
        List<Integer> below = new ArrayList<>();
        if (root > 0) {
            Map<Integer, Integer> parent = new HashMap<>();
            for (Info i : scan()) parent.put(i.pid, i.ppid);
            below = NishPolicy.descendants(parent, root);
        }
        p.destroy();
        for (int pid : below) signal(pid, 15);
        long until = System.currentTimeMillis() + graceMs;
        while (System.currentTimeMillis() < until && (p.isAlive() || anyAlive(below))) {
            try {
                Thread.sleep(100);
            } catch (InterruptedException e) {
                break;
            }
        }
        p.destroyForcibly();
        for (int pid : below) signal(pid, 9);
    }

    /** stopTree on a thread of its own, for callers on the main thread (a stop button). */
    static void stopTreeAsync(Process p) {
        if (p == null) return;
        new Thread(() -> stopTree(p, 3000), "nish-stop-tree").start();
    }

    private static boolean anyAlive(List<Integer> pids) {
        for (int pid : pids) if (new File("/proc/" + pid).exists()) return true;
        return false;
    }

    /**
     * Ends processes whose command line holds one of these (daemons that only cache: a build's Gradle or Kotlin
     * daemon, a retry loop). Returns how many.
     */
    static int stopMatching(String... parts) {
        int n = 0;
        for (Info i : scan()) {
            for (String part : parts) {
                if (i.cmd != null && i.cmd.contains(part)) {
                    signal(i.pid, 15);
                    n++;
                    break;
                }
            }
        }
        return n;
    }

    private static void signal(int pid, int sig) {
        if (pid <= 1 || pid == android.os.Process.myPid()) return;
        try {
            android.os.Process.sendSignal(pid, sig);
        } catch (Exception ignored) {
        }
    }

    private static String read(File f, int max) throws IOException {
        byte[] all = Files.readAllBytes(f.toPath());
        return new String(all, 0, Math.min(all.length, max), StandardCharsets.UTF_8);
    }
}
