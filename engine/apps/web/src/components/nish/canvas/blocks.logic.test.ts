import { expect, it } from "vite-plus/test";
import { splitBlocks, moveBlock } from "./blocks.logic";
it("round trips Markdown with multi-line code, task lists and attachments", () => {
  const source =
    "# Ideas\n\n~~~ts\nlet x=1;\n\nx++;\n~~~\n\n- [x] Review\n- [ ] Send\n\n![Title](nish-attachment:file)\nCaption";
  const parts = splitBlocks(source);
  expect(parts).toHaveLength(4);
  expect(parts.join("\n\n")).toBe(source);
  expect(moveBlock(parts, 3, -1)[2]).toBe(parts[3]);
  expect(moveBlock(parts, 0, -1)).toEqual(parts);
});
