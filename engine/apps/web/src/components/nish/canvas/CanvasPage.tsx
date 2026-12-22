/* oxlint-disable shadcn/no-unknown-classes -- Scoped workspace styles live in canvas.css. */
/* oxlint-disable t3code/no-untranslated-copy -- NISH ships Arabic alongside English. */
import { useAtomValue } from "@effect/atom-react";
import { Navigate, useNavigate } from "@tanstack/react-router";
import type { CanvasResult, CanvasSummary, EnvironmentId } from "@t3tools/contracts";
import {
  Check,
  ChevronDown,
  Ellipsis,
  Layers,
  MessagesSquare,
  Pencil,
  Pin,
  Plus,
  RotateCcw,
  Search,
  Trash2,
} from "lucide-react";
import { useEffect, useEffectEvent, useState } from "react";
import { primaryEnvironmentIdAtom } from "../../../state/primaryEnvironment";
import { Board } from "./Board";
import { NishPage, NishTitle, press } from "../Page";
import { Sheet } from "./Pages";
import { NishCanvasPage as ActiveChats } from "../VaultPage";

import { device, tr, uid, useCanvas } from "./client";
import "./canvas.css";

const labels: Record<CanvasSummary["state"], string> = {
  Created: tr("جديد", "New"),
  Planning: tr("تخطيط", "Planning"),
  Starting: tr("بدء", "Starting"),
  Active: tr("نشط", "Active"),
  Waiting: tr("انتظار", "Waiting"),
  Paused: tr("متوقف", "Paused"),
  Recovering: tr("استعادة", "Recovering"),
  Completed: tr("مكتمل", "Completed"),
  Archived: tr("المحذوفة", "Deleted"),
};
const choice = "flex min-h-13 w-full items-center gap-3 rounded-xl px-4 py-2 text-start text-base";
const untitled = tr("كانفاس بلا عنوان", "Untitled canvas");
/** What a person looks for in the list. The engine's own states stay inside the board. */
type View = "recent" | "working" | "done" | "deleted";
const views: Record<View, string> = {
  recent: tr("الحديثة", "Recent"),
  working: tr("فيها عمل جارٍ", "In progress"),
  done: tr("المكتملة", "Finished"),
  deleted: tr("المحذوفة", "Deleted"),
};
const shows = (view: View, p: CanvasSummary) =>
  view === "deleted"
    ? p.state === "Archived"
    : view === "done"
      ? p.state === "Completed"
      : p.state !== "Archived" &&
        p.state !== "Completed" &&
        (view === "recent" || (p.count > 0 && p.state !== "Created" && p.state !== "Paused"));
