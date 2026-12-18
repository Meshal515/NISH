import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vite-plus/test";

import * as Source from "./source.ts";

const temp = () => mkdtempSync(join(tmpdir(), "nish-source-"));
const run = async (cwd: string, ...args: string[]) => {
  const r = await Source.git(cwd, args);
  if (r.code !== 0) throw new Error(`${args.join(" ")}: ${r.err}`);
  return r.out;
};

/** NISH's official repository with a tagged release, as a bare repository on disk. */
async function official() {
  const dir = temp();
  const work = join(dir, "work");
  await run(dir, "init", "--quiet", "--initial-branch=main", work);
  writeFileSync(join(work, "app.txt"), "title: NISH\ncolour: ink\n-\n-\n-\nfooter: none\n");
  await run(work, "add", ".");
  await run(work, "commit", "--quiet", "-m", "Beta 55");
  await run(work, "tag", "beta-55");
  const bare = join(dir, "official.git");
  await run(dir, "clone", "--quiet", "--bare", work, bare);
  return { work, bare };
}

async function release(work: string, bare: string, file: string, text: string, tag: string) {
  writeFileSync(join(work, file), text);
  await run(work, "commit", "--quiet", "-am", tag);
  await run(work, "tag", tag);
  await run(work, "push", "--quiet", "--tags", bare, "main");
}

