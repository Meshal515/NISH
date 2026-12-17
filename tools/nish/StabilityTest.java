package app.buddy.assistant;

import java.io.File;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.TimeUnit;

/** NishPolicy's rules, on a plain JVM; the process tests use this machine's real /proc. Run by stability-test.sh. */
public class StabilityTest {
    private static int failed, passed;

    private static void check(boolean ok, String what) {
        if (ok) passed++;
        else {
            failed++;
            System.out.println("FAIL " + what);
        }
    }

    private static final long MB = 1024L * 1024L, GB = 1024 * MB;

    private static NishPolicy.Sample healthy() {
        NishPolicy.Sample s = new NishPolicy.Sample();
        s.totalMem = 11 * GB; // an S23 Ultra reports ~11 GB of its 12
        s.availMem = 5 * GB;
        s.threshold = 600 * MB;
        s.storageTotal = 238 * GB;
        s.storageFree = 80 * GB;
        s.thermal = 0;
        s.battery = 80;
        s.treeRssKb = 900 * 1024;
        s.processes = 20;
        return s;
    }

    public static void main(String[] a) throws Exception {
        levels();
        hysteresis();
        restarts();
        parsing();
        tree();
        orphans();
        childLimit();
        commands();
        sharing();
        System.out.println(passed + " passed, " + failed + " failed");
        if (failed > 0) System.exit(1);
    }

