import { expect, it } from "vite-plus/test";
import { enterAt, splitBlocks, moveBlock } from "./blocks.logic";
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
