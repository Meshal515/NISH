// Puts NISH's name and mark on the web screen before it is built. Upstream's TRADEMARK.md asks every
// distributed fork to replace the T3 Code name, wordmark and icons. CI runs this on a throwaway
// checkout, so the sources in git stay close to upstream and syncing stays easy.
import * as NodeFS from "node:fs";
import { createRequire } from "node:module";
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

// The catalog as upstream wrote it, before the names change under its keys (see the end of the Arabic).
const sourceEnglish = JSON.parse(
  NodeFS.readFileSync(inRoot("apps/web/src/i18n/translations/en.json"), "utf8"),
);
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

// The mark itself: one component draws it everywhere in the app. Three strokes, so the hero
// screens can bring them together (see nish.css).
const strokes = [
  "M362 401L486 327L765 508V602L486 411L435 443V812L549 885L484 928L362 852Z",
  "M704 371L771 327L892 401V851L739 945L490 784V700L739 862L817 812V443Z",
  "M490 571L537 540L765 695V744L730 766L490 609Z",
]
  .map((d, i) => `      <path className="nish-s${i + 1}" d="${d}" fill="currentColor" />`)
  .join("\n");
NodeFS.writeFileSync(
  inRoot("apps/web/src/components/T3Wordmark.tsx"),
  `import type { SVGProps } from "react";

export function T3Wordmark(props: SVGProps<SVGSVGElement>) {
  return (
    <svg {...props} viewBox="362 327 530 618" xmlns="http://www.w3.org/2000/svg">
${strokes}
    </svg>
  );
}
`,
);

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
// The engine's own outward addresses. In-app triage reads NISH's source, which holds the engine and its NISH
// changes, not T3's; commits the engine makes for the user carry no T3 address.
patch(
  "apps/server/src/triage/TriageService.ts",
  'const T3CODE_REPOSITORY_URL = "https://github.com/pingdotgg/t3code";',
  'const T3CODE_REPOSITORY_URL = "https://github.com/Meshal515/NISH";',
);
patch(
  "packages/source-control-github/src/server/githubStackRebase.ts",
  'GIT_CONFIG_VALUE_2: "noreply@t3.codes",',
  'GIT_CONFIG_VALUE_2: "noreply@nish.invalid",',
);
const web = "apps/web/src/components";

const welcome = `${web}/onboarding/WelcomePage.tsx`;
importMark(welcome, "../T3Wordmark");
const welcomeTitle = '<h1 className="text-2xl font-semibold tracking-tight text-foreground">';
patch(
  welcome,
  welcomeTitle,
  `<span className="nish-signature"><T3Wordmark aria-hidden />NISH</span>\n      ${welcomeTitle}`,
);

const noProjects = `${web}/NoProjectsHero.tsx`;
importMark(noProjects, "./T3Wordmark");
patch(
  noProjects,
  "<EmptyTitle>",
  '<T3Wordmark aria-hidden className="nish-hero" />\n              <EmptyTitle>',
);

const draftHero = `${web}/chat/DraftHeroHeadline.tsx`;
importMark(draftHero, "../T3Wordmark");
const draftColumn = '<div data-nish-home className="mx-auto flex w-full max-w-5xl flex-col items-center">';
patch(
  draftHero,
  draftColumn,
  `${draftColumn}\n      <T3Wordmark aria-hidden className="nish-hero" onAnimationEnd={() => document.documentElement.setAttribute("data-nish-greeted", "")} />`,
);

// Visible mentions of the upstream name that the longer replacements above do not cover.
for (const file of textFiles(inRoot("apps/web/src"))) {
  replaceIn(file, [
    ["as T3 threads", "as NISH threads"],
    ["by T3", "by NISH"],
    ["T3 storage", "NISH storage"],
    ["T3 data", "NISH data"],
    ["T3 processes", "NISH processes"],
    ["T3 home", "NISH home"],
    ["T3 desktop", "NISH desktop"],
    ["T3 tool that", "NISH tool that"],
    ["T3 team", "engine team"],
    ["T3 server", "NISH server"],
    ["the T3 team", "the engine team"],
    ["T3 could not ask", "NISH could not ask"],
    ['text-muted-foreground">T3</span>', 'text-muted-foreground">NISH</span>'],
  ]);
}

