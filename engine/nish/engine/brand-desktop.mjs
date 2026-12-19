// What the Windows app needs on top of brand.mjs: its own name, icon, data folders and no update feed of
// someone else's, so it sits beside an installed T3 Code without sharing anything with it. Runs after brand.mjs,
// on a throwaway checkout.
import * as NodeFS from "node:fs";
import { createRequire } from "node:module";
import * as NodePath from "node:path";

const root = NodePath.resolve(import.meta.dirname, "../..");
const inRoot = (...parts) => NodePath.join(root, ...parts);

function patch(file, pairs) {
  const path = inRoot(file);
  let text = NodeFS.readFileSync(path, "utf8");
  for (const [from, to] of pairs) {
    if (!text.includes(from)) throw new Error(`brand-desktop: anchor not found in ${file}: ${from}`);
    text = text.replaceAll(from, () => to);
  }
  NodeFS.writeFileSync(path, text);
}

function* sources(dir) {
  for (const entry of NodeFS.readdirSync(dir, { withFileTypes: true })) {
    const path = NodePath.join(dir, entry.name);
    if (entry.isDirectory()) yield* sources(path);
    else if (/\.tsx?$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name)) yield path;
  }
}

// Folders first: the name pass below would rewrite these anchors.
patch("apps/desktop/src/app/DesktopUserData.ts", [
  ['{ current: "t3code-dev", legacy: "T3 Code (Dev)" }', '{ current: "nish-dev", legacy: "nish-dev" }'],
  // No older NISH app exists, and T3 Code's own profile and keys are not ours to read.
  ['{ current: "t3code-v2", legacy: "T3 Code (Alpha)" }', '{ current: "nish-desktop", legacy: "nish-desktop" }'],
  ['input.appDataDirectory, "t3code", "Local State"', 'input.appDataDirectory, "nish-desktop", "Local State"'],
]);
patch("apps/desktop/src/app/DesktopLegacyLocalStorage.ts", [
  ['["T3 Code (Alpha)", "t3code"]', "[] as ReadonlyArray<string>"],
]);
patch("apps/desktop/src/app/DesktopStatePaths.ts", [
  ['input.joinPath(input.homeDirectory, ".t3")', 'input.joinPath(input.homeDirectory, ".nish")'],
]);
patch("apps/server/src/os-jank.ts", [
  ['join(yield* HostProcess.HomeDirectory, ".t3")', 'join(yield* HostProcess.HomeDirectory, ".nish")'],
]);
// The terminal command is `nish`: named t3 it would stand in for T3 Code's own on the same PC.
patch("apps/desktop/src/app/DesktopCliShim.ts", [['"t3.cmd" : "t3"', '"nish.cmd" : "nish"']]);
patch("apps/desktop/src/app/DesktopCliCommand.ts", [
  ['["t3.cmd", "t3.exe"] : ["t3"]', '["nish.cmd", "nish.exe"] : ["nish"]'],
  ['path.join(directory, "t3")', 'path.join(directory, "nish")'],
]);
patch("apps/server/src/cli/browser.ts", [['path.join(home, ".t3")', 'path.join(home, ".nish")']]);

patch("apps/desktop/src/app/DesktopEnvironment.ts", [
  ["displayName: `${APP_BASE_NAME} (${stageLabel})`", "displayName: APP_BASE_NAME"],
]);

// Usage tracking stays off, as on the phone.
{
  const boot = inRoot("apps/desktop/src/boot.ts");
  NodeFS.writeFileSync(
    boot,
    `process.env.T3CODE_TELEMETRY_ENABLED = "false";\n${NodeFS.readFileSync(boot, "utf8")}`,
  );
}

patch("scripts/build-desktop-artifact.ts", [
  ['const DESKTOP_APP_ID = "com.t3tools.t3code";', 'const DESKTOP_APP_ID = "app.nish.desktop";'],
  ['artifactName: "T3-Code-${version}-${arch}.${ext}"', 'artifactName: "NISH-${version}-${arch}.${ext}"'],
  // The installer names its folder after this: "t3code" would install over T3 Code itself.
  ['    name: "t3code",', '    name: "nish-desktop",'],
  ['"T3 Code (Nightly)"', '"NISH"'],
  ['(desktopPackageJson.productName ?? "T3 Code")', '"NISH"'],
]);
patch("apps/desktop/package.json", [['"productName": "T3 Code (Beta)"', '"productName": "NISH"']]);

// The app finds a sentence by a hash of its English, and the pass below renames T3 Code in that English. Give the
// Arabic of every such sentence its new key too, as brand.mjs does for the web.
{
  const { hashSource } = createRequire(
    createRequire(inRoot("apps/desktop/package.json")).resolve("gt-i18n"),
  )("generaltranslation/id");
  const catalog = (locale) => inRoot(`apps/desktop/src/i18n/translations/${locale}.json`);
  const english = JSON.parse(NodeFS.readFileSync(catalog("en"), "utf8"));
  const arabic = JSON.parse(NodeFS.readFileSync(catalog("ar"), "utf8"));
  let rekeyed = 0;
  for (const [key, value] of Object.entries(english)) {
    const text = JSON.stringify(value);
    if (!(key in arabic) || !text.includes("T3 Code")) continue;
    const dataFormat = ["MESSAGE_TREE", "JSX"].find((format) => hashSource({ source: value, dataFormat: format }) === key);
    if (dataFormat === undefined) continue;
    const swapped = JSON.parse(text.replaceAll("T3 Code", "NISH"));
    arabic[hashSource({ source: swapped, dataFormat })] = arabic[key];
    rekeyed += 1;
  }
  NodeFS.writeFileSync(catalog("ar"), JSON.stringify(arabic));
  console.log(`brand-desktop: ${rekeyed} Arabic sentences follow the name NISH`);
}

let renamed = 0;
for (const file of sources(inRoot("apps/desktop/src"))) {
  const before = NodeFS.readFileSync(file, "utf8");
  const after = before
    .replaceAll("T3 Connect", "NISH Connect")
    .replaceAll("T3 Code", "NISH")
    .replaceAll("pingdotgg/t3code", "Meshal515/NISH");
  if (after === before) continue;
  NodeFS.writeFileSync(file, after);
  renamed += 1;
}

for (const name of ["assets/prod/t3-black-windows.ico", "assets/nightly/nightly-windows.ico", "assets/dev/blueprint-windows.ico"])
  NodeFS.copyFileSync(inRoot("nish/brand/nish-windows.ico"), inRoot(name));
for (const name of NodeFS.readdirSync(inRoot("apps/desktop/resources"))) {
  if (/^icon\.(png|ico)$/.test(name))
    NodeFS.copyFileSync(
      inRoot("nish/brand", name.endsWith("ico") ? "nish-windows.ico" : "icon-512.png"),
      inRoot("apps/desktop/resources", name),
    );
}

console.log(`brand-desktop: renamed ${renamed} files`);
