/* oxlint-disable shadcn/no-unknown-classes -- Scoped workspace styles live in canvas.css. */
import { SharedTooltipTrigger } from "../../ui/shared-tooltip";
import {
  useEffect,
  useEffectEvent,
  useRef,
  useState,
  type PointerEvent as Pointer,
  type ReactNode,
} from "react";
import {
  ImagePlus,
  Group,
  Ungroup,
  Rows3,
  Circle,
  Diamond,
  Square,
  Type,
  BookMarked,
  UserRound,
  Crown,
  PanelRight,
  ArrowLeft,
  ArrowUpLeft,
  CheckSquare,
  Focus,
  GripHorizontal,
  LayoutGrid,
  Ellipsis,
  FolderGit2,
  Maximize,
  Minus,
  MousePointer2,
  Plus,
  Redo2,
  Scan,
  StickyNote,
  Trash2,
  Undo2,
  X,
  ZoomIn,
} from "lucide-react";
import type {
  CanvasDrawing,
  CanvasSummary,
  CanvasNode,
  CanvasResult,
  AgentRecord,
  EnvironmentId,
} from "@t3tools/contracts";
import { hasExecutionCycle } from "@t3tools/contracts";
import { useNavigate } from "@tanstack/react-router";
import { MediaPicker } from "./MediaPicker";
import { Sheet } from "./Pages";
import { ports, route, snap, type Port } from "./geometry";
import { Links, EdgePanel, relations, type Wire } from "./Links";
import { Signals, useLive } from "./Live";
import { Team, AgentActions } from "./Team";
import { useAgentChat } from "./route";
import { AgentBody, AgentPicker, VaultBody, VaultPicker } from "./People";
import { AssetCard, stageFile } from "./Assets";
import { chooseRepository, Repositories } from "./Repositories";
import { useBoard } from "./useBoard";
import { Composer } from "./Composer";
import { asks, closed, TaskBody, TaskSheet } from "./Tasks";
import { useTalk, welcome } from "./talk";
import { useThreadShells } from "../../../state/entities";
import { isRunning, needsYou } from "../data";
import { resolveNishThreadState } from "../ThreadStatusBadge";
import { SidebarInset } from "../../ui/sidebar";
import { nishDir } from "../text";
import { uid, tr } from "./client";
import {
  arrange,
  cardSize,
  purposes,
  distance,
  fit,
  midpoint,
  position,
  rebase,
  scale,
  world,
  type Camera,
  type Insets,
  type Point,
} from "./geometry";

type Open = Extract<CanvasResult, { type: "open" }>;
/** One gesture as it was before and after, so undoing it leaves what others did since. */
type Step = { before: CanvasDrawing; after: CanvasDrawing };
type Drag = {
  start: Point;
  camera: Camera;
  nodes: readonly CanvasNode[];
  ids: readonly string[];
  resize?: boolean;
  pinch?: number;
  timer?: number;
};
export function Tool({
  name,
  click,
  children,
  disabled = false,
  active = false,
}: {
  name: string;
  click: () => void;
  children: ReactNode;
  disabled?: boolean;
  active?: boolean;
}) {
  return (
    <SharedTooltipTrigger
      label={name}
      render={
        <button
          type="button"
          aria-label={name}
          disabled={disabled}
          data-active={active}
          onClick={click}
          className="nc-action"
        >
          {children}
        </button>
      }
    />
  );
}
/** A group reads as one frame around its cards, as on a whiteboard. */
function frames(nodes: ReadonlyArray<CanvasNode>) {
  const boxes = new Map<string, { x: number; y: number; right: number; bottom: number }>();
  for (const n of nodes) {
    if (!n.groupId) continue;
    const box = boxes.get(n.groupId);
    boxes.set(n.groupId, {
      x: Math.min(box?.x ?? n.x, n.x),
      y: Math.min(box?.y ?? n.y, n.y),
      right: Math.max(box?.right ?? n.x + n.width, n.x + n.width),
      bottom: Math.max(box?.bottom ?? n.y + n.height, n.y + n.height),
    });
  }
  const pad = 20;
  return Array.from(boxes, ([id, box]) => ({
    id,
    x: box.x - pad,
    y: box.y - pad,
    width: box.right - box.x + pad * 2,
    height: box.bottom - box.y + pad * 2,
  }));
}

/** The room the controls standing over the board take, so nothing shown ends up behind them. */
function clear(surface: HTMLElement): Insets {
  const box = surface.getBoundingClientRect();
  const over = (name: string) => {
    const rect = surface.parentElement?.querySelector(name)?.getBoundingClientRect();
    return rect?.width ? rect : undefined;
  };
  const dock = over(".nc-dock"),
    top = over(".nc-status"),
    rail = over(".nc-rail");
  const start = !!rail && rail.left + rail.width / 2 < box.left + box.width / 2;
  return {
    top: (top ? top.bottom - box.top : 0) + 26,
    bottom: (dock ? box.bottom - dock.top : 0) + 26,
    left: (rail && start ? rail.right - box.left : 0) + 28,
    right: (rail && !start ? box.right - rail.left : 0) + 28,
  };
}
const tints = [
  ["ivory", tr("عاجي", "Ivory")],
  ["sand", tr("رملي", "Sand")],
  ["clay", tr("طيني", "Clay")],
  ["sage", tr("أخضر هادئ", "Sage")],
  ["sky", tr("سماوي", "Sky")],
  ["plum", tr("برقوقي", "Plum")],
] as const;
const shapes = (
  [
    ["box", tr("مستطيل", "Box"), <Square />],
    ["circle", tr("دائرة", "Circle"), <Circle />],
    ["diamond", tr("قرار", "Decision"), <Diamond />],
    ["text", tr("نص حر", "Free text"), <Type />],
  ] as const
).map(([id, name, icon]) => ({ id, name, short: name, icon, disabled: false }));
const note = tr("ملاحظة", "Note"),
  task = tr("مهمة", "Task");
