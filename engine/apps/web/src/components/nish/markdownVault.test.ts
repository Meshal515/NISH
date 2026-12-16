import { expect, it } from "vite-plus/test";
import { isNotePath } from "./markdownVault";
it("restricts saved note references to Markdown within a selected project", () => {
  expect(isNotePath("Work/Design.md")).toBe(true);
  for (const path of [
    "/tmp/a.md",
    "../a.md",
    "folder/../b.md",
    "c:\\a.md",
    "https://site/a.md",
    "a.ts",
  ])
    expect(isNotePath(path)).toBe(false);
});
