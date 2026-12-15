import { describe, expect, it } from "vite-plus/test";
import {
  extractActivityFilePath,
  fileBadgeSpecForPath,
  formatCompactActivityPath,
  hasActivityDrawing,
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
    for (const icon of ["eye", "square-pen", "terminal", "search", "globe", "brain", "bot", "circle-alert"] as const) {
      expect(hasActivityDrawing(icon)).toBe(true);
    }
  });
});