    private static void levels() {
        NishPolicy.Sample s = healthy();
        check(NishPolicy.level(s) == NishPolicy.Level.NORMAL, "healthy phone is Normal, got " + NishPolicy.level(s));

        s = healthy();
        s.availMem = 1200 * MB; // < 2.5 × threshold
        check(NishPolicy.level(s) == NishPolicy.Level.ELEVATED, "memory near Android's mark is Elevated");
        s.availMem = 800 * MB; // < 1.5 × threshold
        check(NishPolicy.level(s) == NishPolicy.Level.WARNING, "memory just above Android's mark is Warning");
        s.availMem = 500 * MB;
        s.lowMemory = true;
        check(NishPolicy.level(s) == NishPolicy.Level.CRITICAL, "Android's low-memory flag is Critical");
        check(s.why.startsWith("memory"), "why names memory: " + s.why);
        s.trim = 15;
        check(NishPolicy.level(s) == NishPolicy.Level.EMERGENCY, "low memory and a critical trim is Emergency");
        s.trim = 0;
        s.psiSome = 40;
        s.psiFull = 12;
        check(NishPolicy.level(s) == NishPolicy.Level.EMERGENCY, "low memory and kernel stalls is Emergency");

        // a memory number alone (no Android flag) never reaches Emergency
        s = healthy();
        s.treeRssKb = 9L * 1024 * 1024; // 9 GB resident of 11
        check(NishPolicy.level(s) == NishPolicy.Level.CRITICAL, "NISH holding most RAM is Critical, not Emergency");
        s.treeRssKb = 3L * 1024 * 1024;
        check(NishPolicy.level(s) == NishPolicy.Level.ELEVATED, "NISH holding ~27% of RAM is Elevated");

        // limits follow the phone: the same 3 GB is a smaller share of a 16 GB phone
        s = healthy();
        s.totalMem = 16 * GB;
        s.treeRssKb = 3L * 1024 * 1024;
        check(NishPolicy.level(s) == NishPolicy.Level.NORMAL, "3 GB on a 16 GB phone is Normal");

        // tightened NISH share catches runaway builds earlier on a 12 GB phone
        s = healthy();
        s.treeRssKb = 3700L * 1024; // ~33% of 11 GB
        check(NishPolicy.level(s) == NishPolicy.Level.WARNING, "NISH holding ~33% of RAM is Warning");
        s.treeRssKb = 4800L * 1024; // ~43% of 11 GB
        check(NishPolicy.level(s) == NishPolicy.Level.CRITICAL, "NISH holding ~43% of RAM is Critical");

        // Android / OneUI ZRAM calibration: Samsung OneUI normally keeps 45-65% of its 16 GB ZRAM
        // compressed with ~21-25% MemAvailable while completely idle — that MUST stay Normal.
        s = healthy();
        s.totalMem = 11044L * MB;
        s.availMem = 2394L * MB; // 21.7% free — exact idle /proc/meminfo on Samsung S23 Ultra
        s.swapTotal = 16384L * MB;
        s.swapFree = 8733L * MB; // 7651 MB swapped (46.7% of ZRAM)
        check(NishPolicy.level(s) == NishPolicy.Level.NORMAL,
                "OneUI idle 7.6 GB/16 GB ZRAM + 2.4 GB free must be Normal, got " + NishPolicy.level(s) + " (" + s.why + ")");
        s.availMem = 1900L * MB; // 17.2% free
        s.swapFree = 5884L * MB; // 10.5 GB swapped (64% of ZRAM)
        check(NishPolicy.level(s) == NishPolicy.Level.NORMAL,
                "OneUI multitasking 10.5 GB/16 GB ZRAM + 1.9 GB free stays Normal, got " + NishPolicy.level(s));
        // Real ZRAM saturation + genuinely tight free RAM still raises Warning / Critical
        s.availMem = 1500L * MB; // 13.6% free (<16%)
        s.swapFree = 3184L * MB; // 13.2 GB swapped (80.6% of ZRAM >= 78%)
        check(NishPolicy.level(s) == NishPolicy.Level.WARNING, "saturated ZRAM (81%) + <16% free RAM is Warning");
        s.availMem = 1100L * MB; // 10.0% free (<12%)
        s.swapFree = 2184L * MB; // 14.2 GB swapped (86.7% of ZRAM >= 85%)
        check(NishPolicy.level(s) == NishPolicy.Level.CRITICAL, "exhausted ZRAM (87%) + <12% free RAM is Critical");
        check(s.why.startsWith("swap pressure"), "why names swap pressure: " + s.why);

        // Display/animation decoupling: Calm CSS is strictly opt-in and never freezes live feedback indicators
        check(NishPolicy.calmCss(false).isEmpty(), "calmCss(false) injects no CSS at all");
        String optInCalm = NishPolicy.calmCss(true);
        check(!optInCalm.isEmpty() && optInCalm.contains("backdrop-filter:none!important"),
                "calmCss(true) drops heavy blur when user opts in");
        check(optInCalm.contains(":not([data-nish-working-mark])")
                        && optInCalm.contains(":not(.visible-animate-spin)")
                        && optInCalm.contains(":not([data-nish-activity][data-nish-moving=\"true\"])"),
                "calmCss(true) preserves NISH working mark, spinners and live activity SVGs");
        String nishActivitySrc = readOrEmpty(new File("app/src/main/java/app/buddy/assistant/NishActivity.java"));
        if (!nishActivitySrc.isEmpty()) {
            check(!nishActivitySrc.contains("implements NishGovernor.Listener"),
                    "NishActivity must stay decoupled from NishGovernor.Listener");
            check(!nishActivitySrc.contains("NishPolicy.Level.WARNING"),
                    "NishActivity must never disable UI animations on Governor WARNING");
        }

        int[] thermal = {0, 1, 2, 3, 4, 5, 6};
        NishPolicy.Level[] want = {NishPolicy.Level.NORMAL, NishPolicy.Level.ELEVATED, NishPolicy.Level.WARNING,
                NishPolicy.Level.CRITICAL, NishPolicy.Level.EMERGENCY, NishPolicy.Level.EMERGENCY, NishPolicy.Level.EMERGENCY};
        for (int i = 0; i < thermal.length; i++) {
            s = healthy();
            s.thermal = thermal[i];
            check(NishPolicy.level(s) == want[i], "thermal " + thermal[i] + " → " + want[i] + ", got " + NishPolicy.level(s));
        }
        s = healthy();
        s.thermal = -1;
        s.headroom = Float.NaN;
        check(NishPolicy.level(s) == NishPolicy.Level.NORMAL, "unknown thermal counts for nothing");
        s.headroom = 1.02f;
        check(NishPolicy.level(s) == NishPolicy.Level.CRITICAL, "no thermal headroom left is Critical");

        s = healthy();
        s.storageFree = 5 * GB; // ~2% of 238 GB
        check(NishPolicy.level(s) == NishPolicy.Level.WARNING, "5 GB free of 238 is Warning, got " + NishPolicy.level(s));
        s.storageFree = 2 * GB;
        check(NishPolicy.level(s) == NishPolicy.Level.CRITICAL, "2 GB free of 238 is Critical");
        s.storageFree = 200 * MB;
        check(NishPolicy.level(s) == NishPolicy.Level.EMERGENCY, "200 MB free is Emergency");
        s = healthy();
        s.storageTotal = 64 * GB;
        s.storageFree = 4 * GB;
        check(NishPolicy.level(s) == NishPolicy.Level.NORMAL, "4 GB free of 64 is Normal");

        s = healthy();
        s.battery = 8;
        check(NishPolicy.level(s) == NishPolicy.Level.WARNING, "8% battery unplugged is Warning");
        s.charging = true;
        check(NishPolicy.level(s) == NishPolicy.Level.NORMAL, "8% battery charging is Normal");

        s = healthy();
        s.processes = 200;
        check(NishPolicy.level(s) == NishPolicy.Level.CRITICAL, "200 Linux processes is Critical");
        s.processes = 30;
        s.zombies = 25;
        check(NishPolicy.level(s) == NishPolicy.Level.WARNING, "many zombies is Warning");
    }

