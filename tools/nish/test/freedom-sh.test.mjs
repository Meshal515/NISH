import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const script = fileURLToPath(new URL("../../../app/src/main/assets/nish/freedom.sh", import.meta.url));
const setup = () => {
  const dir = mkdtempSync(join(tmpdir(), "freedom-sh-"));
  const official = join(dir, "official.mjs");
  const mine = join(dir, "mine.mjs");
  writeFileSync(official, "");
  writeFileSync(mine, "");
  const pick = () =>
    execFileSync("sh", [script, "pick"], {
      env: { ...process.env, NISH_FREEDOM_DIR: dir, NISH_OFFICIAL_ENGINE: official },
      encoding: "utf8",
    }).trim();
  return { dir, official, mine, pick };
};

test("no build applied: the official engine runs", () => {
  const { official, pick } = setup();
  assert.equal(pick(), official);
});

test("an applied build runs, counting its starts", () => {
  const { dir, mine, pick } = setup();
  writeFileSync(join(dir, "active"), mine);
  assert.equal(pick(), mine);
  assert.equal(readFileSync(join(dir, "tries"), "utf8").trim(), "1");
});

test("a build that never becomes healthy is set aside after three starts, kept, and the official engine runs", () => {
  const { dir, mine, official, pick } = setup();
  writeFileSync(join(dir, "active"), mine);
  assert.equal(pick(), mine);
  assert.equal(pick(), mine);
  assert.equal(pick(), mine);
  assert.equal(pick(), official);
  assert.equal(existsSync(join(dir, "active")), false);
  assert.equal(existsSync(mine), true, "the person's build is never deleted");
  assert.match(readFileSync(join(dir, "set-aside"), "utf8"), /did not become healthy in 3 starts/);
  assert.equal(pick(), official);
});

test("a healthy build (count reset by the engine) keeps running", () => {
  const { dir, mine, pick } = setup();
  writeFileSync(join(dir, "active"), mine);
  for (let i = 0; i < 10; i++) {
    assert.equal(pick(), mine);
    writeFileSync(join(dir, "tries"), "0");
  }
});

test("a missing build file or a corrupt count never blocks the official engine", () => {
  const { dir, official, pick } = setup();
  writeFileSync(join(dir, "active"), join(dir, "gone.mjs"));
  assert.equal(pick(), official);
  assert.match(readFileSync(join(dir, "set-aside"), "utf8"), /missing/);
  const second = setup();
  writeFileSync(join(second.dir, "active"), second.mine);
  writeFileSync(join(second.dir, "tries"), "garbage");
  assert.equal(second.pick(), second.mine);
});
