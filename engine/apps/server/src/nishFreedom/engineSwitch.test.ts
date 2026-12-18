import { execFileSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vite-plus/test";

import * as Switch from "./engineSwitch.ts";

const launcher = join(import.meta.dirname, "../../../../../app/src/main/assets/nish/freedom.sh");
const temp = () => mkdtempSync(join(tmpdir(), "nish-engine-switch-"));
const build = (body = 'if (process.argv[2] === "--version") console.log("0.0.0-mine");') => {
  const dir = temp();
  mkdirSync(join(dir, "dist"));
  writeFileSync(join(dir, "dist", "bin.mjs"), body);
  return dir;
};
const pick = (dir: string, official: string) =>
  execFileSync("sh", [launcher, "pick"], {
    env: { ...process.env, NISH_FREEDOM_DIR: dir, NISH_OFFICIAL_ENGINE: official },
    encoding: "utf8",
  }).trim();

describe("Freedom's engine switch", () => {
  it("stages a build that starts, beside the official engine, and never overwrites one", () => {
    const dir = temp();
    const engine = Switch.stageEngine({ built: build(), id: "images-1", dir });
    expect(engine).toBe(join(dir, "engines", "images-1", "dist", "bin.mjs"));
    expect(() => Switch.stageEngine({ built: build(), id: "images-1", dir })).toThrow(
      /never overwritten/,
    );
  });

  it("refuses a build that does not start, and leaves nothing behind", () => {
    const dir = temp();
    expect(() =>
      Switch.stageEngine({ built: build('throw new Error("broken")'), id: "broken", dir }),
    ).toThrow(/does not start/);
    expect(existsSync(join(dir, "engines", "broken"))).toBe(false);
    expect(existsSync(join(dir, "engines", "broken.staging"))).toBe(false);
  });

  it("moves a build from Freedom's own folder instead of copying it, and puts back one that does not start", () => {
    const dir = temp();
    const built = build();
    Switch.stageEngine({ built, id: "moved", dir, move: true });
    expect(existsSync(built)).toBe(false);
    const broken = build('throw new Error("broken")');
    expect(() => Switch.stageEngine({ built: broken, id: "broken", dir, move: true })).toThrow(
      /does not start/,
    );
    expect(existsSync(join(broken, "dist", "bin.mjs"))).toBe(true);
    expect(existsSync(join(dir, "engines", "broken"))).toBe(false);
  });

  it("applying keeps the new build and the one before it, and removes older ones", () => {
    const dir = temp();
    let engine = "";
    for (const id of ["a", "b", "c"]) {
      engine = Switch.stageEngine({ built: build(), id, dir });
      Switch.activate(engine, dir);
    }
    expect(readdirSync(join(dir, "engines")).sort()).toEqual(["b", "c"]);
    expect(readFileSync(join(dir, "active"), "utf8")).toBe(engine);
  });

  it("refuses odd build ids and builds that were not staged", () => {
    const dir = temp();
    expect(() => Switch.stageEngine({ built: build(), id: "../escape", dir })).toThrow(/plain/);
    const outside = join(build(), "dist", "bin.mjs");
    expect(() => Switch.activate(outside, dir)).toThrow(/Only a build staged by Freedom/);
  });

  it("applied, it is what the launcher starts; once healthy it keeps starting", () => {
    const dir = temp();
    const official = join(temp(), "official.mjs");
    writeFileSync(official, "");
    const engine = Switch.stageEngine({ built: build(), id: "v1", dir });
    Switch.activate(engine, dir);
    for (let start = 0; start < 6; start++) {
      expect(pick(dir, official)).toBe(engine);
      expect(Switch.markHealthy(dir, engine)).toBe(true);
    }
  });

  it("a build that never becomes healthy is set aside on the fourth start and the official engine runs", () => {
    const dir = temp();
    const official = join(temp(), "official.mjs");
    writeFileSync(official, "");
    const engine = Switch.stageEngine({ built: build(), id: "v2", dir });
    Switch.activate(engine, dir);
    expect([pick(dir, official), pick(dir, official), pick(dir, official)]).toEqual([
      engine,
      engine,
      engine,
    ]);
    expect(pick(dir, official)).toBe(official);
    const state = Switch.engineState(dir, official);
    expect(state.active).toBeNull();
    expect(state.setAside?.engine).toBe(engine);
    expect(existsSync(engine)).toBe(true);
  });

  it("the official engine does not mark anything healthy, and returning to it keeps the builds", () => {
    const dir = temp();
    const engine = Switch.stageEngine({ built: build(), id: "v3", dir });
    Switch.activate(engine, dir);
    expect(Switch.markHealthy(dir, "/root/nish-engine/dist/bin.mjs")).toBe(false);
    expect(readFileSync(join(dir, "tries"), "utf8")).toBe("0");
    Switch.returnToOfficial(dir);
    expect(Switch.engineState(dir).active).toBeNull();
    expect(existsSync(engine)).toBe(true);
  });

  it("asks for a planned restart with the code the Android service expects, after answering", async () => {
    const codes: number[] = [];
    Switch.requestRestart(10, (code) => codes.push(code));
    expect(codes).toEqual([]);
    await new Promise((r) => setTimeout(r, 30));
    expect(codes).toEqual([75]);
  });
});
