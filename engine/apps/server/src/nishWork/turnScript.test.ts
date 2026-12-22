// oxlint-disable effecttsgo/node-builtin-import -- runs the real script in a folder of its own.
import * as NodeChildProcess from "node:child_process";
import * as NodeFS from "node:fs";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";
import { assert, it } from "@effect/vitest";

import { turnScript } from "./turnScript.ts";

it.skipIf(process.platform !== "linux")(
  "runs one job at a time, passes on the exit code, and does not wait for itself",
  async () => {
    const dir = NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "nish-turn-"));
    try {
      const file = NodePath.join(dir, "nish-turn");
      NodeFS.writeFileSync(file, turnScript, { mode: 0o755 });
      const run = (command: string) =>
        new Promise<number | null>((done) => {
          NodeChildProcess.spawn(file, ["sh", "-c", command], {
            cwd: dir,
            env: { PATH: process.env.PATH, TMPDIR: dir, NISH_TURN_ZONES: dir, FILE: file },
          }).on("exit", done);
        });
      const job = (name: string) => `echo +${name} >>log; sleep 0.4; echo -${name} >>log`;
      const codes = await Promise.all([run(job("a")), run(job("b")), run(job("c"))]);
      assert.deepEqual(codes, [0, 0, 0]);
      const log = NodeFS.readFileSync(NodePath.join(dir, "log"), "utf8").trim().split("\n");
      for (let i = 0; i < 6; i += 2) assert.strictEqual(log[i + 1], "-" + log[i]!.slice(1));
      assert.strictEqual(await run("exit 7"), 7);
      assert.strictEqual(await run('"$FILE" sh -c "exit 3"'), 3);
      // What a job leaves running does not hold the next one.
      await run("sleep 30 >/dev/null 2>&1 & echo $! >left");
      assert.strictEqual(await run("exit 0"), 0);
      process.kill(Number(NodeFS.readFileSync(NodePath.join(dir, "left"), "utf8")));
    } finally {
      NodeFS.rmSync(dir, { recursive: true, force: true });
    }
  },
);
