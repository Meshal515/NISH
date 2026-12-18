// Lays out the built engine plus the packages it loads from disk, so Alpine can install them natively.
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";

import { selectCliRuntimeExternalDependencies } from "../../scripts/lib/cli-external-packages.ts";

const root = NodePath.resolve(import.meta.dirname, "../..");
const server = NodePath.join(root, "apps/server");
const stage = NodePath.resolve(process.argv[2]);
const read = (file) => JSON.parse(NodeFS.readFileSync(file, "utf8"));
const manifest = read(NodePath.join(server, "package.json"));

// Exact versions the workspace resolved, not the manifest's ranges or catalog entries.
const dependencies = Object.fromEntries(
  Object.keys(selectCliRuntimeExternalDependencies(manifest.dependencies)).map((name) => [
    name,
    read(NodePath.join(server, "node_modules", name, "package.json")).version,
  ]),
);

NodeFS.mkdirSync(stage, { recursive: true });
NodeFS.cpSync(NodePath.join(server, "dist"), NodePath.join(stage, "dist"), { recursive: true });
NodeFS.cpSync(NodePath.join(root, "patches"), NodePath.join(stage, "patches"), { recursive: true });
// The commit this engine was built from, so Freedom can make the person's copy at exactly this version.
{
  const { execFileSync } = await import("node:child_process");
  let commit = process.env.NISH_BUILD_COMMIT ?? process.env.GITHUB_SHA ?? "";
  try {
    commit ||= execFileSync("git", ["rev-parse", "HEAD"], { cwd: root, encoding: "utf8" }).trim();
  } catch {}
  if (/^[0-9a-f]{40}$/.test(commit))
    NodeFS.writeFileSync(NodePath.join(stage, "build-commit"), `${commit}\n`);
}
NodeFS.writeFileSync(
  NodePath.join(stage, "package.json"),
  JSON.stringify(
    {
      name: "nish-engine",
      version: manifest.version,
      private: true,
      type: "module",
      dependencies,
      optionalDependencies: {
        "@ff-labs/fff-bin-linux-arm64-musl": dependencies["@ff-labs/fff-node"],
      },
    },
    null,
    2,
  ),
);
console.log(dependencies);

// Design branches also check types and NISH's own tests here: a phone has no room for it. Reported, not required, so
// the pictures still come.
if (process.env.GITHUB_REF_NAME?.startsWith("design/")) {
  const { spawnSync } = await import("node:child_process");
  const run = (name, args) => {
    const { status } = spawnSync("vp", args, { cwd: "apps/web", stdio: "inherit" });
    console.log(`NISH CHECK ${name}: ${status === 0 ? "passed" : `failed (${status})`}`);
  };
  run("types", ["exec", "tsc", "--noEmit", "-p", "tsconfig.json"]);
  run("tests", [
    "test",
    "run",
    "src/components/nish",
    "src/components/chat/MessagesTimeline.logic.test.ts",
  ]);
}