async function withStagedFile(
  environmentId: EnvironmentId,
  file: File,
  commit: (staged: NonNullable<Awaited<ReturnType<typeof stageFile>>>) => Promise<boolean>,
) {
  const staged = await stageFile(environmentId, file);
  if (!staged) return false;
  try {
    return await commit(staged);
  } finally {
    staged.release();
  }
}
export function Board({
  initial,
  environmentId,
  deviceId,
  exit,
  browse,
}: {
  initial: Open;
  environmentId: EnvironmentId;
  deviceId: string;
  exit: () => void;
  browse?: () => void;
}) {
  const board = useBoard(initial.workspace, environmentId, deviceId, () =>
    notify(
      tr(
        "لم يُقبل هذا التغيير، فعادت اللوحة كما هي محفوظة.",
        "That change was not allowed. The board is back as saved.",
      ),
    ),
  );
  const { call, record, drawing, latest, pending, lost, connection, arrivals, save } = board;
  const { project } = record;
  const navigate = useNavigate();
  const [projects, list] = useState<readonly CanvasSummary[]>();
  const blueprint = project.pageKind === "blueprint";
  const projectId = project.projectId;
  const { actions, flights, delegated, said } = useLive(
    environmentId,
    projectId,
    blueprint || ["Archived", "Completed"].includes(project.state) ? [] : record.agents,
    board.sync,
  );
  const [agentId, inspect] = useState("");
  const inspected = record.agents.find((a) => a.agentId === agentId);
  const leader = record.agents.find((a) => a.agentId === project.coordinatorId);
  const chat = useAgentChat(projectId);
  function locate(ref: string) {
    const node = nodes.find((n) => n.refId === ref);
    if (!node) return;
    list(undefined);
    inspect("");
    choose([node.nodeId]);
    focus([node], [node.nodeId]);
  }
  const locked = ["Completed", "Archived"].includes(project.state);
  const { nodes, texts } = drawing;
  const [camera, setCamera] = useState(initial.view?.camera ?? { x: 0, y: 0, zoom: 1 });
  const [selected, select] = useState<readonly string[]>(
    initial.view?.selectedNodeIds.filter((id) => nodes.some((n) => n.nodeId === id)) ?? [],
  );
  const [multi, setMulti] = useState(false);
  const [repositories, showRepos] = useState(false);
  const [panel, setPanel] = useState<"agent" | "media" | "vault_ref" | null>(null);
  const [menu, showMenu] = useState<Point | null>(null);
  const [editing, setEditing] = useState("");
  const [wire, setWire] = useState<Wire | null>(null);
  const [candidate, propose] = useState<{ a: CanvasNode; b: CanvasNode; from: Port; to: Port }>();
  const [pages, library] = useState<readonly CanvasSummary[]>([]);
  const needsIndex =
    panel === "vault_ref" || record.vaultRefs.some((r) => r.providerId === "nish-pages");
  const fetchPages = useEffectEvent(call);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- resolve the library index once for all visible references
  useEffect(() => {
    if (!needsIndex) return;
    let active = true;
    void fetchPages({ type: "list", library: true }).then((r) => {
      if (active && r?.type === "list")
        library(r.projects.filter((p) => p.projectId !== projectId));
    });
    return () => {
      active = false;
    };
  }, [needsIndex, projectId]);
  const [edgeId, pick] = useState("");
  const [notice, notify] = useState("");
  const edge = drawing.edges.find((e) => e.edgeId === edgeId);
  const [past, history] = useState<Step[]>([]);
  const [future, redo] = useState<Step[]>([]);
  const [taskId, openTask] = useState("");
  const [more, showMore] = useState(false);
  const [startIn, workIn] = useState<string>();
  const [turn, setTurn] = useState(0);
  const talk = useTalk(environmentId);
  const shells = useThreadShells();
  const [previous, remember] = useState<Camera>();
  const viewport = useRef<HTMLDivElement>(null);
  const drag = useRef<Drag | null>(null);
  const moved = useRef(false);
  const points = useRef(new Map<number, Point>());
  const viewVersion = useRef(initial.view?.version ?? 0);
  const [preview, setPreview] = useState<readonly CanvasNode[]>();
  const savedView = useRef<number | undefined>(undefined);
  const view = useRef({ camera, selectedNodeIds: selected });
  function flush() {
    window.clearTimeout(savedView.current);
    savedView.current = undefined;
    const current = view.current;
    pending.current = pending.current.then(async () => {
      const r = await call({
        type: "view",
        projectId,
        deviceId,
        version: viewVersion.current,
        idempotencyKey: uid(),
        ...current,
      });
      if (r?.type === "view") {
        viewVersion.current = r.version;
        return;
      }
      // Another window moved it first: take that version, so the next move is kept.
      const now = await call({ type: "open", projectId, deviceId });
      if (now?.type === "open" && now.view) viewVersion.current = now.view.version;
    });
  }
  function saveView(c: Camera, ids: readonly string[]) {
    view.current = { camera: c, selectedNodeIds: ids };
    window.clearTimeout(savedView.current);
    savedView.current = window.setTimeout(flush, 300);
  }
  const flushOnExit = useEffectEvent(() => {
    if (savedView.current !== undefined) flush();
  });
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- flush the last camera change on route exit
  useEffect(() => {
    const leave = () => {
      flushOnExit();
    };
    window.addEventListener("pagehide", leave);
    return () => {
      window.removeEventListener("pagehide", leave);
      leave();
    };
  }, []);
  function apply(next: CanvasDrawing, track = true) {
    if (locked || lost.current) return;
    if (hasExecutionCycle({ ...next, tasks: record.tasks })) {
      notify(tr("اعتماد دائري. لم يُحفظ الربط.", "Circular dependency. Link skipped."));
      return;
    }
    if (
      next.edges.some((a, i) =>
        next.edges.some(
          (b, j) =>
            i !== j &&
            a.source === b.source &&
            a.type === b.type &&
            (a.target === b.target || a.type === "ownership"),
        ),
      )
    ) {
      notify(tr("الربط أو الإسناد موجود بالفعل", "Link or assignment already exists"));
      return;
    }
    notify("");
    const before = latest.current;
    if (track) {
      history((h) => [...h.slice(-59), { before, after: next }]);
      redo([]);
    }
    board.show(next);
    void save(next, before);
  }
  /** The team at a glance. The other boards join when the engine has listed them. */
  function overview() {
    list((before) => before ?? []);
    void call({ type: "list" }).then((r) => {
      if (r?.type === "list") list((before) => (before ? r.projects : before));
    });
  }
  const members = record.agents
    .filter((a) => a.state !== "Archived")
    .map((agent) => ({
      agent,
      thread: shells.find(
        (t) => t.id === agent.threadId && t.environmentId === agent.environmentId && !t.archivedAt,
      ),
    }));
  const working = members.filter((m) => m.thread && isRunning(m.thread)).length;
  const open = record.tasks.filter((t) => !closed(t.state)).length;
  const waiting = [
    ...members
      .filter(
        ({ agent, thread }) =>
          thread &&
          (needsYou(thread) ||
            (!isRunning(thread) && resolveNishThreadState(thread) === "failed") ||
            (!isRunning(thread) && said.some((s) => s.agentId === agent.agentId && s.asks))),
      )
      .map((m) => m.agent.agentId),
    ...record.tasks.filter((t) => asks(t.state)).map((t) => t.taskId),
  ].flatMap((ref) => nodes.find((n) => n.refId === ref) ?? []);
  const fresh = nodes.filter((n) => arrivals.includes(n.nodeId));
  const chosenAgent = members.find(
    ({ agent }) =>
      selected.length === 1 &&
      nodes.some((n) => n.nodeId === selected[0] && n.refId === agent.agentId),
  )?.agent;
  const openedTask = record.tasks.find((t) => t.taskId === taskId);
  const [asked, setAsked] = useState<readonly string[]>([]);
  async function begin(id: string) {
    const task = board.saved.current.tasks.find((t) => t.taskId === id);
    const owner = record.agents.find((a) => a.agentId === task?.assigneeId);
    if (!task || !owner || asked.includes(id)) return;
    setAsked((before) => [...before, id]);
    // Long enough for the agent to mark the task as started, so one tap is one request.
    window.setTimeout(() => setAsked((before) => before.filter((t) => t !== id)), 25_000);
    const sent = await talk(
      owner,
      task.state === "Draft"
        ? tr(`ابدأ العمل على مهمة «${task.title}».`, `Start working on the task “${task.title}”.`)
        : tr(`أكمل العمل على مهمة «${task.title}».`, `Continue the task “${task.title}”.`),
    );
    if (!sent) setAsked((before) => before.filter((t) => t !== id));
    notify(
      sent
        ? tr("وصل الطلب إلى ", "Sent to ") + owner.name
        : tr("لم يصل الطلب. أعد المحاولة.", "Not sent. Try again."),
    );
  }
  function step(id: string, step: "approve" | "fix" | "reset", note?: string) {
    return save({ type: "work", taskId: id, step, ...(note ? { note } : {}) });
  }
  async function sendBack(id: string, reason: string) {
    openTask("");
    const task = record.tasks.find((t) => t.taskId === id);
    const owner = record.agents.find((a) => a.agentId === task?.assigneeId);
    if (!task || !(await step(id, "fix", reason)) || !owner) return;
    const sent = await talk(
      owner,
      tr(
        `أعدتُ إليك مهمة «${task.title}» للإصلاح: ${reason}`,
        `I sent the task “${task.title}” back to you to fix: ${reason}`,
      ),
    );
    notify(
      sent
        ? tr("عادت المهمة إلى ", "Sent back to ") + owner.name
        : tr(
            "لم تصل الملاحظة إلى الوكيل. اكتبها له.",
            "The note did not reach the agent. Write it.",
          ),
    );
  }
  function assign(id: string, agent: AgentRecord | null) {
    const now = latest.current;
    const from = now.nodes.find((n) => n.refId === id);
    const to = agent && now.nodes.find((n) => n.refId === agent.agentId);
    if (!from) return;
    if (agent && !to) {
      notify(tr("ضع الوكيل على اللوحة أولًا.", "Put the agent on the board first."));
      return;
    }
    const rest = now.edges.filter((e) => e.type !== "ownership" || e.source !== from.nodeId);
    apply({
      ...now,
      edges: to
        ? [
            ...rest,
            { edgeId: uid(), source: from.nodeId, target: to.nodeId, type: "ownership" as const },
          ]
        : rest,
    });
  }
  const linking = locked || record.tasks.some((t) => t.lease || t.pendingRecovery);
  /** Picks a repository for the board, and for the agent being added when there is one. */
  function repository(forAgent: boolean) {
    setPanel(null);
    chooseRepository(
      () => board.saved.current.project,
      (value) => save({ type: "repositories", value }),
      (link) => {
        if (!forAgent) {
          notify(tr("ارتبط المستودع باللوحة.", "The repository is linked to the board."));
          return;
        }
        if (link.access !== "Write")
          notify(
            tr(
              "هذا المجلد بلا فرع Git يُكتب فيه، فسيقرأ منه الوكيل فقط.",
              "This folder has no Git branch to write to, so the agent can only read it.",
            ),
          );
        workIn(link.access === "Write" ? link.projectId : "");
        setTurn((n) => n + 1);
        setPanel("agent");
      },
    );
  }
  function undo(back: boolean) {
    const step = (back ? past : future).at(-1);
    if (!step) return;
    (back ? history : redo)((a) => a.slice(0, -1));
    (back ? redo : history)((a) => [...a, step]);
    apply(
      back
        ? rebase(step.after, step.before, latest.current)
        : rebase(step.before, step.after, latest.current),
      false,
    );
    select([]);
    saveView(camera, []);
  }
  function focus(group: readonly CanvasNode[], ids = selected) {
    const el = viewport.current;
    if (!el) return;
    const c = fit(group, el.clientWidth, el.clientHeight, clear(el));
    remember(camera);
    setCamera(c);
    saveView(c, ids);
  }
  const [initialFit] = useState(() => (element: HTMLDivElement | null) => {
    viewport.current = element;
    if (element && !initial.view && initial.workspace.nodes.length)
      setCamera(
        fit(initial.workspace.nodes, element.clientWidth, element.clientHeight, clear(element)),
      );
  });
  function center() {
    const el = viewport.current;
    return { x: (el?.clientWidth ?? 360) / 2, y: (el?.clientHeight ?? 480) / 2 };
  }
  function zoom(ratio: number, p = center()) {
    const c = scale(camera, p, ratio);
    setCamera(c);
    saveView(c, selected);
  }
  function choose(ids: readonly string[]) {
    select(ids);
    saveView(camera, ids);
  }
  const [retry, missed] = useState<File[]>([]);
  const [progress, report] = useState("");
  const [uploading, setUploading] = useState(false);
  function add(
    type: CanvasNode["type"],
    refId: string = uid(),
    look?: Pick<CanvasNode, "shape" | "tint">,
  ) {
    const current = latest.current;
    const node = {
      nodeId: uid(),
      refId,
      type,
      ...cardSize(type, look?.shape),
      ...position(current.nodes, world(camera, menu ?? center()), cardSize(type, look?.shape)),
      ...look,
    };
    const next = { ...current, nodes: [...current.nodes, node] };
    apply(next);
    showMenu(null);
    choose([node.nodeId]);
    if (type === "note" || type === "task") setEditing(node.nodeId);
    const el = viewport.current;
    if (
      el &&
      (node.x * camera.zoom + camera.x < 15 ||
        (node.x + node.width) * camera.zoom + camera.x > el.clientWidth - 15 ||
        node.y * camera.zoom + camera.y < 10 ||
        (node.y + node.height) * camera.zoom + camera.y > el.clientHeight - clear(el).bottom ||
        camera.zoom < 0.75)
    )
      focus([node], [node.nodeId]);
  }
  async function ingest(files: File[]) {
    if (locked || uploading) return;
    setUploading(true);
    showMenu(null);
    const failures: File[] = [];
    const first = latest.current.nodes.length;
    for (const [index, file] of files.entries()) {
      report(index + 1 + " / " + files.length + " · " + file.name);
      if (lost.current) {
        failures.push(file);
        continue;
      }
      const uploaded = await withStagedFile(environmentId, file, async (staged) => {
        const refId = uid();
        if (!(await save({ type: "upload", attachment: staged.attachment, refId }))) return false;
        add(staged.type, refId);
        await pending.current;
        return !lost.current;
      }).catch(() => false);
      if (!uploaded) failures.push(file);
    }
    missed(failures);
    const added = latest.current.nodes.slice(first);
    if (added.length > 1)
      focus(
        added,
        added.map((n) => n.nodeId),
      );
    setUploading(false);
  }
  const paste = useEffectEvent((e: ClipboardEvent) => {
    if (e.clipboardData?.files.length && !locked && !panel && !uploading) {
      e.preventDefault();
      void ingest(Array.from(e.clipboardData.files));
    }
  });
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- listen only while a project is mounted
  useEffect(() => {
    const listener = (e: ClipboardEvent) => paste(e);
    window.addEventListener("paste", listener);
    return () => window.removeEventListener("paste", listener);
  }, []);
  function remove(ids: readonly string[] = selected) {
    const { nodes: cards, edges, texts: words } = latest.current;
    const gone = cards.filter((n) => ids.includes(n.nodeId));
    const tasks = gone.flatMap((n) => record.tasks.find((t) => t.taskId === n.refId) ?? []);
    if (
      tasks.some(
        (t) =>
          t.lease ||
          t.pendingRecovery ||
          t.dependencies.length > 0 ||
          !(t.state === "Draft" || closed(t.state)),
      ) ||
      record.tasks.some((t) => t.lease && gone.some((n) => n.refId === t.assigneeId))
    ) {
      notify(
        tr(
          "في التحديد مهمة لم تنتهِ. افتحها وأعدها مسودة، ثم احذفها.",
          "A selected task is still open. Open it, set it back to draft, then delete it.",
        ),
      );
      return;
    }
    const kept = edges.filter((e) => !ids.includes(e.source) && !ids.includes(e.target));
    const before = latest.current;
    // An assigned draft leaves its owner first, then the board.
    if (tasks.some((t) => t.assigneeId)) apply({ ...before, edges: kept }, false);
    const keep = cards.filter((n) => !ids.includes(n.nodeId));
    const after = {
      ...before,
      nodes: keep,
      texts: words.filter((t) => keep.some((n) => n.refId === t.refId)),
      edges: kept,
    };
    apply(after, false);
    history((h) => [...h.slice(-59), { before, after }]);
    redo([]);
    choose([]);
  }
  function write(refId: string, content: string, title?: string) {
    const before = latest.current;
    const current = before.texts.find((t) => t.refId === refId);
    const nextTitle = title === undefined ? current?.title : title || undefined;
    if ((current?.content ?? "") === content && nextTitle === current?.title) return;
    apply({
      ...before,
      texts: [
        ...before.texts.filter((t) => t.refId !== refId),
        { refId, content, ...(nextTitle ? { title: nextTitle } : {}) },
      ],
    });
  }
  function local(e: { clientX: number; clientY: number }) {
    const r = viewport.current!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }
  function down(e: Pointer<HTMLDivElement>) {
    if (wire) return;
    moved.current = false;
    const target = e.target as HTMLElement;
    if (target.closest("[data-edge]")) return;
    pick("");
    notify("");
    // A card moves from anywhere on it, its buttons too: a tap presses, a drag carries.
    if (
      e.button !== 0 ||
      target.closest("input,textarea,select,a,.nc-port") ||
      (target.closest("button") && !target.closest("[data-node]"))
    )
      return;
    if (menu) {
      showMenu(null);
      return;
    }
    const p = local(e);
    const active = points.current;
    active.set(e.pointerId, p);
    target.setPointerCapture(e.pointerId);
    window.clearTimeout(drag.current?.timer);
    const [a, b] = active.values();
    if (a && b) {
      drag.current = {
        camera,
        start: midpoint(a, b),
        pinch: Math.max(1, distance(a, b)),
        ids: [],
        nodes,
      };
      setPreview(undefined);
      return;
    }
    const id = target.closest<HTMLElement>("[data-node]")?.dataset.node;
    const groupId = nodes.find((n) => n.nodeId === id)?.groupId;
    const ids = id
      ? multi || e.shiftKey
        ? selected.includes(id)
          ? selected.filter((s) => s !== id)
          : [...selected, id]
        : groupId && !target.closest("[data-resize]")
          ? nodes.filter((n) => n.groupId === groupId).map((n) => n.nodeId)
          : selected.includes(id)
            ? selected
            : [id]
      : [];
    if (id) choose(ids);
    const timer =
      id || locked
        ? undefined
        : window.setTimeout(() => {
            showMenu(p);
            drag.current = null;
          }, 520);
    drag.current = {
      camera,
      start: p,
      ids: locked ? [] : ids,
      nodes,
      resize: !!target.closest("[data-resize]"),
      ...(timer !== undefined ? { timer } : {}),
    };
  }
  function move(e: Pointer<HTMLDivElement>) {
    if (wire) {
      if (e.pointerId !== wire.pointer) return;
      const point = world(camera, local(e));
      setWire({ ...wire, point, snap: snap(nodes, wire.source, point, camera.zoom) });
      return;
    }
    const d = drag.current;
    if (!d || !points.current.has(e.pointerId)) return;
    const p = local(e);
    points.current.set(e.pointerId, p);
    const [a, b] = points.current.values();
    if (d.pinch && a && b) {
      const c = scale(d.camera, d.start, distance(a, b) / d.pinch, midpoint(a, b));
      setCamera(c);
      saveView(c, selected);
      return;
    }
    if (distance(p, d.start) < 3) return;
    moved.current = true;
    window.clearTimeout(d.timer);
    const dx = p.x - d.start.x,
      dy = p.y - d.start.y;
    if (!d.ids.length) {
      const c = { ...d.camera, x: d.camera.x + dx, y: d.camera.y + dy };
      setCamera(c);
      saveView(c, selected);
      return;
    }
    setPreview(
      d.nodes.map((n) =>
        !d.ids.includes(n.nodeId)
          ? n
          : d.resize
            ? {
                ...n,
                width: Math.max(190, n.width + dx / camera.zoom),
                height: Math.max(120, n.height + dy / camera.zoom),
              }
            : { ...n, x: n.x + dx / camera.zoom, y: n.y + dy / camera.zoom },
      ),
    );
  }
  /** A line let go over empty board grows the next card there, already linked. */
  function sprout(a: CanvasNode, side: Port, p: Point) {
    const from = { x: a.x + a.width / 2, y: a.y + a.height / 2 };
    // Too close to the card it left: a tap on the dot, not a line.
    if (
      locked ||
      (Math.abs(p.x - from.x) < a.width / 2 + 40 && Math.abs(p.y - from.y) < a.height / 2 + 40)
    )
      return;
    const type = blueprint || !["agent", "task"].includes(a.type) ? "note" : "task";
    const shape = blueprint ? a.shape : undefined;
    const box = cardSize(type, shape);
    const node: CanvasNode = {
      nodeId: uid(),
      refId: uid(),
      type,
      ...box,
      x: side === "left" ? p.x - box.width : side === "right" ? p.x : p.x - box.width / 2,
      y: side === "top" ? p.y - box.height : side === "bottom" ? p.y : p.y - box.height / 2,
      ...(shape ? { shape } : {}),
      ...(blueprint && a.tint ? { tint: a.tint } : {}),
    };
    const back = { left: "right", right: "left", top: "bottom", bottom: "top" } as const;
    // A task points at who does it and at what it waits for, so its line starts from the new card.
    const owned = type === "task";
    apply({
      ...latest.current,
      nodes: [...latest.current.nodes, node],
      edges: [
        ...latest.current.edges,
        owned
          ? {
              edgeId: uid(),
              source: node.nodeId,
              sourcePort: back[side],
              target: a.nodeId,
              targetPort: side,
              type: a.type === "agent" ? ("ownership" as const) : ("dependency" as const),
            }
          : {
              edgeId: uid(),
              source: a.nodeId,
              sourcePort: side,
              target: node.nodeId,
              targetPort: back[side],
              type: "knowledge_ref" as const,
            },
      ],
    });
    choose([node.nodeId]);
    setEditing(node.nodeId);
    const el = viewport.current;
    // Let go near an edge or over the controls: bring both cards into sight.
    if (el) {
      const room = clear(el);
      const top = node.y * camera.zoom + camera.y,
        left = node.x * camera.zoom + camera.x;
      if (
        top < room.top - 12 ||
        left < 12 ||
        top + node.height * camera.zoom > el.clientHeight - room.bottom + 12 ||
        left + node.width * camera.zoom > el.clientWidth - 12
      )
        focus([a, node], [node.nodeId]);
    }
  }
  /** Changes how the selected cards of a blueprint are drawn. */
  function dress(look: Pick<CanvasNode, "shape" | "tint">) {
    apply({
      ...latest.current,
      nodes: latest.current.nodes.map((n) =>
        selected.includes(n.nodeId) && n.type === "note" ? { ...n, ...look } : n,
      ),
    });
  }
  function up(e: Pointer<HTMLDivElement>) {
    if (wire) {
      if (e.pointerId !== wire.pointer) return;
      setWire(null);
      if (e.type === "pointercancel") return;
      const a = nodes.find((n) => n.nodeId === wire.source);
      const target = snap(nodes, wire.source, world(camera, local(e)), camera.zoom);
      if (!a) return;
      if (target) propose({ a, b: target.node, from: wire.side, to: target.port });
      else sprout(a, wire.side, world(camera, local(e)));
      return;
    }
    if (!points.current.delete(e.pointerId)) return;
    const d = drag.current;
    window.clearTimeout(d?.timer);
    const [remaining] = points.current.values();
    drag.current = remaining ? { start: remaining, nodes, ids: [], camera } : null;
    if (!d || d.pinch) return;
    if (preview && e.type !== "pointercancel") {
      const at = new Map(preview.map((n) => [n.nodeId, n]));
      apply({
        ...latest.current,
        nodes: latest.current.nodes.map((n) => {
          const to = d.ids.includes(n.nodeId) ? at.get(n.nodeId) : undefined;
          return to ? { ...n, x: to.x, y: to.y, width: to.width, height: to.height } : n;
        }),
      });
    } else if (!d.ids.length && distance(local(e), d.start) < 3) choose([]);
    setPreview(undefined);
  }
  const shownNodes = preview ?? nodes;
  const sockets = new Map<string, Set<Port>>();
  const markSocket = (id: string, port: Port) => {
    const set = sockets.get(id) ?? new Set<Port>();
    set.add(port);
    sockets.set(id, set);
  };
  const byId = new Map(shownNodes.map((n) => [n.nodeId, n]));
  for (const edge of drawing.edges) {
    const a = byId.get(edge.source),
      b = byId.get(edge.target);
    if (a && b) {
      const { from, to } = route(a, b, edge.sourcePort, edge.targetPort);
      markSocket(a.nodeId, from);
      markSocket(b.nodeId, to);
    }
  }
  const group = nodes.filter((n) => selected.includes(n.nodeId));
  function label(n: CanvasNode) {
    const t = texts.find((t) => t.refId === n.refId);
    const ref = record.vaultRefs.find((r) => r.refId === n.refId);
    return (
      record.agents.find((a) => a.agentId === n.refId)?.name ||
      t?.title ||
      t?.content.slice(0, 64) ||
      record.files?.find((f) => f.refId === n.refId)?.attachment.name ||
      pages.find((p) => p.projectId === ref?.sourceId)?.title ||
      (n.type === "task" ? task : note)
    );
  }
  const joined = !!group[0]?.groupId && group.every((n) => n.groupId === group[0]?.groupId);
  function organize(column: boolean) {
    const id = uid();
    const anchor = group[0];
    if (!anchor) return;
    let y = anchor.y;
    const next = latest.current.nodes.map((n) => {
      if (!selected.includes(n.nodeId)) return n;
      const { groupId: _, ...rest } = n;
      if (!column && joined) return rest;
      if (!column) return { ...rest, groupId: id };
      const result = { ...rest, groupId: id, x: anchor.x, y };
      y += n.height + 22;
      return result;
    });
    apply({ ...latest.current, nodes: next });
    if (column) focus(next.filter((n) => selected.includes(n.nodeId)));
  }
  const parent = nodes.find((n) => n.refId === project.coordinatorId);
  const creators = [
    ...(blueprint
      ? []
      : [
          {
            id: "agent",
            name: tr("وكيل", "Agent"),
            short: tr("وكيل", "Agent"),
            icon: <UserRound />,
            disabled: false,
          },
        ]),
    {
      id: "note",
      name: note,
      short: note,
      icon: <StickyNote />,
      disabled: false,
    },
    ...(blueprint ? shapes : []),
    ...(blueprint
      ? []
      : [
          {
            id: "task",
            name: task,
            short: task,
            icon: <CheckSquare />,
            disabled: false,
          },
        ]),
    {
      id: "media",
      name: tr("صورة أو ملف", "Image or file"),
      short: tr("ملف", "File"),
      icon: <ImagePlus />,
      disabled: uploading,
    },
    {
      id: "vault",
      name: tr("مرجع من الخزنة", "Vault reference"),
      short: tr("الخزنة", "Vault"),
      icon: <BookMarked />,
      disabled: false,
    },
  ];
  const create = (id: string) => {
    showMenu(null);
    if (id === "note" && blueprint) add("note", uid(), { shape: "sticky", tint: "sand" });
    else if (id === "note" || id === "task") add(id);
    else if (id === "box" || id === "circle" || id === "diamond" || id === "text")
      add("note", uid(), { shape: id });
    else if (id === "agent") {
      workIn(undefined);
      setTurn((n) => n + 1);
      setPanel("agent");
    } else if (id === "media") setPanel("media");
    else setPanel("vault_ref");
  };
  return (
    <SidebarInset data-nish-page dir={nishDir} className="h-dvh min-h-0 overflow-hidden">
      <header className="nc-top flex items-center gap-1 px-2 pb-1">
        <Tool
          name={blueprint ? tr("الخزنة", "Vault") : tr("المشاريع", "Projects")}
          click={() => {
            if (savedView.current !== undefined) flush();
            // What is still being sent goes on being sent; a slow engine must not hold the door.
            void Promise.race([
              pending.current,
              new Promise((done) => window.setTimeout(done, 1200)),
            ]).then(exit);
          }}
        >
          <ArrowLeft className="rtl:rotate-180" />
        </Tool>
        <input
          className="min-w-0 flex-1 rounded-lg px-1 py-2 font-medium focus:bg-muted"
          dir="auto"
          aria-label={
            blueprint ? tr("عنوان المخطط", "Blueprint title") : tr("اسم المشروع", "Project title")
          }
          key={project.title}
          defaultValue={project.title}
          readOnly={locked}
          onFocus={(e) => e.currentTarget.select()}
          onKeyDown={(e) => {
            if (e.key === "Enter") e.currentTarget.blur();
            if (e.key === "Escape") {
              e.currentTarget.value = project.title;
              e.currentTarget.blur();
            }
          }}
          onBlur={(e) => {
            const title = e.currentTarget.value.trim() || project.title;
            e.currentTarget.value = title;
            if (title !== project.title)
              void save({ type: "metadata", title, pinned: !!project.pinned });
          }}
        />
        <Tool
          name={
            blueprint
              ? tr("مستكشف الملفات", "File explorer")
              : tr("إدارة المشروع", "Project overview")
          }
          click={() => {
            showMenu(null);
            setPanel(null);
            showRepos(false);
            if (browse) {
              void pending.current.then(browse);
              return;
            }
            overview();
          }}
        >
          <PanelRight className="rtl:-scale-x-100" />
        </Tool>
        <Tool name={tr("تراجع", "Undo")} disabled={!past.length} click={() => undo(true)}>
          <Undo2 />
        </Tool>
        <Tool name={tr("إعادة", "Redo")} disabled={!future.length} click={() => undo(false)}>
          <Redo2 />
        </Tool>
      </header>
      {connection !== "ok" && (
        <button
          className="nc-link"
          data-lost={connection === "lost"}
          disabled={connection !== "lost"}
          onClick={() => window.location.reload()}
          type="button"
        >
          {connection === "lost"
            ? tr("لم تُحفظ آخر تغييراتك. أعد التحميل", "Your last changes were not saved. Reload")
            : tr("لا اتصال. تُحفظ تغييراتك حين يعود", "Offline. Your changes will be saved")}
        </button>
      )}
      {panel === "media" && (
        <MediaPicker
          environmentId={environmentId}
          workspace={record}
          close={() => setPanel(null)}
          vault={() => setPanel("vault_ref")}
          add={(files) => {
            setPanel(null);
            void ingest(files);
          }}
        />
      )}
      {!uploading && retry.length > 0 && connection === "ok" && (
        <button type="button" className="px-3 py-2 text-sm" onClick={() => void ingest(retry)}>
          {tr("إعادة محاولة رفع الملفات المتعذّرة", "Retry failed uploads")} · {retry.length}{" "}
          <bdi>{retry[0]?.name}</bdi>
        </button>
      )}
      {uploading && (
        <p role="status" className="truncate p-1 text-center text-xs">
          {tr("جارٍ حفظ المرفق…", "Saving attachment…")} <bdi>{progress}</bdi>
        </p>
      )}
      <div
        className="relative min-h-0 flex-1 overflow-hidden"
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          void ingest(Array.from(e.dataTransfer.files));
        }}
      >
        <div
          dir="ltr"
          className="nc-surface absolute inset-0 touch-none select-none overflow-hidden"
          ref={initialFit}
          style={{
            backgroundPosition: camera.x + "px " + camera.y + "px",
            backgroundSize:
              Math.max(12, 22 * camera.zoom) + "px " + Math.max(12, 22 * camera.zoom) + "px",
          }}
          onWheel={(e) => {
            if (!(e.target as HTMLElement).closest("textarea"))
              zoom(Math.exp(-e.deltaY * 0.0015), local(e));
          }}
          onClickCapture={(e) => {
            if (moved.current && e.detail > 0) {
              e.preventDefault();
              e.stopPropagation();
              moved.current = false;
            }
          }}
          onPointerDown={down}
          onPointerMove={move}
          onPointerUp={up}
          onPointerCancel={up}
        >
          <div
            className="absolute left-0 top-0 origin-top-left"
            style={{
              transform:
                "translate(" + camera.x + "px," + camera.y + "px) scale(" + camera.zoom + ")",
            }}
          >
            <Links
              nodes={shownNodes}
              edges={drawing.edges}
              wire={wire}
              pick={pick}
              selected={edgeId}
            />
            <Signals
              record={record}
              nodes={shownNodes}
              edges={drawing.edges}
              flights={flights}
              zoom={camera.zoom}
            />
            {frames(preview ?? nodes).map((frame) => (
              <div
                key={frame.id}
                aria-hidden
                className="nc-frame"
                style={{ left: frame.x, top: frame.y, width: frame.width, height: frame.height }}
              />
            ))}
            {(preview ?? nodes).map((n) => {
              const content = texts.find((t) => t.refId === n.refId)?.content ?? "";
              const file = record.files?.find((f) => f.refId === n.refId)?.attachment;
              const agent = record.agents.find((a) => a.agentId === n.refId);
              const isTask = n.type === "task";
              const title = isTask ? task : note;
              const chosen = selected.includes(n.nodeId);
              return (
                <article
                  dir={nishDir}
                  key={n.nodeId}
                  data-node={n.nodeId}
                  data-selected={chosen}
                  data-snap={wire?.snap?.node.nodeId === n.nodeId}
                  data-group={n.groupId}
                  className="nc-card"
                  data-kind={n.type}
                  data-shape={n.shape}
                  data-tint={n.tint}
                  data-fresh={arrivals.includes(n.nodeId)}
                  style={{ left: n.x, top: n.y, width: n.width, height: n.height }}
                >
                  {(file || n.type === "vault_ref") && (
                    <span className="nc-grip" aria-hidden="true">
                      <GripHorizontal size={18} />
                    </span>
                  )}
                  {file ? (
                    <AssetCard
                      file={file}
                      environmentId={environmentId}
                      title={texts.find((t) => t.refId === n.refId)?.title}
                      comment={content}
                      update={(value, title) => write(n.refId, value, title)}
                      locked={locked}
                    />
                  ) : n.type === "agent" ? (
                    agent ? (
                      <AgentBody
                        agent={agent}
                        action={actions.find((a) => a.agentId === agent.agentId)}
                        delegated={delegated.find((a) => a.agentId === agent.agentId)}
                        said={said.find((a) => a.agentId === agent.agentId)}
                        inspect={() => inspect(agent.agentId)}
                        zoom={camera.zoom}
                        record={record}
                        locked={locked}
                      />
                    ) : (
                      <p role="status" className="m-auto text-sm text-muted-foreground">
                        {tr("ينضم إلى الفريق…", "Joining the team…")}
                      </p>
                    )
                  ) : n.type === "vault_ref" ? (
                    <VaultBody pages={pages} record={record} id={n.refId} />
                  ) : isTask && editing !== n.nodeId ? (
                    <TaskBody
                      record={record}
                      task={record.tasks.find((t) => t.taskId === n.refId)}
                      text={content}
                      locked={locked || asked.includes(n.refId)}
                      open={() => openTask(n.refId)}
                      start={() => void begin(n.refId)}
                      approve={() => void step(n.refId, "approve")}
                    />
                  ) : (
                    <>
                      {!n.shape && (
                        <header className="nc-head">
                          <span className="nc-state">
                            {isTask ? <CheckSquare size={14} /> : <StickyNote size={14} />}
                            {title}
                          </span>
                          <GripHorizontal size={16} aria-hidden />
                        </header>
                      )}
                      {editing === n.nodeId && !locked ? (
                        <textarea
                          dir="auto"
                          className="nc-words min-h-0 flex-1 resize-none touch-auto select-text text-base outline-none"
                          ref={(el) => {
                            if (el && document.activeElement !== el)
                              el.focus({ preventScroll: true });
                          }}
                          aria-label={title}
                          placeholder={
                            isTask
                              ? tr("ما المطلوب؟", "What needs doing?")
                              : tr("اكتب هنا…", "Start writing…")
                          }
                          defaultValue={content}
                          onBlur={(e) => {
                            write(n.refId, e.currentTarget.value);
                            setEditing("");
                          }}
                          onKeyDown={(e) => {
                            if (
                              e.key === "Escape" ||
                              (e.key === "Enter" && (e.metaKey || e.ctrlKey))
                            )
                              e.currentTarget.blur();
                          }}
                        />
                      ) : (
                        <div
                          dir="auto"
                          className="nc-words min-h-0 flex-1 overflow-hidden whitespace-pre-wrap break-words text-start text-sm"
                          onClick={() => {
                            if (!multi && !locked) setEditing(n.nodeId);
                          }}
                        >
                          {n.shape
                            ? content || tr("اكتب…", "Write…")
                            : camera.zoom < 0.55
                              ? content.slice(0, 28)
                              : content || title}
                        </div>
                      )}
                    </>
                  )}
                  {chosen && !locked && <span data-resize="" className="nc-resize" />}
                  {ports.map((side) => {
                    const connected = sockets.get(n.nodeId)?.has(side);
                    if (locked && !connected) return null;
                    const active =
                      (wire?.source === n.nodeId && wire.side === side) ||
                      (wire?.snap?.node.nodeId === n.nodeId && wire.snap.port === side);
                    return (
                      <button
                        type="button"
                        key={side}
                        data-port={side}
                        data-connected={!!connected}
                        data-active={active}
                        disabled={locked}
                        className="nc-port"
                        aria-label={tr("ربط", "Connect")}
                        onPointerDown={(e) => {
                          e.stopPropagation();
                          if (wire || e.button !== 0 || points.current.size) return;
                          moved.current = false;
                          e.currentTarget.setPointerCapture(e.pointerId);
                          setWire({
                            source: n.nodeId,
                            point: world(camera, local(e)),
                            side,
                            pointer: e.pointerId,
                          });
                          pick("");
                        }}
                        onLostPointerCapture={(e) => {
                          if (wire?.pointer === e.pointerId) setWire(null);
                        }}
                      />
                    );
                  })}
                </article>
              );
            })}
          </div>
        </div>
        {inspected && (
          <AgentActions
            agent={inspected}
            record={record}
            close={() => inspect("")}
            focus={locate}
            locked={locked}
            restoreBrief={() => void save({ type: "briefAccess", agentId, enabled: true })}
            rename={(name) => void save({ type: "rename", agentId, name })}
            appoint={() => {
              void save({ type: "appoint", agentId });
              inspect("");
            }}
          />
        )}
        {projects && (
          <Sheet side="project" title={tr("الكانفاس", "Canvas")} close={() => list(undefined)}>
            <Team
              saveGoal={(goal) =>
                void save({
                  type: "metadata",
                  title: project.title,
                  pinned: !!project.pinned,
                  goal,
                })
              }
              record={record}
              focus={locate}
              repos={() => {
                list(undefined);
                showRepos(true);
              }}
              select={(a) => {
                list(undefined);
                inspect(a.agentId);
              }}
            />
            {projects.length > 0 && (
              <h3 className="mb-2 px-3 text-xs text-muted-foreground">{tr("اللوحات", "Boards")}</h3>
            )}
            {projects.map((p) => (
              <button
                type="button"
                className="min-h-11 shrink-0 truncate rounded-xl px-3 text-start text-sm aria-pressed:bg-muted"
                key={p.projectId}
                aria-pressed={p.projectId === projectId}
                onClick={() => {
                  list(undefined);
                  void navigate({ to: "/nish/canvas", search: { board: p.projectId } });
                }}
              >
                {p.title}
              </button>
            ))}
          </Sheet>
        )}
        {!blueprint && repositories && (
          <Repositories
            project={project}
            close={() => showRepos(false)}
            save={(value) => save({ type: "repositories", value })}
            locked={linking}
          />
        )}
        {candidate && (
          <Sheet
            title={tr("ما الغرض من الربط؟", "How should these connect?")}
            close={() => propose(undefined)}
          >
            <div className="mb-3 flex items-center justify-center gap-3 rounded-xl bg-muted px-3 py-4 text-sm">
              <bdi className="truncate">{label(candidate.a)}</bdi>
              <span className="rtl:rotate-180">→</span>
              <bdi className="truncate">{label(candidate.b)}</bdi>
            </div>
            {purposes(candidate.a, candidate.b, blueprint).map((type) => (
              <button
                type="button"
                key={type}
                className="flex min-h-12 w-full items-center rounded-xl px-4 text-start text-sm font-medium hover:bg-muted"
                onClick={() => {
                  const link = {
                    source: candidate.a.nodeId,
                    sourcePort: candidate.from,
                    targetPort: candidate.to,
                    target: candidate.b.nodeId,
                    edgeId: uid(),
                    type,
                  };
                  propose(undefined);
                  apply({ ...latest.current, edges: [...latest.current.edges, link] });
                }}
              >
                {relations[type]}
              </button>
            ))}
          </Sheet>
        )}
        {edge && !menu && (
          <EdgePanel
            choices={purposes(
              nodes.find((n) => n.nodeId === edge.source)!,
              nodes.find((n) => n.nodeId === edge.target)!,
              blueprint,
            )}
            locked={locked}
            edge={{
              ...edge,
              ...(record.edges.find((e) => e.edgeId === edgeId)?.history
                ? { history: record.edges.find((e) => e.edgeId === edgeId)!.history! }
                : {}),
            }}
            close={() => pick("")}
            edit={(value) => {
              const rest = latest.current.edges.filter((e) => e.edgeId !== edgeId);
              apply({ ...latest.current, edges: value ? [...rest, value] : rest });
              if (!value) pick("");
            }}
          />
        )}
        {openedTask && (
          <TaskSheet
            key={openedTask.taskId}
            record={record}
            task={openedTask}
            text={texts.find((t) => t.refId === openedTask.taskId)?.content ?? openedTask.title}
            locked={locked}
            close={() => openTask("")}
            write={(text) => write(openedTask.taskId, text)}
            assign={(agent) => assign(openedTask.taskId, agent)}
            start={() => {
              const id = openedTask.taskId;
              openTask("");
              // What was just written or assigned lands first.
              void pending.current.then(() => begin(id));
            }}
            approve={() => {
              openTask("");
              void step(openedTask.taskId, "approve");
            }}
            sendBack={(reason) => void sendBack(openedTask.taskId, reason)}
            reset={() => {
              openTask("");
              void step(openedTask.taskId, "reset");
            }}
            remove={() => {
              openTask("");
              remove(nodes.filter((n) => n.refId === openedTask.taskId).map((n) => n.nodeId));
            }}
          />
        )}
        <div className="nc-status">
          {!blueprint && record.agents.length > 0 && (
            <div className="nc-pill">
              <button
                type="button"
                aria-label={tr("نظرة على الفريق", "Team overview")}
                onClick={overview}
              >
                <span data-live={working > 0}>
                  <i aria-hidden />
                  {working > 0
                    ? tr("يعمل الآن ", "Working ") + working
                    : tr("الفريق جاهز", "Team ready")}
                </span>
                {open > 0 && (
                  <span>
                    {tr("المهام ", "Tasks ")}
                    {open}
                  </span>
                )}
              </button>
              {waiting.length > 0 && (
                <button
                  type="button"
                  data-ask=""
                  onClick={() => {
                    const at = waiting.findIndex((n) => n.nodeId === selected[0]);
                    const next = waiting[(at + 1) % waiting.length]!;
                    choose([next.nodeId]);
                    focus([next], [next.nodeId]);
                  }}
                >
                  {tr("بانتظارك ", "Needs you ")}
                  {waiting.length}
                </button>
              )}
            </div>
          )}
          {fresh.length > 0 && (
            <button
              type="button"
              className="nc-note"
              onClick={() => {
                board.seen();
                focus(
                  fresh,
                  fresh.map((n) => n.nodeId),
                );
              }}
            >
              {tr("أضاف فريقك بطاقات جديدة: ", "Your team added cards: ") + fresh.length}
            </button>
          )}
          {notice && (
            <button
              key={notice}
              role="status"
              className="nc-note"
              data-brief=""
              type="button"
              onClick={() => notify("")}
              onAnimationEnd={(e) => {
                if (e.animationName === "nc-brief") notify("");
              }}
            >
              {notice}
            </button>
          )}
        </div>
        {panel === "agent" && (
          <AgentPicker
            key={turn}
            environmentId={environmentId}
            record={record}
            startIn={startIn}
            chooseRepository={() => repository(true)}
            close={() => setPanel(null)}
            place={(id, change, hello) => {
              const joined = change ? save(change) : Promise.resolve(true);
              setPanel(null);
              add("agent", id);
              if (!hello) return;
              // It speaks once the engine knows it and its card, so it sees where it is.
              void joined.then(async (ok) => {
                await pending.current;
                const agent = board.saved.current.agents.find((a) => a.agentId === id);
                if (ok && agent && !(await talk(agent, welcome(board.saved.current))))
                  notify(
                    tr("انضم الوكيل. اكتب له ليبدأ.", "The agent joined. Write to it to begin."),
                  );
              });
            }}
          />
        )}
        {panel === "vault_ref" && (
          <VaultPicker
            pages={pages}
            close={() => setPanel(null)}
            place={(id, change) => {
              if (change) void save(change);
              setPanel(null);
              add("vault_ref", id);
            }}
          />
        )}
        {!locked && (
          <nav aria-label={tr("أضف إلى اللوحة", "Add to the board")} className="nc-rail">
            {creators.map((item) => (
              <button
                key={item.id}
                type="button"
                disabled={item.disabled}
                aria-label={item.name}
                onClick={() => create(item.id)}
              >
                {item.icon}
                <span>{item.short}</span>
              </button>
            ))}
          </nav>
        )}
        {nodes.length === 0 && !locked && (
          <div className="nc-empty">
            <p>
              {blueprint
                ? tr("ارسم خريطة مشروعك", "Map your project")
                : tr("اجمع فريقك", "Gather your team")}
            </p>
            <span>
              {blueprint
                ? tr(
                    "أضف بطاقات، ثم اسحب من نقطة على حافة بطاقة إلى أخرى لتربط بينهما.",
                    "Add cards, then drag from a dot on a card's edge to another card to link them.",
                  )
                : tr(
                    "أضف أول وكيل، وسيسألك عمّا تريد بناءه ثم يقسم العمل معك.",
                    "Add the first agent. It asks what you want to build, then plans the work with you.",
                  )}
            </span>
            {blueprint ? (
              <button type="button" data-main="" onClick={() => create("note")}>
                <StickyNote size={18} />
                {tr("أضف بطاقة", "Add a card")}
              </button>
            ) : (
              <>
                <button type="button" data-main="" onClick={() => create("agent")}>
                  <UserRound size={18} />
                  {tr("أضف وكيلًا", "Add an agent")}
                </button>
                <button type="button" onClick={() => repository(false)}>
                  <FolderGit2 size={18} />
                  {project.repositories.length
                    ? tr("اختر مستودعًا آخر", "Choose another repository")
                    : tr("اختر مستودعًا", "Choose a repository")}
                </button>
              </>
            )}
          </div>
        )}
        <div className="nc-dock">
          {menu && (
            <div className="nc-popup">
              {creators.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  disabled={item.disabled}
                  onClick={() => create(item.id)}
                >
                  {item.icon}
                  {item.name}
                </button>
              ))}
            </div>
          )}
          {group.length > 0 && (
            <div className="nc-tools nc-selection">
              {blueprint && !locked && group.length > 1 && (
                <>
                  <Tool
                    name={joined ? tr("فك المجموعة", "Ungroup") : tr("تجميع", "Group")}
                    click={() => organize(false)}
                  >
                    {joined ? <Ungroup /> : <Group />}
                  </Tool>
                  <Tool name={tr("ترتيب في عمود", "Stack in column")} click={() => organize(true)}>
                    <Rows3 />
                  </Tool>
                </>
              )}
              {blueprint && !locked && group.some((n) => n.type === "note") && (
                <span className="nc-tints" role="group" aria-label={tr("اللون", "Colour")}>
                  {tints.map(([tint, name]) => (
                    <button
                      key={tint}
                      type="button"
                      data-tint={tint}
                      aria-label={name}
                      aria-pressed={group.every((n) => (n.tint ?? "ivory") === tint)}
                      onClick={() => dress({ tint })}
                    />
                  ))}
                </span>
              )}
              {group.length > 1 && (
                <span className="px-2 text-xs tabular-nums">{group.length}</span>
              )}
              <Tool name={tr("عرض المحدد", "Focus selection")} click={() => focus(group)}>
                <Maximize />
              </Tool>
              <Tool
                name={tr("تحديد متعدد", "Select multiple")}
                active={multi}
                click={() => setMulti(!multi)}
              >
                <MousePointer2 />
              </Tool>
              <Tool name={tr("حذف", "Remove")} disabled={locked} click={() => remove()}>
                <Trash2 />
              </Tool>
              <Tool
                name={tr("إلغاء التحديد", "Clear selection")}
                click={() => {
                  setMulti(false);
                  choose([]);
                }}
              >
                <X />
              </Tool>
            </div>
          )}
          <div className="nc-tools nc-bar" data-more={more}>
            {!locked && (
              <span className="nc-phone">
                <Tool
                  name={tr("إضافة", "Add")}
                  active={!!menu}
                  click={() => showMenu(menu ? null : center())}
                >
                  <Plus />
                </Tool>
              </span>
            )}
            {leader && (
              <Tool name={tr("محادثة القائد", "Chat with the lead")} click={() => chat(leader)}>
                <Crown />
              </Tool>
            )}
            <span className="nc-wide">
              <Tool name={tr("تصغير", "Zoom out")} click={() => zoom(0.8)}>
                <Minus />
              </Tool>
              <span className="w-11 text-center text-xs tabular-nums">
                {Math.round(camera.zoom * 100)}%
              </span>
              <Tool name={tr("تكبير", "Zoom in")} click={() => zoom(1.25)}>
                <ZoomIn />
              </Tool>
            </span>
            <Tool name={tr("إظهار الكل", "Fit canvas")} click={() => focus(nodes)}>
              <Scan />
            </Tool>
            <Tool
              name={tr("ترتيب تلقائي", "Arrange")}
              disabled={locked || nodes.length < 2}
              click={() => {
                const arranged = arrange(latest.current, project.coordinatorId);
                apply({ ...latest.current, nodes: arranged });
                focus(arranged);
              }}
            >
              <LayoutGrid />
            </Tool>
            <span className="nc-wide">
              <Tool
                name={tr("تحديد متعدد", "Select multiple")}
                active={multi}
                click={() => setMulti(!multi)}
              >
                <MousePointer2 />
              </Tool>
              {previous && (
                <Tool
                  name={tr("الموضع السابق", "Previous view")}
                  click={() => {
                    setCamera(previous);
                    saveView(previous, selected);
                    remember(camera);
                  }}
                >
                  <ArrowUpLeft />
                </Tool>
              )}
              {parent && (
                <Tool name={tr("اذهب إلى القائد", "Go to the lead")} click={() => focus([parent])}>
                  <Focus />
                </Tool>
              )}
            </span>
            <span className="nc-phone">
              <Tool
                name={more ? tr("أدوات أقل", "Fewer tools") : tr("أدوات أكثر", "More tools")}
                active={more}
                click={() => showMore(!more)}
              >
                <Ellipsis />
              </Tool>
            </span>
          </div>
          {!blueprint && !locked && (
            <Composer record={record} selected={chosenAgent} talk={talk} notify={notify} />
          )}
        </div>
      </div>
    </SidebarInset>
  );
}
