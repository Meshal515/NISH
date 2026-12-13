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

// The mark itself: one component draws it everywhere in the app.
const mark = [
  "M362 401L486 327L765 508V602L486 411L435 443V812L549 885L484 928L362 852Z",
  "M704 371L771 327L892 401V851L739 945L490 784V700L739 862L817 812V443Z",
  "M490 571L537 540L765 695V744L730 766L490 609Z",
].join("");
NodeFS.writeFileSync(
  inRoot("apps/web/src/components/T3Wordmark.tsx"),
  `import type { SVGProps } from "react";

export function T3Wordmark(props: SVGProps<SVGSVGElement>) {
  return (
    <svg {...props} viewBox="362 327 530 618" xmlns="http://www.w3.org/2000/svg">
      <path d="${mark}" fill="currentColor" />
    </svg>
  );
}
`,
);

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
