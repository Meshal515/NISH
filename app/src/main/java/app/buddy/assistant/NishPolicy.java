package app.buddy.assistant;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.regex.Pattern;

/**
 * NISH's stability rules: how loaded the phone is, when to stop restarting something, which processes descend from
 * which, and which phone commands are never run. No Android in here, so every rule is tested on a plain JVM
 * (tools/nish/stability-test.sh).
 */
final class NishPolicy {
    private NishPolicy() {
    }

    // ------------------------------------------------------------------ load levels

    enum Level {NORMAL, ELEVATED, WARNING, CRITICAL, EMERGENCY}

    /**
     * One look at the phone. Every limit below is relative to what Android or the phone itself reports (its RAM, the
     * low-memory threshold Android picked for it, its storage size, its own thermal status), not one number for all
     * phones. A value it could not read stays at its "unknown" default and counts for nothing.
     */
    static final class Sample {
        long totalMem = -1, availMem = -1, threshold = -1;
        long swapTotal = -1, swapFree = -1;
        boolean lowMemory;
        /** The last onTrimMemory level, while still fresh (0: none). */
        int trim;
        /** Kernel memory pressure (PSI, avg10 %), when the phone lets apps read it; -1 unknown. */
        float psiSome = -1, psiFull = -1;
        /** Everything NISH runs: resident memory of its Linux processes, how many there are, zombies and threads. */
        long treeRssKb;
        int processes, zombies, threads;
        /** How many child processes Android lets live ({@link #CHILD_LIMIT}); 0 where it does not count them. */
        int childLimit;
        /** PowerManager.THERMAL_STATUS_*; -1 unknown. Headroom: 1.0 means the phone is about to throttle. */
        int thermal = -1;
        float headroom = Float.NaN;
        long storageFree = -1, storageTotal = -1;
        int battery = -1;
        boolean charging;
        /** Why the level is what it is, in a few words (filled by level()). */
        String why = "";
    }

    private static final long MB = 1024L * 1024L;

