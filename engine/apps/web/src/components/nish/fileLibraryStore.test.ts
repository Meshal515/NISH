import { beforeEach, describe, expect, it } from "vite-plus/test";
import {
  classifyNishFileKind,
  extractThreadOutputFiles,
  formatNishRelativeTime,
  getNishPinnedFiles,
  getNishRecentFiles,
  isNishOutputFile,
  matchesNishFileFilter,
  recordNishRecentFile,
  resetNishFileLibraryForTests,
  splitNishFilePath,
  toggleNishPinnedFile,
  type NishCheckpointSummaryLike,
} from "./fileLibraryStore";

describe("fileLibraryStore", () => {
  beforeEach(() => {
    resetNishFileLibraryForTests();
  });

  it("classifies HTML, documents, images, tables and code files accurately", () => {
    expect(classifyNishFileKind("demos/solar-system.html")).toBe("html");
    expect(classifyNishFileKind("docs/report.PDF")).toBe("doc");
    expect(classifyNishFileKind("notes/summary.md")).toBe("doc");
    expect(classifyNishFileKind("assets/diagram.svg")).toBe("image");
    expect(classifyNishFileKind("exports/metrics.xlsx")).toBe("table");
    expect(classifyNishFileKind("src/App.tsx")).toBe("code");
    expect(isNishOutputFile("demos/solar-system.html")).toBe(true);
    expect(isNishOutputFile("src/App.tsx")).toBe(false);
  });

  it("splits paths cleanly into basename, directory and extension", () => {
    expect(splitNishFilePath("reports/2026/Q4-Summary.HTML")).toEqual({
      name: "Q4-Summary.HTML",
      dir: "reports/2026",
      ext: "html",
    });
    expect(splitNishFilePath("index.html")).toEqual({
      name: "index.html",
      dir: "",
      ext: "html",
    });
  });

  it("pins, unpins and tracks recent files per project without duplicates", () => {
    const cwd = "/work/demo";
    expect(toggleNishPinnedFile(cwd, "out/dashboard.html")).toBe(true);
    expect(toggleNishPinnedFile(cwd, "docs/spec.pdf")).toBe(true);
    expect(getNishPinnedFiles(cwd)).toEqual(["docs/spec.pdf", "out/dashboard.html"]);
    expect(matchesNishFileFilter("out/dashboard.html", "pinned", new Set(getNishPinnedFiles(cwd)))).toBe(true);

    expect(toggleNishPinnedFile(cwd, "out/dashboard.html")).toBe(false);
    expect(getNishPinnedFiles(cwd)).toEqual(["docs/spec.pdf"]);

    recordNishRecentFile(cwd, "a.html", 1_000);
    recordNishRecentFile(cwd, "b.md", 2_000);
    recordNishRecentFile(cwd, "a.html", 3_000);
    expect(getNishRecentFiles(cwd)).toEqual([
      { path: "a.html", openedAt: 3_000 },
      { path: "b.md", openedAt: 2_000 },
    ]);
  });

  it("extracts deduplicated thread outputs newest-first ignoring stale checkpoints", () => {
    const checkpoints = [
      {
        status: "ready",
        completedAt: "2026-12-16T10:00:00Z",
        files: [
          { path: "old/game.html", kind: "added", additions: 120, deletions: 0 },
          { path: "docs/plan.md", kind: "added", additions: 40, deletions: 0 },
        ],
      },
      {
        status: "ready",
        completedAt: "2026-12-16T12:00:00Z",
        files: [{ path: "old/game.html", kind: "modified", additions: 15, deletions: 3 }],
      },
      {
        status: "stale",
        completedAt: "2026-12-16T13:00:00Z",
        files: [{ path: "discarded.html", kind: "added", additions: 10, deletions: 0 }],
      },
    ] satisfies ReadonlyArray<NishCheckpointSummaryLike>;

    expect(extractThreadOutputFiles(checkpoints)).toEqual([
      {
        path: "old/game.html",
        kind: "modified",
        additions: 15,
        deletions: 3,
        completedAt: "2026-12-16T12:00:00Z",
      },
      {
        path: "docs/plan.md",
        kind: "added",
        additions: 40,
        deletions: 0,
        completedAt: "2026-12-16T10:00:00Z",
      },
    ]);
  });

  it("formats Arabic and English relative timestamps", () => {
    const now = 1_700_000_000_000;
    expect(formatNishRelativeTime(now - 10_000, true, now)).toBe("الآن");
    expect(formatNishRelativeTime(now - 5 * 60_000, true, now)).toBe("قبل 5 دقائق");
    expect(formatNishRelativeTime(now - 26 * 3600_000, true, now)).toBe("أمس");
    expect(formatNishRelativeTime(now - 10_000, false, now)).toBe("Just now");
  });
});
