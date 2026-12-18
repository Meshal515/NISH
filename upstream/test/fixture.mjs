// Builds small real git repositories for the robot's tests: an "upstream" and a NISH that took it in under
// engine/, with the files the constitution watches. Everything runs offline and in a temporary folder.
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, symlinkSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { gitRaw } from "../lib/util.mjs";

const ENV = { GIT_AUTHOR_NAME: "t", GIT_AUTHOR_EMAIL: "t@t", GIT_COMMITTER_NAME: "t", GIT_COMMITTER_EMAIL: "t@t", GIT_AUTHOR_DATE: "2026-01-01T00:00:00Z", GIT_COMMITTER_DATE: "2026-01-01T00:00:00Z" };
export const g = (cwd, ...args) => gitRaw(cwd, args, { env: ENV }).toString().trim();
export const gOk = (cwd, ...args) => gitRaw(cwd, args, { env: ENV, allowFail: true }).status === 0;

const ROBOT = new URL("..", import.meta.url).pathname;
export const constitution = () => JSON.parse(readFileSync(join(ROBOT, "constitution.json")));
export const sources = () => ({
  t3: {
    name: "T3", url: "https://example.com/t3", branch: "main", prefix: "engine/", include: ["**"],
    exclude: [".repos/**", "apps/mobile/**", "!apps/*/package.json"],
    uiFeature: { catalog: "apps/web/src/i18n/translations/en.json", newFiles: ["apps/web/src/components/**/*.tsx"], uiPaths: ["apps/web/src/**"] },
  },
});

export function write(root, files) {
  for (const [p, content] of Object.entries(files)) {
    const full = join(root, p);
    if (content === null) { rmSync(full, { force: true }); continue; }
    mkdirSync(dirname(full), { recursive: true });
    if (typeof content === "object" && content.symlink) symlinkSync(content.symlink, full);
    else writeFileSync(full, content);
  }
}

export function commit(root, files, msg = "c") {
  write(root, files);
  g(root, "add", "-A");
  g(root, "commit", "-q", "--allow-empty", "-m", msg);
  return g(root, "rev-parse", "HEAD");
}

export const UPSTREAM_BASE = {
  "apps/server/src/telemetry/AnalyticsService.ts": 'const enabled = Config.Boolean("T3CODE_TELEMETRY_ENABLED");\n',
  "apps/server/src/provider/agentContextBudget.json": '{ "claudeSystemAppendBytes": 100, "mcpToolListJsonBytes": 200 }\n',
  "apps/server/src/persistence/Migrations.ts": '  [1, "Init", Migration0001],\n  [2, "Users", Migration0002],\n',
  "apps/server/src/persistence/Migrations/001_Init.ts": "export default 1;\n",
  "apps/server/src/persistence/Migrations/002_Users.ts": "export default 2;\n",
  "apps/web/src/lib/util.ts": "export const a = 1;\nexport const b = 2;\nexport const c = 3;\n",
  "apps/web/src/lib/other.ts": "export const o = 1;\n",
  "apps/web/src/components/ChatView.tsx": "export const Chat = () => null;\nconst one = 1;\nconst two = 2;\nconst three = 3;\n",
  "apps/server/src/thing.test.ts": 'it("works", () => {});\nit("also", () => {});\n',
  "apps/server/src/thing.ts": "// Copyright T3 Tools\nexport const thing = 1;\n",
  "LICENSE": "MIT License\nCopyright (c) T3 Tools\n",
  ".repos/big/file.txt": "vendored\n",
  "apps/web/src/i18n/translations/en.json": '{ "k1": "Hello" }\n',
  "apps/web/src/components/Toolbar.tsx": "export const Toolbar = () => null;\n",
  "apps/mobile/package.json": '{ "name": "mobile", "version": "1.0.0" }\n',
  "apps/mobile/src/App.tsx": "export const App = 1;\n",
};

/** Upstream at its base, and NISH built from it with NISH's own changes. */
export function makeWorld() {
  const root = mkdtempSync(join(tmpdir(), "nish-robot-test-"));
  const up = join(root, "up");
  const nish = join(root, "nish");
  mkdirSync(up); mkdirSync(nish);
  g(up, "init", "-q", "-b", "main");
  const upBase = commit(up, UPSTREAM_BASE, "base");
  g(nish, "init", "-q", "-b", "main");
  const engineFiles = Object.fromEntries(Object.entries(UPSTREAM_BASE).map(([p, c]) => ["engine/" + p, c]));
  const robotFiles = Object.fromEntries(["constitution.json", "sources.json"].map((f) => ["upstream/" + f, readFileSync(join(ROBOT, f))]));
  const nishBase = commit(nish, {
    ...engineFiles,
    ...robotFiles,
    // NISH's own changes to an upstream file, and its own files
    "engine/apps/web/src/components/ChatView.tsx": "export const Chat = () => 'NISH';\nconst one = 1;\nconst two = 2;\nconst three = 3;\n",
    "engine/nish/engine/brand-desktop.mjs": 'process.env.T3CODE_TELEMETRY_ENABLED = "false";\n',
    "engine/apps/web/src/components/nish/Mark.tsx": "export const Mark = 1;\n",
    "engine/apps/server/src/nishExtra.ts": "export const nishOwn = 1;\n",
    "app/src/main/assets/nish/engine.sh": "export T3CODE_TELEMETRY_ENABLED=false\n",
    "app/src/main/AndroidManifest.xml": '<manifest>\n<uses-permission android:name="android.permission.INTERNET"/>\n</manifest>\n',
    ".github/workflows/ci.yml": "name: ci\n",
    "upstream/state/t3.json": JSON.stringify({ base: upBase, fileBases: {} }, null, 2) + "\n",
  }, "nish");
  return { root, up, nish, upBase, nishBase, cleanup: () => rmSync(root, { recursive: true, force: true }) };
}

/** A tampered candidate: the given candidate's tree plus extra edits, as one commit on NISH's base. */
export function tamper(w, candidate, files, { parent = w.nishBase } = {}) {
  g(w.nish, "checkout", "-q", "--detach", candidate);
  write(w.nish, files);
  g(w.nish, "add", "-A");
  const tree = g(w.nish, "write-tree");
  const c = gitRaw(w.nish, ["commit-tree", tree, "-p", parent, "-m", "tampered"], { env: ENV }).toString().trim();
  g(w.nish, "checkout", "-q", "-f", "main");
  return c;
}

export const ALL_EVIDENCE = ["brand", "i18n", "screens-rtl", "budget-test", "typecheck", "server-tests", "web-tests", "quality-evals", "replay-tokens", "perf-bundle", "perf-device", "upgrade-check"];
export const fullEvidence = (candidate, override = {}) => ({ candidate, results: { ...Object.fromEntries(ALL_EVIDENCE.map((e) => [e, "success"])), ...override } });