    /** The highest level any single signal calls for; s.why names it. */
    static Level level(Sample s) {
        Level l = Level.NORMAL;
        String why = "";
        // memory, as Android sees it
        if (s.availMem >= 0 && s.threshold > 0) {
            Level m = s.lowMemory || s.availMem <= s.threshold ? Level.CRITICAL
                    : s.availMem < s.threshold * 3 / 2 ? Level.WARNING
                    : s.availMem < s.threshold * 5 / 2 ? Level.ELEVATED : Level.NORMAL;
            // low on memory and told so twice over (the last trim was critical, or the kernel stalls on memory)
            if (m == Level.CRITICAL && (s.trim == 15 || s.trim >= 80 || s.psiFull >= 10)) m = Level.EMERGENCY;
            if (m.compareTo(l) > 0) {
                l = m;
                why = "memory: " + s.availMem / MB + " MB free of " + Math.max(0, s.totalMem) / MB + " MB";
            }
        }
        Level t = s.trim >= 80 || s.trim == 15 ? Level.CRITICAL : s.trim == 10 ? Level.WARNING
                : s.trim == 5 ? Level.ELEVATED : Level.NORMAL;
        if (t.compareTo(l) > 0) {
            l = t;
            why = "Android asked apps to free memory (level " + s.trim + ")";
        }
        if (s.psiSome >= 0) {
            Level p = s.psiFull >= 10 ? Level.CRITICAL : s.psiSome >= 30 ? Level.WARNING : s.psiSome >= 10 ? Level.ELEVATED
                    : Level.NORMAL;
            if (p.compareTo(l) > 0) {
                l = p;
                why = "memory pressure: " + s.psiSome + "% some / " + s.psiFull + "% full";
            }
        }
        // ZRAM / swap exhaustion: Android and Samsung OneUI normally compress 45-65% of ZRAM while idle with
        // 20-30% MemAvailable. Measure swap against swapTotal (not physical RAM) and only trigger when ZRAM is
        // genuinely saturated AND available RAM is genuinely tight.
        if (s.swapTotal > 0 && s.swapFree >= 0 && s.totalMem > 0 && s.availMem >= 0) {
            long swapUsed = Math.max(0L, s.swapTotal - s.swapFree);
            double swapRatio = swapUsed / (double) s.swapTotal;
            double freeShare = s.availMem / (double) s.totalMem;
            Level sw = swapRatio >= 0.85 && freeShare < 0.12 ? Level.CRITICAL
                    : swapRatio >= 0.78 && freeShare < 0.16 ? Level.WARNING
                    : Level.NORMAL;
            if (sw.compareTo(l) > 0) {
                l = sw;
                why = "swap pressure: " + swapUsed / MB + "/" + s.swapTotal / MB + " MB swapped, "
                        + s.availMem / MB + " MB free";
            }
        }
        // NISH's own share of the phone's RAM (resident size overcounts shared pages: a warning sign, never more)
        if (s.totalMem > 0 && s.treeRssKb > 0) {
            double share = s.treeRssKb * 1024.0 / s.totalMem;
            Level n = share >= 0.40 ? Level.CRITICAL : share >= 0.30 ? Level.WARNING : share >= 0.20 ? Level.ELEVATED
                    : Level.NORMAL;
            if (n.compareTo(l) > 0) {
                l = n;
                why = "NISH's processes hold " + s.treeRssKb / 1024 + " MB (" + Math.round(share * 100) + "% of RAM)";
            }
        }
        Level c = s.processes > 160 ? Level.CRITICAL : s.processes > 80 || s.zombies > 20 ? Level.WARNING : Level.NORMAL;
        if (s.childLimit > 0) {
            Level a = s.processes >= s.childLimit - 4 ? Level.CRITICAL : s.processes >= s.childLimit - 8 ? Level.WARNING
                    : Level.NORMAL;
            if (a.compareTo(c) > 0) c = a;
        }
        if (c.compareTo(l) > 0) {
            l = c;
            why = s.processes + " Linux processes (" + s.zombies + " zombies)"
                    + (s.childLimit > 0 ? ", Android ends the oldest above " + s.childLimit : "");
        }
        if (s.thermal >= 0) {
            Level h = s.thermal >= 4 ? Level.EMERGENCY : s.thermal == 3 ? Level.CRITICAL : s.thermal == 2 ? Level.WARNING
                    : s.thermal == 1 ? Level.ELEVATED : Level.NORMAL;
            if (h.compareTo(l) > 0) {
                l = h;
                why = "the phone is hot (thermal status " + s.thermal + ")";
            }
        }
        if (!Float.isNaN(s.headroom) && s.headroom > 0) {
            Level h = s.headroom >= 1.0f ? Level.CRITICAL : s.headroom >= 0.85f ? Level.WARNING : Level.NORMAL;
            if (h.compareTo(l) > 0) {
                l = h;
                why = "close to thermal throttling (headroom " + s.headroom + ")";
            }
        }
        if (s.storageFree >= 0 && s.storageTotal > 0) {
            long free = s.storageFree, total = s.storageTotal;
            Level d = free < Math.max(300 * MB, total / 200) ? Level.EMERGENCY
                    : free < Math.max(1024 * MB, total * 3 / 200) ? Level.CRITICAL
                    : free < Math.max(2048 * MB, total * 3 / 100) ? Level.WARNING : Level.NORMAL;
            if (d.compareTo(l) > 0) {
                l = d;
                why = "storage: " + free / MB + " MB free";
            }
        }
        if (s.battery >= 0 && !s.charging) {
            Level b = s.battery <= 10 ? Level.WARNING : s.battery <= 20 ? Level.ELEVATED : Level.NORMAL;
            if (b.compareTo(l) > 0) {
                l = b;
                why = "battery at " + s.battery + "%";
            }
        }
        s.why = why;
        return l;
    }

    /**
     * Goes up at once, comes down only after {@link #CALM} looks in a row at a lower level, so one quiet moment does
     * not switch everything back on. Counts how many looks in a row called for Emergency.
     */
    static final class Hysteresis {
        static final int CALM = 2;
        private Level level = Level.NORMAL;
        private int lower, emergencies;

        Level step(Level seen) {
            emergencies = seen == Level.EMERGENCY ? emergencies + 1 : 0;
            if (seen.compareTo(level) >= 0) {
                level = seen;
                lower = 0;
            } else if (++lower >= CALM) {
                level = seen;
                lower = 0;
            }
            return level;
        }

        Level level() {
            return level;
        }

        /** Emergency seen this many looks in a row (the engine is stopped only when it lasts). */
        int emergencyStreak() {
            return emergencies;
        }
    }

    /**
     * Optional user-chosen Calm screen stylesheet. Completely independent of {@link Level}: resource-governor
     * load warnings never disable WebView animations, spinners, activity SVGs or core UI transitions. Even when
     * opted in, primary loading/working indicators remain animated so live state is never mistaken for a freeze.
     */
    static String calmCss(boolean userCalm) {
        if (!userCalm) return "";
        return "*,*::before,*::after{backdrop-filter:none!important;-webkit-backdrop-filter:none!important;"
                + "scroll-behavior:auto!important}"
                + ":not([data-nish-working-mark]):not([data-nish-working-mark] *)"
                + ":not(.visible-animate-spin):not([data-nish-activity][data-nish-moving=\"true\"])"
                + ":not([data-nish-activity][data-nish-moving=\"true\"] *){"
                + "animation-duration:0s!important;animation-iteration-count:1!important;transition:none!important}";
    }