// Inside the Android app, the sidebar opens the native NISH screen (accounts, phone control).
const sidebar = `${web}/sidebar/SidebarChrome.tsx`;
const settingsItem = "onClick={handleSettingsClick}\n          />";
patch(
  sidebar,
  settingsItem,
  `${settingsItem}
          {"NishNative" in window ? (
            <SidebarUtilityItem
              icon={<T3Wordmark aria-hidden className="h-4 w-auto" />}
              label={"NISH Hub"}
              onClick={() => (window as unknown as { NishNative: { openHub(): void } }).NishNative.openHub()}
            />
          ) : null}`,
);

// This build switches upstream's usage tracking off, so say that instead of their notice.
{
  const path = inRoot(welcome);
  const before = NodeFS.readFileSync(path, "utf8");
  const after = before.replace(
    /function TelemetryNotice\([\s\S]*?\n}\n/,
    () => `function TelemetryNotice(_: { readonly environmentId: EnvironmentId }) {
  return (
    <p className="mt-auto pt-12 text-2xs leading-relaxed text-muted-foreground/70">
      {document.documentElement.lang.startsWith("ar")
        ? "NISH نسخة مستقلة غير رسمية مبنية على مشروع T\\u0033 Code المفتوح المصدر، ولا تتبع T\\u0033 Tools. لا يُجمع أي استخدام."
        : "NISH is an unofficial fork of the open-source T\\u0033 Code and is not affiliated with T\\u0033 Tools. Usage tracking is off."}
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
  `\n${NodeFS.readFileSync(inRoot("nish/brand/nish.css"), "utf8")}${NodeFS.readFileSync(inRoot("nish/brand/kit.css"), "utf8")}`,
);
NodeFS.mkdirSync(inRoot("apps/web/public/fonts"), { recursive: true });
for (const [from, to] of [
  ["alexandria.ttf", "alexandria.ttf"],
  ["alexandria-OFL.txt", "OFL.txt"],
  // JetBrains Mono NL 2.242 (OFL), the terminal's face: drawn on a grid, so the build without ligatures.
  ["nish-mono-regular.woff2", "nish-mono-regular.woff2"],
  ["nish-mono-bold.woff2", "nish-mono-bold.woff2"],
  ["nish-mono-italic.woff2", "nish-mono-italic.woff2"],
  ["nish-mono-bold-italic.woff2", "nish-mono-bold-italic.woff2"],
  ["nish-mono-OFL.txt", "nish-mono-OFL.txt"],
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

// The agents say NISH too. What they read (their instructions, tool and MCP descriptions, the server's errors and
// notices, titles it writes) comes from the server and the shared packages, not from the web screen, so those
// get the same names, and "T3" standing alone ("a T3 thread", "T3's browser") becomes NISH. Left as they are:
// code the agents call (T3.workflow, T3.agent), lowercase names (the t3 command, @t3tools packages, ~/.t3 folders,
// T3_ variables), so scripts, data folders and the build keep working. Tests are not shipped and keep upstream's.
const word = /\bT3\b(?!\.[A-Za-z_$])/g;
function* shippedText(dir) {
  if (!NodeFS.existsSync(dir)) return;
  for (const entry of NodeFS.readdirSync(dir, { withFileTypes: true })) {
    const path = NodePath.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (!/^(node_modules|dist|__tests__|test|tests|fixtures)$/.test(entry.name)) yield* shippedText(path);
    } else if (/\.(tsx?|md)$/.test(entry.name) && !/\.(test|spec|browser\.test)\.tsx?$/.test(entry.name)) yield path;
  }
}
let agentFacing = 0;
const roots = ["apps/server/src", "apps/web/src"];
for (const pkg of NodeFS.readdirSync(inRoot("packages"))) roots.push(`packages/${pkg}/src`);
for (const dir of roots) {
  for (const file of shippedText(inRoot(dir))) {
    const before = NodeFS.readFileSync(file, "utf8");
    let after = before;
    for (const [from, to] of names) after = after.replaceAll(from, to);
    after = after.replace(word, "NISH");
    if (after !== before) {
      NodeFS.writeFileSync(file, after);
      agentFacing += 1;
    }
  }
}

console.log(`brand: renamed ${renamed} files, replaced ${replaced} icons, ${agentFacing} agent-facing files say NISH`);

// No "star us on GitHub" notice and no "get the T3 phone app" step.
const starNotice = "function showStarPrompt(environmentId: EnvironmentId) {";
patch(`${web}/GitHubStarPrompt.tsx`, starNotice, `${starNotice}\n  if (environmentId) return;`);
patch(
  welcome,
  "{projectsOpen && showPhone ? <PhoneSection environmentId={environmentId} /> : null}",
  "{null}",
);

// Arabic for what the phone shows. Upstream ships a few hundred Arabic strings out of thousands; the rest
// fall back to English. Keys are content hashes, so entries are matched by their English text and survive
// an upstream sync (a reworded string just falls back to English again).
const translations = "apps/web/src/i18n/translations";
const english = JSON.parse(NodeFS.readFileSync(inRoot(translations, "en.json"), "utf8"));
const arabic = JSON.parse(NodeFS.readFileSync(inRoot(translations, "ar.json"), "utf8"));
const upstreamName = (text) => text.replace(/\b(T3 Code|NISH|T3)\b/g, "T3");
// ar.tsv's Arabic quotes upstream's names too, and it is read after the swap.
const inNishWords = (text) =>
  [
    ...names,
    ["فريق T3", "فريق المحرّك"],
    ["اتصال T3", "اتصال NISH"],
    ["عملية T3", "عملية NISH"],
    ["عمليات T3", "عمليات NISH"],
  ].reduce((out, [from, to]) => out.replaceAll(from, to), text);
const wanted = new Map(
  NodeFS.readFileSync(inRoot("nish/i18n/ar.tsv"), "utf8")
    .split("\n")
    .filter((line) => line && !line.startsWith("#"))
    .map((line) => line.split("\t"))
    // The names were swapped above, so en.json already says NISH where ar.tsv quotes upstream's T3 Code.
    .map(([from, to]) => [
      upstreamName(from.trim().replaceAll("⏎", "\n")),
      inNishWords(to.replaceAll("⏎", "\n")),
    ]),
);
// A sentence that opens with a Latin name or a variable would otherwise be laid out left to right.
const rightToLeft = (text) =>
  /[\u0600-\u06ff]/.test(text) && /^[^\u0600-\u06ff]*[A-Za-z{]/.test(text) ? `\u200f${text}` : text;
let translated = 0;
for (const [key, value] of Object.entries(english)) {
  if (typeof value !== "string" || !wanted.has(upstreamName(value.trim()))) continue;
  arabic[key] = rightToLeft(wanted.get(upstreamName(value.trim())));
  translated += 1;
}

// Sentences with variables, counts or states are stored as nested arrays: [["count","plural",{...}]],
// [["status","select",{...}]], ["Read ",["path"]]. Two lists give their Arabic by their flattened English.
const list = (file) =>
  new Map(
    NodeFS.readFileSync(inRoot(file), "utf8")
      .split("\n")
      .filter((line) => line && !line.startsWith("#"))
      .map((line) => line.split("\t"))
      .map(([from, to]) => [upstreamName(from.replaceAll("⏎", "\n")), to.replaceAll("⏎", "\n")]),
  );
const patterns = list("nish/i18n/ar-patterns.tsv");
const actions = list("nish/i18n/ar-actions.tsv");
const fragments = list("nish/i18n/ar-fragments.tsv");
const isVariable = (node) => Array.isArray(node) && node.length === 1 && typeof node[0] === "string";
const isChoice = (node, kind) =>
  Array.isArray(node) && node[1] === kind && node[2] !== null && typeof node[2] === "object";
function flatten(node) {
  if (typeof node === "string") return node;
  if (typeof node === "number") return "{#}"; // the plural's own number
  if (!Array.isArray(node)) return null;
  if (isVariable(node)) return `{${node[0]}}`;
  if (isChoice(node, "plural")) return flatten(node[2].other ?? "");
  if (node.length >= 2 && typeof node[0] === "string" && typeof node[1] === "string" && /^(select|number|date|time|n|d|t|c)$/.test(node[1])) return null;
  const parts = node.map(flatten);
  return parts.includes(null) ? null : parts.join("");
}
const parse = (text) =>
  rightToLeft(text)
    .split(/(\{\w+\})/)
    .filter((part) => part !== "")
    .map((part) => (/^\{\w+\}$/.test(part) ? [part.slice(1, -1)] : part));
const plain = (parts) => (parts.length === 1 && typeof parts[0] === "string" ? parts[0] : parts);
const countOf = (node) =>
  Array.isArray(node)
    ? isChoice(node, "plural") ? node[0] : node.map(countOf).find((name) => name !== undefined)
    : undefined;
// Change request, merge request and pull request are one name in Arabic, so one line covers the three.
const oneRequest = (text) =>
  text
    .replace(/\{changeRequest\}|an MR\b|a change request\b/g, "a PR")
    .replace(/(change|merge) request/g, "pull request");
const lookup = (text) => {
  const key = upstreamName(text.trim());
  const one = oneRequest(key);
  return patterns.get(key) ?? wanted.get(key) ?? patterns.get(one) ?? wanted.get(one);
};
const choiceInside = (node) =>
  isChoice(node, "select")
    ? node
    : Array.isArray(node)
      ? (isChoice(node, "plural") ? Object.values(node[2]) : node).map(choiceInside).find(Boolean)
      : undefined;
/** The node with every choice of this name settled on one of its states. */
function settled(node, name, state) {
  if (!Array.isArray(node)) return node;
  if (isChoice(node, "select") && node[0] === name) return node[2][state] ?? node[2].other;
  if (isChoice(node, "plural"))
    return [
      node[0],
      "plural",
      Object.fromEntries(Object.entries(node[2]).map(([form, value]) => [form, settled(value, name, state)])),
      ...node.slice(3),
    ];
  return node.map((part) => settled(part, name, state));
}
/** A sentence with a choice in its middle: the choice moves outside, so each state is one whole sentence. */
function choiceOutside(node) {
  const inner = choiceInside(node);
  if (inner === undefined || hasTags(node)) return undefined;
  const states = {};
  for (const state of Object.keys(inner[2])) {
    const arabicState = inArabic(settled(node, inner[0], state));
    if (arabicState === undefined) return undefined;
    states[state] = arabicState;
  }
  return [[inner[0], "select", states]];
}
function inArabic(node) {
  const text = flatten(node);
  const found = text === null ? undefined : lookup(text);
  if (found !== undefined) {
    const forms = found.split(" | ");
    const count = countOf(node);
    if (forms.length === 1 || count === undefined) return plain(parse(forms.at(-1)));
    const [one, two, few, many] = forms.map((form) => plain(parse(form)));
    return [[count, "plural", { one, two, few, many, other: many }]];
  }
  if (!Array.isArray(node)) return undefined;
  if (isChoice(node, "select")) {
    const states = node[2];
    const declined = flatten(states.declined);
    const act = declined?.startsWith("Declined to ")
      ? actions.get(upstreamName(declined.slice("Declined to ".length)))
      : undefined;
    const feminine = /^\S+ة(\s|$)/.test(act ?? "") ? "ت" : "";
    const said = {
      inProgress: "جارٍ",
      ...Object.fromEntries(
        Object.entries({ completed: "تم", failed: "تعذّر", declined: "رُفض", stopped: "أُوقف", other: "تم" }).map(
          ([state, word]) => [state, word + feminine],
        ),
      ),
    };
    let changed = false;
    const next = {};
    for (const [state, value] of Object.entries(states)) {
      const arabicState = act && said[state] ? plain(parse(`${said[state]} ${act}`)) : inArabic(value);
      next[state] = arabicState ?? value;
      changed ||= arabicState !== undefined;
    }
    return changed ? [node[0], "select", next, ...node.slice(3)] : undefined;
  }
  if (node.length === 1 && Array.isArray(node[0])) {
    const inner = inArabic(node[0]);
    if (inner !== undefined) return [inner];
  }
  return choiceOutside(node);
}
const hasTags = (node) =>
  Array.isArray(node) ? node.some(hasTags) : node !== null && typeof node === "object" && "i" in node;
/** A sentence split by tags: every piece in Arabic, or undefined so it stays whole in English. */
function piecesInArabic(node) {
  if (typeof node === "string") {
    if (!/[A-Za-z]/.test(node)) return node;
    const found = fragments.get(upstreamName(node.trim()));
    if (found === undefined) return undefined;
    return node.match(/^\s*/)[0] + (found === "∅" ? "" : found) + node.match(/\s*$/)[0];
  }
  if (Array.isArray(node)) {
    if (isVariable(node) || typeof node[1] === "string" && /^(plural|select|number|date|time)$/.test(node[1]))
      return isVariable(node) ? node : inArabic(node);
    const next = node.map(piecesInArabic);
    return next.includes(undefined) ? undefined : next;
  }
  if (node !== null && typeof node === "object" && "c" in node) {
    const c = piecesInArabic(node.c);
    return c === undefined ? undefined : { ...node, c };
  }
  return node;
}
/**
 * A sentence with tags and choices as one line: `<1>code</1>`, `{2}` for a tag's value and `{term}` for a
 * choice. Its Arabic in ar-patterns.tsv puts the same pieces in Arabic order.
 */
function outline(node, pieces) {
  if (typeof node === "string") return node;
  if (isVariable(node)) return `{${node[0]}}`;
  if (isChoice(node, "select") || isChoice(node, "plural")) {
    pieces.set(node[0], inArabic(node) ?? node);
    return `{${node[0]}}`;
  }
  if (Array.isArray(node)) return node.map((part) => outline(part, pieces)).join("");
  pieces.set(String(node.i), node);
  return "c" in node ? `<${node.i}>${outline(node.c, pieces)}</${node.i}>` : `{${node.i}}`;
}
function ordered(node) {
  const pieces = new Map();
  const found = patterns.get(upstreamName(outline(node, pieces).trim()));
  if (found === undefined || found.includes(" | ")) return undefined;
  const build = (text) =>
    plain(
      rightToLeft(text)
        .split(/(<\d+>.*?<\/\d+>|\{\w+\})/)
        .filter((part) => part !== "")
        .map((part) => {
          const tag = part.match(/^<(\d+)>(.*?)<\/\d+>$/);
          if (tag) return { ...pieces.get(tag[1]), c: build(tag[2]) };
          const hole = part.match(/^\{(\w+)\}$/)?.[1];
          return hole === undefined ? part : (pieces.get(hole) ?? [hole]);
        }),
    );
  return build(found);
}
let composed = 0;
for (const [key, value] of Object.entries(english)) {
  if (typeof value === "string" || key in arabic) continue;
  const result = inArabic(value) ?? ordered(value) ?? (hasTags(value) ? piecesInArabic(value) : undefined);
  if (result === undefined) continue;
  arabic[key] = result;
  composed += 1;
}
// A catalog key is a hash of the English. Every sentence that names T3 Code now names NISH, so the app looks it up
// under another key and showed it in English. Give its Arabic that key too. A key that also hashes a context the
// catalog does not keep cannot be recomputed, and stays as it was.
const fromWeb = createRequire(inRoot("apps/web/package.json"));
const { hashSource } = createRequire(createRequire(fromWeb.resolve("gt-react")).resolve("gt-i18n"))(
  "generaltranslation/id",
);
const swapNames = (node) =>
  typeof node === "string"
    ? names.reduce((out, [from, to]) => out.replaceAll(from, to), node)
    : Array.isArray(node)
      ? node.map(swapNames)
      : node !== null && typeof node === "object"
        ? Object.fromEntries(Object.entries(node).map(([key, value]) => [key, swapNames(value)]))
        : node;
let rekeyed = 0;
for (const [key, value] of Object.entries(sourceEnglish)) {
  if (!(key in arabic)) continue;
  // The screens were renamed in more than one pass: the names, then the sentences that said a bare T3.
  const before = JSON.stringify(value);
  const spellings = new Set([
    JSON.stringify(swapNames(value)),
    JSON.stringify(english[key] ?? value),
    JSON.stringify(swapNames(value)).replace(/\bT3\b/g, "NISH"),
    JSON.stringify(english[key] ?? value).replace(/\bT3\b/g, "NISH"),
  ]);
  spellings.delete(before);
  if (spellings.size === 0) continue;
  const dataFormat = ["MESSAGE_TREE", "JSX"].find((format) => hashSource({ source: value, dataFormat: format }) === key);
  if (dataFormat === undefined) continue;
  for (const spelling of spellings) arabic[hashSource({ source: JSON.parse(spelling), dataFormat })] ??= arabic[key];
  rekeyed += 1;
}
// One English word, two Arabic ones: "Open" is «فتح» on a button and «مفتوح» on an issue. The context tells them apart.
for (const line of NodeFS.readFileSync(inRoot("nish/i18n/ar-contexts.tsv"), "utf8").split("\n")) {
  if (!line || line.startsWith("#")) continue;
  const [source, context, to] = line.split("\t");
  const keys = ["MESSAGE_TREE", "JSX"]
    .flatMap((dataFormat) => [hashSource({ source, context, dataFormat }), hashSource({ source: [source], context, dataFormat })])
    .filter((key) => key in english);
  if (keys.length === 0) console.warn(`brand: no string for ar-contexts.tsv: ${source} (${context})`);
  for (const key of keys) arabic[key] = to;
}
NodeFS.writeFileSync(inRoot(translations, "ar.json"), JSON.stringify(arabic));
console.log(
  `brand: ${translated} strings and ${composed} sentences with variables in Arabic, ${rekeyed} that name NISH`,
);

// Upstream lays screens out with left/right utilities. Their start/end twins are identical in English and
// mirror in Arabic. Side-specific variants and lines that translate sideways keep their own sides.
const PHYSICAL = [
  [/^(-?)ml-(?=\d|\[|\(|auto|px)/, "$1ms-"],
  [/^(-?)mr-(?=\d|\[|\(|auto|px)/, "$1me-"],
  [/^pl-(?=\d|\[|\(|px)/, "ps-"],
  [/^pr-(?=\d|\[|\(|px)/, "pe-"],
  [/^(-?)left-(?=\d|\[|\(|auto|px|full)/, "$1start-"],
  [/^(-?)right-(?=\d|\[|\(|auto|px|full)/, "$1end-"],
  [/^text-left$/, "text-start"],
  [/^text-right$/, "text-end"],
  [/^rounded-(t|b)?l(?=$|-)/, (_, row) => (row === "t" ? "rounded-ss" : row === "b" ? "rounded-es" : "rounded-s")],
  [/^rounded-(t|b)?r(?=$|-)/, (_, row) => (row === "t" ? "rounded-se" : row === "b" ? "rounded-ee" : "rounded-e")],
  [/^border-l(?=$|-)/, "border-s"],
  [/^border-r(?=$|-)/, "border-e"],
];
let mirrored = 0;
for (const file of textFiles(inRoot("apps/web/src"))) {
  if (!/\.tsx$|workspaceTitlebar\.ts$/.test(file) || file.includes(".test.")) continue;
  const before = NodeFS.readFileSync(file, "utf8");
  const after = before
    .split("\n")
    .map((line) => {
      if (/^\s*[?:] "(left|right)-|\bside\b|translate-x|translate-1\/2|slide-(in|out)-(from|to)-(left|right)/.test(line)) return line;
      // only tokens inside quotes: class lists, never identifiers
      return line.replace(/(["'`])((?:(?!\1).)*)\1/g, (quoted, quote, body) => {
        const next = body
          .split(" ")
          .map((token) => {
            const cut = token.lastIndexOf(":") + 1;
            const variants = token.slice(0, cut);
            if (/=[^\]]*(left|right)|ltr:|rtl:/.test(variants)) return token;
            let utility = token.slice(cut);
            const important = utility.startsWith("!") ? "!" : "";
            utility = utility.slice(important.length);
            for (const [from, to] of PHYSICAL) utility = utility.replace(from, to);
            return variants + important + utility;
          })
          .join(" ");
        return next === body ? quoted : quote + next + quote;
      });
    })
    .join("\n");
  if (after === before) continue;
  NodeFS.writeFileSync(file, after);
  mirrored += 1;
}
console.log(`brand: ${mirrored} files mirror for Arabic`);

// Last: no path installs, updates to, or poses as T3 Code, then the audit that fails the build if one is left.
await import("./brand-no-t3.mjs");
