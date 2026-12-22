// Freedom: builds the person's own engine from their copy, on the device (docs/nish/FREEDOM.md).
//   node nish/engine/freedom-build.mjs --id images-1 [--official /root/nish-engine] [--out /root/.nish/freedom/builds]
//   node nish/engine/freedom-build.mjs --install-only   (the copy's packages alone, to test before a first build)
// Run from the engine folder of the person's copy (~/.nish/freedom/source/engine). The build is
// made on a checkout of its own (NISH's branding rewrites files) and staged like the official engine. It reuses the
// installed engine's packages when the runtime dependencies are the same; when the change adds or changes them, it
// installs and compiles them here as the official build does (alpine-build.sh).
import { execFileSync, spawnSync } from "node:child_process";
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
const source = Path.resolve(import.meta.dirname, "../..");
const isArm64Phone = process.arch === "arm64" && FS.existsSync("/etc/alpine-release");
const phoneEnv = (extra = {}) => {
  const env = { ...process.env, ...extra };
  if (isArm64Phone) {
    const existing = env.NODE_OPTIONS ?? "";
    if (!existing.includes("--max-old-space-size")) {
      env.NODE_OPTIONS = `${existing} --max-old-space-size=1536`.trim();
    }
    env.UV_THREADPOOL_SIZE ??= "2";
    env.RAYON_NUM_THREADS ??= "2";
    env.GOMAXPROCS ??= "2";
  }
  return env;
};
const lockHashFile = Path.join(source, "node_modules", ".nish-freedom-lock.sha256");
const currentLockHash = () => {
  const lockPath = Path.join(source, "pnpm-lock.yaml");
  if (!FS.existsSync(lockPath)) return null;
  return createHash("sha256").update(FS.readFileSync(lockPath)).digest("hex");
};
// The copy's packages, at its lockfile: the first build installs them, later ones catch up after an update. Offline,
// packages already installed are used as they are.
const install = (force = false) => {
  const vp = Path.join(source, "node_modules", ".bin", "vp");
  const lockHash = currentLockHash();
  if (
    !force &&
    lockHash &&
    FS.existsSync(vp) &&
    FS.existsSync(lockHashFile) &&
    FS.readFileSync(lockHashFile, "utf8").trim() === lockHash
  ) {
    return;
  }
  const manager = JSON.parse(
    FS.readFileSync(Path.join(source, "package.json"), "utf8"),
  ).packageManager;
  try {
    execFileSync(
      "npx",
      [
        "-y",
        (manager ?? "pnpm").split("+")[0],
        "install",
        "--frozen-lockfile",
        "--filter=t3...",
        "--filter=@t3tools/web...",
        "--filter=@t3tools/scripts...",
      ],
      { cwd: source, stdio: ["ignore", 2, 2], env: phoneEnv() },
    );
    if (lockHash && FS.existsSync(Path.dirname(lockHashFile))) {
      FS.writeFileSync(lockHashFile, `${lockHash}\n`);
    }
    // The install turns on vite-plus's commit hook, which fails outside its own workspace: commits in the copy
    // (the person's, a model's, Freedom's restore points) must keep working.
    const hooks = spawnSync("git", ["config", "--get", "core.hooksPath"], {
      cwd: source,
      encoding: "utf8",
    });
    if (hooks.stdout.includes(".vite-hooks"))
      execFileSync("git", ["config", "--unset", "core.hooksPath"], { cwd: source });
  } catch (error) {
    if (!FS.existsSync(vp))
      fail(
        `Installing the copy's packages failed: ${error instanceof Error ? error.message : String(error)}`,
      );
    console.error("Installing failed; building with the packages already installed.");
  }
};

if ("install-only" in args) {
  install(true);
  console.log(JSON.stringify({ ok: true, installed: source }));
  process.exit(0);
}
const id = args.id ?? fail("--id is required");
if (!/^[a-z0-9][a-z0-9._-]{0,63}$/.test(id)) fail("A build id is short, lower-case and plain.");
const official = Path.resolve(args.official ?? "/root/nish-engine");
const out = Path.resolve(args.out ?? "/root/.nish/freedom/builds");
const final = Path.join(out, id);
if (FS.existsSync(final)) fail("That build id is taken; builds are never overwritten.");
if (!FS.existsSync(Path.join(official, "package.json")))
  fail(`No installed engine at ${official}.`);

// Only a saved point is built, so every engine can be traced back to, and restored from, the copy's history.
const git = (...gitArgs) => execFileSync("git", gitArgs, { cwd: source, encoding: "utf8" }).trim();
let commit;
try {
  if (git("status", "--porcelain", "--", ".") !== "")
    fail("Save a checkpoint first: the copy has unsaved changes.");
  commit = git("rev-parse", "HEAD");
} catch (error) {
  fail(`The copy is not a git checkout: ${error instanceof Error ? error.message : String(error)}`);
}

