/* oxlint-disable shadcn/no-unknown-classes -- Scoped workspace styles live in canvas.css. */
/* oxlint-disable t3code/no-untranslated-copy -- NISH ships Arabic alongside English. */
import { useAtomValue } from "@effect/atom-react";
import { useNavigate } from "@tanstack/react-router";
import type { CanvasResult, CanvasSummary, EnvironmentId } from "@t3tools/contracts";
import { ArrowLeft, ChevronDown, Layers, MessagesSquare, Pin, Plus, Search } from "lucide-react";
import { useEffect, useEffectEvent, useState } from "react";
import { primaryEnvironmentIdAtom } from "../../../state/primaryEnvironment";
import { SidebarInset } from "../../ui/sidebar";
import { NishPage, NishTitle, press } from "../Page";
import { NishCanvasPage as ActiveChats } from "../VaultPage";
import { nishDir } from "../text";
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
  Archived: tr("مؤرشف", "Archived"),
};
const untitled = tr("مشروع بلا عنوان", "Untitled canvas");
const problem = tr(
  "تعذّر الحفظ أو تغيّرت النسخة. أعد التحميل للتحقق.",
  "Couldn’t save or the project changed. Reload to verify.",
);
export function CanvasPage({ board }: { board: string | undefined }) {
  const environmentId = useAtomValue(primaryEnvironmentIdAtom);
  if (!environmentId)
    return (
      <NishPage>
        <NishTitle title="Canvas" back />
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
  const [filter, setFilter] = useState("");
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
  const create = async () => {
    if (busy) return;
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
    const { workspace } = result;
    const { project } = workspace;
    return (
      <SidebarInset data-nish-page dir={nishDir} className="h-dvh min-h-0 overflow-hidden">
        <header className="flex items-center gap-1 border-b border-border px-2 pb-1 nc-top">
          <button
            className="nc-action"
            type="button"
            aria-label={tr("المشاريع", "Projects")}
            onClick={() => go()}
          >
            <ArrowLeft className="rtl:rotate-180" />
          </button>
          <input
            className="min-w-0 flex-1 rounded-lg px-2 py-2 font-medium focus:bg-muted"
            dir="auto"
            aria-label={tr("اسم المشروع", "Project title")}
            defaultValue={project.title}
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
                void edit({
                  projectId: project.projectId,
                  version: workspace.version,
                  title,
                  pinned: !!project.pinned,
                });
            }}
          />
        </header>
        {alert}
        <div className="nc-surface flex-1" />
      </SidebarInset>
    );
  }
  const projects =
    result?.type === "list"
      ? result.projects.filter(
          (p) =>
            (filter ? p.state === filter : p.state !== "Completed" && p.state !== "Archived") &&
            p.title.toLocaleLowerCase().includes(search.trim().toLocaleLowerCase()),
        )
      : [];
  const add = tr("مشروع جديد", "New canvas");
  return (
    <NishPage>
      <div className="nc-heading">
        <NishTitle
          title="Canvas"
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
            placeholder={tr("بحث في المشاريع", "Search projects")}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </label>
        <label className="relative flex h-11 items-center gap-1 px-2 text-sm">
          {filter ? labels[filter as CanvasSummary["state"]] : tr("الحديثة", "Recent")}
          <ChevronDown size={15} />
          <select
            aria-label={tr("الحالة", "Status")}
            className="absolute inset-0 w-full opacity-0"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
          >
            <option value="">{tr("الحديثة", "Recent")}</option>
            {Object.entries(labels).map(([value, name]) => (
              <option key={value} value={value}>
                {name}
              </option>
            ))}
          </select>
        </label>
      </div>
      {projects.length === 0 && result && (
        <section className="mt-24 flex flex-col items-center gap-3 text-center">
          <div className="nc-surface grid size-24 place-items-center rounded-3xl border border-border">
            <Layers size={40} strokeWidth={1.3} />
          </div>
          <h2 className="mt-2 text-lg font-medium">
            {search || filter
              ? tr("لا توجد نتائج", "No matches")
              : tr("مساحة لأفكارك وفريقك", "A space for your ideas and team")}
          </h2>
          <button
            type="button"
            disabled={busy}
            onClick={() => void create()}
            className="mt-1 flex min-h-11 items-center gap-2 rounded-full bg-foreground px-5 text-sm font-medium text-background"
          >
            <Plus size={16} />
            {add}
          </button>
        </section>
      )}
      <div className="mt-4 divide-y divide-border/60">
        {projects.map((p) => (
          <div key={p.projectId} className="flex items-center gap-2 py-2">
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
                <span className="text-xs text-muted-foreground">
                  {labels[p.state]} · {tr("البطاقات", "Cards")} {p.count}
                </span>
              </span>
            </button>
            {p.state !== "Completed" && p.state !== "Archived" && (
              <button
                className="nc-action text-muted-foreground"
                type="button"
                disabled={busy}
                aria-pressed={p.pinned}
                aria-label={tr("تثبيت", "Pin")}
                onClick={() => void edit({ ...p, pinned: !p.pinned })}
              >
                <Pin fill={p.pinned ? "currentColor" : "none"} />
              </button>
            )}
          </div>
        ))}
      </div>
    </NishPage>
  );
}