    // ------------------------------------------------------------------ restarts and crash loops

    /** How many of these times fall within the window before now. */
    static int within(long[] times, long now, long windowMs) {
        int n = 0;
        for (long t : times) if (t > 0 && now - t >= 0 && now - t <= windowMs) n++;
        return n;
    }

    /** The engine ended by itself: wait this long before starting it again (3 s, doubling, at most 5 minutes). */
    static long restartDelayMs(int recentFailures) {
        int n = Math.max(1, Math.min(recentFailures, 12));
        return Math.min(300_000L, 3000L << (n - 1));
    }

    static final long ENGINE_WINDOW_MS = 10 * 60_000L;
    static final int ENGINE_MAX_FAILURES = 5;

    /** The engine ended by itself this often lately: stop trying until the user starts it. */
    static boolean engineGivesUp(long[] failures, long now) {
        return within(failures, now, ENGINE_WINDOW_MS) >= ENGINE_MAX_FAILURES;
    }

    static final long CRASH_WINDOW_MS = 15 * 60_000L;
    static final int CRASH_LOOP = 3;

    /** The app itself crashed, hung or died this often lately: start in safe mode. */
    static boolean crashLoop(long[] crashes, long now) {
        return within(crashes, now, CRASH_WINDOW_MS) >= CRASH_LOOP;
    }

    static final long RENDERER_WINDOW_MS = 10 * 60_000L;
    static final int RENDERER_MAX = 3;

    /** The screen's renderer went this often lately: stop rebuilding it by itself. */
    static boolean rendererGivesUp(long[] gone, long now) {
        return within(gone, now, RENDERER_WINDOW_MS) >= RENDERER_MAX;
    }

    /** A bounded list of times, newest last, as "t1,t2,…" (what the preferences keep). */
    static String pushTime(String list, long now, int keep) {
        long[] old = times(list);
        StringBuilder b = new StringBuilder();
        int from = Math.max(0, old.length - (keep - 1));
        for (int i = from; i < old.length; i++) b.append(old[i]).append(',');
        return b.append(now).toString();
    }

    static long[] times(String list) {
        if (list == null || list.isEmpty()) return new long[0];
        String[] parts = list.split(",");
        long[] out = new long[parts.length];
        int n = 0;
        for (String p : parts) {
            try {
                long t = Long.parseLong(p.trim()); // (parsed first: a bad entry must not take a place)
                out[n++] = t;
            } catch (NumberFormatException ignored) {
            }
        }
        return java.util.Arrays.copyOf(out, n);
    }

    // ------------------------------------------------------------------ processes

    /**
     * Android 12 and later keep at most this many child processes of all apps together and end the rest, the ones
     * known longest first: in NISH that is the engine, which every agent, tool and build starts after. (Android's
     * ActivityManager, max_phantom_processes.)
     */
    static final int CHILD_LIMIT = 32;
    /** From here on something is ended, down to {@link #SHED_TO}: a burst of processes comes faster than a look. */
    static final int SHED_AT = CHILD_LIMIT - 5, SHED_TO = CHILD_LIMIT - 9;

    /** One process, for the rules below. */
    static final class Proc {
        final int pid, ppid;
        final char state;
        final String cmd;
        final long rssKb;

        Proc(int pid, int ppid, char state, String cmd) {
            this(pid, ppid, state, cmd, 0);
        }

        Proc(int pid, int ppid, char state, String cmd, long rssKb) {
            this.pid = pid;
            this.ppid = ppid;
            this.state = state;
            this.cmd = cmd == null ? "" : cmd;
            this.rssKb = Math.max(0, rssKb);
        }
    }

    /**
     * Processes that no longer hang below the app (me): what an engine that was killed left running. Nothing of
     * NISH's owns them, and they count towards Android's limit, so each kill made the next one come sooner.
     */
    static List<Integer> orphans(List<Proc> all, int me) {
        Map<Integer, Integer> parent = new java.util.HashMap<>();
        for (Proc p : all) parent.put(p.pid, p.ppid);
        List<Integer> out = new ArrayList<>();
        for (Proc p : all) {
            if (p.pid == me) continue;
            int up = p.ppid;
            boolean ours = false;
            for (int hops = 0; up > 1 && hops < 64; hops++) {
                if (up == me) {
                    ours = true;
                    break;
                }
                Integer next = parent.get(up);
                if (next == null) break;
                up = next;
            }
            if (!ours) out.add(p.pid);
        }
        return out;
    }

