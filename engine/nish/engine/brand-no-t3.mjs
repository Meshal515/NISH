// No path in NISH may install, update to, or pose as T3 Code. Run by brand.mjs on a throwaway checkout, then
// audited: the build fails if any such path is left, so a moved anchor can never ship T3 silently.
//
// What happened before this file (18 Dec 2026):
// - The Windows app told Windows it was "com.t3tools.t3code" while its installer said "app.nish.desktop", so a
//   machine that also had T3 Code grouped NISH's window under T3's taskbar entry, icon and name.
// - "Set up another computer" showed T3's install scripts, which install T3 Code itself.
// - Remote (SSH) setup, self-update and `t3 update` fetched T3's releases, which would replace NISH's engine.
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";

const root = NodePath.resolve(import.meta.dirname, "../..");
const inRoot = (...parts) => NodePath.join(root, ...parts);
const NISH_RELEASES = "https://github.com/Meshal515/NISH/releases";

function patch(file, pairs) {
  const path = inRoot(file);
  let text = NodeFS.readFileSync(path, "utf8");
  for (const [from, to] of pairs) {
    if (!text.includes(from)) throw new Error(`brand-no-t3: anchor not found in ${file}: ${from}`);
    text = text.replaceAll(from, () => to);
  }
  NodeFS.writeFileSync(path, text);
}

// Must equal DESKTOP_APP_ID in scripts/build-desktop-artifact.ts (set by brand-desktop.mjs): Windows keys the
// taskbar, pins, notifications and icon on this id.
export const NISH_APP_USER_MODEL_ID = "app.nish.desktop";
patch("apps/desktop/src/app/DesktopEnvironment.ts", [
  ['isDevelopment ? "com.t3tools.t3code.dev" : "com.t3tools.t3code"', `isDevelopment ? "${NISH_APP_USER_MODEL_ID}.dev" : "${NISH_APP_USER_MODEL_ID}"`],
]);

// NISH publishes no `t3` server archives, so remote setup and updates now fail with a clear error instead of
// installing T3's engine. That is the intended outcome until NISH ships its own.
patch("packages/shared/src/cliRelease.ts", [
  ['const CLI_RELEASE_REPOSITORY = "pingdotgg/t3code";', 'const CLI_RELEASE_REPOSITORY = "Meshal515/NISH";'],
]);
patch("apps/server/src/cli/install.ts", [
  ['"irm https://t3.codes/install.ps1 | iex"', `"NISH from ${NISH_RELEASES}/latest"`],
  ['"curl -fsSL https://t3.codes/install.sh | sh"', `"NISH from ${NISH_RELEASES}/latest"`],
]);
patch("apps/server/src/cloud/servicePreflight.ts", [
  ["\\`curl -fsSL https://t3.codes/install.sh | T3CODE_VERSION=${version} sh\\`", `NISH \${version} from ${NISH_RELEASES}`],
]);
patch("packages/ssh/src/tunnel.ts", [["on it with https://t3.codes/install.sh (", `on it with ${NISH_RELEASES} (`]]);

// Another computer gets NISH, which carries its own engine, and links from NISH's Devices page.
NodeFS.writeFileSync(
  inRoot("apps/web/src/components/InstallT3Commands.tsx"),
  `import { T } from "gt-react";
import { cn } from "~/lib/utils";

export function InstallT3Commands({
  className,
}: {
  readonly command: string;
  readonly className?: string;
}) {
  return (
    <div className={cn("space-y-2", className)}>
      <p className="text-xs text-muted-foreground">
        <T>Install NISH on that computer, open it, and link this device from its Devices page.</T>
      </p>
      <a
        className="text-xs font-medium underline"
        href="${NISH_RELEASES}/latest"
        target="_blank"
        rel="noreferrer"
      >
        <T>Download NISH</T>
      </a>
    </div>
  );
}
`,
);

// The audit. Runtime sources only: tests and recorded fixtures may name T3 as data.
const FORBIDDEN = [
  [/t3\.codes\/install/, "T3's install script"],
  [/t3\.codes\/(download|mobile)/, "T3's download page"],
  [/appUserModelId[^;]{0,160}"com\.t3tools\.t3code/, "T3's Windows app id"], // macOS policy domains may keep T3's id
  [/CLI_RELEASE_REPOSITORY = "pingdotgg\/t3code"/, "T3's release feed"],
];
const SKIP = /(\.test\.|\.testkit\.|\/fixtures\/|\/testkit\/|\/test\/|\/__tests__\/)/;
function* runtimeSources(dir) {
  if (!NodeFS.existsSync(dir)) return;
  for (const entry of NodeFS.readdirSync(dir, { withFileTypes: true })) {
    const path = NodePath.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name !== "node_modules") yield* runtimeSources(path);
    } else if (/\.(tsx?|mts|mjs)$/.test(entry.name) && !SKIP.test(path.replaceAll("\\", "/"))) yield path;
  }
}
// Desktop ids are checked where they live; brand-desktop.mjs renames the rest of the desktop app afterwards.
const roots = [
  ...NodeFS.readdirSync(inRoot("apps")).filter((a) => a !== "marketing" && !a.startsWith("mobile")).map((a) => inRoot("apps", a, "src")),
  ...NodeFS.readdirSync(inRoot("packages")).map((p) => inRoot("packages", p, "src")),
];
const found = [];
for (const dir of roots)
  for (const file of runtimeSources(dir)) {
    const text = NodeFS.readFileSync(file, "utf8");
    for (const [re, what] of FORBIDDEN) if (re.test(text)) found.push(`${NodePath.relative(root, file)}: ${what}`);
  }
if (found.length) throw new Error(`brand-no-t3: T3 paths left in NISH:\n${found.join("\n")}`);
console.log("brand-no-t3: no path installs, updates to, or poses as T3 Code");
