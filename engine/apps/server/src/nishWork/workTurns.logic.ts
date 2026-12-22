/**
 * Three agents on one phone. Thinking and writing cost the phone almost nothing: that happens at the provider. What
 * heats it is what they run here, so only that gives way. A job is never ended for heat: it gets fewer cores, and the
 * agents go on working. (Pausing with SIGSTOP does nothing under proot, which lets a stopped process run on.)
 */
export interface Proc {
  readonly pid: number;
  readonly parent: number;
  readonly command: string;
}

/** cool: every core. warm: leave one free. hot: one core for all heavy work together. */
export type Heat = "cool" | "warm" | "hot";

const WARM = 39_500;
const HOT = 41_500;
/** It cools by this much before it speeds up again, so the speed does not flutter at the edge. */
const BACK = 1_500;

/** The battery's temperature in thousandths of a degree: what the hand feels and what Android acts on. */
export const heatAfter = (was: Heat, battery: number | null): Heat => {
  if (battery === null) return "cool";
  if (battery >= HOT || (was === "hot" && battery > HOT - BACK)) return "hot";
  if (battery >= WARM || (was !== "cool" && battery > WARM - BACK)) return "warm";
  return "cool";
};

const HEAVY =
  /(?:^|[\s/])(?:tsgo|tsc|vitest|jest|pytest|rolldown|webpack|cargo|rustc|cc1plus|clang|ld\.lld|javac|gradle|d8|aapt2|ffmpeg|blender|godot|chromium|chrome|headless_shell)(?:\s|$|\.js|\.mjs|\.cjs)|(?:vite|vp|next|esbuild)\S* (?:build|test|check)\b|GradleDaemon|KotlinCompileDaemon/u;
/** Agents and the engine keep all the phone gives them, also when their command line names a build tool. */
const AGENT =
  /^\S*(?:claude|codex|agy|gemini|opencode|cursor-agent|kiro-cli|grok)(?:\s|$)|\/dist\/bin\.mjs(?:\s|$)|t3-(?:agent|claude)|libproot\.so/u;

/** Every heavy job under the engine, with all it started itself. */
export const heavyWork = (all: ReadonlyArray<Proc>, engine: number): ReadonlyArray<number> => {
  const children = new Map<number, Proc[]>();
  for (const p of all) children.set(p.parent, [...(children.get(p.parent) ?? []), p]);
  const found: number[] = [];
  const seen = new Set<number>();
  const visit = (pid: number, heavy: boolean) => {
    for (const p of children.get(pid) ?? []) {
      if (seen.has(p.pid)) continue;
      seen.add(p.pid);
      const is = !AGENT.test(p.command) && (heavy || HEAVY.test(p.command));
      if (is) found.push(p.pid);
      visit(p.pid, is);
    }
  };
  visit(engine, false);
  return found;
};

const MINUTE = 60_000;
/**
 * How long an agent that finished stays ready on a phone. Starting it again costs the next message about eight
 * seconds, keeping it about 200 MB: so it stays while there is room, and goes soon when there is not.
 */
export const readyFor = (freeMb: number | null, usual: number): number =>
  freeMb !== null && freeMb >= 2_400 ? Math.max(usual, 10 * MINUTE) : usual;

/** "0-2" or "0,2-3" as the kernel writes it. */
export const cores = (list: string): ReadonlyArray<number> =>
  list
    .trim()
    .split(",")
    .flatMap((part) => {
      const [from = NaN, to = from] = part.split("-").map(Number);
      return Number.isInteger(from) && Number.isInteger(to) && to >= from && to - from < 256
        ? Array.from({ length: to - from + 1 }, (_, i) => from + i)
        : [];
    });

/** The cores heavy work may use at this heat; the last ones, as the engine tends to sit on the first. */
export const share = (all: ReadonlyArray<number>, heat: Heat): ReadonlyArray<number> =>
  heat === "cool" || all.length < 2 ? all : heat === "warm" ? all.slice(1) : all.slice(-1);
