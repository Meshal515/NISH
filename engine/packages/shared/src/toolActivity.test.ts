import { describe, expect, it } from "vite-plus/test";

import {
  classifyToolActivity,
  collectToolFilePaths,
  deriveToolActivityPresentation,
  mergeToolActivityData,
} from "./toolActivity.ts";

describe("toolActivity", () => {
  it("classifies from kind and toolName without sniffing titles", () => {
    expect(classifyToolActivity({ data: { kind: "read" } })).toBe("read");
    expect(classifyToolActivity({ data: { toolName: "Grep" } })).toBe("search");
    expect(classifyToolActivity({ data: { toolName: "Read" } })).toBe("read");
    expect(classifyToolActivity({ data: { toolName: "read_file" } })).toBe("read");
    expect(classifyToolActivity({ data: { toolName: "edit_file" } })).toBe("file_change");
    expect(classifyToolActivity({ data: { toolName: "run_command" } })).toBe("command");
    expect(classifyToolActivity({ data: { toolName: "search_web" } })).toBe("search");
    for (const toolName of ["github.read_file", "mongodb.find", "mcp__github__read_file"]) {
      expect(classifyToolActivity({ data: { toolName } })).toBe("other");
    }
    expect(classifyToolActivity({ title: "Find", data: {} })).toBe("other");
  });

  it("extracts Antigravity capitalized Path and CommandLine fields", () => {
    expect(collectToolFilePaths({ input: { Path: "/project/src/app.js" } })).toEqual([
      "/project/src/app.js",
    ]);
    expect(
      deriveToolActivityPresentation({
        title: "read_file",
        data: { toolName: "read_file", rawInput: { Path: "/project/src/app.js" } },
      }),
    ).toEqual({ summary: "Read /project/src/app.js" });
    expect(
      deriveToolActivityPresentation({
        title: "run_command",
        data: { toolName: "run_command", rawInput: { CommandLine: "git status" } },
      }),
    ).toEqual({ summary: "Ran command", detail: "git status" });
  });

  it("keeps the previous rawInput when a later update is empty and replaces it otherwise", () => {
    expect(
      mergeToolActivityData({ rawInput: { path: "src/a.ts" } }, { rawInput: {}, kind: "read" }),
    ).toEqual({
      rawInput: { path: "src/a.ts" },
      kind: "read",
    });
    expect(
      mergeToolActivityData({ rawInput: { path: "src/a.ts" } }, { rawInput: { startLine: 4 } }),
    ).toEqual({ rawInput: { startLine: 4 } });
  });
});
