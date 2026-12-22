import { assert, describe, it } from "@effect/vitest";

import { cores, heatAfter, heavyWork, readyFor, share } from "./workTurns.logic.ts";

const p = (pid: number, parent: number, command: string) => ({ pid, parent, command });

describe("heavy work of several agents", () => {
  it("slows builds and tests with all they started, never an agent or the engine", () => {
    const all = [
      p(1, 0, "node /root/.nish/freedom/engines/x/dist/bin.mjs serve"),
      p(10, 1, "/root/.local/bin/claude --append-system-prompt run gradle after vitest"),
      p(11, 10, "/bin/bash -c npm test"),
      p(12, 11, "node node_modules/.bin/vitest run"),
      p(13, 12, "node worker.js"),
      p(20, 1, "/usr/local/bin/codex app-server"),
      p(21, 20, "node server.mjs"),
      p(22, 20, "java org.gradle.launcher.daemon.bootstrap.GradleDaemon 8.9"),
      p(30, 1, "node node_modules/vite/bin/vite.js --port 5173"),
      p(31, 1, "node node_modules/vite/bin/vite.js build"),
      p(90, 0, "/usr/bin/tsc of another app"),
    ];
    assert.deepEqual(
      [...heavyWork(all, 1)].sort((a, b) => a - b),
      [12, 13, 22, 31],
    );
  });
  it("an agent started inside a heavy job keeps its speed", () => {
    const all = [p(2, 1, "jest"), p(3, 2, "/root/.local/bin/claude -p hi"), p(4, 3, "node tool")];
    assert.deepEqual(heavyWork(all, 1), [2]);
  });
  it("slows as it heats and speeds up only once it really cooled", () => {
    assert.strictEqual(heatAfter("cool", 37_000), "cool");
    assert.strictEqual(heatAfter("cool", 39_500), "warm");
    assert.strictEqual(heatAfter("warm", 38_500), "warm");
    assert.strictEqual(heatAfter("warm", 38_000), "cool");
    assert.strictEqual(heatAfter("warm", 41_500), "hot");
    assert.strictEqual(heatAfter("hot", 40_500), "hot");
    assert.strictEqual(heatAfter("hot", 40_000), "warm");
    assert.strictEqual(heatAfter("hot", null), "cool");
  });
  it("keeps a finished agent ready only while the phone has room for it", () => {
    assert.strictEqual(readyFor(3_500, 120_000), 600_000);
    assert.strictEqual(readyFor(1_900, 120_000), 120_000);
    assert.strictEqual(readyFor(null, 120_000), 120_000);
    assert.strictEqual(readyFor(3_500, 1_800_000), 1_800_000);
  });
  it("always leaves heavy work a core", () => {
    assert.deepEqual(cores("0-2,5"), [0, 1, 2, 5]);
    assert.deepEqual(share([0, 1, 2], "cool"), [0, 1, 2]);
    assert.deepEqual(share([0, 1, 2], "warm"), [1, 2]);
    assert.deepEqual(share([0, 1, 2], "hot"), [2]);
    assert.deepEqual(share([0], "hot"), [0]);
  });
});
