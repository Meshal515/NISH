// NISH Freedom's requests: a model asks for a change to NISH itself (an MCP tool records it, with fixed arguments);
// the person approves or denies it from NISH's own screen (the nish.freedom RPC, which needs full access); only then
// does the server run it, exactly as recorded. Requests survive an engine restart.
import { randomUUID } from "node:crypto";
import {
  existsSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { dirname, join, resolve } from "node:path";

import type {
  NishFreedomDoneRecord,
  NishFreedomAction,
  NishFreedomRequestRecord,
  NishFreedomStatus,
} from "@t3tools/contracts";

import * as EngineSwitch from "./engineSwitch.ts";
import * as Source from "./source.ts";

export interface FreedomPaths {
  readonly dir: string;
  readonly source: string;
  readonly builds: string;
  readonly backups: string;
  readonly official: string;
  /** The engine file this process runs, to read the commit it was built from. */
  readonly runningEngine: string;
  /** Where request_secret saves a key as an owner-only file: the only place setRemote takes one from. */
  readonly secretFiles?: string;
}

export const defaultPaths = (env: NodeJS.ProcessEnv = process.env): FreedomPaths => {
  const dir = EngineSwitch.freedomDir(env);
  return {
    dir,
    source: env.NISH_FREEDOM_SOURCE ?? join(dir, "source"),
    builds: join(dir, "builds"),
    backups: join(dir, "backups"),
    official: env.NISH_OFFICIAL_REPO ?? "https://github.com/Meshal515/NISH.git",
    runningEngine: resolve(process.argv[1] ?? ""),
  };
};

export class FreedomError extends Error {}

const publicEntry = ({ plan: _plan, ...entry }: DoneEntry): NishFreedomDoneRecord => entry;

/** A key file from request_secret: a small plain file (no link), one printable line, so it cannot bend a header. */
function readKey(file: string): string {
  const stat = lstatSync(file);
  if (!stat.isFile() || stat.size > 4096)
    throw new FreedomError("That key file is not a saved key.");
  const token = readFileSync(file, "utf8").trim();
  if (!/^[\x21-\x7e]{1,4000}$/.test(token))
    throw new FreedomError("That key file is not a saved key.");
  return token;
}

/** The pull request page for a share, when both repositories are on GitHub. */
export function compareLink(
  official: string,
  personal: string | null,
  branch: string,
): string | null {
  const repo = (url: string | null) =>
    url?.match(/^https:\/\/github\.com\/([\w.-]+)\/([\w.-]+?)(?:\.git)?\/?$/)?.slice(1, 3) ?? null;
  const [to, from] = [repo(official), repo(personal)];
  if (!to || !from) return null;
  return `https://github.com/${to[0]}/${to[1]}/compare/main...${from[0]}:${from[1]}:${branch}?expand=1`;
}

/** The commit the running engine was built from (engine/nish/engine/stage.mjs writes it beside dist/). */
export function buildCommit(runningEngine: string): string | null {
  const file = join(dirname(dirname(runningEngine)), "build-commit");
  if (!existsSync(file)) return null;
  const commit = readFileSync(file, "utf8").trim();
  return /^[0-9a-f]{40}$/.test(commit) ? commit : null;
}

const inside = (child: string, parent: string) => resolve(child).startsWith(resolve(parent) + "/");

/** Checks a request's arguments when it is asked for, so an approval can only run something sound. */
export function validate(
  action: NishFreedomAction,
  args: Readonly<Record<string, string>>,
  paths: FreedomPaths,
): void {
  const need = (key: string) => {
    const value = args[key];
    if (!value) throw new FreedomError(`${action} needs ${key}.`);
    return value;
  };
  switch (action) {
    case "enable":
      if (args.version !== undefined && !/^[\w.\-/]{1,100}$/.test(args.version))
        throw new FreedomError("Odd version.");
      return;
    case "apply": {
      const built = need("built");
      if (!inside(built, paths.builds) && !inside(built, paths.source)) {
        throw new FreedomError("A build is applied only from Freedom's own folders.");
      }
      if (!/^[a-z0-9][a-z0-9._-]{0,63}$/.test(need("id")))
        throw new FreedomError("A build id is short and plain.");
      return;
    }
    case "restore":
      if (!/^[0-9a-f]{7,40}$/.test(need("point")))
        throw new FreedomError("A restore point is a commit.");
      return;
    case "update":
      if (!/^[\w.\-/]{1,100}$/.test(need("version"))) throw new FreedomError("Odd version.");
      return;
    case "setRemote": {
      const url = need("url");
      // Credentials never go in a URL: they would sit in git's config in plain text.
      if (/\/\/[^/]*@/.test(url))
        throw new FreedomError("Put no password or token in the address.");
      if (!/^(https:\/\/|git@|\/)/.test(url))
        throw new FreedomError("Use an https address, git@, or a folder.");
      if (args.tokenFile !== undefined) {
        if (!url.startsWith("https://"))
          throw new FreedomError("A key goes only with an https address.");
        if (!paths.secretFiles || !inside(args.tokenFile, paths.secretFiles))
          throw new FreedomError("A key is taken only from a file request_secret saved.");
      }
      return;
    }
    case "share": {
      if (!/^[a-z0-9][a-z0-9-]{0,40}$/.test(need("name")))
        throw new FreedomError("A share name is short, lower-case and plain.");
      const commits = need("commits").split(",");
      if (commits.length > 50 || !commits.every((c) => /^[0-9a-f]{7,40}$/.test(c)))
        throw new FreedomError("commits are your own commits, separated by commas.");
      return;
    }
    case "returnToOfficial":
    case "sync":
      return;
  }
}

/**
 * The owner's rule for full access (docs/nish/FULL-ACCESS-STUDY-2026-12-18.md): what can be undone runs at once and is
 * reported with an undo; what sends the person's work or a key out of the device waits for them.
 */
const NEEDS_APPROVAL: ReadonlySet<NishFreedomAction> = new Set(["sync", "share", "setRemote"]);
export const needsApproval = (action: NishFreedomAction): boolean => NEEDS_APPROVAL.has(action);

/** How a done change is undone: back to the engine that ran before it, or the copy back to a point. */
type UndoPlan =
  | { readonly kind: "engine"; readonly engine: string | null }
  | { readonly kind: "point"; readonly point: string };
type DoneEntry = NishFreedomDoneRecord & { readonly plan?: UndoPlan };

export class Freedom {
  readonly #file: string;
  readonly #doneFile: string;
  #pending: NishFreedomRequestRecord[];
  #done: DoneEntry[];
  readonly paths: FreedomPaths;
  readonly #restart: () => void;

  constructor(
    paths: FreedomPaths = defaultPaths(),
    restart: () => void = () => EngineSwitch.requestRestart(),
  ) {
    this.paths = paths;
    this.#restart = restart;
    this.#file = join(paths.dir, "requests.json");
    this.#doneFile = join(paths.dir, "done.json");
    this.#pending = existsSync(this.#file)
      ? (JSON.parse(readFileSync(this.#file, "utf8")) as NishFreedomRequestRecord[])
      : [];
    this.#done = existsSync(this.#doneFile)
      ? (JSON.parse(readFileSync(this.#doneFile, "utf8")) as DoneEntry[])
      : [];
  }

  #save(): void {
    mkdirSync(this.paths.dir, { recursive: true });
    for (const [file, value] of [
      [this.#file, this.#pending],
      [this.#doneFile, this.#done],
    ] as const) {
      const temp = `${file}.tmp`;
      writeFileSync(temp, JSON.stringify(value, null, 2));
      renameSync(temp, file);
    }
  }

  /**
   * A model's change in full access: one that can be undone runs now and is reported with its undo; one that sends
   * the person's work or a key out is recorded for them to approve. `restart` replaces the engine restart, so a
   * model's own turn can finish first.
   */
  async run(input: {
    readonly action: NishFreedomAction;
    readonly summary: string;
    readonly args?: Readonly<Record<string, string>>;
    readonly by?: string | null;
    readonly restart?: () => void;
  }): Promise<
    | { readonly kind: "asked"; readonly request: NishFreedomRequestRecord }
    | { readonly kind: "done"; readonly entry: NishFreedomDoneRecord }
  > {
    if (needsApproval(input.action)) {
      return {
        kind: "asked",
        request: this.ask({ ...input, askedBy: input.by ?? null }),
      };
    }
    const args = { ...input.args };
    validate(input.action, args, this.paths);
    const entry = await this.#perform(
      input.action,
      input.summary.slice(0, 2000),
      args,
      input.by ?? null,
      input.restart ?? this.#restart,
    );
    return { kind: "done", entry: publicEntry(entry) };
  }

  /** The undo button: brings back the engine or the copy as it was before that change. Once. */
  async undo(id: string, restart: () => void = this.#restart): Promise<string> {
    const entry = this.#done.find((e) => e.id === id);
    if (!entry) throw new FreedomError("No such change.");
    if (entry.undo !== "available" || !entry.plan)
      throw new FreedomError(
        entry.undo === "used" ? "Already undone." : "That change has no undo.",
      );
    let result: string;
    if (entry.plan.kind === "engine") {
      const engine = entry.plan.engine;
      if (engine && existsSync(engine)) {
        EngineSwitch.activate(engine, this.paths.dir);
        result = "NISH goes back to the build it ran before; it restarts in a moment.";
      } else {
        EngineSwitch.returnToOfficial(this.paths.dir);
        result = "NISH goes back to the official engine; it restarts in a moment.";
      }
      restart();
    } else {
      await Source.restore(this.paths.source, entry.plan.point);
      result = `Your copy is back as it was before (${entry.plan.point.slice(0, 8)}).`;
    }
    this.#done = this.#done.map((e) => (e.id === id ? { ...e, undo: "used" } : e));
    this.#save();
    return result;
  }

  async #perform(
    action: NishFreedomAction,
    summary: string,
    args: Readonly<Record<string, string>>,
    by: string | null,
    restart: () => void,
  ): Promise<DoneEntry> {
    const plan = await this.#undoPlan(action);
    const result = await this.#run(action, args, restart);
    // A stopped update changed nothing, so there is nothing to undo.
    const undone = plan && !result.startsWith("Stopped") ? plan : undefined;
    const entry: DoneEntry = {
      id: randomUUID(),
      action,
      summary,
      args,
      result,
      at: new Date().toISOString(),
      by,
      undo: undone ? "available" : "none",
      ...(undone ? { plan: undone } : {}),
    };
    this.#done = [entry, ...this.#done].slice(0, 30);
    this.#save();
    return entry;
  }

  async #undoPlan(action: NishFreedomAction): Promise<UndoPlan | undefined> {
    switch (action) {
      case "apply":
        return { kind: "engine", engine: EngineSwitch.engineState(this.paths.dir).active };
      case "returnToOfficial": {
        const engine = EngineSwitch.engineState(this.paths.dir).active;
        return engine ? { kind: "engine", engine } : undefined;
      }
      case "restore":
      case "update": {
        const head = (await Source.status(this.paths.source)).head;
        return head ? { kind: "point", point: head } : undefined;
      }
      default:
        return undefined;
    }
  }

  /** A model's request, recorded for the person. It changes nothing until they approve it. */
  ask(input: {
    readonly action: NishFreedomAction;
    readonly summary: string;
    readonly args?: Readonly<Record<string, string>>;
    readonly askedBy?: string | null;
  }): NishFreedomRequestRecord {
    const args = { ...input.args };
    validate(input.action, args, this.paths);
    const record: NishFreedomRequestRecord = {
      id: randomUUID(),
      action: input.action,
      summary: input.summary.slice(0, 2000),
      args,
      askedAt: new Date().toISOString(),
      askedBy: input.askedBy ?? null,
    };
    this.#pending = [...this.#pending, record];
    this.#save();
    return record;
  }

  deny(id: string): void {
    if (!this.#pending.some((r) => r.id === id)) throw new FreedomError("No such request.");
    this.#pending = this.#pending.filter((r) => r.id !== id);
    this.#save();
  }

  /** The person approved: runs the request exactly as recorded, then forgets it. */
  async approve(id: string): Promise<string> {
    const request = this.#pending.find((r) => r.id === id);
    if (!request) throw new FreedomError("No such request.");
    this.#pending = this.#pending.filter((r) => r.id !== id);
    this.#save();
    validate(request.action, request.args, this.paths);
    const entry = await this.#perform(
      request.action,
      request.summary,
      request.args,
      request.askedBy,
      this.#restart,
    );
    return entry.result;
  }

  async #run(
    action: NishFreedomAction,
    args: Readonly<Record<string, string>>,
    restart: () => void = this.#restart,
  ): Promise<string> {
    const { source } = this.paths;
    switch (action) {
      case "enable": {
        const version = args.version ?? buildCommit(this.paths.runningEngine);
        if (!version)
          throw new FreedomError("This engine does not record its version; ask with one.");
        await Source.enable(source, this.paths.official, version);
        return `Your copy of NISH is ready at ${version.slice(0, 12)}, on your own branch.`;
      }
      case "apply": {
        await Source.checkpoint(source, `Applied build ${args.id}`).catch(() => null);
        const engine = EngineSwitch.stageEngine({
          built: args.built!,
          id: args.id!,
          dir: this.paths.dir,
          move: inside(args.built!, this.paths.builds),
        });
        EngineSwitch.activate(engine, this.paths.dir);
        restart();
        return `Build ${args.id} applied. NISH restarts in a moment; if it does not come up, it returns to the official engine by itself.`;
      }
      case "returnToOfficial":
        EngineSwitch.returnToOfficial(this.paths.dir);
        restart();
        return "Back to the official engine. Your builds and your copy are kept.";
      case "restore": {
        const head = await Source.restore(source, args.point!);
        return `Your copy is back at ${args.point!.slice(0, 8)} (now ${head.slice(0, 8)}); later work stays in its history.`;
      }
      case "update": {
        const r = await Source.update(source, args.version!);
        return r.kind === "synced"
          ? `NISH ${args.version} merged into your copy; your changes stay.`
          : `Stopped: NISH ${args.version} and your changes touch the same lines in ${r.files.join(", ")}. Nothing was changed.`;
      }
      case "sync": {
        const r = await Source.sync(source, await this.#auth());
        return r.kind === "synced"
          ? "Your devices now share the same copy."
          : `Stopped: this device and another changed the same lines in ${r.files.join(", ")}. Nothing was sent.`;
      }
      case "setRemote": {
        const token = args.tokenFile ? readKey(args.tokenFile) : null;
        await Source.setPersonalRemote(source, args.url!);
        // A key belongs to one address: a new address without one drops the old key.
        rmSync(this.#authFile, { force: true });
        if (token) {
          mkdirSync(this.paths.dir, { recursive: true });
          writeFileSync(this.#authFile, JSON.stringify({ url: args.url, token }), { mode: 0o600 });
        }
        return token
          ? "Your copy now keeps itself in your own repository, with the key you gave for it."
          : "Your copy now keeps itself in your own repository.";
      }
      case "share": {
        const r = await Source.share(source, {
          name: args.name!,
          commits: args.commits!.split(","),
          ...(await this.#authOption()),
        });
        if (r.kind === "conflict")
          return `Stopped: ${r.commit.slice(0, 8)} needs a change you did not choose (${r.files.join(", ")}). Nothing was sent.`;
        const link = compareLink(
          this.paths.official,
          (await Source.status(source)).personalRemote,
          r.branch,
        );
        return `Shared as ${r.branch} in your repository (${r.files.length} files).${link ? ` Open the request to NISH: ${link}` : ""}`;
      }
    }
  }

  get #authFile(): string {
    return join(this.paths.dir, "remote-auth.json");
  }

  /** The key for the personal remote, only while it is the address the key was given for. */
  async #auth(): Promise<Source.RemoteAuth | undefined> {
    if (!existsSync(this.#authFile)) return undefined;
    const auth = JSON.parse(readFileSync(this.#authFile, "utf8")) as Source.RemoteAuth;
    const remote = (await Source.status(this.paths.source)).personalRemote;
    return remote === auth.url ? auth : undefined;
  }

  async #authOption(): Promise<{ auth?: Source.RemoteAuth }> {
    const auth = await this.#auth();
    return auth ? { auth } : {};
  }

  async backup(): Promise<string> {
    const file = join(
      this.paths.backups,
      `nish-mine-${new Date().toISOString().replace(/[:.]/g, "-")}.bundle`,
    );
    return Source.backup(this.paths.source, file);
  }

  async checkpoint(message: string): Promise<string | null> {
    return Source.checkpoint(this.paths.source, message.slice(0, 200));
  }

  async status(): Promise<NishFreedomStatus> {
    const source = await Source.status(this.paths.source);
    const engine = EngineSwitch.engineState(this.paths.dir, this.paths.runningEngine);
    return {
      source,
      engine: {
        runningOwnBuild: engine.runningOwnBuild,
        active: engine.active,
        setAside: engine.setAside,
      },
      buildCommit: buildCommit(this.paths.runningEngine),
      pending: this.#pending,
      done: this.#done.map(publicEntry),
    };
  }
}
