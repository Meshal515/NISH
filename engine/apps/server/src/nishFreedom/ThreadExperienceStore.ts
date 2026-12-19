import { createHash, randomUUID } from "node:crypto";
import {
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";

import type {
  NishThreadExperienceDefinition as Definition,
  NishThreadExperienceRpcRequest as Request,
  NishThreadExperienceVersion as Version,
  NishThreadExperienceView as View,
} from "@t3tools/contracts";

type Block = Definition["blocks"][number];
type Response = string | boolean;
type State = {
  current: Version;
  history: readonly Version[];
  responses: Record<string, Response>;
};

const initial: Version = { revision: 0, definition: null, source: "restore" };
const maxHistory = 20;
const stateKey = (block: Block) => `${block.kind}:${block.id}`;

function responseAllowed(block: Block, value: Response) {
  return (
    (block.kind === "toggle" && typeof value === "boolean") ||
    (block.kind === "input" && typeof value === "string" && value.length <= 1000) ||
    (block.kind === "choice" && block.choices.some((option) => option.id === value))
  );
}

function assertDistinct(ids: readonly string[]) {
  if (ids.length !== new Set(ids).size) throw new Error("Use unique stable IDs within each list.");
}

/** The authenticated engine chooses its state directory and exact thread. No path or scope comes from model input. */
export class ThreadExperienceStore {
  private readonly dir: string;

  constructor(dir: string) {
    this.dir = dir;
  }

  private file(threadId: string) {
    const key = createHash("sha256").update(threadId).digest("hex");
    return join(this.dir, `${key}.json`);
  }

  private load(threadId: string): State {
    const path = this.file(threadId);
    if (!existsSync(path)) return { current: initial, history: [], responses: {} };
    return JSON.parse(readFileSync(path, "utf8")) as State;
  }

  /** Synchronous CAS and same-directory atomic rename: the engine cannot interleave read with write. */
  private save(threadId: string, state: State) {
    mkdirSync(this.dir, { recursive: true, mode: 0o700 });
    const path = this.file(threadId);
    const tmp = `${path}.${randomUUID()}.tmp`;
    try {
      writeFileSync(tmp, JSON.stringify(state), { mode: 0o600, flag: "wx" });
      renameSync(tmp, path);
    } finally {
      if (existsSync(tmp)) unlinkSync(tmp);
    }
  }

  layout(threadId: string) {
    return this.load(threadId).current;
  }

  private assertCurrent(state: State, baseRevision: number) {
    if (state.current.revision !== baseRevision)
      throw new Error("The experience changed. Read its current revision and try again.");
  }

  private next(state: State, definition: Definition | null, source: Version["source"]): State {
    const history = [state.current, ...state.history].slice(0, maxHistory);
    // Keep answers for active and restorable blocks only; model revisions cannot overwrite answers.
    const keys = new Set(
      [definition, ...history.map((record) => record.definition)]
        .flatMap((item) => item?.blocks ?? [])
        .filter((block) => block.kind !== "text" && block.kind !== "heading")
        .map(stateKey),
    );
    return {
      current: { revision: state.current.revision + 1, definition, source },
      history,
      responses: Object.fromEntries(
        Object.entries(state.responses).filter(([key]) => keys.has(key)),
      ),
    };
  }

  revise(threadId: string, baseRevision: number, definition: Definition): Version {
    assertDistinct(definition.blocks.map((block) => block.id));
    for (const block of definition.blocks)
      if (block.kind === "choice") assertDistinct(block.choices.map((option) => option.id));
    const interactiveIds = new Set(
      definition.blocks
        .filter((block) => block.kind !== "text" && block.kind !== "heading")
        .map((block) => block.id),
    );
    assertDistinct((definition.commands ?? []).map((command) => command.id));
    for (const command of definition.commands ?? []) {
      assertDistinct(command.inputs);
      if (command.inputs.some((id) => !interactiveIds.has(id)))
        throw new Error("Experience commands may reference only the declared interactive inputs.");
    }
    const state = this.load(threadId);
    this.assertCurrent(state, baseRevision);
    const next = this.next(state, definition, "model");
    this.save(threadId, next);
    return next.current;
  }

  private view(state: State): View {
    const responses = (state.current.definition?.blocks ?? []).flatMap((block) => {
      const value = state.responses[stateKey(block)];
      return value !== undefined && responseAllowed(block, value)
        ? [[block.id, value] as const]
        : [];
    });
    return {
      current: state.current,
      history: state.history.map((version) => ({
        revision: version.revision,
        label: version.definition?.title ?? "Chat",
      })),
      responses: Object.fromEntries(responses),
    };
  }

  operate(input: Request): View {
    const state = this.load(input.threadId);
    if (input.type === "read") return this.view(state);
    this.assertCurrent(state, input.baseRevision);
    if (input.type === "restore") {
      const target = state.history.find((version) => version.revision === input.targetRevision);
      if (!target) throw new Error("This revision is no longer available.");
      const next = this.next(state, target.definition, "restore");
      this.save(input.threadId, next);
      return this.view(next);
    }
    const block = state.current.definition?.blocks.find(({ id }) => id === input.blockId);
    if (!block || block.kind === "heading" || block.kind === "text")
      throw new Error("This block does not accept responses.");
    const key = stateKey(block);
    const saved = state.responses[key];
    const current = saved !== undefined && responseAllowed(block, saved) ? saved : null;
    if (current !== input.previous)
      throw new Error("Your response changed on another view. Refresh and retry.");
    if (input.value !== null && !responseAllowed(block, input.value))
      throw new Error("This response is not supported by the current block.");
    const next: State = { ...state, responses: { ...state.responses } };
    if (input.value === null) delete next.responses[key];
    else next.responses[key] = input.value;
    this.save(input.threadId, next);
    return this.view(next);
  }
}
