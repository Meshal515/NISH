import type {
  CanvasDrawing,
  CanvasRequest,
  CanvasRestore,
  EnvironmentId,
} from "@t3tools/contracts";
import { useRef, useState } from "react";
import { uid, useCanvas } from "./client";
import { rebase } from "./geometry";

export type Edit = Extract<CanvasRequest, { type: "edit" }>["change"];
export const drawingOf = (w: Pick<CanvasRestore, "nodes" | "edges" | "texts">): CanvasDrawing => ({
  type: "drawing",
  nodes: w.nodes,
  edges: w.edges,
  texts: w.texts ?? [],
});
/** Tries for about three minutes before saying the change is lost. */
const TRIES = 40;
const pause = (ms: number) => new Promise((done) => window.setTimeout(done, ms));

/** The answer to a save can be lost on the way. These changes say themselves whether they landed. */
function landed(change: Edit, w: CanvasRestore) {
  if (change.type === "register") return w.agents.some((a) => a.agentId === change.agentId);
  if (change.type === "upload") return !!w.files?.some((f) => f.refId === change.refId);
  if (change.type === "vaultRef") return w.vaultRefs.some((r) => r.refId === change.value.refId);
  return false;
}

/**
 * One board shared by a person and its agents. The drawing on screen is what the engine has plus the changes still
 * on their way, one after another. A change made on an older board is put on the newest one and sent again.
 */
export function useBoard(
  initial: CanvasRestore,
  environmentId: EnvironmentId,
  deviceId: string,
  refused: () => void,
) {
  const call = useCanvas(environmentId);
  const projectId = initial.project.projectId;
  const [record, setRecord] = useState(initial);
  const [drawing, setDrawing] = useState(() => drawingOf(initial));
  const [connection, setConnection] = useState<"ok" | "retrying" | "lost">("ok");
  const [arrivals, setArrivals] = useState<readonly string[]>([]);
  const latest = useRef(drawing);
  const saved = useRef(initial);
  const pending = useRef<Promise<unknown>>(Promise.resolve());
  const lost = useRef(false);
  const syncing = useRef(false);

  function show(next: CanvasDrawing) {
    latest.current = next;
    setDrawing(next);
  }
  function adopt(w: CanvasRestore) {
    const old = saved.current;
    const known = new Set([...old.nodes, ...latest.current.nodes].map((n) => n.nodeId));
    const added = w.nodes.filter((n) => !known.has(n.nodeId)).map((n) => n.nodeId);
    if (added.length) setArrivals((before) => [...before, ...added]);
    show(rebase(drawingOf(old), latest.current, drawingOf(w)));
    saved.current = w;
    setRecord(w);
  }
  function save(change: Edit, base: CanvasDrawing = latest.current): Promise<boolean> {
    const send = async () => {
      for (let attempt = 1; attempt <= TRIES && !lost.current; attempt++) {
        const request = {
          type: "edit" as const,
          projectId,
          deviceId,
          idempotencyKey: uid(),
          version: saved.current.version,
          change:
            change.type === "drawing" ? rebase(base, change, drawingOf(saved.current)) : change,
        };
        // The same key again answers with what it did the first time.
        const answer = (await call(request)) ?? (await call(request));
        if (answer?.type === "open") {
          setConnection("ok");
          adopt(answer.workspace);
          return true;
        }
        const now = await call({ type: "open", projectId, deviceId });
        if (now?.type !== "open") {
          setConnection("retrying");
          await pause(Math.min(5000, 700 * attempt));
          continue;
        }
        setConnection("ok");
        const moved = now.workspace.version > saved.current.version;
        if (moved) adopt(now.workspace);
        if (landed(change, saved.current)) return true;
        if (moved) continue;
        // The board did not change under it, so the engine said no. Show what is really there.
        show(drawingOf(saved.current));
        refused();
        return false;
      }
      lost.current = true;
      setConnection("lost");
      return false;
    };
    const done = pending.current.then(send, send);
    pending.current = done;
    return done;
  }
  /** Brings in what the team changed, after what is still being saved. */
  function sync(version: number) {
    if (version <= saved.current.version || syncing.current || lost.current) return;
    syncing.current = true;
    pending.current = pending.current
      .then(async () => {
        if (version <= saved.current.version) return;
        const now = await call({ type: "open", projectId, deviceId });
        if (now?.type === "open" && now.workspace.version > saved.current.version)
          adopt(now.workspace);
      })
      .finally(() => {
        syncing.current = false;
      });
  }
  return {
    call,
    record,
    drawing,
    latest,
    saved,
    pending,
    lost,
    connection,
    arrivals,
    seen: () => setArrivals([]),
    show,
    save,
    sync,
  };
}