    private static final Pattern DAEMON = Pattern.compile("GradleDaemon|KotlinCompileDaemon|claude-install\\.sh");
    private static final Pattern BROWSER = Pattern.compile("(?:^|/)(?:chromium|chromium-browser|chrome|headless_shell)(?:\\s|$)");
    private static final Pattern HEAVY_WORK = Pattern.compile(
            "(?:^|[\\s/])(?:tsgo|tsc|vitest|jest|esbuild|rolldown|vite|cargo|rustc|javac|gradle)(?:\\s|$)|effect\\+tsgo|@effect/tsgo");
    private static final Pattern PROTECTED = Pattern.compile(
            "(?:^|[\\s/])(?:libproot\\.so|claude|codex|agy|gemini|kimi|opencode)(?:\\s|$)|/(?:nish-engine|freedom/engines/[^/\\s]+)/dist/bin\\.mjs|NodeChildProcessProxy");

    private static boolean isProtected(Proc p) {
        return PROTECTED.matcher(p.cmd).find();
    }

    /**
     * What to end so that Android does not end the engine: first what nothing owns, then daemons that only cache, then
     * whole test browsers (never one of a browser's parts), then disposable heavy build/typecheck workers. Agents, the
     * engine and their connections are never in the list; when that is not enough the user is told instead.
     */
    static List<Integer> shed(List<Proc> all, int me, int target) {
        java.util.LinkedHashSet<Integer> out = new java.util.LinkedHashSet<>(orphans(all, me));
        Map<Integer, Integer> parent = new java.util.HashMap<>();
        for (Proc p : all) parent.put(p.pid, p.ppid);
        for (Pattern kind : new Pattern[]{DAEMON, BROWSER}) {
            for (Proc p : all) {
                if (all.size() - out.size() <= target) return new ArrayList<>(out);
                if (out.contains(p.pid) || p.cmd.contains("--type=") || !kind.matcher(p.cmd).find()) continue;
                out.add(p.pid);
                out.addAll(descendants(parent, p.pid));
            }
        }
        if (all.size() - out.size() > target) {
            List<Proc> heavy = heavyWorkersByRss(all);
            for (Proc p : heavy) {
                if (all.size() - out.size() <= target) break;
                if (out.contains(p.pid)) continue;
                out.add(p.pid);
                out.addAll(descendants(parent, p.pid));
            }
        }
        return new ArrayList<>(out);
    }

    /**
     * What to end under CRITICAL memory, swap or thermal pressure so the engine and active chats survive:
     * all orphans, cache daemons, test browsers, and the single heaviest build/typecheck/test worker.
     * Never touches libproot.so, the engine, its proxy, or main agents.
     */
    static List<Integer> shedPressure(List<Proc> all, int me) {
        java.util.LinkedHashSet<Integer> out = new java.util.LinkedHashSet<>(orphans(all, me));
        Map<Integer, Integer> parent = new java.util.HashMap<>();
        for (Proc p : all) parent.put(p.pid, p.ppid);
        for (Pattern kind : new Pattern[]{DAEMON, BROWSER}) {
            for (Proc p : all) {
                if (out.contains(p.pid) || p.cmd.contains("--type=") || isProtected(p) || !kind.matcher(p.cmd).find()) continue;
                out.add(p.pid);
                out.addAll(descendants(parent, p.pid));
            }
        }
        for (Proc p : heavyWorkersByRss(all)) {
            if (out.contains(p.pid)) continue;
            out.add(p.pid);
            out.addAll(descendants(parent, p.pid));
            break; // stop the single largest offender first; re-sample before touching another
        }
        return new ArrayList<>(out);
    }

    private static List<Proc> heavyWorkersByRss(List<Proc> all) {
        List<Proc> heavy = new ArrayList<>();
        for (Proc p : all) {
            if (!isProtected(p) && HEAVY_WORK.matcher(p.cmd).find()) heavy.add(p);
        }
        heavy.sort((a, b) -> Long.compare(b.rssKb, a.rssKb));
        return heavy;
    }

    /** One line of /proc/<pid>/stat. */
    static final class Stat {
        int pid, ppid, threads;
        char state;
        String name;
        long cpuTicks;
    }