    private static void hysteresis() {
        NishPolicy.Hysteresis h = new NishPolicy.Hysteresis();
        check(h.step(NishPolicy.Level.CRITICAL) == NishPolicy.Level.CRITICAL, "goes up at once");
        check(h.step(NishPolicy.Level.NORMAL) == NishPolicy.Level.CRITICAL, "one calm look keeps it");
        check(h.step(NishPolicy.Level.NORMAL) == NishPolicy.Level.NORMAL, "two calm looks bring it down");
        h.step(NishPolicy.Level.EMERGENCY);
        check(h.emergencyStreak() == 1, "one emergency look");
        h.step(NishPolicy.Level.EMERGENCY);
        check(h.emergencyStreak() == 2, "two emergency looks in a row");
        h.step(NishPolicy.Level.CRITICAL);
        check(h.emergencyStreak() == 0, "a look below resets the streak");
    }

    private static void restarts() {
        check(NishPolicy.restartDelayMs(1) == 3000, "first restart after 3 s");
        check(NishPolicy.restartDelayMs(2) == 6000, "then 6 s");
        check(NishPolicy.restartDelayMs(4) == 24000, "then doubling");
        check(NishPolicy.restartDelayMs(50) == 300_000, "at most 5 minutes");
        long now = 10_000_000L;
        long[] four = {now - 1000, now - 2000, now - 3000, now - 4000};
        check(!NishPolicy.engineGivesUp(four, now), "4 failures: still restarts");
        long[] five = {now - 1000, now - 2000, now - 3000, now - 4000, now - 5000};
        check(NishPolicy.engineGivesUp(five, now), "5 failures in 10 min: gives up");
        long[] spread = {now - 11 * 60_000L, now - 12 * 60_000L, now - 1000, now - 2000, now - 3000};
        check(!NishPolicy.engineGivesUp(spread, now), "old failures don't count");
        long[] crashes = {now - 60_000, now - 120_000, now - 180_000};
        check(NishPolicy.crashLoop(crashes, now), "3 crashes in 15 min is a crash loop");
        check(!NishPolicy.crashLoop(new long[]{now - 60_000, now - 20 * 60_000L, now - 30 * 60_000L}, now),
                "crashes spread over an hour are not");
        check(NishPolicy.rendererGivesUp(new long[]{now - 1, now - 2, now - 3}, now), "3 renderer losses: stop rebuilding");
        String list = "";
        for (int i = 1; i <= 12; i++) list = NishPolicy.pushTime(list, i, 8);
        long[] kept = NishPolicy.times(list);
        check(kept.length == 8 && kept[0] == 5 && kept[7] == 12, "keeps the newest 8: " + list);
        check(NishPolicy.times("1,x,3").length == 2, "a bad entry is skipped");
    }