const problem = tr(
  "تعذّر الحفظ أو تغيّرت النسخة. أعد التحميل للتحقق.",
  "Couldn’t save or the project changed. Reload to verify.",
);
export function CanvasPage({ board }: { board: string | undefined }) {
  const environmentId = useAtomValue(primaryEnvironmentIdAtom);
  if (!environmentId)
    return (
      <NishPage>
        <NishTitle title={tr("الكانفاس", "Canvas")} back />
        {tr("بانتظار الاتصال", "Waiting for connection")}
      </NishPage>
    );
  return <Connected key={environmentId} environmentId={environmentId} board={board} />;
}
function Connected({
  environmentId,
  board,
}: {
  environmentId: EnvironmentId;
  board: string | undefined;
}) {
  const call = useCanvas(environmentId);
  const load = useEffectEvent(call);
  const [deviceId] = useState(device);
  const navigate = useNavigate();
  const go = (id?: string) =>
    void navigate({ to: "/nish/canvas", search: id ? { board: id } : {} });
  const [result, setResult] = useState<CanvasResult>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const [search, setSearch] = useState("");
  const [view, setView] = useState<View>("recent");
  const [choosing, setChoosing] = useState(false);
  const [menu, setMenu] = useState<CanvasSummary>();
  const [naming, setNaming] = useState<string>();
  /** Just deleted, so one tap brings them back. */
  const [gone, setGone] = useState<readonly CanvasSummary[]>([]);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- each route owns one initial snapshot
  useEffect(() => {
    let active = true;
    void load(board ? { type: "open", projectId: board, deviceId } : { type: "list" }).then((r) => {
      if (active) {
        if (r) setResult(r);
        else setError(true);
      }
    });
    return () => {
      active = false;
    };
  }, [board, deviceId]);
  const boards = result?.type === "list" ? result.projects : [];
  const create = async () => {
    if (busy) return;
    // The empty one from last time will do: another would only pile up in the list.
    const blank = boards.find((p) => p.state === "Created" && !p.count && p.title === untitled);
    if (blank) return go(blank.projectId);
    setBusy(true);
    const projectId = uid();
    const r = await call({
      type: "create",
      projectId,
      deviceId,
      version: 0,
      idempotencyKey: uid(),
      title: untitled,
    });
    if (r?.type === "open") go(projectId);
    else setError(true);
    setBusy(false);
  };
  const edit = async (p: Pick<CanvasSummary, "projectId" | "version" | "title" | "pinned">) => {
    setBusy(true);
    const r = await call({
      type: "edit",
      projectId: p.projectId,
      deviceId,
      version: p.version,
      idempotencyKey: uid(),
      change: { type: "metadata", title: p.title, pinned: p.pinned },
    });
    if (r?.type === "open") {
      if (board) setResult(r);
      else {
        const list = await call({ type: "list" });
        if (list) setResult(list);
        else setError(true);
      }
    } else setError(true);
    setBusy(false);
  };
  const shelve = async (which: readonly CanvasSummary[], deleted: boolean) => {
    setBusy(true);
    setMenu(undefined);
    const done: string[] = [];
    for (const p of which) {
      const r = await call({
        type: "edit",
        projectId: p.projectId,
        deviceId,
        version: p.version,
        idempotencyKey: uid(),
        change: { type: "shelve", deleted },
      });
      if (r?.type === "open") done.push(p.projectId);
      else setError(true);
    }
    const list = await call({ type: "list" });
    if (list?.type === "list") {
      setResult(list);
      // With the versions they have now, or bringing them back would be refused.
      setGone(deleted ? list.projects.filter((p) => done.includes(p.projectId)) : []);
    } else setError(true);
    setBusy(false);
  };
  const alert = error && (
    <button
      type="button"
      className="w-full bg-destructive/10 p-3 text-sm text-destructive"
      onClick={() => window.location.reload()}
    >
      {problem}
    </button>
  );
  if (board === "live") return <ActiveChats />;
  if (result?.type === "open") {
    if (result.workspace.project.pageKind)
      return (
        <Navigate to="/nish/vault" search={{ page: result.workspace.project.projectId }} replace />
      );
    return (
      <Board initial={result} deviceId={deviceId} environmentId={environmentId} exit={() => go()} />
    );
  }
  const empty = boards.filter((p) => p.state === "Created" && !p.count && !p.pinned);
  const projects =
    result?.type === "list"
      ? result.projects.filter(
          (p) =>
            shows(view, p) &&
            p.title.toLocaleLowerCase().includes(search.trim().toLocaleLowerCase()),
        )
      : [];
  const searching = Boolean(search.trim()) || view !== "recent";
  const add = tr("كانفاس جديد", "New canvas");
  return (
    <NishPage>
      <div className="nc-heading">
        <NishTitle
          title={tr("الكانفاس", "Canvas")}
          back
          end={
            <div className="flex items-center gap-1">
              <button
                className="nc-action"
                type="button"
                aria-label={tr("المحادثات الجارية", "Active chats")}
                onClick={() => go("live")}
              >
                <MessagesSquare />
              </button>
              <button
                className="nc-action bg-foreground text-background"
                type="button"
                disabled={busy}
                aria-label={add}
                onClick={() => void create()}
              >
                <Plus />
              </button>
            </div>
          }
        />
      </div>
      {alert}
      <div className="flex items-center gap-2">
        <label className="flex h-11 min-w-0 flex-1 items-center gap-2 rounded-2xl bg-muted/60 px-3 text-muted-foreground">
          <Search size={17} />
          <input
            className="min-w-0 flex-1 text-sm text-foreground outline-none"
            type="search"
            placeholder={tr("ابحث في الكانفاس", "Search canvases")}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </label>
        <button
          type="button"
          aria-haspopup="dialog"
          aria-label={tr("اعرض", "Show") + ": " + views[view]}
          className="flex h-11 shrink-0 items-center gap-1 rounded-xl px-2 text-sm"
          onClick={() => setChoosing(true)}
        >
          {views[view]}
          <ChevronDown size={15} />
        </button>
      </div>
      {projects.length === 0 && result && (
        <section className="mt-24 flex flex-col items-center gap-3 text-center">
          <div className="nc-surface grid size-24 place-items-center rounded-3xl border border-border">
            <Layers size={40} strokeWidth={1.3} />
          </div>
          <h2 className="mt-2 text-lg font-medium">
            {searching
              ? tr("لا توجد نتائج", "No matches")
              : tr("مساحة لأفكارك وفريقك", "A space for your ideas and team")}
          </h2>
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              if (searching) {
                setSearch("");
                setView("recent");
              } else void create();
            }}
            className="mt-1 flex min-h-11 items-center gap-2 rounded-full bg-foreground px-5 text-sm font-medium text-background"
          >
            {searching ? (
              tr("اعرض كل اللوحات", "Show all canvases")
            ) : (
              <>
                <Plus size={16} />
                {add}
              </>
            )}
          </button>
        </section>
      )}
      {gone.length > 0 ? (
        <div
          role="status"
          className="mt-3 flex min-h-12 items-center justify-between gap-3 rounded-2xl bg-muted/60 ps-4 pe-1 text-sm"
        >
          <span className="min-w-0 truncate">
            {gone.length === 1
              ? tr(`حُذف «${gone[0]!.title}»`, `Deleted “${gone[0]!.title}”`)
              : tr(
                  `حُذفت اللوحات الفارغة (${gone.length})`,
                  `Deleted ${gone.length} empty canvases`,
                )}
          </span>
          <button
            type="button"
            className="min-h-11 shrink-0 rounded-xl px-4 font-medium"
            disabled={busy}
            onClick={() => void shelve(gone, false)}
          >
            {tr("تراجع", "Undo")}
          </button>
        </div>
      ) : (
        !searching &&
        empty.length > 1 && (
          <button
            type="button"
            className="mt-2 flex min-h-11 items-center gap-2 rounded-xl px-2 text-sm text-muted-foreground"
            disabled={busy}
            onClick={() => void shelve(empty, true)}
          >
            <Trash2 size={16} />
            {tr(
              `احذف اللوحات الفارغة (${empty.length})`,
              `Delete empty canvases (${empty.length})`,
            )}
          </button>
        )
      )}
      <div className="mt-4 grid gap-3 lg:grid-cols-2">
        {projects.map((p) => (
          <div
            key={p.projectId}
            className="flex min-w-0 items-center gap-2 rounded-2xl border border-border/70 bg-muted/20 p-2 transition-colors hover:bg-muted/50 focus-within:border-foreground/40"
          >
            <button
              type="button"
              onClick={() => go(p.projectId)}
              className={
                press + " flex min-h-14 min-w-0 flex-1 items-center gap-3 rounded-xl text-start"
              }
            >
              <span className="nc-surface grid size-11 shrink-0 place-items-center rounded-xl border border-border">
                <Layers size={19} />
              </span>
              <span className="min-w-0">
                <bdi className="block truncate font-medium">{p.title}</bdi>
                <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
                  {p.pinned && (
                    <Pin size={12} fill="currentColor" aria-label={tr("مثبّت", "Pinned")} />
                  )}
                  {p.count
                    ? labels[p.state] + " · " + tr("البطاقات", "Cards") + " " + p.count
                    : tr("فارغة", "Empty")}
                </span>
              </span>
            </button>
            <button
              className="nc-action text-muted-foreground"
              type="button"
              disabled={busy}
              aria-haspopup="dialog"
              aria-label={tr("خيارات", "Options for") + " " + p.title}
              onClick={() => {
                setNaming(undefined);
                setMenu(p);
              }}
            >
              <Ellipsis />
            </button>
          </div>
        ))}
      </div>
      {choosing && (
        <Sheet title={tr("اعرض", "Show")} close={() => setChoosing(false)}>
          {(Object.keys(views) as View[]).map((key) => (
            <button
              key={key}
              type="button"
              aria-pressed={view === key}
              className={choice + " justify-between"}
              onClick={() => {
                setView(key);
                setChoosing(false);
              }}
            >
              <span>
                {views[key]}{" "}
                <span className="text-sm tabular-nums text-muted-foreground">
                  {boards.filter((p) => shows(key, p)).length}
                </span>
              </span>
              {view === key && <Check size={18} />}
            </button>
          ))}
        </Sheet>
      )}
      {menu && (
        <Sheet title={menu.title} close={() => setMenu(undefined)}>
          {naming !== undefined ? (
            <form
              className="flex items-center gap-2 p-2"
              onSubmit={(e) => {
                e.preventDefault();
                const title = naming.trim();
                setMenu(undefined);
                if (title && title !== menu.title) void edit({ ...menu, title });
              }}
            >
              <input
                dir="auto"
                autoFocus
                maxLength={120}
                className="h-12 min-w-0 flex-1 rounded-xl bg-muted/60 px-4 text-base outline-none"
                aria-label={tr("اسم اللوحة", "Canvas name")}
                value={naming}
                onChange={(e) => setNaming(e.target.value)}
              />
              <button
                type="submit"
                className="min-h-12 rounded-xl bg-foreground px-5 text-sm font-medium text-background"
              >
                {tr("احفظ", "Save")}
              </button>
            </form>
          ) : menu.state === "Archived" ? (
            <button type="button" className={choice} onClick={() => void shelve([menu], false)}>
              <RotateCcw size={18} />
              {tr("استعد اللوحة", "Bring back")}
            </button>
          ) : (
            <>
              {menu.state !== "Completed" && (
                <>
                  <button
                    type="button"
                    className={choice}
                    onClick={() => setNaming(menu.title === untitled ? "" : menu.title)}
                  >
                    <Pencil size={18} />
                    {tr("أعد التسمية", "Rename")}
                  </button>
                  <button
                    type="button"
                    className={choice}
                    onClick={() => {
                      setMenu(undefined);
                      void edit({ ...menu, pinned: !menu.pinned });
                    }}
                  >
                    <Pin size={18} fill={menu.pinned ? "currentColor" : "none"} />
                    {menu.pinned ? tr("ألغِ التثبيت", "Unpin") : tr("ثبّت", "Pin")}
                  </button>
                </>
              )}
              <button
                type="button"
                className={choice + " text-destructive"}
                onClick={() => void shelve([menu], true)}
              >
                <Trash2 size={18} />
                <span>
                  {tr("احذف", "Delete")}
                  {menu.count > 0 && (
                    <small className="block text-muted-foreground">
                      {tr(
                        "تبقى محادثات وكلائها، وتجدها في «المحذوفة».",
                        "Its agents’ chats stay. Find it under Deleted.",
                      )}
                    </small>
                  )}
                </span>
              </button>
            </>
          )}
        </Sheet>
      )}
    </NishPage>
  );
}
