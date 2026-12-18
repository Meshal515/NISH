import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  statSync,
  symlinkSync,
  writeFileSync,
  existsSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vite-plus/test";

import { compareLink, Freedom, type FreedomPaths } from "./Freedom.ts";
import * as Source from "./source.ts";

const temp = () => mkdtempSync(join(tmpdir(), "nish-freedom-"));
const run = async (cwd: string, ...args: string[]) => {
  const r = await Source.git(cwd, args);
  if (r.code !== 0) throw new Error(r.err);
  return r.out;
};

/** An official repository, and an installed engine that recorded the commit it was built from. */
async function world() {
  const root = temp();
  const work = join(root, "work");
  await run(root, "init", "--quiet", "--initial-branch=main", work);
  writeFileSync(join(work, "app.txt"), "NISH\n");
  await run(work, "add", ".");
  await run(work, "commit", "--quiet", "-m", "Beta 55");
  const commit = await run(work, "rev-parse", "HEAD");
  const installed = join(root, "nish-engine");
  mkdirSync(join(installed, "dist"), { recursive: true });
  writeFileSync(join(installed, "dist", "bin.mjs"), "");
  writeFileSync(join(installed, "build-commit"), `${commit}\n`);
  const dir = join(root, "freedom");
  const paths: FreedomPaths = {
    dir,
    source: join(dir, "source"),
    builds: join(dir, "builds"),
    backups: join(dir, "backups"),
    official: work,
    runningEngine: join(installed, "dist", "bin.mjs"),
    secretFiles: join(root, "secrets", "files"),
  };
  mkdirSync(paths.secretFiles!, { recursive: true });
  const restarts: number[] = [];
  const freedom = new Freedom(paths, () => restarts.push(Date.now()));
  return { root, work, commit, paths, freedom, restarts };
}

const builtEngine = (paths: FreedomPaths, id: string) => {
  const dir = join(paths.builds, id);
  mkdirSync(join(dir, "dist"), { recursive: true });
  writeFileSync(
    join(dir, "dist", "bin.mjs"),
    'if (process.argv[2] === "--version") console.log("mine");',
  );
  return dir;
};