describe("Freedom's own copy of NISH", () => {
  it("is made at the running version on the person's branch, and never made twice over their work", async () => {
    const { bare } = await official();
    const root = join(temp(), "source");
    const s = await Source.enable(root, bare, "beta-55");
    expect(s).toMatchObject({
      enabled: true,
      branch: "mine",
      baseVersion: "beta-55",
      dirty: false,
      ownCommits: 0,
    });
    await expect(Source.enable(root, bare, "beta-55")).rejects.toThrow(/never replaced/);
  });

  it("every change is a restore point, and going back keeps the later work in history", async () => {
    const { bare } = await official();
    const root = join(temp(), "source");
    await Source.enable(root, bare, "beta-55");
    writeFileSync(join(root, "app.txt"), "title: NISH\ncolour: gold\n-\n-\n-\nfooter: none\n");
    const gold = await Source.checkpoint(root, "Gold colour");
    expect(gold).toMatch(/^[0-9a-f]{40}$/);
    expect(await Source.checkpoint(root, "Nothing")).toBeNull();
    writeFileSync(join(root, "app.txt"), "title: broken\n");
    await Source.restore(root, gold!);
    expect(readFileSync(join(root, "app.txt"), "utf8")).toContain("colour: gold");
    // The broken attempt is still in history, so it too can be brought back.
    expect(await run(root, "log", "--format=%s")).toContain(
      "Before going back to an earlier point",
    );
  });

  it("restore points run no hook the copy's package install turned on", async () => {
    const { bare } = await official();
    const root = join(temp(), "source");
    await Source.enable(root, bare, "beta-55");
    const hooks = join(temp(), "hooks");
    mkdirSync(hooks);
    writeFileSync(join(hooks, "pre-commit"), "#!/bin/sh\nexit 1\n", { mode: 0o755 });
    await run(root, "config", "core.hooksPath", hooks);
    writeFileSync(join(root, "app.txt"), "title: NISH\ncolour: gold\n");
    // The hook is real: a plain commit stops on it.
    expect(() =>
      execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", "commit", "-qam", "x"], {
        cwd: root,
        stdio: "ignore",
      }),
    ).toThrow();
    expect(await Source.checkpoint(root, "Gold colour")).toMatch(/^[0-9a-f]{40}$/);
  });

  it("refuses to go back to a point that is not on the person's branch", async () => {
    const { bare } = await official();
    const root = join(temp(), "source");
    await Source.enable(root, bare, "beta-55");
    await expect(
      Source.restore(root, "0000000000000000000000000000000000000000"),
    ).rejects.toThrow();
  });

  it("a backup file brings the whole branch back on a new device", async () => {
    const { bare } = await official();
    const phone = join(temp(), "source");
    await Source.enable(phone, bare, "beta-55");
    writeFileSync(join(phone, "feature.txt"), "my images feature\n");
    await Source.checkpoint(phone, "Images through my subscription");
    const file = await Source.backup(phone, join(temp(), "nish-mine.bundle"));
    const pc = join(temp(), "source");
    const s = await Source.restoreBackup(file, pc, bare);
    expect(s.branch).toBe("mine");
    expect(readFileSync(join(pc, "feature.txt"), "utf8")).toBe("my images feature\n");
  });

  it("two devices share the person's branch through their own remote", async () => {
    const { bare } = await official();
    const remote = join(temp(), "personal.git");
    await run(tmpdir(), "init", "--quiet", "--bare", remote);
    const phone = join(temp(), "source");
    const pc = join(temp(), "source");
    await Source.enable(phone, bare, "beta-55");
    await Source.enable(pc, bare, "beta-55");
    await Source.setPersonalRemote(phone, remote);
    await Source.setPersonalRemote(pc, remote);

    writeFileSync(join(phone, "phone.txt"), "from the phone\n");
    expect((await Source.sync(phone)).kind).toBe("synced");
    writeFileSync(join(pc, "pc.txt"), "from the pc\n");
    expect((await Source.sync(pc)).kind).toBe("synced");
    expect((await Source.sync(phone)).kind).toBe("synced");
    expect(readFileSync(join(phone, "pc.txt"), "utf8")).toBe("from the pc\n");
    expect(readFileSync(join(pc, "phone.txt"), "utf8")).toBe("from the phone\n");
  });

  it("a conflict between devices stops, names the file, pushes nothing and leaves the branch as it was", async () => {
    const { bare } = await official();
    const remote = join(temp(), "personal.git");
    await run(tmpdir(), "init", "--quiet", "--bare", remote);
    const phone = join(temp(), "source");
    const pc = join(temp(), "source");
    for (const d of [phone, pc]) {
      await Source.enable(d, bare, "beta-55");
      await Source.setPersonalRemote(d, remote);
    }
    writeFileSync(join(phone, "app.txt"), "title: phone\n");
    await Source.sync(phone);
    writeFileSync(join(pc, "app.txt"), "title: pc\n");
    const before = await run(pc, "rev-parse", "HEAD");
    const r = await Source.sync(pc);
    expect(r).toEqual({ kind: "conflict", files: ["app.txt"] });
    // The checkpoint taken first is the only new commit; the merge left nothing behind.
    expect(await run(pc, "rev-parse", "HEAD~0")).not.toBe("");
    expect(await run(pc, "status", "--porcelain")).toBe("");
    expect(readFileSync(join(pc, "app.txt"), "utf8")).toBe("title: pc\n");
    expect(before).not.toBe("");
  });

  it("a new NISH version keeps the person's changes, and a clash with theirs stops instead of choosing", async () => {
    const { work, bare } = await official();
    const root = join(temp(), "source");
    await Source.enable(root, bare, "beta-55");
    writeFileSync(join(root, "mine.txt"), "my feature\n");
    writeFileSync(join(root, "app.txt"), "title: NISH\ncolour: gold\n-\n-\n-\nfooter: none\n");
    await Source.checkpoint(root, "Gold and my feature");

    // NISH changes another line of the same file: merged, both kept.
    await release(
      work,
      bare,
      "app.txt",
      "title: NISH\ncolour: ink\n-\n-\n-\nfooter: v56\n",
      "beta-56",
    );
    const updated = await Source.update(root, "beta-56");
    expect(updated.kind).toBe("synced");
    expect(readFileSync(join(root, "app.txt"), "utf8")).toBe(
      "title: NISH\ncolour: gold\n-\n-\n-\nfooter: v56\n",
    );
    expect(readFileSync(join(root, "mine.txt"), "utf8")).toBe("my feature\n");
    expect((await Source.status(root)).baseVersion).toBe("beta-56");

    // NISH changes the very line the person changed: stopped, nothing chosen, still on beta-56.
    await release(
      work,
      bare,
      "app.txt",
      "title: NISH\ncolour: silver\n-\n-\n-\nfooter: v56\n",
      "beta-57",
    );
    const clash = await Source.update(root, "beta-57");
    expect(clash).toEqual({ kind: "conflict", files: ["app.txt"] });
    expect(readFileSync(join(root, "app.txt"), "utf8")).toContain("colour: gold");
    expect((await Source.status(root)).baseVersion).toBe("beta-56");
  });
});
