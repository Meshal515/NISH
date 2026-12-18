// Freedom's engine switch, the engine's half of app/src/main/assets/nish/freedom.sh. A person's build is staged
// beside the official engine, never over it; applying it writes the pointer the launcher reads and asks the app to
// start the engine again (exit FREEDOM_RESTART_CODE, which the Android service treats as planned). Once the new
// engine answers the app's readiness check it marks itself healthy; a build that never does is set aside by the
// launcher after three starts and the official engine runs again.
import { spawnSync } from "node:child_process";
import {
  cpSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { dirname, join, resolve } from "node:path";

export const FREEDOM_RESTART_CODE = 75;

export const freedomDir = (env: NodeJS.ProcessEnv = process.env) =>
  env.NISH_FREEDOM_DIR ?? "/root/.nish/freedom";

const engineFile = (stage: string) => join(stage, "dist", "bin.mjs");

export class EngineSwitchError extends Error {}

/**
 * Brings a built engine (a folder holding dist/bin.mjs) into Freedom's own folder under `id`, then checks that it
 * starts at all (`--version`). A build from Freedom's own builds folder is moved, not copied: one is hundreds of MB.
 * A stage that fails the check goes back where it was, or is removed; nothing active changes.
 */
export function stageEngine(input: {
  readonly built: string;
  readonly id: string;
  readonly dir?: string;
  readonly move?: boolean;
}): string {
  if (!/^[a-z0-9][a-z0-9._-]{0,63}$/.test(input.id))
    throw new EngineSwitchError("A build id is short, lower-case and plain.");
  const dir = input.dir ?? freedomDir();
  const stage = join(dir, "engines", input.id);
  if (existsSync(stage))
    throw new EngineSwitchError("That build id is taken; builds are never overwritten.");
  if (!existsSync(engineFile(input.built)))
    throw new EngineSwitchError("The build has no dist/bin.mjs.");
  mkdirSync(join(dir, "engines"), { recursive: true });
  const temp = `${stage}.staging`;
  rmSync(temp, { recursive: true, force: true });
  if (input.move) renameSync(input.built, temp);
  else cpSync(input.built, temp, { recursive: true });
  const check = spawnSync(process.execPath, [engineFile(temp), "--version"], {
    encoding: "utf8",
    timeout: 60_000,
  });
  if (check.status !== 0) {
    if (input.move) renameSync(temp, input.built);
    else rmSync(temp, { recursive: true, force: true });
    throw new EngineSwitchError(
      `The build does not start: ${(check.stderr || check.stdout || "").slice(-300)}`,
    );
  }
  renameSync(temp, stage);
  return engineFile(stage);
}

export interface EngineState {
  /** The build the launcher will run next, if any. */
  readonly active: string | null;
  /** The engine this process runs. */
  readonly running: string;
  readonly runningOwnBuild: boolean;
  /** A build the launcher set aside, with why, when there is one. */
  readonly setAside: {
    readonly engine: string;
    readonly reason: string;
    readonly at: string;
  } | null;
}

export function engineState(
  dir = freedomDir(),
  running = resolve(process.argv[1] ?? ""),
): EngineState {
  const read = (name: string) =>
    existsSync(join(dir, name)) ? readFileSync(join(dir, name), "utf8").trim() : null;
  const active = read("active");
  const aside = read("set-aside")?.split("\n");
  return {
    active,
    running,
    runningOwnBuild: running.startsWith(resolve(join(dir, "engines")) + "/"),
    setAside:
      aside && aside.length >= 3 ? { engine: aside[0]!, reason: aside[1]!, at: aside[2]! } : null,
  };
}

/** Points the launcher at a staged build. The restart is separate, so the caller can answer first. */
export function activate(engine: string, dir = freedomDir()): void {
  if (!resolve(engine).startsWith(resolve(join(dir, "engines")) + "/") || !existsSync(engine)) {
    throw new EngineSwitchError("Only a build staged by Freedom can be applied.");
  }
  const previous = engineState(dir).active;
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "tries"), "0");
  writeFileSync(join(dir, "active"), resolve(engine));
  rmSync(join(dir, "set-aside"), { force: true });
  pruneEngines(dir, [engine, previous]);
}

/** Keeps the applied build and the one before it; older ones are rebuilt from the copy's restore points if wanted. */
function pruneEngines(dir: string, keep: ReadonlyArray<string | null>): void {
  const engines = resolve(join(dir, "engines"));
  const kept = new Set(keep.flatMap((file) => (file ? [resolve(dirname(dirname(file)))] : [])));
  for (const entry of readdirSync(engines, { withFileTypes: true })) {
    const path = join(engines, entry.name);
    if (entry.isDirectory() && !kept.has(path)) rmSync(path, { recursive: true, force: true });
  }
}

/** Back to the official engine on the next start. The person's builds stay where they are. */
export function returnToOfficial(dir = freedomDir()): void {
  rmSync(join(dir, "active"), { force: true });
  rmSync(join(dir, "tries"), { force: true });
}

/** Called once the engine answered the app's readiness check: a build that gets here is healthy. */
export function markHealthy(dir = freedomDir(), running = resolve(process.argv[1] ?? "")): boolean {
  if (!engineState(dir, running).runningOwnBuild) return false;
  try {
    writeFileSync(join(dir, "tries"), "0");
    return true;
  } catch {
    return false;
  }
}

/** Asks the Android service for a planned restart, after `delayMs` so the caller's answer reaches the screen. */
export function requestRestart(
  delayMs = 800,
  exit: (code: number) => void = (code) => process.exit(code),
): void {
  setTimeout(() => exit(FREEDOM_RESTART_CODE), delayMs).unref?.();
}
