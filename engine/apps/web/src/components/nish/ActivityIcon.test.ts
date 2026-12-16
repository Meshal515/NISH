import { describe, expect, it } from "vite-plus/test";
import {
  activityFileActionVerb,
  extractActivityFilePath,
  extractFileChangeSummary,
  fileBadgeSpecForPath,
  formatCompactActivityPath,
  hasActivityDrawing,
  shouldRenderRichFileRow,
} from "./ActivityIcon";

describe("ActivityIcon helpers", () => {
  it("recognizes file-type badge specs across common code and media extensions", () => {
    expect(fileBadgeSpecForPath("/src/app.js")?.label).toBe("JS");
    expect(fileBadgeSpecForPath("Extensions.tsx")?.label).toBe("TSX");
    expect(fileBadgeSpecForPath("/root/.claude/skills/impeccable/SKILL.md")?.label).toBe("MD");
    expect(fileBadgeSpecForPath("nish.css")?.label).toBe("CSS");
    expect(fileBadgeSpecForPath("MainActivity.java")?.label).toBe("JAVA");
    expect(fileBadgeSpecForPath("diagram.svg")?.label).toBe("SVG");
    expect(fileBadgeSpecForPath("README")).toBeNull();
  });

  it("extracts paths from Antigravity capitalized Path and standard fields", () => {
    expect(
      extractActivityFilePath({
        structuredPayload: { type: "dynamic_tool", input: { Path: "/root/project/src/app.js" } },
      }),
    ).toBe("/root/project/src/app.js");
    expect(extractActivityFilePath({ changedFiles: ["src/index.ts"] })).toBe("src/index.ts");
    expect(extractActivityFilePath({ detail: "docs/nish/CANVAS.md" })).toBe("docs/nish/CANVAS.md");
  });

  it("formats deep host paths cleanly without leaking long hash prefixes on narrow mobile rows", () => {
    expect(
      formatCompactActivityPath(
        "/root/.nish/data/userdata/providers/antigravity/7be9b928/config/skills/impeccable/SKILL.md",
        "/root/.nish/data/projects/nish",
      ),
    ).toBe("impeccable/SKILL.md");
    expect(
      formatCompactActivityPath(
        "/root/.nish/data/projects/nish/docs/nish/CANVAS.md",
        "/root/.nish/data/projects/nish",
      ),
    ).toBe("docs/nish/CANVAS.md");
    expect(
      formatCompactActivityPath(
        "/root/.nish/data/projects/nish/engine/apps/web/src/components/nish/Extensions.tsx",
        "/root/.nish/data/projects/nish",
      ),
    ).toBe("nish/Extensions.tsx");
  });

  it("covers all core chat activity icons with NISH custom drawings", () => {
    for (const icon of [
      "eye",
      "square-pen",
      "terminal",
      "search",
      "globe",
      "brain",
      "bot",
      "circle-alert",
      "browser",
      "computer",
      "device",
      "check",
      "x",
      "zap",
      "t3-code",
    ] as const) {
      expect(hasActivityDrawing(icon)).toBe(true);
    }
  });

  it("detects created and deleted files from unified diffStr headers", () => {
    expect(
      extractFileChangeSummary(
        {
          projectedItem: {
            item: {
              type: "file_change",
              diffStr: "--- /dev/null\n+++ /tmp/new.ts\n@@ -0,0 +1,2 @@\n+export const a = 1;\n+export const b = 2;\n",
            },
          },
        },
        "square-pen",
      ),
    ).toEqual({ action: "create", additions: 2, deletions: 0 });

    expect(
      extractFileChangeSummary(
        {
          projectedItem: {
            item: {
              type: "file_change",
              diffStr: "--- /tmp/old.ts\n+++ /dev/null\n@@ -1,2 +0,0 @@\n-old1\n-old2\n",
            },
          },
        },
        "square-pen",
      ),
    ).toEqual({ action: "delete", additions: 0, deletions: 2 });
  });

  it("distinguishes created, edited, deleted, and read files with accurate line diff counts", () => {
    expect(
      extractFileChangeSummary(
        {
          projectedItem: {
            item: { type: "file_change", additions: 14, deletions: 3, changes: [{ kind: "update" }] },
          },
        },
        "square-pen",
      ),
    ).toEqual({ action: "edit", additions: 14, deletions: 3 });

    expect(
      extractFileChangeSummary(
        {
          structuredPayload: {
            type: "dynamic_tool",
            toolName: "write_file",
            input: { Path: "/tmp/a.ts", Content: "line1\nline2\nline3\n" },
          },
        },
        "square-pen",
      ),
    ).toEqual({ action: "create", additions: 3, deletions: 0 });

    expect(
      extractFileChangeSummary(
        {
          structuredPayload: {
            type: "dynamic_tool",
            toolName: "edit_file",
            input: { Target: "a\nb", Replacement: "a\nb\nc\nd" },
          },
        },
        "square-pen",
      ),
    ).toEqual({ action: "edit", additions: 2, deletions: 0 });

    expect(activityFileActionVerb("create", false, true)).toBe("أنشأ");
    expect(activityFileActionVerb("edit", false, true)).toBe("عدّل");
    expect(activityFileActionVerb("delete", false, true)).toBe("حذف");
    expect(activityFileActionVerb("read", true, true)).toBe("يقرأ");
  });

  it("reads contract OrchestrationV2FileChangeDetail.operation on wire-projected file_change items without diffStr", () => {
    expect(
      extractFileChangeSummary(
        {
          projectedItem: {
            item: {
              type: "file_change",
              fileName: "src/fresh.ts",
              additions: 12,
              deletions: 0,
              changes: [{ operation: "create", path: "src/fresh.ts" }],
            },
          },
        },
        "square-pen",
      ),
    ).toEqual({ action: "create", additions: 12, deletions: 0 });

    expect(
      extractFileChangeSummary(
        {
          projectedItem: {
            item: {
              type: "file_change",
              fileName: "src/old.ts",
              additions: 0,
              deletions: 9,
              changes: [{ operation: "delete", path: "src/old.ts" }],
            },
          },
        },
        "square-pen",
      ),
    ).toEqual({ action: "delete", additions: 0, deletions: 9 });
  });

  it("keeps rich file rows enabled for single-entry edits even when group displayLabel is supplied", () => {
    const summary = { action: "edit" as const, additions: 4, deletions: 2 };
    expect(
      shouldRenderRichFileRow({
        entryFilePath: "engine/nish/brand/nish.css",
        compactFilePath: "brand/nish.css",
        fileChangeSummary: summary,
        expanded: false,
      }),
    ).toBe(true);
    expect(
      shouldRenderRichFileRow({
        entryFilePath: "engine/nish/brand/nish.css",
        compactFilePath: "brand/nish.css",
        fileChangeSummary: summary,
        expanded: true,
      }),
    ).toBe(false);
  });

  it("covers every WorkEntryIconName with a NISH SVG drawing (no monochrome fallback)", () => {
    const allIcons = [
      "bot",
      "brain",
      "browser",
      "check",
      "list-todo",
      "circle-alert",
      "computer",
      "code",
      "device",
      "eye",
      "globe",
      "hammer",
      "message-circle",
      "search",
      "square-pen",
      "terminal",
      "pull-request",
      "t3-code",
      "wrench",
      "x",
      "zap",
    ] as const;
    for (const icon of allIcons) {
      expect(hasActivityDrawing(icon)).toBe(true);
    }
  });
});
