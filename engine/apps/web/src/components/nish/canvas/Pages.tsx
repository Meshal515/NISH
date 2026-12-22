/* oxlint-disable shadcn/no-unknown-classes -- Scoped styles live in canvas.css. */
import { useNavigate } from "@tanstack/react-router";
import { useState, useEffect, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";
import {
  ArrowLeft,
  BookOpen,
  ChevronDown,
  ChevronRight,
  Circle,
  PanelRight,
  PenLine,
  Folder,
  FolderOpen,
  Paperclip,
  Search,
  Square,
  X,
  MessageSquare,
} from "lucide-react";
import type { CanvasResult, CanvasSummary, EnvironmentId } from "@t3tools/contracts";
import { Blocks } from "./Blocks";
import { NishPageChat } from "../PageChat";
import { useMediaQuery } from "../../../hooks/useMediaQuery";
import { stageFile } from "./Assets";
import { Backlinks } from "./VaultMap";
import { SidebarInset } from "../../ui/sidebar";
import { nishDir } from "../text";
import { device, tr, uid, useCanvas } from "./client";
type Kind = NonNullable<CanvasSummary["pageKind"]>;
const note = tr("ملاحظة", "Note");
const blueprint = tr("مخطط", "Blueprint");
export function PageMark({ kind }: { kind: Kind }) {
  const Icon =
    kind === "note" ? Circle : kind === "folder" ? Folder : kind === "vault" ? FolderOpen : Square;
  return <Icon size={17} strokeWidth={1.8} className="shrink-0" />;
}
export function Sheet({
  title,
  close,
  children,
  side = false,
}: {
  title: string;
  close: () => void;
  children: ReactNode;
  side?: boolean | "project";
}) {
  const panel = useRef<HTMLElement>(null);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- modal portal shields the application and restores keyboard focus on exit
  useEffect(() => {
    const app = document
      .querySelector<HTMLElement>("[data-nish-page], [data-chat-header]")
      ?.closest<HTMLElement>("body > *");
    const previous = document.activeElement;
    const wasInert = app?.inert ?? false;
    if (app) app.inert = true;
    panel.current?.focus();
    return () => {
      if (app) app.inert = wasInert;
      if (previous instanceof HTMLElement) previous.focus({ preventScroll: true });
    };
  }, []);
  return createPortal(
    <div
      dir={nishDir}
      className="nc-layer"
      onPointerDown={(e) => e.stopPropagation()}
      onKeyDown={(e) => {
        if (e.key !== "Escape") return;
        e.stopPropagation(); // a sheet over a sheet: only the top one goes
        close();
      }}
    >
      <button
        type="button"
        aria-label={tr("رجوع", "Back")}
        className="absolute inset-0 bg-black/30"
        onClick={close}
      />
      <section
        role="dialog"
        ref={panel}
        tabIndex={-1}
        aria-label={title}
        aria-modal="true"
        data-project-drawer={side === "project" ? "" : undefined}
        className={side ? "nc-drawer" : "nc-sheet"}
      >
        <header className="mb-2 flex min-h-11 items-center justify-between">
          <h2 className="ps-2 text-base font-semibold">{title}</h2>
          <button
            type="button"
            className="nc-action"
            aria-label={tr("إغلاق", "Close")}
            onClick={close}
          >
            <X />
          </button>
        </header>
        {children}
      </section>
    </div>,
    document.body,
  );
}
export function CreatePage({
  environmentId,
  parentPageId,
}: {
  environmentId: EnvironmentId;
  parentPageId?: string | undefined;
}) {
  const call = useCanvas(environmentId);
  const go = useNavigate();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  async function create(pageKind: Kind) {
    setBusy(true);
    const projectId = uid();
    const r = await call({
      type: "create",
      pageKind,
      projectId,
      ...(parentPageId ? { parentPageId } : {}),
      deviceId: device(),
      version: 0,
      idempotencyKey: uid(),
      title:
        pageKind === "note"
          ? tr("ملاحظة بلا عنوان", "Untitled note")
          : tr("مخطط بلا عنوان", "Untitled blueprint"),
    });
    if (r?.type === "open") {
      void go({ to: "/nish/vault", search: { page: projectId } });
    } else {
      setError(true);
      setBusy(false);
    }
  }
  return (
    <section data-nish-create className="mx-auto my-auto w-full max-w-md px-5 py-12">
      <h2 className="mb-1 text-xl font-semibold">{tr("لا يوجد ملف مفتوح", "No file is open")}</h2>
      <p className="mb-6 text-sm text-muted-foreground">
        {tr(
          "أنشئ ملاحظة أو مخططًا، أو افتح ملفًا من القائمة.",
          "Create a note or a blueprint, or open a file from the list.",
        )}
      </p>
      <div className="flex flex-col">
        {(["note", "blueprint"] as const).map((kind) => (
          <button
            type="button"
            key={kind}
            disabled={busy}
            onClick={() => void create(kind)}
            className="flex min-h-12 items-center gap-3 rounded-xl px-3 text-start transition-colors hover:bg-(--nish-fill) disabled:opacity-50"
          >
            <PageMark kind={kind} />
            <span className="flex-1 font-medium">
              {kind === "note" ? tr("ملاحظة جديدة", "New note") : tr("مخطط جديد", "New blueprint")}
            </span>
            <small className="text-muted-foreground">
              {kind === "note"
                ? tr("كتابة وقراءة", "Write and read")
                : tr("خريطة بصرية للمشروع", "A visual map of the project")}
            </small>
          </button>
        ))}
      </div>
      {error && (
        <p className="mt-4 text-sm text-destructive">
          {tr("تعذّر إنشاء الصفحة", "Page creation failed")}
        </p>
      )}
    </section>
  );
}
export function PageTree({
  items,
  current,
  pick,
  file,
}: {
  items: readonly CanvasSummary[];
  current: string;
  pick: (page: CanvasSummary) => void;
  file?: (page: CanvasSummary, id: string) => void;
}) {
  const [query, setQuery] = useState("");
  const [collapsed, setCollapsed] = useState<string[]>([]);
  const term = query.trim().toLowerCase();
  const byId = new Map(items.map((p) => [p.projectId, p]));
  const matches = items.filter(
    (p) =>
      p.state !== "Archived" &&
      [p.title, ...(p.attachments?.map((f) => f.name) ?? [])].some((t) =>
        t.toLowerCase().includes(term),
      ),
  );
  const ids = new Set(matches.map((p) => p.projectId));
  for (const item of matches) {
    let parent = item.parentPageId;
    while (parent && !ids.has(parent)) {
      const folder = byId.get(parent);
      if (!folder || folder.state === "Archived") break;
      ids.add(parent);
      parent = folder.parentPageId;
    }
  }
  const filtered = items.filter((p) => ids.has(p.projectId));
  const groups = new Map<string | null, CanvasSummary[]>();
  for (const p of filtered) {
    const key = p.parentPageId && ids.has(p.parentPageId) ? p.parentPageId : null;
    const siblings = groups.get(key) ?? [];
    siblings.push(p);
    groups.set(key, siblings);
  }
  function tree(parent: string | null, depth: number): ReactNode {
    return (groups.get(parent) ?? []).map((p) => {
      const id = p.projectId;
      const children = groups.has(id) || (file && !!p.attachments?.length);
      const folded = collapsed.includes(id) && !term;
      return (
        <div key={id} className={depth && depth < 5 ? "ms-4 border-s border-border ps-1" : ""}>
          <div
            data-nish-tree-row
            className="flex min-h-11 items-center rounded-xl px-1 hover:bg-muted/50 aria-[current=page]:bg-muted"
            aria-current={current === id ? "page" : undefined}
          >
            {children ? (
              <button
                type="button"
                className="grid size-8 shrink-0 place-items-center"
                aria-label={(folded ? tr("توسيع", "Expand") : tr("طي", "Collapse")) + " " + p.title}
                aria-expanded={!folded}
                onClick={() =>
                  setCollapsed(folded ? collapsed.filter((k) => k !== id) : [...collapsed, id])
                }
              >
                {folded ? (
                  <ChevronRight className="rtl:rotate-180" size={16} />
                ) : (
                  <ChevronDown size={16} />
                )}
              </button>
            ) : (
              <span className="w-8" />
            )}
            <button
              type="button"
              className="flex min-h-11 min-w-0 flex-1 items-center gap-3 text-start text-sm"
              onClick={() => pick(p)}
            >
              <PageMark kind={p.pageKind ?? "note"} />
              <bdi className="truncate">{p.title}</bdi>
            </button>
          </div>
          {file &&
            !folded &&
            p.attachments
              ?.filter(
                (f) =>
                  !term ||
                  p.title.toLowerCase().includes(term) ||
                  f.name.toLowerCase().includes(term),
              )
              .map((f) => (
                <button
                  key={f.refId}
                  className="flex min-h-10 w-full items-center gap-2 ps-14 text-sm text-muted-foreground"
                  type="button"
                  onClick={() => file(p, f.refId)}
                >
                  <Paperclip size={14} />
                  <bdi className="truncate">{f.name}</bdi>
                </button>
              ))}
          {children && !folded && tree(id, depth + 1)}
        </div>
      );
    });
  }
  return (
    <>
      <label className="mb-3 flex h-11 items-center gap-2 rounded-xl bg-muted/60 px-3 focus-within:ring-1 focus-within:ring-inset focus-within:ring-ring">
        <Search size={16} />
        <input
          type="search"
          className="min-w-0 flex-1 text-sm outline-none"
          value={query}
          placeholder={tr("بحث في الصفحات", "Search pages")}
          onChange={(e) => setQuery(e.target.value)}
        />
      </label>
      {filtered.length ? (
        tree(null, 0)
      ) : (
        <p className="p-4 text-sm text-muted-foreground">{tr("لا توجد صفحات", "No pages found")}</p>
      )}
    </>
  );
}
export function NotePage({
  initial,
  environmentId,
  deviceId,
  exit,
  browse,
  pane,
  pages,
  openPage,
}: {
  initial: Extract<CanvasResult, { type: "open" }>;
  environmentId: EnvironmentId;
  deviceId: string;
  exit: () => void;
  browse: () => void;
  /** On the PC, the vault's file pane stays beside the note. */
  pane?: ReactNode;
  /** The vault's pages, which `[[links]]` in the note can name and open. */
  pages?: readonly CanvasSummary[];
  openPage?: (projectId: string) => void;
}) {
  const { project, document = "" } = initial.workspace;
  const locked = project.state === "Completed" || project.state === "Archived";
  const [title, setTitle] = useState(project.title);
  const [files, setFiles] = useState(initial.workspace.files);
  const [uploadError, report] = useState(false);
  const [text, setText] = useState(document);
  const [reading, read] = useState(locked);
  const [status, mark] = useState<"dirty" | "saved" | "error">("saved");
  const call = useCanvas(environmentId);
  const version = useRef(initial.workspace.version);
  const buffer = useRef({ title: project.title, text: document });
  const saved = useRef({ title: project.title, text: document });
  const [chat, showChat] = useState(false);
  const wide = useMediaQuery("(width >= 48rem)");
  const writes = useRef(Promise.resolve(true));
  const timer = useRef<number | undefined>(undefined);
  function flush() {
    window.clearTimeout(timer.current);
    const snapshot = buffer.current;
    writes.current = writes.current.then(async (ok) => {
      if (!ok) return false;
      const edits = [];
      if (snapshot.title !== saved.current.title)
        edits.push({ type: "metadata" as const, title: snapshot.title, pinned: !!project.pinned });
      if (snapshot.text !== saved.current.text)
        edits.push({ type: "document" as const, text: snapshot.text });
      for (const change of edits) {
        const result = await call({
          type: "edit",
          projectId: project.projectId,
          version: version.current,
          idempotencyKey: uid(),
          deviceId,
          change,
        });
        if (result?.type !== "open") {
          mark("error");
          return false;
        }
        version.current = result.workspace.version;
      }
      saved.current = snapshot;
      if (buffer.current === snapshot) mark("saved");
      return true;
    });
    return writes.current;
  }
  async function attach(file: File) {
    report(false);
    const staged = await stageFile(environmentId, file);
    if (!staged) {
      report(true);
      return;
    }
    const refId = uid();
    void flush();
    writes.current = writes.current.then(async (ok) => {
      if (!ok) return false;
      const r = await call({
        type: "edit",
        projectId: project.projectId,
        deviceId,
        version: version.current,
        idempotencyKey: uid(),
        change: { type: "upload", attachment: staged.attachment, refId },
      });
      if (r?.type !== "open") {
        mark("error");
        return false;
      }
      version.current = r.workspace.version;
      setFiles(r.workspace.files);
      return true;
    });
    const attached = await writes.current.finally(() => staged.release());
    if (attached) return refId;
  }
  function change(value: { title?: string; text?: string }) {
    buffer.current = { ...buffer.current, ...value };
    if (status !== "error") mark("dirty");
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(flush, 420);
  }
  return (
    <SidebarInset dir={nishDir} data-nish-page className="h-dvh min-h-0 flex-row overflow-hidden">
      {pane}
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        <header className="nc-top flex items-center gap-1 border-b border-border px-2 pb-1">
          <button
            className="nc-action"
            type="button"
            aria-label={tr("الصفحات", "Pages")}
            onClick={() =>
              void flush().then((ok) => {
                if (ok) exit();
              })
            }
          >
            <ArrowLeft className="rtl:rotate-180" />
          </button>
          <button
            className={pane ? "nc-action md:hidden" : "nc-action"}
            type="button"
            aria-label={tr("مستكشف الملاحظات", "Note explorer")}
            onClick={() =>
              void flush().then((ok) => {
                if (ok) browse();
              })
            }
          >
            <PanelRight className="rtl:-scale-x-100" />
          </button>
          <div className="flex min-w-0 flex-1 items-center gap-2 text-sm text-muted-foreground">
            <Circle size={13} />
            {note}
          </div>
          {status === "dirty" && (
            <small className="text-muted-foreground">{tr("حفظ…", "Saving…")}</small>
          )}
          <button
            className="nc-action"
            type="button"
            aria-label={tr("محادثة الصفحة", "Page chat")}
            aria-pressed={chat}
            data-nish-page-chat-toggle=""
            onClick={() => showChat(!chat)}
          >
            <MessageSquare />
          </button>
          {!locked && (
            <>
              <button
                className="nc-action"
                type="button"
                aria-label={reading ? tr("تحرير", "Edit") : tr("قراءة", "Read")}
                onClick={() => read(!reading)}
              >
                {reading ? <PenLine /> : <BookOpen />}
              </button>
            </>
          )}
        </header>
        {status === "error" && (
          <p role="alert" className="p-3 text-sm text-destructive">
            {tr(
              "تعذّر الحفظ. احتفظ بنصك قبل إعادة الفتح.",
              "Could not save. Copy your text before reopening.",
            )}
          </p>
        )}
        <div className="min-h-0 flex-1 overflow-auto px-6 py-10 scrollbar-gutter-both">
          <div className="mx-auto flex min-h-full max-w-2xl flex-col gap-6">
            <input
              dir="auto"
              className="w-full bg-transparent text-3xl font-semibold tracking-tight outline-none"
              aria-label={tr("عنوان الملاحظة", "Note title")}
              value={title}
              readOnly={reading}
              onFocus={(e) => e.currentTarget.select()}
              onChange={(e) => {
                setTitle(e.target.value);
                change({ title: e.target.value.trim() || project.title });
              }}
              onBlur={() => {
                setTitle(buffer.current.title);
                void flush();
              }}
            />
            {uploadError && <p role="alert">{tr("فشل رفع المرفق", "Upload failed")}</p>}
            <Blocks
              text={text}
              files={files}
              environmentId={environmentId}
              reading={reading}
              attach={attach}
              update={(value) => {
                setText(value);
                change({ text: value });
              }}
              blur={() => void flush()}
              pages={pages}
              openPage={(id) =>
                void flush().then((ok) => {
                  if (ok) openPage?.(id);
                })
              }
            />
            <Backlinks environmentId={environmentId} id={project.projectId} />
          </div>
        </div>
      </div>
      {chat && (
        <NishPageChat
          environmentId={environmentId}
          pageId={project.projectId}
          title={title.trim() || project.title}
          page={() => `# ${buffer.current.title}\n\n${buffer.current.text}`}
          wide={wide}
          close={() => showChat(false)}
        />
      )}
    </SidebarInset>
  );
}
