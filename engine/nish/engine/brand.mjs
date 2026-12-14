// Puts NISH's name and mark on the web screen before it is built. Upstream's TRADEMARK.md asks every
// distributed fork to replace the T3 Code name, wordmark and icons. CI runs this on a throwaway
// checkout, so the sources in git stay close to upstream and syncing stays easy.
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";

const root = NodePath.resolve(import.meta.dirname, "../..");
const inRoot = (...parts) => NodePath.join(root, ...parts);

// Longest first, so "T3 Codes" style matches never leave half a name behind.
const names = [
  ["T3 Connect", "NISH Connect"],
  ["T3 Desktop", "NISH Desktop"],
  ["T3 Server", "NISH Server"],
  ["T3 Code", "NISH"],
  ["T3 Chat", "NISH Chat"],
];

function replaceIn(file, pairs) {
  const before = NodeFS.readFileSync(file, "utf8");
  let after = before;
  for (const [from, to] of pairs) after = after.replaceAll(from, to);
  if (after !== before) NodeFS.writeFileSync(file, after);
  return after !== before;
}

function* textFiles(dir) {
  for (const entry of NodeFS.readdirSync(dir, { withFileTypes: true })) {
    const path = NodePath.join(dir, entry.name);
    if (entry.isDirectory()) yield* textFiles(path);
    else if (/\.(tsx?|json|css|html|webmanifest)$/.test(entry.name)) yield path;
  }
}

let renamed = 0;
for (const dir of ["apps/web/src", "packages/client-runtime/src"]) {
  for (const file of textFiles(inRoot(dir))) if (replaceIn(file, names)) renamed += 1;
}
for (const file of ["apps/web/index.html", "apps/web/public/manifest.webmanifest"]) {
  if (replaceIn(inRoot(file), names)) renamed += 1;
}

// Nothing in NISH sends people to T3's own site or repository (their licence file stays in the APK).
const links = [
  ["https://t3.codes/download", "https://github.com/Meshal515/NISH/releases/latest"],
  ["https://t3.codes/mobile", "https://github.com/Meshal515/NISH/releases/latest"],
  ["https://t3.codes/privacy-policy", "https://github.com/Meshal515/NISH#readme"],
  [
    "https://github.com/pingdotgg/t3code/issues/new",
    "https://github.com/Meshal515/NISH/issues/new",
  ],
  ["pingdotgg/t3code/blob/main/", "Meshal515/NISH/blob/main/engine/"],
  ["pingdotgg/t3code", "Meshal515/NISH"],
];
for (const file of textFiles(inRoot("apps/web/src"))) replaceIn(file, links);

// Edits to upstream screens. Each one fails loudly if its anchor moved, rather than ship without it.
function patch(file, anchor, replacement) {
  const path = inRoot(file);
  const before = NodeFS.readFileSync(path, "utf8");
  if (!before.includes(anchor)) throw new Error(`brand: anchor not found in ${file}: ${anchor}`);
  NodeFS.writeFileSync(
    path,
    before.replace(anchor, () => replacement),
  );
}
const importMark = (file, from) =>
  patch(file, "import ", `import { T3Wordmark } from "${from}";\nimport `);
const web = "apps/web/src/components";

const welcome = `${web}/onboarding/WelcomePage.tsx`;
importMark(welcome, "../T3Wordmark");
patch(welcome, "import ", 'import { useNishText } from "../nish/text";\nimport ');
const welcomeTitle = '<h1 className="text-2xl font-semibold tracking-tight text-foreground">';
patch(
  welcome,
  welcomeTitle,
  `<span className="nish-signature"><T3Wordmark aria-hidden />NISH</span>\n      ${welcomeTitle}`,
);

// This build switches upstream's usage tracking off, so say that instead of their notice.
{
  const path = inRoot(welcome);
  const before = NodeFS.readFileSync(path, "utf8");
  const after = before.replace(
    /function TelemetryNotice\([\s\S]*?\n}\n/,
    () => `function TelemetryNotice(_: { readonly environmentId: EnvironmentId }) {
  const { t } = useNishText();
  return (
    <p className="mt-auto pt-12 text-2xs leading-relaxed text-muted-foreground/70">
      {t.notice}
    </p>
  );
}
`,
  );
  if (after === before) throw new Error("brand: TelemetryNotice not found");
  NodeFS.writeFileSync(path, after);
}

NodeFS.appendFileSync(
  inRoot("apps/web/src/index.css"),
  `\n${NodeFS.readFileSync(inRoot("nish/brand/nish.css"), "utf8")}`,
);
NodeFS.mkdirSync(inRoot("apps/web/public/fonts"), { recursive: true });
for (const [from, to] of [
  ["alexandria.ttf", "alexandria.ttf"],
  ["alexandria-OFL.txt", "OFL.txt"],
]) {
  NodeFS.copyFileSync(inRoot("nish/brand", from), inRoot("apps/web/public/fonts", to));
}

// Upstream writes "Code" beside its wordmark in two places. Fail loudly if either moved, rather
// than ship the old name.
for (const [file, from, to] of [
  ["apps/web/src/components/ui/standalone-page.tsx", ">Code</span>", ">NISH</span>"],
  ["apps/web/src/components/sidebar/SidebarChrome.tsx", '{"Code"}', '{"NISH"}'],
]) {
  if (!replaceIn(inRoot(file), [[from, to]]))
    throw new Error(`brand: ${from} not found in ${file}`);
}

const icons = {
  "apple-touch-180.png": "apple-180.png",
  "apple-touch-icon.png": "apple-180.png",
  "favicon-16x16.png": "favicon-16.png",
  "favicon-32x32.png": "favicon-32.png",
  "favicon.ico": "favicon.ico",
  "icon-192x192.png": "icon-192.png",
  "icon-512x512.png": "icon-512.png",
};
let replaced = 0;
for (const dir of ["apps/web/public", "assets/prod", "assets/dev", "assets/nightly"]) {
  for (const name of NodeFS.readdirSync(inRoot(dir))) {
    const suffix = Object.keys(icons).find((end) =>
      dir === "apps/web/public" ? name === end : name.endsWith(end) && name.includes("-web-"),
    );
    if (!suffix) continue;
    NodeFS.copyFileSync(inRoot("nish/brand", icons[suffix]), inRoot(dir, name));
    replaced += 1;
  }
}

console.log(`brand: renamed ${renamed} files, replaced ${replaced} icons`);

// No "star us on GitHub" notice and no "get the T3 phone app" step.
const starNotice = "function showStarPrompt(environmentId: EnvironmentId) {";
patch(`${web}/GitHubStarPrompt.tsx`, starNotice, `${starNotice}\n  if (environmentId) return;`);
patch(
  welcome,
  "{projectsOpen && showPhone ? <PhoneSection environmentId={environmentId} /> : null}",
  "{null}",
);