    private static void parsing() {
        NishPolicy.Stat s = NishPolicy.parseStat("4242 (node (worker) 1) S 4200 4242 4200 0 -1 4194560 1000 0 0 0 "
                + "731 112 0 0 20 0 11 0 99 1234 5678");
        check(s != null && s.pid == 4242 && s.ppid == 4200 && s.state == 'S', "stat with brackets in the name");
        check(s != null && "node (worker) 1".equals(s.name) && s.cpuTicks == 843 && s.threads == 11,
                "name, CPU ticks and thread count");
        check(NishPolicy.parseStat("garbage") == null, "malformed stat is null");
        String r = NishPolicy.redact("claude --token=abcdef bearer xyz ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789abcd");
        check(!r.contains("abcdef") && !r.contains("xyz") && !r.contains("ABCDEFGHIJ"), "secrets redacted: " + r);
    }

    private static Map<Integer, Integer> parents() throws Exception {
        Map<Integer, Integer> out = new HashMap<>();
        File[] all = new File("/proc").listFiles();
        for (File d : all == null ? new File[0] : all) {
            if (!d.getName().matches("\\d+")) continue;
            try {
                NishPolicy.Stat s = NishPolicy.parseStat(new String(Files.readAllBytes(new File(d, "stat").toPath()),
                        StandardCharsets.UTF_8));
                if (s != null) out.put(s.pid, s.ppid);
            } catch (Exception ignored) {
            }
        }
        return out;
    }

    private static int pidOf(Process p) {
        return (int) p.pid();
    }

    /** A process tree, as the engine and its agents make one: every level is found, and ends. */
    private static void tree() throws Exception {
        Process p = new ProcessBuilder("sh", "-c", "sleep 60 & sh -c 'sleep 61 & sleep 62 & wait' & wait").start();
        Thread.sleep(500);
        List<Integer> below = NishPolicy.descendants(parents(), pidOf(p));
        check(below.size() >= 4, "finds children and grandchildren: " + below);
        for (int pid : below) new ProcessBuilder("kill", "-TERM", String.valueOf(pid)).start().waitFor();
        p.destroy();
        p.waitFor(5, TimeUnit.SECONDS);
        Thread.sleep(300);
        int left = 0;
        for (int pid : below) {
            File stat = new File("/proc/" + pid + "/stat");
            if (stat.exists()) {
                NishPolicy.Stat s = NishPolicy.parseStat(new String(Files.readAllBytes(stat.toPath()), StandardCharsets.UTF_8));
                if (s != null && s.state != 'Z') left++;
            }
        }
        check(left == 0, "nothing of the tree is left running (" + left + ")");
    }

    /**
     * A daemon whose parent ended (a build daemon, a "&" loop) is no longer below anything NISH started: walking the
     * tree misses it, the registry's scan of every process of NISH's user finds it.
     */
    private static void orphans() throws Exception {
        String mark = "nish-orphan-" + System.nanoTime();
        // Alpine's multicall sleep exits immediately if exec -a changes its applet name.
        // Mark the shell instead, with a bounded wait even if the test is interrupted.
        Process p = new ProcessBuilder("bash", "-c", "(exec -a " + mark
                + " bash -c 'for i in {1..60}; do sleep 1; done') >/dev/null 2>&1 &").start();
        p.waitFor(5, TimeUnit.SECONDS);
        Thread.sleep(300);
        int parent = pidOf(p);
        check(NishPolicy.descendants(parents(), parent).isEmpty(), "the tree walk no longer sees the orphan");
        int uid = (Integer) Files.getAttribute(new File("/proc/self").toPath(), "unix:uid");
        List<Integer> found = new ArrayList<>();
        File[] all = new File("/proc").listFiles();
        for (File d : all == null ? new File[0] : all) {
            if (!d.getName().matches("\\d+")) continue;
            try {
                if ((Integer) Files.getAttribute(d.toPath(), "unix:uid") != uid) continue;
                String cmd = new String(Files.readAllBytes(new File(d, "cmdline").toPath()), StandardCharsets.UTF_8);
                if (cmd.startsWith(mark)) found.add(Integer.parseInt(d.getName()));
            } catch (Exception ignored) {
            }
        }
        check(found.size() == 1, "the scan by user finds the orphan: " + found);
        for (int pid : found) new ProcessBuilder("kill", "-TERM", String.valueOf(pid)).start().waitFor();
        Thread.sleep(300);
        check(found.isEmpty() || !new File("/proc/" + found.get(0) + "/cmdline").exists()
                || readOrEmpty(new File("/proc/" + found.get(0) + "/cmdline")).isEmpty(), "and it can be ended");
    }

