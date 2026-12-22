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
  Maximize,
  Minus,
  MousePointer2,
  Plus,
  Redo2,
  Scan,
  StickyNote,
  Trash2,
  Undo2,
} from "lucide-react";
import type {
  CanvasDrawing,
  CanvasSummary,
  CanvasNode,
  CanvasResult,
  CanvasRequest,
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
import { Repositories } from "./Repositories";
import { SidebarInset } from "../../ui/sidebar";
import { nishDir } from "../text";
import { uid, tr, useCanvas } from "./client";
import {
  arrange,
  purposes,
  distance,
  fit,
  midpoint,
  position,
  scale,
  world,
  type Camera,
  type Point,
} from "./geometry";

type Open = Extract<CanvasResult, { type: "open" }>;
type Edit = Extract<CanvasRequest, { type: "edit" }>["change"];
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

const note = tr("ملاحظة", "Note"),
  task = tr("مهمة", "Task");
async function withStagedFile(
  environmentId: EnvironmentId,
  file: File,
  commit: (staged: NonNullable<Awaited<ReturnType<typeof stageFile>>>) => Promise<void>,
) {
  const staged = await stageFile(environmentId, file);
  if (!staged) return false;
  try {
    await commit(staged);
    return true;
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
  const call = useCanvas(environmentId);
  const [record, setRecord] = useState(initial.workspace);
  const { project } = record;
  const navigate = useNavigate();
  const [projects, list] = useState<readonly CanvasSummary[]>();
  const blueprint = project.pageKind === "blueprint";
  const projectId = project.projectId;
  const { actions, flights, delegated } = useLive(
    environmentId,
    projectId,
    blueprint || ["Archived", "Completed"].includes(project.state) ? [] : record.agents,
    syncBoard,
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
  const [drawing, setDrawing] = useState<CanvasDrawing>({
    type: "drawing",
    nodes: record.nodes,
    edges: record.edges,
    texts: record.texts ?? [],
  });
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
  const [problem, setProblem] = useState(false);
  const [past, history] = useState<CanvasDrawing[]>([]);
  const [future, redo] = useState<CanvasDrawing[]>([]);
  const [previous, remember] = useState<Camera>();
  const viewport = useRef<HTMLDivElement>(null);
  const drag = useRef<Drag | null>(null);
  const moved = useRef(false);
  const points = useRef(new Map<number, Point>());
  const version = useRef(record.version);
  const viewVersion = useRef(initial.view?.version ?? 0);
  const failed = useRef(false);
  const pending = useRef(Promise.resolve());
  const latest = useRef(drawing);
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
      if (r?.type === "view") viewVersion.current = r.version;
      else setProblem(true);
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
  function save(change: Edit) {
    const key = uid();
    pending.current = pending.current.then(async () => {
      if (failed.current) return;
      const r = await call({
        type: "edit",
        change,
        projectId,
        deviceId,
        idempotencyKey: key,
        version: version.current,
      });
      if (r?.type !== "open") {
        failed.current = true;
        setProblem(true);
        return;
      }
      version.current = r.workspace.version;
      setRecord(r.workspace);
    });
  }
  function apply(next: CanvasDrawing, track = true) {
    if (locked || failed.current) return;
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
    if (track) {
      const before = latest.current;
      history((h) => [...h.slice(-59), before]);
      redo([]);
    }
    latest.current = next;
    setDrawing(next);
    save(next);
  }
  function undo(back: boolean) {
    const next = (back ? past : future).at(-1);
    if (!next) return;
    (back ? history : redo)((a) => a.slice(0, -1));
    (back ? redo : history)((a) => [...a, drawing]);
    apply(next, false);
    select([]);
    saveView(camera, []);
  }
  function focus(group: readonly CanvasNode[], ids = selected) {
    const el = viewport.current;
    if (!el) return;
    const c = fit(group, el.clientWidth, el.clientHeight);
    remember(camera);
    setCamera(c);
    saveView(c, ids);
  }
  const [initialFit] = useState(() => (element: HTMLDivElement | null) => {
    viewport.current = element;
    if (element && !initial.view && initial.workspace.nodes.length)
      setCamera(fit(initial.workspace.nodes, element.clientWidth, element.clientHeight));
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
  const syncing = useRef(false);
  function syncBoard(v: number) {
    if (
      v <= version.current ||
      syncing.current ||
      failed.current ||
      editing ||
      uploading ||
      drag.current ||
      document.activeElement?.matches("input,textarea,[contenteditable=true]")
    )
      return;
    syncing.current = true;
    const writes = pending.current;
    void writes
      .then(async () => {
        if (writes !== pending.current || v <= version.current || failed.current) return;
        const result = await call({ type: "open", projectId, deviceId });
        if (
          result?.type !== "open" ||
          result.workspace.version <= version.current ||
          writes !== pending.current ||
          drag.current ||
          document.activeElement?.matches("input,textarea,[contenteditable=true]")
        )
          return;
        const w = result.workspace;
        const next = {
          type: "drawing" as const,
          nodes: w.nodes,
          edges: w.edges,
          texts: w.texts ?? [],
        };
        latest.current = next;
        version.current = w.version;
        setRecord(w);
        setDrawing(next);
        history([]);
        redo([]);
        select((old) => old.filter((id) => w.nodes.some((n) => n.nodeId === id)));
      })
      .finally(() => {
        syncing.current = false;
      });
  }
  const [uploading, setUploading] = useState(false);
  function add(type: CanvasNode["type"], refId: string = uid()) {
    const current = latest.current;
    const node = {
      nodeId: uid(),
      refId,
      type,
      width: 244,
      height: 156,
      ...position(current.nodes, world(camera, menu ?? center())),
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
        (node.y + node.height) * camera.zoom + camera.y > el.clientHeight - 62 ||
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
      if (failed.current) {
        failures.push(file);
        continue;
      }
      const uploaded = await withStagedFile(environmentId, file, async (staged) => {
        const refId = uid();
        save({ type: "upload", attachment: staged.attachment, refId });
        await pending.current;
        if (!failed.current) {
          add(staged.type, refId);
          await pending.current;
        }
      }).catch(() => false);
      if (!uploaded || failed.current) failures.push(file);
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
  function remove() {
    if (
      group.some((n) =>
        record.tasks.some(
          (t) =>
            (n.refId === t.taskId &&
              (t.state !== "Draft" || t.assigneeId || t.dependencies.length)) ||
            (t.assigneeId === n.refId && t.lease),
        ),
      )
    ) {
      notify(
        tr("افصل الإسناد أو أنهِ العمل قبل الحذف", "Unassign or finish active work before removing"),
      );
      return;
    }
    const keep = nodes.filter((n) => !selected.includes(n.nodeId));
    apply({
      ...drawing,
      nodes: keep,
      texts: texts.filter((t) => keep.some((n) => n.refId === t.refId)),
      edges: drawing.edges.filter(
        (e) => !selected.includes(e.source) && !selected.includes(e.target),
      ),
    });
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
    if (e.button !== 0 || target.closest("button,input,textarea,select,a")) return;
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
  function up(e: Pointer<HTMLDivElement>) {
    if (wire) {
      if (e.pointerId !== wire.pointer) return;
      setWire(null);
      if (e.type === "pointercancel") return;
      const a = nodes.find((n) => n.nodeId === wire.source);
      const target = snap(nodes, wire.source, world(camera, local(e)), camera.zoom);
      if (!a || !target) return;
      propose({ a, b: target.node, from: wire.side, to: target.port });
      return;
    }
    if (!points.current.delete(e.pointerId)) return;
    const d = drag.current;
    window.clearTimeout(d?.timer);
    const [remaining] = points.current.values();
    drag.current = remaining ? { start: remaining, nodes, ids: [], camera } : null;
    if (!d || d.pinch) return;
    if (preview && e.type !== "pointercancel") apply({ ...latest.current, nodes: preview });
    else if (!d.ids.length && distance(local(e), d.start) < 3) choose([]);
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
    const next = nodes.map((n) => {
      if (!selected.includes(n.nodeId)) return n;
      const { groupId: _, ...rest } = n;
      if (!column && joined) return rest;
      if (!column) return { ...rest, groupId: id };
      const result = { ...rest, groupId: id, x: anchor.x, y };
      y += n.height + 22;
      return result;
    });
    apply({ ...drawing, nodes: next });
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
    if (id === "note" || id === "task") add(id);
    else if (id === "agent") setPanel("agent");
    else if (id === "media") setPanel("media");
    else setPanel("vault_ref");
  };
  return (
    <SidebarInset data-nish-page dir={nishDir} className="h-dvh min-h-0 overflow-hidden">
      <header className="nc-top flex items-center gap-1 border-b border-border px-2 pb-1">
        <Tool
          name={blueprint ? tr("الخزنة", "Vault") : tr("المشاريع", "Projects")}
          click={() => {
            if (savedView.current !== undefined) flush();
            void pending.current.then(() => {
              if (!failed.current) exit();
            });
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
              save({ type: "metadata", title, pinned: !!project.pinned });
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
            void pending.current.then(async () => {
              if (failed.current) return;
              if (browse) {
                browse();
                return;
              }
              const r = await call({ type: "list" });
              if (r?.type === "list") list(r.projects);
              else setProblem(true);
            });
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
      {problem && (
        <button
          className="bg-destructive/10 p-2 text-sm text-destructive"
          onClick={() => window.location.reload()}
          type="button"
        >
          {tr("تعذّر الحفظ. أعد تحميل النسخة المحفوظة", "Save failed. Reload saved version")}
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
      {!uploading && retry.length > 0 && !problem && (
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
                  style={{ left: n.x, top: n.y, width: n.width, height: n.height }}
                >
                  {(agent || file || n.type === "vault_ref") && (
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
                    agent && (
                      <AgentBody
                        agent={agent}
                        action={actions.find((a) => a.agentId === agent.agentId)}
                        delegated={delegated.find((a) => a.agentId === agent.agentId)}
                        inspect={() => inspect(agent.agentId)}
                        zoom={camera.zoom}
                        record={record}
                        save={save}
                        locked={locked}
                      />
                    )
                  ) : n.type === "vault_ref" ? (
                    <VaultBody pages={pages} record={record} id={n.refId} />
                  ) : (
                    <>
                      <header className="flex h-10 shrink-0 items-center gap-2 text-xs text-muted-foreground">
                        {isTask ? <CheckSquare size={16} /> : <StickyNote size={16} />}
                        <span className="flex-1">{title}</span>
                        <GripHorizontal size={16} />
                      </header>
                      {editing === n.nodeId && !locked ? (
                        <textarea
                          dir="auto"
                          className="min-h-0 flex-1 resize-none touch-auto select-text text-base outline-none"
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
                          className="min-h-0 flex-1 overflow-hidden whitespace-pre-wrap break-words text-start text-sm"
                          onClick={() => {
                            if (!multi && !locked) setEditing(n.nodeId);
                          }}
                        >
                          {camera.zoom < 0.55 ? content.slice(0, 28) : content || title}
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
            restoreBrief={() => save({ type: "briefAccess", agentId, enabled: true })}
            rename={(name) => save({ type: "rename", agentId, name })}
            appoint={() => {
              save({ type: "appoint", agentId });
              inspect("");
            }}
          />
        )}
        {projects && (
          <Sheet side="project" title={tr("الكانفاس", "Canvas")} close={() => list(undefined)}>
            <Team
              saveGoal={(goal) =>
                save({ type: "metadata", title: project.title, pinned: !!project.pinned, goal })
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
            <h3 className="mb-2 px-3 text-xs text-muted-foreground">
              {tr("المشاريع", "Projects")}
            </h3>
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
            locked={locked || record.tasks.some((t) => t.lease || t.pendingRecovery)}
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
                  apply({ ...drawing, edges: [...drawing.edges, link] });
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
              const rest = drawing.edges.filter((e) => e.edgeId !== edgeId);
              apply({ ...drawing, edges: value ? [...rest, value] : rest });
              if (!value) pick("");
            }}
          />
        )}
        {notice && (
          <button
            className="absolute start-3 top-3 z-20 rounded-xl border border-border bg-background p-3 text-sm"
            type="button"
            onClick={() => notify("")}
          >
            {notice}
          </button>
        )}
        {panel === "agent" && (
          <AgentPicker
            environmentId={environmentId}
            record={record}
            close={() => setPanel(null)}
            place={(id, change) => {
              if (change) save(change);
              setPanel(null);
              add("agent", id);
            }}
          />
        )}
        {panel === "vault_ref" && (
          <VaultPicker
            pages={pages}
            close={() => setPanel(null)}
            place={(id, change) => {
              if (change) save(change);
              setPanel(null);
              add("vault_ref", id);
            }}
          />
        )}
        {menu && (
          <div className="nc-popup absolute end-3 top-2">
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
          <div className="nc-empty" role="note">
            <p>
              {blueprint
                ? tr("ارسم خريطة مشروعك", "Map your project")
                : tr("ابدأ فريقك", "Start your team")}
            </p>
            <span>
              {blueprint
                ? tr(
                    "أضف بطاقات من الشريط، ثم اسحب من نقطة على حافة بطاقة إلى أخرى لتربط بينهما.",
                    "Add cards from the rail, then drag from a dot on a card's edge to another card to link them.",
                  )
                : tr(
                    "أضف وكيلًا أو مهمة من الشريط، ثم اربط بينها بالسحب من حافة البطاقة.",
                    "Add an agent or a task from the rail, then link them by dragging from a card's edge.",
                  )}
            </span>
          </div>
        )}
        <div className="nc-tools">
          {leader && (
            <Tool name={tr("محادثة الأب", "Chat with coordinator")} click={() => chat(leader)}>
              <Crown />
            </Tool>
          )}
          <Tool name={tr("تصغير", "Zoom out")} click={() => zoom(0.8)}>
            <Minus />
          </Tool>
          <span className="w-11 text-center text-xs tabular-nums">
            {Math.round(camera.zoom * 100)}%
          </span>{" "}
          <Tool name={tr("تكبير", "Zoom in")} click={() => zoom(1.25)}>
            <Plus />
          </Tool>
          <Tool name={tr("إظهار الكل", "Fit canvas")} click={() => focus(nodes)}>
            <Scan />
          </Tool>
          <Tool
            name={tr("تحديد متعدد", "Select multiple")}
            active={multi}
            click={() => setMulti(!multi)}
          >
            <MousePointer2 />
          </Tool>
          <Tool
            name={tr("ترتيب تلقائي", "Arrange")}
            disabled={locked || nodes.length < 2}
            click={() => {
              const arranged = arrange(drawing, project.coordinatorId);
              apply({ ...drawing, nodes: arranged });
              focus(arranged);
            }}
          >
            <LayoutGrid />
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
            <Tool name={tr("الأب", "Coordinator")} click={() => focus([parent])}>
              <Focus />
            </Tool>
          )}
        </div>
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
            <Tool name={tr("عرض المحدد", "Focus selection")} click={() => focus(group)}>
              <Maximize />
            </Tool>
            <Tool name={tr("حذف", "Remove")} disabled={locked} click={remove}>
              <Trash2 />
            </Tool>
          </div>
        )}
      </div>
    </SidebarInset>
  );
}