install();

const stage = Path.join(out, `${id}.stage`);
FS.rmSync(stage, { recursive: true, force: true });
FS.mkdirSync(out, { recursive: true });

// One checkout is kept between builds and moved to the new commit, so only what changed is written: copying the whole
// tree takes minutes on a phone. Whatever the last build's branding rewrote goes back to the commit first.
const tree = Path.join(out, ".tree");
// The engine's folder inside the repository ("engine/").
const prefix = git("rev-parse", "--show-prefix");
const inTree = (...gitArgs) =>
  execFileSync("git", ["-C", tree, ...gitArgs], { stdio: ["ignore", 2, 2] });
const freshTree = () => {
  FS.rmSync(tree, { recursive: true, force: true });
  git("worktree", "prune");
  git("worktree", "add", "--force", "--detach", "--no-checkout", tree, commit);
  if (prefix) inTree("sparse-checkout", "set", "--cone", prefix);
  inTree("checkout", "--force", "--detach", commit);
};
const work = Path.join(tree, prefix);
if (FS.existsSync(Path.join(tree, ".git"))) {
  try {
    inTree("checkout", "--force", "--detach", commit);
    inTree("clean", "-fdq", "-e", "node_modules");
  } catch {
    freshTree();
  }
} else freshTree();

// The installed packages are linked in: the build reads them, never changes them. Every workspace package (apps,
// packages, scripts, infra, evals) has its own, so the whole tree is walked.
const skip = new Set(["node_modules", ".git", "dist", ".turbo", ".vite"]);
const linkModules = (dir, depth) => {
  const modules = Path.join(dir, "node_modules");
  const link = Path.join(work, Path.relative(source, dir), "node_modules");
  if (FS.existsSync(modules) && FS.existsSync(Path.dirname(link)) && !FS.existsSync(link)) {
    FS.rmSync(link, { force: true });
    FS.symlinkSync(modules, link, "dir");
  }
  if (depth === 0) return;
  for (const entry of FS.readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory() && !skip.has(entry.name) && !entry.name.startsWith("."))
      linkModules(Path.join(dir, entry.name), depth - 1);
  }
};
linkModules(source, 4);

const run = (command, commandArgs) =>
  execFileSync(command, commandArgs, {
    cwd: work,
    stdio: ["ignore", 2, 2],
    env: phoneEnv({ NISH_BUILD_COMMIT: commit }),
  });
try {
  run(process.execPath, ["nish/engine/brand.mjs"]);
  run(Path.join(work, "node_modules", ".bin", "vp"), ["run", "--filter", "t3", "build"]);
  run(process.execPath, ["nish/engine/stage.mjs", stage]);
} catch (error) {
  FS.rmSync(stage, { recursive: true, force: true });
  fail(`The build failed: ${error instanceof Error ? error.message : String(error)}`);
}

const dependencies = (dir) =>
  JSON.stringify(
    JSON.parse(FS.readFileSync(Path.join(dir, "package.json"), "utf8")).dependencies ?? {},
  );
// As the official engine ships (alpine-build.sh): source maps only help debugging, and are half the build.
for (const file of FS.readdirSync(Path.join(stage, "dist"), { recursive: true }))
  if (String(file).endsWith(".map")) FS.rmSync(Path.join(stage, "dist", String(file)));
let packages = "shared";
if (dependencies(stage) === dependencies(official)) {
  FS.symlinkSync(Path.join(official, "node_modules"), Path.join(stage, "node_modules"), "dir");
} else {
  // New or changed packages loaded from disk, native ones among them: installed and compiled here, exactly as the
  // official engine's are, which needs the phone's own Linux (Alpine) and a few minutes.
  if (!FS.existsSync("/etc/alpine-release")) {
    FS.rmSync(stage, { recursive: true, force: true });
    fail(
      "This change adds runtime packages, compiled on the phone's own Linux (Alpine). On this system, ask sync and let GitHub build it (NISH Freedom build), then node nish/engine/freedom-fetch.mjs --id <id> --commit <commit>.",
    );
  }
  try {
    run("sh", ["nish/engine/alpine-build.sh", stage, ""]);
  } catch (error) {
    FS.rmSync(stage, { recursive: true, force: true });
    fail(
      `Installing or compiling the new packages failed: ${error instanceof Error ? error.message : String(error)}`,
    );
  }
  packages = "compiled";
}
FS.renameSync(stage, final);
console.log(JSON.stringify({ ok: true, built: final, id, commit, packages }));
