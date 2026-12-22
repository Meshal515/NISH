// Freedom on the phone's own system, from "enable" to NISH running the person's build: run by freedom-trial.sh inside
// Alpine (the phone's Linux), against the official repository at a pushed commit. Every step must hold or it throws.
//   node freedom-trial.mjs <checkout> <commit>
import { execFileSync } from "node:child_process";
import * as FS from "node:fs";
import assert from "node:assert/strict";

const [checkout, commit] = process.argv.slice(2);
const work = FS.mkdtempSync("/tmp/freedom-trial-");
const official = `${work}/official`;
FS.mkdirSync(`${official}/dist`, { recursive: true });
FS.writeFileSync(`${official}/dist/bin.mjs`, 'console.log("official")');
FS.writeFileSync(`${official}/build-commit`, `${commit}\n`);
const paths = {
  dir: `${work}/freedom`,
  source: `${work}/freedom/source`,
  builds: `${work}/freedom/builds`,
  backups: `${work}/freedom/backups`,
  official: process.env.NISH_OFFICIAL_REPO ?? "https://github.com/Meshal515/NISH.git",
  runningEngine: `${official}/dist/bin.mjs`,
};
process.env.NISH_FREEDOM_DIR = paths.dir;
process.env.NISH_OFFICIAL_ENGINE = paths.runningEngine;

const { Freedom } = await import(`${checkout}/engine/apps/server/src/nishFreedom/Freedom.ts`);
let restarts = 0;
const f = new Freedom(paths, () => restarts++);
const step = async (label, fn) => {
  const start = Date.now();
  const result = await fn();
  console.log(`${label} (${Math.round((Date.now() - start) / 1000)}s)`);
  return result;
};
const engine = `${paths.source}/engine`;
const run = (cmd, args, cwd = engine) =>
  execFileSync(cmd, args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "inherit"] }).trim();

const enable = f.ask({ action: "enable", summary: "Make my own copy of NISH", args: {} });
await step("1. enable approved: the copy is made", () => f.approve(enable.id));
let status = await f.status();
assert.equal(status.source.branch, "mine");
assert.equal(run("git", ["rev-parse", "HEAD"]), commit);

await step("2. the copy's packages installed", () =>
  run("node", ["nish/engine/freedom-build.mjs", "--install-only"]),
);

// The installed official engine's package list, as stage.mjs lays it out, from the same commit.
const { selectCliRuntimeExternalDependencies } = await import(
  `${engine}/scripts/lib/cli-external-packages.ts`
);
const server = JSON.parse(FS.readFileSync(`${engine}/apps/server/package.json`, "utf8"));
const version = (name) =>
  JSON.parse(FS.readFileSync(`${engine}/apps/server/node_modules/${name}/package.json`, "utf8"))
    .version;
const dependencies = Object.fromEntries(
  Object.keys(selectCliRuntimeExternalDependencies(server.dependencies)).map((n) => [n, version(n)]),
);
FS.writeFileSync(`${official}/package.json`, JSON.stringify({ dependencies }));
FS.symlinkSync(`${engine}/apps/server/node_modules`, `${official}/node_modules`);

// A model's change: the engine's version says it is the person's own. Committed with plain git, as a model would.
server.version += "-mine";
FS.writeFileSync(`${engine}/apps/server/package.json`, `${JSON.stringify(server, null, 2)}\n`);
run("git", ["-c", "user.name=model", "-c", "user.email=model@nish.invalid", "commit", "-qam", "Mine"]);
assert.equal((await f.status()).source.ownCommits, 1);

const built = await step("3. built on the device", () =>
  JSON.parse(
    run("node", [
      "nish/engine/freedom-build.mjs",
      ...["--id", "mine-1", "--official", official, "--out", paths.builds],
    ]),
  ),
);
assert.equal(built.ok, true);
const maps = FS.readdirSync(`${built.built}/dist`, { recursive: true }).filter((f) => String(f).endsWith(".map"));
assert.deepEqual(maps, [], "a build ships without source maps, as the official engine does");

const apply = f.ask({ action: "apply", summary: "Run my build", args: { built: built.built, id: "mine-1" } });
await step("4. apply approved", () => f.approve(apply.id));
assert.equal(restarts, 1);
// Only the work tree stays, so that the next build starts from it instead of from nothing.
assert.deepEqual(FS.readdirSync(paths.builds).filter((name) => name !== ".tree"), []);

const picked = run("sh", [`${checkout}/app/src/main/assets/nish/freedom.sh`, "pick"], work);
assert.equal(picked, `${paths.dir}/engines/mine-1/dist/bin.mjs`);
const started = run("node", [picked, "--version"], work);
assert.match(started, /-mine$/);
console.log(`5. the launcher starts the person's engine: ${started}`);

// A change whose runtime packages differ from the installed engine's is compiled here, as the official build does.
const list = JSON.parse(FS.readFileSync(`${official}/package.json`, "utf8"));
list.dependencies["nish-trial-package"] = "1.0.0";
FS.writeFileSync(`${official}/package.json`, JSON.stringify(list));
const compiled = await step("6. new runtime packages compiled on the device", () =>
  JSON.parse(
    run("node", [
      "nish/engine/freedom-build.mjs",
      ...["--id", "mine-2", "--official", official, "--out", paths.builds],
    ]),
  ),
);
assert.equal(compiled.packages, "compiled");
assert.equal(FS.lstatSync(`${compiled.built}/node_modules`).isSymbolicLink(), false);
assert.ok(FS.existsSync(`${compiled.built}/node_modules/node-pty/build/Release/pty.node`));
assert.match(run("node", [`${compiled.built}/dist/bin.mjs`, "--version"], work), /-mine$/);
console.log("   its own packages, node-pty compiled here, and it starts");

status = await f.status();
assert.equal(status.engine.active, picked);
assert.equal(status.pending.length, 0);
console.log("Freedom works on this system, end to end.");
