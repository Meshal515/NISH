import { expect, it } from "vite-plus/test";
import {
  enterAt,
  linkPages,
  moveBlock,
  pageQueryAt,
  scopedPageIdFromHref,
  sourceTaskOffset,
  splitBlocks,
  wikiPageContext,
  wikiPageLink,
  markLine,
} from "./blocks.logic";
it("round trips Markdown with multi-line code, task lists and attachments", () => {
  const source =
    "# Ideas\n\n~~~ts\nlet x=1;\n\nx++;\n~~~\n\n- [x] Review\n- [ ] Send\n\n![Title](nish-attachment:file)\nCaption";
  const parts = splitBlocks(source);
  expect(parts).toHaveLength(4);
  expect(parts.join("\n\n")).toBe(source);
  expect(moveBlock(parts, 3, -1)[2]).toBe(parts[3]);
  expect(moveBlock(parts, 0, -1)).toEqual(parts);
});
it("continues lists, ends them on an empty item and closes a paragraph on an empty line", () => {
  expect(enterAt("- [x] Review", 12)).toEqual({
    kind: "insert",
    value: "- [x] Review\n- [ ] ",
    caret: 19,
  });
  expect(enterAt("1. One", 6)).toEqual({ kind: "insert", value: "1. One\n2. ", caret: 10 });
  expect(enterAt("- One\n- ", 8)).toEqual({ kind: "insert", value: "- One\n", caret: 6 });
  expect(enterAt("Intro\n\nNext", 6)).toEqual({ kind: "split", before: "Intro", after: "Next" });
  expect(enterAt("~~~\ncode\n", 9)).toBeNull();
  expect(enterAt("Some text", 4)).toBeNull();
});
it("links [[titles]] to pages without moving lines, and finds the task to tick in the source", () => {
  const pages = [{ projectId: "p1", title: "Plan", pageKind: "note" }];
  const source = "- [ ] See [[plan|the plan]] and [[Missing]]\n- [ ] `[[plan]]` stays";
  const shown = linkPages(source, pages);
  expect(shown).toBe("- [ ] See [the plan](#nish-page=p1) and Missing\n- [ ] `[[plan]]` stays");
  const second = shown.lastIndexOf("[ ]");
  expect(sourceTaskOffset(source, shown, second)).toBe(source.lastIndexOf("[ ]"));
  expect(pageQueryAt("Read [[Pl", 9)).toEqual({ start: 5, query: "Pl" });
  expect(pageQueryAt("Read [[Plan]] now", 17)).toBeNull();
});

it("keeps a picked link through rename and refuses guessing between equally named pages", () => {
  const plan = {
    projectId: "board:(exact)",
    title: "الخطة",
    pageKind: "note",
    parentPageId: "folder-a",
  };
  const other = {
    projectId: "different",
    title: "الخطة",
    pageKind: "blueprint",
    parentPageId: "folder-b",
  };
  const folder = { projectId: "folder-a", title: "ملاحظاتي", pageKind: "folder" };
  const pages = [plan, other, folder];
  const selected = wikiPageLink(plan);
  expect(linkPages("[[الخطة]]", pages)).toBe("الخطة");
  expect(linkPages("[[الخطة]]", [...pages].reverse())).toBe("الخطة");
  expect(wikiPageContext(plan, pages)).toContain("ملاحظاتي");
  const renamed = [{ ...plan, title: "الخطة الجديدة" }, other, folder];
  expect(linkPages(selected, renamed)).toBe("[الخطة](#nish-page=board%3A%28exact%29)");
  expect(scopedPageIdFromHref("#nish-page=board%3A%28exact%29", renamed)).toBe(plan.projectId);
  expect(scopedPageIdFromHref("#nish-page=board%3A%28exact%29", [other, folder])).toBeUndefined();
  expect(scopedPageIdFromHref("#nish-page=%", pages)).toBeUndefined();
  expect(linkPages(selected, [other, folder])).toBe("الخطة");
  expect(linkPages("[[الخطة]]", renamed)).toBe("[الخطة](#nish-page=different)");
});

it("turns the caret's line into a heading, list or task and back, keeping the caret on its letter", () => {
  expect(markLine("one\ntwo", 5, "## ")).toEqual({ value: "one\n## two", caret: 8 });
  expect(markLine("one\n## two", 8, "## ")).toEqual({ value: "one\ntwo", caret: 5 });
  expect(markLine("- [x] done", 8, "- ")).toEqual({ value: "- done", caret: 4 });
  expect(markLine("- [x] done", 8, "- [ ] ")).toEqual({ value: "done", caret: 2 });
  expect(markLine("", 0, "- [ ] ")).toEqual({ value: "- [ ] ", caret: 6 });
  expect(markLine("## قصير", 1, "> ")).toEqual({ value: "> قصير", caret: 2 });
});
