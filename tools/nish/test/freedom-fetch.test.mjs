// What freedom-fetch.mjs takes from the person's repository, and what it turns away, against a local server laid out
// as GitHub serves release files.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { execFileSync, spawn } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const script = fileURLToPath(new URL("../../../engine/nish/engine/freedom-fetch.mjs", import.meta.url));

// Release files by path, as https://github.com/<owner>/<repo>/releases/download/<tag>/<name> serves them.
const files = new Map();
const server = createServer((req, res) => {
  const body = files.get(req.url);
  if (!body) return void res.writeHead(404).end();
  res.writeHead(200).end(body);
});
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const releases = `http://127.0.0.1:${server.address().port}`;
after(() => server.close());

const git = (cwd, ...args) =>
  execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", ...args], { cwd, encoding: "utf8" }).trim();

/** The person's copy, on mine, keeping itself in their GitHub repository. */
const setup = (remote = "https://github.com/someone/NISH.git") => {
  const dir = mkdtempSync(join(tmpdir(), "freedom-fetch-"));
  const copy = join(dir, "copy");
  mkdirSync(join(copy, "engine/nish/engine"), { recursive: true });
  cpSync(script, join(copy, "engine/nish/engine/freedom-fetch.mjs"));
  git(copy, "init", "-q", "--initial-branch=mine");
  git(copy, "add", "-A");
  git(copy, "commit", "-qm", "official");
  writeFileSync(join(copy, "change.txt"), `mine ${dir}\n`);
  git(copy, "add", "-A");
  git(copy, "commit", "-qm", "my change");
  git(copy, "remote", "add", "personal", remote);
  const out = join(dir, "builds");
  const fetchBuild = (...args) => {
    const r = spawn(process.execPath, [join(copy, "engine/nish/engine/freedom-fetch.mjs"), "--out", out, ...args], {
      env: { ...process.env, NISH_FREEDOM_RELEASES: releases },
    });
    let stdout = "";
    let stderr = "";
    r.stdout.on("data", (d) => (stdout += d));
    r.stderr.on("data", (d) => (stderr += d));
    return new Promise((resolve) =>
      r.on("close", (status) =>
        resolve({
          status,
          result: stdout ? JSON.parse(stdout) : null,
          message: stderr ? JSON.parse(stderr.trim().split("\n").at(-1)).message : "",
        }),
      ),
    );
  };
  return { dir, copy, out, head: git(copy, "rev-parse", "HEAD"), fetchBuild };
};

/** A built engine as the workflow publishes it: the archive and its checksum, under freedom-<commit>. */
const publish = (dir, commit, { recorded = commit, checksum } = {}) => {
  const engine = join(dir, `engine-${commit}`);
  mkdirSync(join(engine, "dist"), { recursive: true });
  writeFileSync(join(engine, "dist/bin.mjs"), 'console.log("mine")');
  writeFileSync(join(engine, "build-commit"), `${recorded}\n`);
  const archive = join(dir, `${commit}.tar.gz`);
  execFileSync("tar", ["-czf", archive, "-C", engine, "."]);
  const bytes = readFileSync(archive);
  const base = `/someone/NISH/releases/download/freedom-${commit}`;
  files.set(`${base}/nish-engine.tar.gz`, bytes);
  const sum = checksum ?? createHash("sha256").update(bytes).digest("hex");
  files.set(`${base}/nish-engine.tar.gz.sha256`, `${sum}  nish-engine.tar.gz\n`);
};

test("a build of the person's own commit, from their repository, is brought in ready to apply", async () => {
  const { dir, out, head, fetchBuild } = setup();
  publish(dir, head);
  const r = await fetchBuild("--id", "images-2", "--commit", head.slice(0, 10));
  assert.equal(r.status, 0, r.message);
  assert.deepEqual(r.result, { ok: true, built: join(out, "images-2"), id: "images-2", commit: head });
  assert.equal(readFileSync(join(out, "images-2/dist/bin.mjs"), "utf8"), 'console.log("mine")');
  assert.deepEqual(readdirSync(out), ["images-2"]);
});

test("a build that does not match its checksum is not used, and nothing is left", async () => {
  const { dir, out, head, fetchBuild } = setup();
  publish(dir, head, { checksum: "0".repeat(64) });
  const r = await fetchBuild("--id", "x", "--commit", head);
  assert.equal(r.status, 1);
  assert.match(r.message, /does not match its checksum/);
  assert.deepEqual(existsSync(out) ? readdirSync(out) : [], []);
});

test("a build that says it was made from another commit is not used", async () => {
  const { dir, head, fetchBuild } = setup();
  publish(dir, head, { recorded: "f".repeat(40) });
  assert.match((await fetchBuild("--id", "x", "--commit", head)).message, /not say it was made from that commit/);
});

test("only the person's own commits, from a GitHub repository they set, and only once it is built", async () => {
  const { copy, head, fetchBuild } = setup();
  git(copy, "checkout", "-q", "-b", "other");
  writeFileSync(join(copy, "other.txt"), "x\n");
  git(copy, "add", "-A");
  git(copy, "commit", "-qm", "not on mine");
  const elsewhere = git(copy, "rev-parse", "HEAD");
  assert.match((await fetchBuild("--id", "x", "--commit", elsewhere)).message, /not on your branch mine/);
  assert.match((await fetchBuild("--id", "x", "--commit", head)).message, /has no build of .* yet \(404\)/);

  const folder = setup("/some/folder");
  assert.match((await folder.fetchBuild("--id", "x", "--commit", folder.head)).message, /no GitHub repository/);
});