    private static NishPolicy.Proc proc(int pid, int ppid, String cmd) {
        return new NishPolicy.Proc(pid, ppid, 'S', cmd);
    }

    /** Android ends the oldest child process above 32, and the oldest is the engine (2026-12-15: four times). */
    private static void childLimit() {
        NishPolicy.Sample s = healthy();
        s.processes = 26;
        check(NishPolicy.level(s) == NishPolicy.Level.NORMAL, "without a limit 26 processes are nothing");
        s.childLimit = 32;
        check(NishPolicy.level(s) == NishPolicy.Level.WARNING, "26 of 32: no new work");
        s.processes = 28;
        check(NishPolicy.level(s) == NishPolicy.Level.CRITICAL, "28 of 32 is Critical");
        s.processes = 20;
        check(NishPolicy.level(s) == NishPolicy.Level.NORMAL, "two agents (20) are Normal");

        int me = 100;
        List<NishPolicy.Proc> all = new ArrayList<>();
        all.add(proc(200, me, "libproot.so -0 -r /data"));
        all.add(proc(201, 200, "node /root/nish-engine/dist/bin.mjs serve"));
        all.add(proc(202, 201, "node --input-type=module"));
        all.add(proc(203, 202, "/root/.local/bin/claude --output-format stream-json"));
        all.add(proc(204, 203, "bash -c npm test"));
        check(NishPolicy.orphans(all, me).isEmpty(), "a living engine has no orphans");
        check(NishPolicy.shed(all, me, 1).isEmpty(), "the engine, its agents and their commands are never chosen");

        all.add(proc(300, 1, "bash /tmp/lbuild.sh"));
        all.add(proc(301, 300, "node vp build"));
        check(NishPolicy.orphans(all, me).equals(java.util.Arrays.asList(300, 301)), "what a killed engine left is found, children too");

        all.add(proc(400, 204, "/usr/lib/chromium/chromium --headless"));
        for (int i = 1; i <= 8; i++) all.add(proc(400 + i, 400, "/usr/lib/chromium/chromium --type=renderer"));
        all.add(proc(500, 204, "java -cp gradle GradleDaemon 9.1"));
        List<Integer> few = NishPolicy.shed(all, me, all.size() - 2);
        check(few.equals(java.util.Arrays.asList(300, 301)), "orphans go first, and only as many as needed: " + few);
        List<Integer> more = NishPolicy.shed(all, me, all.size() - 3);
        check(more.contains(500) && !more.contains(400), "then caches: " + more);
        List<Integer> most = NishPolicy.shed(all, me, 5);
        check(most.contains(400) && most.contains(408) && !most.contains(201) && !most.contains(203) && !most.contains(204),
                "then a whole test browser, never the agent that opened it: " + most);

        // Critical pressure shedding stops runaway compilers/tests by RSS without touching engine or agents
        List<NishPolicy.Proc> heavy = new ArrayList<>();
        heavy.add(new NishPolicy.Proc(200, me, 'S', "libproot.so -0 -r /data", 18_000));
        heavy.add(new NishPolicy.Proc(201, 200, 'S', "node /root/nish-engine/dist/bin.mjs serve", 250_000));
        heavy.add(new NishPolicy.Proc(202, 201, 'S', "node -e NodeChildProcessProxy", 30_000));
        heavy.add(new NishPolicy.Proc(203, 202, 'S', "/root/.local/bin/agy acp", 210_000));
        heavy.add(new NishPolicy.Proc(204, 202, 'S', "/root/.local/bin/claude --output-format stream-json", 220_000));
        heavy.add(new NishPolicy.Proc(600, 203, 'R', "/root/engine/node_modules/@effect/tsgo-linux-arm64/lib/tsc --noEmit", 2_400_000));
        heavy.add(new NishPolicy.Proc(601, 204, 'S', "node vitest run", 450_000));
        heavy.add(new NishPolicy.Proc(700, 1, 'S', "/root/engine/node_modules/@effect/tsgo-linux-arm64/lib/tsc --noEmit", 1_800_000));
        List<Integer> pressure = NishPolicy.shedPressure(heavy, me);
        check(pressure.contains(700) && pressure.contains(600) && !pressure.contains(601)
                && !pressure.contains(200) && !pressure.contains(201) && !pressure.contains(202)
                && !pressure.contains(203) && !pressure.contains(204),
                "shedPressure reaps orphan + heaviest tsgo, protects engine and both agents: " + pressure);
    }

