// Freedom: brings in the engine the person's own repository built on GitHub (.github/workflows/nish-freedom-build.yml),
// for a change whose new packages the device cannot build. Run from the engine folder of the person's copy:
//   node nish/engine/freedom-fetch.mjs --id images-2 --commit <their commit> [--out /root/.nish/freedom/builds]
// It takes only a build of one of their own commits, from their own repository, whose checksum matches and which
// says it was built from that commit. The result is applied like any build: ask apply, and the person approves.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import * as FS from "node:fs";
import * as Path from "node:path";

const args = Object.fromEntries(
  process.argv.slice(2).reduce((pairs, value, index, all) => {
    if (value.startsWith("--")) pairs.push([value.slice(2), all[index + 1]]);
    return pairs;
  }, []),
);
const fail = (message) => {
  console.error(JSON.stringify({ ok: false, message }));
  process.exit(1);
};
const id = args.id ?? fail("--id is required");
if (!/^[a-z0-9][a-z0-9._-]{0,63}$/.test(id)) fail("A build id is short, lower-case and plain.");
const source = Path.resolve(import.meta.dirname, "../..");
const out = Path.resolve(args.out ?? "/root/.nish/freedom/builds");
const final = Path.join(out, id);
if (FS.existsSync(final)) fail("That build id is taken; builds are never overwritten.");

const git = (...gitArgs) =>
  execFileSync("git", gitArgs, {
    cwd: source,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "ignore"],
  }).trim();
let commit;
let repository;
try {
  commit = git("rev-parse", "--verify", `${args.commit ?? fail("--commit is required")}^{commit}`);
  git("merge-base", "--is-ancestor", commit, "mine");
} catch {
  fail("That commit is not on your branch mine.");
}
try {
  const remote = git("remote", "get-url", "personal");
  repository = remote.match(/^https:\/\/github\.com\/([\w.-]+\/[\w.-]+?)(?:\.git)?\/?$/)?.[1];
} catch {}
if (!repository) fail("Your copy keeps itself in no GitHub repository: ask setRemote first.");

const base = `${process.env.NISH_FREEDOM_RELEASES ?? "https://github.com"}/${repository}/releases/download/freedom-${commit}`;
const work = Path.join(out, `${id}.fetch`);
FS.rmSync(work, { recursive: true, force: true });
FS.mkdirSync(Path.join(work, "engine"), { recursive: true });
const give_up = (message) => {
  FS.rmSync(work, { recursive: true, force: true });
  fail(message);
};

const download = async (name, file) => {
  const response = await fetch(`${base}/${name}`, { redirect: "follow" });
  if (!response.ok || !response.body)
    give_up(
      `${repository} has no build of ${commit.slice(0, 12)} yet (${response.status}). Its build may still be running.`,
    );
  const hash = createHash("sha256");
  const sink = FS.createWriteStream(file);
  let size = 0;
  for await (const chunk of response.body) {
    size += chunk.length;
    if (size > 2 * 1024 ** 3) give_up("That build is larger than an engine can be.");
    hash.update(chunk);
    if (!sink.write(chunk)) await new Promise((resolve) => sink.once("drain", resolve));
  }
  await new Promise((resolve, reject) => sink.end((error) => (error ? reject(error) : resolve())));
  return hash.digest("hex");
};

const archive = Path.join(work, "nish-engine.tar.gz");
const actual = await download("nish-engine.tar.gz", archive);
await download("nish-engine.tar.gz.sha256", `${archive}.sha256`);
const expected = FS.readFileSync(`${archive}.sha256`, "utf8").trim().split(/\s+/)[0];
if (expected !== actual) give_up("The build does not match its checksum: it is not used.");

try {
  execFileSync("tar", ["-xzf", archive, "-C", Path.join(work, "engine")], { stdio: "ignore" });
} catch {
  give_up("The build could not be unpacked.");
}
const recorded = Path.join(work, "engine", "build-commit");
if (!FS.existsSync(Path.join(work, "engine", "dist", "bin.mjs")))
  give_up("The build has no dist/bin.mjs.");
if (!FS.existsSync(recorded) || FS.readFileSync(recorded, "utf8").trim() !== commit)
  give_up("The build does not say it was made from that commit: it is not used.");

FS.mkdirSync(out, { recursive: true });
FS.renameSync(Path.join(work, "engine"), final);
FS.rmSync(work, { recursive: true, force: true });
console.log(JSON.stringify({ ok: true, built: final, id, commit }));
