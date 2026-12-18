// Markdown stays canonical. Blank lines in fenced code never create draggable blocks.
export function splitBlocks(text: string) {
  const parts: string[] = [];
  let lines: string[] = [],
    fence = "";
  const input = text.split("\n");
  for (const [index, line] of input.entries()) {
    const marker = /^ {0,3}(`{3,}|~{3,})/.exec(line)?.[1];
    if (!fence && marker) fence = marker;
    else if (fence && marker?.startsWith(fence) && line.trim() === marker) fence = "";
    if (!fence && !line && lines.length && index < input.length - 1) {
      parts.push(lines.join("\n"));
      lines = [];
    } else lines.push(line);
  }
  parts.push(lines.join("\n"));
  return parts;
}
export function moveBlock<T>(items: readonly T[], index: number, step: number) {
  const copy = [...items];
  if (index >= 0 && index < items.length && index + step >= 0 && index + step < items.length) {
    const [item] = copy.splice(index, 1);
    if (item !== undefined) copy.splice(index + step, 0, item);
  }
  return copy;
}
function insideFence(before: string) {
  let fence = "";
  for (const line of before.split("\n")) {
    const marker = /^ {0,3}(`{3,}|~{3,})/.exec(line)?.[1];
    if (!fence && marker) fence = marker;
    else if (fence && marker?.startsWith(fence) && line.trim() === marker) fence = "";
  }
  return fence !== "";
}
export type EnterEdit =
  | { readonly kind: "split"; readonly before: string; readonly after: string }
  | { readonly kind: "insert"; readonly value: string; readonly caret: number };
/**
 * What Enter does at `caret`, as in Obsidian: a list goes on to its next item, an empty item ends
 * the list, and Enter on an empty line closes the paragraph into its own block. Null: a plain newline.
 */
export function enterAt(value: string, caret: number): EnterEdit | null {
  if (insideFence(value.slice(0, caret))) return null;
  const lineStart = caret === 0 ? 0 : value.lastIndexOf("\n", caret - 1) + 1;
  const next = value.indexOf("\n", caret);
  const lineEnd = next === -1 ? value.length : next;
  if (caret !== lineEnd) return null;
  const line = value.slice(lineStart, lineEnd);
  const item = /^(\s*)(?:([-*+])|(\d+)([.)]))( \[[ xX]\])? (.*)$/.exec(line);
  if (item) {
    if (!item[6]?.trim())
      return {
        kind: "insert",
        value: value.slice(0, lineStart) + value.slice(lineEnd),
        caret: lineStart,
      };
    const marker = item[3] ? String(Number(item[3]) + 1) + item[4] : item[2];
    const insert = "\n" + item[1] + marker + (item[5] ? " [ ]" : "") + " ";
    return {
      kind: "insert",
      value: value.slice(0, caret) + insert + value.slice(caret),
      caret: caret + insert.length,
    };
  }
  if (line.trim() || lineStart === 0) return null;
  return {
    kind: "split",
    before: value.slice(0, lineStart).replace(/\n$/, ""),
    after: value.slice(lineEnd).replace(/^\n/, ""),
  };
}
export interface LinkablePage {
  readonly projectId: string;
  readonly title: string;
  readonly pageKind: string | null;
}
const wiki = /\[\[([^[\]\n|]+)(?:\|([^[\]\n]+))?\]\]/g;
/** Notes and blueprints, the pages a `[[link]]` can name; a title matches whatever its case. */
export function findPage(pages: readonly LinkablePage[], title: string) {
  const want = title.trim().toLocaleLowerCase();
  return pages.find(
    (p) =>
      (p.pageKind === "note" || p.pageKind === "blueprint") &&
      p.title.trim().toLocaleLowerCase() === want,
  );
}
/**
 * `[[Title]]` and `[[Title|label]]` become links to that page for reading; a title with no page
 * reads as plain text. Code is left alone, and every line keeps its place.
 */
export function linkPages(text: string, pages: readonly LinkablePage[]) {
  if (!text.includes("[[") || /^ {0,3}(`{3,}|~{3,})/.test(text)) return text;
  return text
    .split(/(`[^`\n]*`)/)
    .map((part, index) =>
      index % 2
        ? part
        : part.replace(wiki, (_, target: string, label: string | undefined) => {
            const page = findPage(pages, target);
            const shown = (label ?? target).trim();
            return page ? `[${shown}](#nish-page=${page.projectId})` : shown;
          }),
    )
    .join("");
}
/** The same task's `[ ]` in the stored text, found by its line, which `linkPages` never moves. */
export function sourceTaskOffset(source: string, shown: string, offset: number) {
  const line = shown.slice(0, offset).split("\n").length - 1;
  const lines = source.split("\n");
  const start = lines.slice(0, line).reduce((sum, l) => sum + l.length + 1, 0);
  const marker = /^[ \t>]*(?:[-+*]|\d+[.)])[ \t]+\[[ xX]\]/.exec(lines[line] ?? "");
  return marker ? start + marker[0].length - 3 : null;
}
/** The `[[` being typed just before the caret: where it starts and what follows it so far. */
export function pageQueryAt(value: string, caret: number) {
  const open = /\[\[([^[\]\n|]*)$/.exec(value.slice(0, caret));
  return open ? { start: open.index, query: open[1] ?? "" } : null;
}