    /** Parses /proc/<pid>/stat; the name may hold spaces and brackets, so it ends at the last ')'. Null if malformed. */
    static Stat parseStat(String line) {
        if (line == null) return null;
        int open = line.indexOf('('), close = line.lastIndexOf(')');
        if (open < 0 || close < open) return null;
        String[] f = line.substring(close + 1).trim().split("\\s+");
        if (f.length < 13) return null;
        try {
            Stat s = new Stat();
            s.pid = Integer.parseInt(line.substring(0, open).trim());
            s.name = line.substring(open + 1, close);
            s.state = f[0].isEmpty() ? '?' : f[0].charAt(0);
            s.ppid = Integer.parseInt(f[1]);
            s.cpuTicks = Long.parseLong(f[11]) + Long.parseLong(f[12]); // utime + stime
            s.threads = f.length > 17 ? Math.max(1, Integer.parseInt(f[17])) : 1;
            return s;
        } catch (NumberFormatException e) {
            return null;
        }
    }

    /** Every process below root (children, theirs, …), from a pid → parent map read in one pass. */
    static List<Integer> descendants(Map<Integer, Integer> parentOf, int root) {
        List<Integer> out = new ArrayList<>();
        for (Map.Entry<Integer, Integer> e : parentOf.entrySet()) {
            int up = e.getValue();
            for (int hops = 0; up > 1 && hops < 64; hops++) {
                if (up == root) {
                    out.add(e.getKey());
                    break;
                }
                Integer next = parentOf.get(up);
                if (next == null) break;
                up = next;
            }
        }
        return out;
    }

    /** Hides long secrets (tokens, keys) in a command line before it is shown or copied. */
    static String redact(String s) {
        if (s == null) return "";
        return s.replaceAll("(?i)(token|key|secret|password|bearer)[=: ]+\\S+", "$1=…")
                .replaceAll("[A-Za-z0-9_\\-]{32,}", "…");
    }

    // ------------------------------------------------------------------ phone commands

    private static final Pattern DANGER = Pattern.compile("(?:^|[\\s;&|(`'\"])(?:"
            + "reboot|shutdown|halt|poweroff|setprop|"
            + "svc\\s+power|"
            + "wm\\s+(?:size|density|overscan|scaling|fixed-to-user-rotation)|"
            + "cmd\\s+(?:display|power|thermalservice|overlay|statusbar|deviceidle|lock_settings|window\\s+(?:size|density))|"
            + "settings\\s+(?:--user\\s+\\S+\\s+)?(?:put|delete|reset)|"
            + "am\\s+(?:crash|kill-all|hang|restart)|"
            + "kill(?:all)?\\s+(?:-\\S+\\s+)*-1|"
            + "dd\\s+[^;&|]*of=/dev\\S*|"
            + "(?:pm|cmd\\s+package)\\s+(?:uninstall|disable|disable-user|hide|suspend|clear)\\s+[^;&|]*"
            + "(?:\\bandroid\\b|com\\.android\\.|com\\.samsung\\.|com\\.sec\\.|com\\.google\\.android\\.|app\\.nish\\.hub)\\S*|"
            + "(?:am|cmd\\s+activity)\\s+(?:force-stop|kill)\\s+app\\.nish\\.hub|"
            + "appops\\s+set\\s+app\\.nish\\.hub"
            + ")(?=\\s|$|[;&|)`'\"])");

    /**
     * Why a phone command is never run, whoever approves it, or null. These restart or switch off the phone, change
     * its display, power or system settings, end every process, or disable the phone's own apps: an agent testing an
     * app needs none of them, and a mistaken one can leave the phone unusable.
     */
    static String dangerousCommand(String cmd) {
        if (cmd == null) return null;
        java.util.regex.Matcher m = DANGER.matcher(cmd);
        return m.find() ? m.group().trim() : null;
    }

    /**
     * What kind of way in an address of the phone is for the user's own computers: "lan" (Wi-Fi, the phone's hotspot,
     * a cable), "tailnet" (Tailscale), "vpn", or null when the engine must not be reached through it. Mobile data is
     * never one: on a carrier's network strangers share the same private range.
     */
    static String shareKind(String name, byte[] a) {
        if (name == null || a == null || a.length != 4) return null;
        int b0 = a[0] & 255, b1 = a[1] & 255;
        boolean home = b0 == 10 || (b0 == 172 && b1 >= 16 && b1 < 32) || (b0 == 192 && b1 == 168);
        boolean shared = b0 == 100 && b1 >= 64 && b1 < 128; // Tailscale's range, and carriers'
        String n = name.toLowerCase(java.util.Locale.ROOT);
        if (n.matches("(tun|tailscale|wg|ppp|ipsec).*")) return shared ? "tailnet" : home ? "vpn" : null;
        if (n.matches("(wlan|swlan|softap|ap|wifi|eth|rndis|usb|ncm|bt-pan).*")) return home ? "lan" : null;
        return null;
    }
}
