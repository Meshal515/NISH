// NISH Freedom's requests: a model asks for a change to NISH itself (an MCP tool records it, with fixed arguments);
// the person approves or denies it from NISH's own screen (the nish.freedom RPC, which needs full access); only then
// does the server run it, exactly as recorded. Requests survive an engine restart.
import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";

import type {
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
      return;
    }
    case "returnToOfficial":
    case "sync":
      return;
  }
}

export class Freedom {
  readonly #file: string;
  #pending: NishFreedomRequestRecord[];
  readonly paths: FreedomPaths;
  readonly #restart: () => void;

  constructor(
    paths: FreedomPaths = defaultPaths(),
    restart: () => void = () => EngineSwitch.requestRestart(),
  ) {
    this.paths = paths;
    this.#restart = restart;
    this.#file = join(paths.dir, "requests.json");
    this.#pending = existsSync(this.#file)
      ? (JSON.parse(readFileSync(this.#file, "utf8")) as NishFreedomRequestRecord[])
      : [];
  }

  #save(): void {
    mkdirSync(this.paths.dir, { recursive: true });
    const temp = `${this.#file}.tmp`;
    writeFileSync(temp, JSON.stringify(this.#pending, null, 2));
    renameSync(temp, this.#file);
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
    return this.#run(request.action, request.args);
  }

  async #run(action: NishFreedomAction, args: Readonly<Record<string, string>>): Promise<string> {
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
        this.#restart();
        return `Build ${args.id} applied. NISH restarts in a moment; if it does not come up, it returns to the official engine by itself.`;
      }
      case "returnToOfficial":
        EngineSwitch.returnToOfficial(this.paths.dir);
        this.#restart();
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
        const r = await Source.sync(source);
        return r.kind === "synced"
          ? "Your devices now share the same copy."
          : `Stopped: this device and another changed the same lines in ${r.files.join(", ")}. Nothing was sent.`;
      }
      case "setRemote":
        await Source.setPersonalRemote(source, args.url!);
        return "Your copy now keeps itself in your own repository.";
    }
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
    };
  }
}
