import type { NishLedgerFile } from "@t3tools/contracts";
import { describe, expect, it } from "vite-plus/test";

import { byLibraryKind, dayLabel, latestFiles, shelfOf, shelve } from "./fileLibrary.logic";

const file = (path: string, over: Partial<NishLedgerFile> = {}) =>
  ({
    path,
    root: "/work",
    from: "agent",
    change: "modified",
    handedOver: false,
    at: "2026-01-02T10:00:00.000Z",
    additions: 0,
    deletions: 0,
    ...over,
  }) as NishLedgerFile;

describe("file shelves", () => {
  it("keeps pictures, products, code and what the user sent apart", () => {
    expect(shelfOf(file("out/report.pdf", { change: "added" }))).toBe("handed");
    expect(shelfOf(file("out/app.apk", { change: "named", handedOver: true }))).toBe("handed");
    expect(shelfOf(file("shot.png", { handedOver: true }))).toBe("images");
    expect(shelfOf(file("src/a.ts", { handedOver: true }))).toBe("code");
    expect(shelfOf(file("README.md"))).toBe("code");
    expect(shelfOf(file(".gitignore", { change: "added" }))).toBe("code");
    expect(shelfOf(file("photo.jpg", { from: "user", change: "sent" }))).toBe("sent");
  });

  it("lists a file once, at its newest, and still as handed over after a later fix", () => {
    const files = [
      file("out/report.html", { at: "2026-01-02T12:00:00.000Z" }),
      file("out/report.html", { change: "added", handedOver: true }),
    ];
    expect(latestFiles(files)).toMatchObject([{ times: 2, file: { at: "2026-01-02T12:00:00.000Z" } }]);
    expect(shelve(files).handed).toHaveLength(1);
  });

  it("gives each file one place in the Library", () => {
    const kinds = byLibraryKind(
      latestFiles([
        file("a.png"),
        file("photo.HEIC", { from: "user", change: "sent", mimeType: "image/heic", attachmentId: "x" }),
        file("b.html"),
        file("c.md"),
        file("d.pdf"),
        file("e.csv"),
        file("f.ts"),
        file("g.apk"),
      ]),
    );
    expect(Object.values(kinds).map((entries) => entries.length)).toEqual([2, 1, 1, 1, 1, 1, 1]);
  });

  it("names the day", () => {
    const now = new Date(2026, 0, 2, 12).getTime();
    expect(dayLabel(new Date(2026, 0, 2, 1).toISOString(), true, now)).toBe("اليوم");
    expect(dayLabel(new Date(2026, 0, 1, 23).toISOString(), true, now)).toBe("أمس");
  });
});
