// What freedom-build.mjs refuses before it spends minutes building. The build itself runs in the engine check
// (.github/workflows/nish-engine-check.yml), on a real copy with a real change.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync, execFileSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, existsSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const script = fileURLToPath(new URL("../../../engine/nish/engine/freedom-build.mjs", import.meta.url));

// A copy laid out as the person's: <copy>/engine/nish/engine/freedom-build.mjs, in a git checkout.
const setup = ({ commit = true } = {}) => {
  const dir = mkdtempSync(join(tmpdir(), "freedom-build-"));
  const copy = join(dir, "copy");
  mkdirSync(join(copy, "engine/nish/engine"), { recursive: true });
  cpSync(script, join(copy, "engine/nish/engine/freedom-build.mjs"));
  const official = join(dir, "official");
  mkdirSync(official);
  writeFileSync(join(official, "package.json"), JSON.stringify({ dependencies: {} }));
  const out = join(dir, "builds");
  if (commit) {
    const git = (...args) => execFileSync("git", args, { cwd: copy, stdio: "ignore" });
    git("init", "-q");
    git("add", "-A");
    git("-c", "user.name=t", "-c", "user.email=t@t", "commit", "-qm", "copy");
  }
  const build = (...args) => {
    const result = spawnSync(
      process.execPath,
      [join(copy, "engine/nish/engine/freedom-build.mjs"), "--official", official, "--out", out, ...args],
      { encoding: "utf8" },
    );
    return { status: result.status, message: result.stderr ? JSON.parse(result.stderr.trim().split("\n").at(-1)).message : "" };
  };
  return { copy, official, out, build };
};

test("a build needs a plain id", () => {
  const { build } = setup();
  assert.match(build().message, /--id is required/);
  for (const id of ["../escape", "Upper", "-dash", "a/b", "x".repeat(65)]) {
    const result = build("--id", id);
    assert.equal(result.status, 1);
    assert.match(result.message, /short, lower-case and plain/);
  }
});

test("a build never overwrites an earlier one", () => {
  const { out, build } = setup();
  mkdirSync(join(out, "images-1"), { recursive: true });
  assert.match(build("--id", "images-1").message, /never overwritten/);
});

test("a build needs the installed engine to compare packages with", () => {
  const { official, build } = setup();
  const result = build("--id", "x", "--official", join(official, "missing"));
  assert.match(result.message, /No installed engine/);
});

test("unsaved changes are refused: only a checkpoint is built", () => {
  const { copy, out, build } = setup();
  writeFileSync(join(copy, "engine/change.ts"), "export {}\n");
  const result = build("--id", "x");
  assert.equal(result.status, 1);
  assert.match(result.message, /Save a checkpoint first/);
  assert.equal(existsSync(join(out, "x.work")), false);
});

test("a folder outside git is refused", () => {
  const { build } = setup({ commit: false });
  assert.match(build("--id", "x").message, /not a git checkout/);
});