describe("Freedom requests", () => {
  it("a model's request changes nothing until the person approves it", async () => {
    const { freedom } = await world();
    const request = freedom.ask({ action: "enable", summary: "Make my copy of NISH" });
    expect((await freedom.status()).source.enabled).toBe(false);
    expect((await freedom.status()).pending.map((r) => r.id)).toEqual([request.id]);
    expect(await freedom.approve(request.id)).toMatch(/ready/);
    const status = await freedom.status();
    expect(status.source).toMatchObject({ enabled: true, branch: "mine" });
    expect(status.pending).toEqual([]);
  });

  it("the copy is made at the exact commit the running engine was built from", async () => {
    const { freedom, commit } = await world();
    await freedom.approve(freedom.ask({ action: "enable", summary: "copy" }).id);
    expect((await freedom.status()).source.head).toBe(commit);
    expect((await freedom.status()).buildCommit).toBe(commit);
  });

  it("a denied request is gone and can never run", async () => {
    const { freedom } = await world();
    const request = freedom.ask({ action: "enable", summary: "copy" });
    freedom.deny(request.id);
    await expect(freedom.approve(request.id)).rejects.toThrow(/No such request/);
    expect((await freedom.status()).source.enabled).toBe(false);
  });

  it("an approval runs once", async () => {
    const { freedom } = await world();
    const request = freedom.ask({ action: "enable", summary: "copy" });
    await freedom.approve(request.id);
    await expect(freedom.approve(request.id)).rejects.toThrow(/No such request/);
  });

  it("requests survive an engine restart", async () => {
    const { freedom, paths } = await world();
    const request = freedom.ask({ action: "enable", summary: "copy" });
    const again = new Freedom(paths, () => {});
    expect((await again.status()).pending.map((r) => r.id)).toEqual([request.id]);
  });

  it("unsound requests are refused when asked, before the person ever sees them", async () => {
    const { freedom } = await world();
    expect(() =>
      freedom.ask({
        action: "setRemote",
        summary: "",
        args: { url: "https://user:token@github.com/me/nish.git" },
      }),
    ).toThrow(/no password or token/);
    expect(() =>
      freedom.ask({ action: "setRemote", summary: "", args: { url: "ftp://x" } }),
    ).toThrow();
    expect(() =>
      freedom.ask({ action: "apply", summary: "", args: { built: "/etc", id: "x" } }),
    ).toThrow(/Freedom's own folders/);
    expect(() =>
      freedom.ask({ action: "restore", summary: "", args: { point: "HEAD; rm -rf /" } }),
    ).toThrow();
    expect((await freedom.status()).pending).toEqual([]);
  });

  it("applying a build stages it, points the launcher at it and restarts; returning restores the official one", async () => {
    const { freedom, paths, restarts } = await world();
    await freedom.approve(freedom.ask({ action: "enable", summary: "copy" }).id);
    const built = builtEngine(paths, "images");
    await freedom.approve(
      freedom.ask({ action: "apply", summary: "Images", args: { built, id: "images-1" } }).id,
    );
    expect(restarts.length).toBe(1);
    expect(readFileSync(join(paths.dir, "active"), "utf8")).toBe(
      join(paths.dir, "engines", "images-1", "dist", "bin.mjs"),
    );
    await freedom.approve(freedom.ask({ action: "returnToOfficial", summary: "back" }).id);
    expect(restarts.length).toBe(2);
    expect((await freedom.status()).engine.active).toBeNull();
  });

  it("checkpoint and backup keep the person's work; restore brings an earlier point back", async () => {
    const { freedom, paths } = await world();
    await freedom.approve(freedom.ask({ action: "enable", summary: "copy" }).id);
    writeFileSync(join(paths.source, "feature.txt"), "v1\n");
    const v1 = await freedom.checkpoint("Feature v1");
    writeFileSync(join(paths.source, "feature.txt"), "v2 broken\n");
    await freedom.checkpoint("Feature v2");
    const file = await freedom.backup();
    expect(file.startsWith(paths.backups)).toBe(true);
    await freedom.approve(
      freedom.ask({ action: "restore", summary: "back to v1", args: { point: v1! } }).id,
    );
    expect(readFileSync(join(paths.source, "feature.txt"), "utf8")).toBe("v1\n");
  });

  it("in full access, a change that can be undone runs at once, is reported with who made it, and undoes once", async () => {
    const { freedom, paths, restarts } = await world();
    const enabled = await freedom.run({ action: "enable", summary: "copy", by: "haiku (claude)" });
    expect(enabled).toMatchObject({ kind: "done", entry: { by: "haiku (claude)", undo: "none" } });
    expect((await freedom.status()).source.enabled).toBe(true);

    const r = await freedom.run({
      action: "apply",
      summary: "Images",
      args: { built: builtEngine(paths, "images"), id: "images-1" },
      by: "haiku (claude)",
    });
    expect(r.kind).toBe("done");
    if (r.kind !== "done") return;
    expect(r.entry.undo).toBe("available");
    expect(restarts.length).toBe(1);
    expect((await freedom.status()).engine.active).toContain("images-1");
    expect((await freedom.status()).pending).toEqual([]);

    expect(await freedom.undo(r.entry.id)).toMatch(/official engine/);
    expect(restarts.length).toBe(2);
    expect((await freedom.status()).engine.active).toBeNull();
    await expect(freedom.undo(r.entry.id)).rejects.toThrow(/Already undone/);
    await expect(freedom.undo(enabled.kind === "done" ? enabled.entry.id : "")).rejects.toThrow(
      /no undo/,
    );
    expect((await freedom.status()).done.map((e) => [e.action, e.undo])).toEqual([
      ["apply", "used"],
      ["enable", "none"],
    ]);
  });

  it("undoing a second build goes back to the first, and undoing a restore brings the later work back", async () => {
    const { freedom, paths } = await world();
    await freedom.run({ action: "enable", summary: "copy" });
    const apply = (id: string) =>
      freedom.run({ action: "apply", summary: id, args: { built: builtEngine(paths, id), id } });
    await apply("first");
    const second = await apply("second");
    await freedom.undo(second.kind === "done" ? second.entry.id : "");
    expect((await freedom.status()).engine.active).toContain("first");

    writeFileSync(join(paths.source, "feature.txt"), "v1\n");
    const v1 = await freedom.checkpoint("v1");
    writeFileSync(join(paths.source, "feature.txt"), "v2\n");
    await freedom.checkpoint("v2");
    const back = await freedom.run({ action: "restore", summary: "to v1", args: { point: v1! } });
    expect(readFileSync(join(paths.source, "feature.txt"), "utf8")).toBe("v1\n");
    await freedom.undo(back.kind === "done" ? back.entry.id : "");
    expect(readFileSync(join(paths.source, "feature.txt"), "utf8")).toBe("v2\n");
  });

  it("sending work or a key out waits for the person even in full access, and records who asked", async () => {
    const { freedom } = await world();
    await freedom.run({ action: "enable", summary: "copy" });
    for (const action of ["sync", "share", "setRemote"] as const) {
      const args: Record<string, string> =
        action === "share"
          ? { name: "images", commits: "abcdef1" }
          : action === "setRemote"
            ? { url: "https://github.com/someone/NISH.git" }
            : {};
      const r = await freedom.run({ action, summary: action, args, by: "haiku (claude)" });
      expect(r).toMatchObject({ kind: "asked", request: { action, askedBy: "haiku (claude)" } });
    }
    expect((await freedom.status()).pending).toHaveLength(3);
    expect((await freedom.status()).done.map((e) => e.action)).toEqual(["enable"]);
  });

  it("a key for the person's repository comes only from request_secret's files, and stays out of git", async () => {
    const { freedom, paths, root } = await world();
    await freedom.approve(freedom.ask({ action: "enable", summary: "copy" }).id);
    const url = "https://github.com/someone/NISH.git";
    const key = join(paths.secretFiles!, "github-key");
    writeFileSync(key, "github_pat_0123456789\n");

    const outside = join(root, "elsewhere");
    writeFileSync(outside, "not a key");
    const ask = (tokenFile: string, address = url) =>
      freedom.ask({ action: "setRemote", summary: "my repo", args: { url: address, tokenFile } });
    expect(() => ask(outside)).toThrow(/only from a file request_secret saved/);
    expect(() => ask(key, "/some/folder")).toThrow(/only with an https address/);

    // A link inside the folder to a file outside it, or a key that could bend a header, is refused at approval.
    symlinkSync(outside, join(paths.secretFiles!, "link"));
    await expect(freedom.approve(ask(join(paths.secretFiles!, "link")).id)).rejects.toThrow(
      /not a saved key/,
    );
    writeFileSync(join(paths.secretFiles!, "two-lines"), "abc\nX-Other: 1");
    await expect(freedom.approve(ask(join(paths.secretFiles!, "two-lines")).id)).rejects.toThrow(
      /not a saved key/,
    );

    expect(await freedom.approve(ask(key).id)).toMatch(/with the key you gave/);
    const stored = join(paths.dir, "remote-auth.json");
    expect(statSync(stored).mode & 0o777).toBe(0o600);
    expect(JSON.parse(readFileSync(stored, "utf8"))).toEqual({
      url,
      token: "github_pat_0123456789",
    });
    expect(readFileSync(join(paths.source, ".git", "config"), "utf8")).not.toContain("github_pat");

    // A new address without a key drops the old one: it is never sent somewhere else.
    await freedom.approve(
      freedom.ask({
        action: "setRemote",
        summary: "another",
        args: { url: "https://example.com/x.git" },
      }).id,
    );
    expect(existsSync(stored)).toBe(false);
  });

  it("a share asks for plain names and the person's commits, and links the request to NISH on GitHub", () => {
    const { freedom } = { freedom: new Freedom({ ...pathsFor(temp()) }, () => {}) };
    const ask = (args: Record<string, string>) =>
      freedom.ask({ action: "share", summary: "s", args });
    expect(() => ask({ name: "Images!", commits: "abcdef1" })).toThrow(/plain/);
    expect(() => ask({ name: "images", commits: "abcdef1,main" })).toThrow(/own commits/);
    expect(ask({ name: "images", commits: "abcdef1,0123456789" }).action).toBe("share");
    expect(
      compareLink(
        "https://github.com/Meshal515/NISH.git",
        "https://github.com/someone/my-nish",
        "share/images",
      ),
    ).toBe(
      "https://github.com/Meshal515/NISH/compare/main...someone:my-nish:share/images?expand=1",
    );
    expect(
      compareLink("https://github.com/Meshal515/NISH.git", "/some/folder", "share/x"),
    ).toBeNull();
  });
});

function pathsFor(dir: string): FreedomPaths {
  return {
    dir,
    source: join(dir, "source"),
    builds: join(dir, "builds"),
    backups: join(dir, "backups"),
    official: "https://github.com/Meshal515/NISH.git",
    runningEngine: join(dir, "bin.mjs"),
  };
}
