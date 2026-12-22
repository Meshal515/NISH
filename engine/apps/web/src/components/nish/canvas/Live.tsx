/* oxlint-disable shadcn/no-unknown-classes -- Canvas styles are scoped in canvas.css. */
import { useEffect, useEffectEvent, useState } from "react";
import {
  AtSign,
  BookOpen,
  Brain,
  Search,
  PenLine,
  FilePenLine,
  FlaskConical,
  Terminal,
  Users,
  Hourglass,
  ListChecks,
  Archive,
  ArrowLeftRight,
} from "lucide-react";
import type {
  CanvasActivity,
  CanvasResult,
  CanvasSignal,
  CanvasNode,
  CanvasEdge,
  EnvironmentId,
  CanvasRestore,
} from "@t3tools/contracts";
import { useThreadShells } from "../../../state/entities";
import { device, tr, useCanvas } from "./client";
import { route } from "./geometry";
import { Sheet } from "./Pages";
import { useAgentChat } from "./route";
const labels = {
  reading: [BookOpen, tr("يقرأ", "Reading")],
  searching: [Search, tr("يبحث", "Searching")],
  thinking: [Brain, tr("يفكّر", "Thinking")],
  writing: [PenLine, tr("يكتب", "Writing")],
  editing: [FilePenLine, tr("يعدّل", "Editing")],
  testing: [FlaskConical, tr("يختبر", "Testing")],
  running: [Terminal, tr("ينفّذ", "Running")],
  delegating: [Users, tr("يفوّض", "Delegating")],
  waiting: [Hourglass, tr("ينتظر", "Waiting")],
  planning: [ListChecks, tr("يخطّط", "Planning")],
  summarizing: [Archive, tr("يلخّص", "Summarizing")],
  handoff: [ArrowLeftRight, tr("يسلّم", "Handoff")],
} as const;
export function Activity({ kind }: { kind: CanvasActivity }) {
  const [Icon, text] = labels[kind];
  return (
    <span className="inline-flex items-center gap-1 text-xs font-medium text-foreground">
      <Icon size={14} />
      {text}
    </span>
  );
}
type Live = Extract<CanvasResult, { type: "live" }>;
export type Action = Live["activity"][number];
export type DelegatedStatus = NonNullable<Live["delegated"]>[number];
export type Said = NonNullable<Live["said"]>[number];
type Flight = { signal: CanvasSignal; until: number };
const shown = new Map<string, number>();
export function useLive(
  environmentId: EnvironmentId,
  projectId: string,
  members: CanvasRestore["agents"],
  changed: (v: number) => void,
) {
  const refreshBoard = useEffectEvent(changed);
  const enabled = members.length > 0;
  const ids = new Set(members.map((a) => a.threadId));
  const shells = useThreadShells(enabled).filter(
    (t) => t.environmentId === environmentId && ids.has(t.id),
  );
  const active = shells.some((t) => t.runtime?.status === "running");
  const call = useEffectEvent(useCanvas(environmentId));
  const [actions, set] = useState<Live["activity"]>([]);
  const [delegated, setDelegated] = useState<readonly DelegatedStatus[]>([]);
  const [said, hear] = useState<readonly Said[]>([]);
  const [flights, move] = useState<Flight[]>([]);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- sample committed projections only while the board is visible
  useEffect(() => {
    if (!enabled) return;
    let disposed = false,
      loading = false,
      timer: number | undefined;
    const refresh = async () => {
      window.clearTimeout(timer);
      if (document.hidden || disposed || loading) return;
      loading = true;
      const result = await call({ type: "live", projectId, deviceId: device() }).catch(() => null);
      loading = false;
      if (disposed || document.hidden) return;
      const live = result?.type === "live" ? result : null;
      if (live?.version !== undefined) refreshBoard(live.version);
      const next = live?.activity ?? [];
      const nextDelegated = live?.delegated ?? [];
      setDelegated((old) =>
        old.length === nextDelegated.length &&
        old.every(
          (row, i) =>
            row.agentId === nextDelegated[i]?.agentId &&
            row.status === nextDelegated[i]?.status &&
            row.result === nextDelegated[i]?.result,
        )
          ? old
          : nextDelegated,
      );
      set((old) =>
        old.length === next.length &&
        old.every(
          (a, i) =>
            a.agentId === next[i]?.agentId &&
            a.runId === next[i]?.runId &&
            a.kind === next[i]?.kind,
        )
          ? old
          : next,
      );
      if (live)
        hear((old) => {
          const words = live.said ?? [];
          return old.length === words.length &&
            old.every((s, i) => s.messageId === words[i]?.messageId)
            ? old
            : words;
        });
      const now = Date.now();
      for (const [key, expiry] of shown) if (now >= expiry) shown.delete(key);
      const incoming: Flight[] = [];
      for (const signal of live?.signals ?? []) {
        const key = JSON.stringify([environmentId, projectId, signal.messageId]);
        if (shown.has(key)) continue;
        shown.set(key, now + 60000);
        incoming.push({ signal, until: now + 4400 });
      }
      move((old) =>
        !incoming.length && old.every((f) => f.until > now)
          ? old
          : [...incoming, ...old.filter((f) => f.until > now)].slice(0, 12),
      );
      timer = window.setTimeout(() => void refresh(), active ? 450 : incoming.length ? 2300 : 6500);
    };
    const visibility = () => {
      if (document.hidden) {
        window.clearTimeout(timer);
        move([]);
        set([]);
        setDelegated([]);
      } else void refresh();
    };
    document.addEventListener("visibilitychange", visibility);
    void refresh();
    return () => {
      disposed = true;
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", visibility);
    };
  }, [environmentId, projectId, enabled, active]);
  return { actions, flights, delegated, said };
}
export function Signals({
  record,
  nodes,
  edges,
  flights,
  zoom,
}: {
  record: CanvasRestore;
  nodes: readonly CanvasNode[];
  edges: readonly CanvasEdge[];
  flights: readonly Flight[];
  zoom: number;
}) {
  const [selected, read] = useState<CanvasSignal>();
  const chat = useAgentChat(record.project.projectId);
  const name = (id: string) => record.agents.find((a) => a.agentId === id)?.name;
  const recipient = record.agents.find((a) => a.agentId === selected?.recipientId);
  return (
    <>
      {flights.map(({ signal }, i) => {
        const a = nodes.find((n) => n.type === "agent" && n.refId === signal.senderId),
          b = nodes.find((n) => n.type === "agent" && n.refId === signal.recipientId);
        if (!a || !b) return null;
        const link =
          edges.find((e) => e.source === a.nodeId && e.target === b.nodeId) ??
          edges.find((e) => e.source === b.nodeId && e.target === a.nodeId);
        const reverse = link?.target === a.nodeId;
        const { path } = route(
          a,
          b,
          reverse ? link?.targetPort : link?.sourcePort,
          reverse ? link?.sourcePort : link?.targetPort,
        );
        const label = name(signal.senderId) + " → " + name(signal.recipientId);
        return (
          <div key={signal.messageId} className="nc-flight">
            <svg width="1" height="1" className="overflow-visible">
              <path
                d={path}
                fill="none"
                stroke="currentColor"
                strokeWidth="2.6"
                strokeLinecap="round"
              />
            </svg>
            <button
              type="button"
              aria-label={label}
              style={{
                offsetPath: 'path("' + path + '")',
                offsetRotate: "0deg",
                animationDelay: Math.min(i, 6) * 120 + "ms",
                transform: "scale(" + Math.max(0.6, Math.min(2.5, 1 / zoom)) + ")",
              }}
              onClick={() => read(signal)}
            >
              <AtSign size={17} />
            </button>
          </div>
        );
      })}
      {selected && (
        <Sheet title={tr("رسالة بين الوكلاء", "Agent message")} close={() => read(undefined)}>
          <div dir="ltr" className="flex items-center justify-center gap-2 text-sm">
            <bdi>{name(selected.senderId)}</bdi>→<bdi>{name(selected.recipientId)}</bdi>
          </div>
          <p
            dir="auto"
            className="my-3 max-h-64 overflow-auto rounded-2xl bg-muted p-3 text-sm whitespace-pre-wrap wrap-anywhere"
          >
            {selected.body || tr("رسالة بلا نص", "No message text")}
            {selected.body.length >= 1200 ? "…" : ""}
          </p>
          {recipient && selected.source === "thread" && (
            <button
              type="button"
              className="min-h-11 w-full rounded-full bg-foreground text-sm text-background"
              onClick={() => chat(recipient)}
            >
              {tr("فتح محادثة المستلم", "Open recipient chat")}
            </button>
          )}
        </Sheet>
      )}
    </>
  );
}
