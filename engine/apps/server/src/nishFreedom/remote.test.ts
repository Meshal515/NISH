// The person's own repository over HTTP, as GitHub serves it: git's own http-backend behind a server that turns away
// any request without the key. Sync and share must reach it with the key, and leave the key nowhere on disk.
import { spawn } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vite-plus/test";

import * as Source from "./source.ts";

const temp = () => mkdtempSync(join(tmpdir(), "nish-remote-"));
const run = async (cwd: string, ...args: string[]) => {
  const r = await Source.git(cwd, args);
  if (r.code !== 0) throw new Error(`${args.join(" ")}: ${r.err}`);
  return r.out;
};

const servers: Server[] = [];
afterAll(() => servers.forEach((server) => server.close()));

/** Repositories under `root`, served over HTTP; only requests carrying `token` reach git. */
async function gitServer(root: string, token: string) {
  const expected = `basic ${Buffer.from(`x-access-token:${token}`).toString("base64")}`;
  const seen: string[] = [];
  const server = createServer((req, res) => {
    const auth = req.headers.authorization ?? "";
    seen.push(auth);
    if (auth.toLowerCase() !== expected.toLowerCase()) {
      res.writeHead(401, { "WWW-Authenticate": 'Basic realm="git"' }).end();
      return;
    }
    const url = new URL(req.url ?? "/", "http://localhost");
    const cgi = spawn("git", ["http-backend"], {
      env: {
        ...process.env,
        GIT_PROJECT_ROOT: root,
        GIT_HTTP_EXPORT_ALL: "1",
        REMOTE_USER: "person",
        REMOTE_ADDR: "127.0.0.1",
        REQUEST_METHOD: req.method ?? "GET",
        PATH_INFO: url.pathname,
        QUERY_STRING: url.search.slice(1),
        CONTENT_TYPE: req.headers["content-type"] ?? "",
        HTTP_CONTENT_ENCODING: String(req.headers["content-encoding"] ?? ""),
      },
    });
    req.pipe(cgi.stdin);
    let head = Buffer.alloc(0);
    let sent = false;
    cgi.stdout.on("data", (chunk: Buffer) => {
      if (sent) return void res.write(chunk);
      head = Buffer.concat([head, chunk]);
      const end = head.indexOf("\r\n\r\n");
      if (end < 0) return;
      sent = true;
      let status = 200;
      const headers: Record<string, string> = {};
      for (const line of head.subarray(0, end).toString().split("\r\n")) {
        const at = line.indexOf(":");
        const [name, value] = [line.slice(0, at), line.slice(at + 1).trim()];
        if (name.toLowerCase() === "status") status = Number.parseInt(value, 10);
        else headers[name] = value;
      }
      res.writeHead(status, headers);
      res.write(head.subarray(end + 4));
    });
    cgi.stdout.on("end", () => res.end());
  });
  servers.push(server);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  const port = typeof address === "object" && address ? address.port : 0;
  return { seen, url: (name: string) => `http://127.0.0.1:${port}/${name}` };
}

/** NISH's official repository at a release, and the person's copy of it with an empty repository of their own. */
async function copyWithRemote() {
  const dir = temp();
  const work = join(dir, "work");
  await run(dir, "init", "--quiet", "--initial-branch=main", work);
  writeFileSync(join(work, "app.txt"), "title: NISH\n");
  await run(work, "add", ".");
  await run(work, "commit", "--quiet", "-m", "Beta 55");
  await run(work, "tag", "beta-55");
  const official = join(dir, "official.git");
  await run(dir, "clone", "--quiet", "--bare", work, official);
  const served = join(dir, "served");
  await run(dir, "init", "--quiet", "--bare", join(served, "personal.git"));
  const root = join(dir, "source");
  await Source.enable(root, official, "beta-55");
  return { root, served, personal: join(served, "personal.git") };
}

describe("the person's own repository", () => {
  it("is reached with their key, sent only as a header, and the key is left nowhere in the copy", async () => {
    const token = "github_pat_test0123456789";
    const { root, served, personal } = await copyWithRemote();
    const server = await gitServer(served, token);
    const url = server.url("personal.git");
    await Source.setPersonalRemote(root, url);
    writeFileSync(join(root, "mine.txt"), "my change\n");

    await expect(Source.sync(root)).rejects.toThrow(/git fetch failed/);
    expect((await Source.sync(root, { url, token })).kind).toBe("synced");
    expect(await run(personal, "rev-parse", "mine")).toBe(await run(root, "rev-parse", "HEAD"));
    expect(readFileSync(join(root, ".git", "config"), "utf8")).not.toContain(token);
    expect(server.seen.filter((auth) => auth !== "").length).toBeGreaterThan(0);
    // A key given for one address is not sent to another.
    expect(Source.authEnv({ url, token }).GIT_CONFIG_KEY_0).toBe(`http.${url}.extraheader`);
  });

  it("shares only the chosen change, on the official version, without touching the copy", async () => {
    const token = "k";
    const { root, served, personal } = await copyWithRemote();
    const server = await gitServer(served, token);
    const url = server.url("personal.git");
    await Source.setPersonalRemote(root, url);
    writeFileSync(join(root, "personal-colour.txt"), "gold\n");
    const personalTweak = (await Source.checkpoint(root, "My colour"))!;
    writeFileSync(join(root, "images.txt"), "an images feature\n");
    const feature = (await Source.checkpoint(root, "Images"))!;
    const head = await run(root, "rev-parse", "HEAD");

    const shared = await Source.share(root, {
      name: "images",
      commits: [feature],
      auth: { url, token },
    });
    expect(shared).toEqual({ kind: "shared", branch: "share/images", files: ["images.txt"] });
    expect(await run(personal, "ls-tree", "--name-only", "share/images")).toBe(
      "app.txt\nimages.txt",
    );
    expect(await run(personal, "log", "--format=%s", "share/images")).toBe("Images\nBeta 55");
    // The copy is as it was: same head, nothing unsaved, no second worktree left behind.
    expect(await run(root, "rev-parse", "HEAD")).toBe(head);
    expect(await run(root, "status", "--porcelain")).toBe("");
    expect((await run(root, "worktree", "list")).split("\n")).toHaveLength(1);
    expect(personalTweak).not.toBe(feature);
  });

  it("stops when a chosen change needs one left out, and sends nothing", async () => {
    const { root, served, personal } = await copyWithRemote();
    const server = await gitServer(served, "k");
    const url = server.url("personal.git");
    await Source.setPersonalRemote(root, url);
    writeFileSync(join(root, "images.txt"), "first\n");
    await Source.checkpoint(root, "Images");
    writeFileSync(join(root, "images.txt"), "first\nbetter\n");
    const better = (await Source.checkpoint(root, "Better images"))!;

    const r = await Source.share(root, {
      name: "better",
      commits: [better],
      auth: { url, token: "k" },
    });
    expect(r).toMatchObject({ kind: "conflict", commit: better, files: ["images.txt"] });
    expect((await Source.git(personal, ["rev-parse", "--verify", "share/better"])).code).not.toBe(
      0,
    );
    expect((await Source.git(root, ["rev-parse", "--verify", "share/better"])).code).not.toBe(0);
    expect((await run(root, "worktree", "list")).split("\n")).toHaveLength(1);
  });

  it("refuses to share anything but the person's own commits", async () => {
    const { root } = await copyWithRemote();
    const official = await run(root, "rev-parse", "HEAD");
    await expect(Source.share(root, { name: "x", commits: [official] })).rejects.toThrow(
      /not one of your own changes/,
    );
  });
});
