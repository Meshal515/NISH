// oxlint-disable effecttsgo/node-builtin-import -- /proc, /sys and one small script, read and written in place.
import * as NodeChildProcess from "node:child_process";
import * as NodeFS from "node:fs";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Schedule from "effect/Schedule";

import {
  cores,
  heatAfter,
  heavyWork,
  readyFor,
  share,
  type Heat,
  type Proc,
} from "./workTurns.logic.ts";
import { TURN_COMMAND, turnScript } from "./turnScript.ts";

/** Only a phone runs the agents, the engine and its owner's apps on one battery in one hand. */
export const onPhone = (release = NodeOS.release()) => /android/iu.test(release);

const LOOK = "4 seconds";
const ZONES = "/sys/class/thermal";

const read = (path: string) => {
  try {
    return NodeFS.readFileSync(path, "utf8");
  } catch {
    return null; // it ended while it was looked at, or the phone hides it
  }
};

/** Memory apps can still take, in MB; null where it cannot be read. */
const freeMemory = () => {
  const kb = /^MemAvailable:\s*(\d+)/mu.exec(read("/proc/meminfo") ?? "")?.[1];
  return kb === undefined ? null : Math.round(Number(kb) / 1024);
};

/** How long a finished agent stays ready here: the usual time on a computer, longer on a phone with room. */
export const readyTime = (usual: number) => (onPhone() ? readyFor(freeMemory(), usual) : usual);

const batteryZone = () => {
  try {
    for (const zone of NodeFS.readdirSync(ZONES))
      if (read(NodePath.join(ZONES, zone, "type"))?.trim() === "battery")
        return NodePath.join(ZONES, zone, "temp");
  } catch {}
  return null;
};

const processes = (): ReadonlyArray<Proc> =>
  NodeFS.readdirSync("/proc").flatMap((name) => {
    const pid = Number(name);
    if (!Number.isInteger(pid)) return [];
    const stat = read("/proc/" + name + "/stat");
    const command = read("/proc/" + name + "/cmdline");
    if (!stat || !command) return [];
    const parent = Number(stat.slice(stat.lastIndexOf(")") + 2).split(" ")[1]);
    return [{ pid, parent, command: command.replaceAll("\0", " ").slice(0, 600) }];
  });

const place = (pids: ReadonlyArray<number>, on: ReadonlyArray<number>) =>
  Effect.callback<void>((done) => {
    const script = 'c=$1; shift; for p; do taskset -a -p -c "$c" "$p"; done >/dev/null 2>&1';
    NodeChildProcess.execFile("sh", ["-c", script, "sh", on.join(","), ...pids.map(String)], () =>
      done(Effect.void),
    );
  });

/** The command agents put before a build or a test, so that theirs wait for each other. */
const install = Effect.try(() => {
  const bin = NodePath.join(NodeOS.homedir(), ".local", "bin");
  NodeFS.mkdirSync(bin, { recursive: true });
  const file = NodePath.join(bin, TURN_COMMAND);
  if (read(file) === turnScript) return;
  NodeFS.writeFileSync(file + ".new", turnScript, { mode: 0o755 });
  NodeFS.renameSync(file + ".new", file);
});

export const layer = Layer.effectDiscard(
  Effect.gen(function* () {
    if (!onPhone()) return;
    yield* install.pipe(
      Effect.catch((cause) => Effect.logWarning("The turn command was not installed.", { cause })),
    );
    const zone = batteryZone();
    const every = cores(
      /Cpus_allowed_list:\s*(\S+)/u.exec(read("/proc/self/status") ?? "")?.[1] ?? "",
    );
    if (!zone || every.length < 2) return;
    let heat: Heat = "cool";
    let placed = new Set<number>();
    const look = Effect.gen(function* () {
      const temperature = Number.parseInt(read(zone) ?? "", 10);
      const next = heatAfter(heat, Number.isFinite(temperature) ? temperature : null);
      const changed = next !== heat;
      if (changed)
        yield* Effect.logInfo("Heavy work follows the phone's heat.", {
          from: heat,
          to: next,
          temperature,
        });
      heat = next;
      if (heat === "cool" && !changed) return; // nothing is held back, so there is nothing to look for
      const heavy = heavyWork(processes(), process.pid);
      const move = changed ? heavy : heavy.filter((pid) => !placed.has(pid));
      placed = new Set(heavy);
      if (move.length > 0) yield* place(move, share(every, heat));
    });
    yield* look.pipe(
      Effect.catchCause((cause) => Effect.logWarning("Heavy work was not looked at.", { cause })),
      Effect.repeat(Schedule.spaced(LOOK)),
      Effect.forkScoped,
    );
  }),
);