    private static String readOrEmpty(File f) {
        try {
            return new String(Files.readAllBytes(f.toPath()), StandardCharsets.UTF_8);
        } catch (Exception e) {
            return "";
        }
    }

    private static void commands() {
        String[] blocked = {"reboot", "svc power reboot", "su -c reboot", "setprop persist.sys.x 1", "wm density 300",
                "wm size 1080x2400", "cmd display set-brightness 0.1", "settings put global window_animation_scale 0",
                "settings --user 0 put secure x 1", "am crash com.android.systemui", "kill -9 -1",
                "pm uninstall --user 0 com.samsung.android.app.launcher", "pm disable-user com.android.systemui",
                "am force-stop app.nish.hub", "pm clear app.nish.hub", "echo hi; reboot recovery",
                "cmd power set-fixed-performance-mode-enabled true", "dd if=/dev/zero of=/dev/block/sda",
                "appops set app.nish.hub RUN_IN_BACKGROUND ignore", "cmd thermalservice override-status 0"};
        for (String c : blocked) check(NishPolicy.dangerousCommand(c) != null, "blocked: " + c);
        String[] allowed = {"logcat -d -t 200", "dumpsys meminfo com.example.app", "am start -n com.example/.Main",
                "am force-stop com.example.app", "pm list packages", "pm uninstall com.example.test",
                "pm clear com.example.app", "settings get global adb_enabled", "dumpsys activity processes",
                "dumpsys SurfaceFlinger --latency", "cmd package list packages", "screencap -p /sdcard/a.png",
                "ls /sdcard/Download", "getprop ro.build.version.sdk", "monkey_not_a_command --help"};
        for (String c : allowed) check(NishPolicy.dangerousCommand(c) == null, "allowed: " + c + " → "
                + NishPolicy.dangerousCommand(c));
    }

    private static byte[] ip(int a, int b, int c, int d) {
        return new byte[]{(byte) a, (byte) b, (byte) c, (byte) d};
    }

    private static void sharing() {
        check("lan".equals(NishPolicy.shareKind("wlan0", ip(192, 168, 1, 20))), "home Wi-Fi is a way in");
        check("lan".equals(NishPolicy.shareKind("swlan0", ip(192, 168, 43, 1))), "the phone's hotspot is a way in");
        check("tailnet".equals(NishPolicy.shareKind("tun0", ip(100, 101, 2, 3))), "Tailscale is a way in");
        check("vpn".equals(NishPolicy.shareKind("tun0", ip(10, 8, 0, 2))), "another VPN is named as one");
        check(NishPolicy.shareKind("rmnet_data0", ip(10, 44, 3, 9)) == null, "mobile data is never a way in");
        check(NishPolicy.shareKind("rmnet_data0", ip(100, 80, 3, 9)) == null, "nor its shared range");
        check(NishPolicy.shareKind("wlan0", ip(100, 80, 3, 9)) == null, "nor that range on Wi-Fi");
        check(NishPolicy.shareKind("wlan0", ip(8, 8, 8, 8)) == null, "a public address is not a way in");
        check(NishPolicy.shareKind("dummy0", ip(192, 168, 1, 1)) == null, "an unknown interface is not a way in");
    }
}
