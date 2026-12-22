/* oxlint-disable shadcn/no-unknown-classes -- Shared NISH document and workspace styles. */
import { Memory } from "./Memory";
import { useState, useEffect, useEffectEvent } from "react";
import { useNavigate, Navigate } from "@tanstack/react-router";
import { useAtomValue } from "@effect/atom-react";
import {
  PanelRight,
  FolderPlus,
  FilePlus2,
  Plus,
  FolderOpen,
  ArrowLeft,
  Library,
  Brain,
  Waypoints,
} from "lucide-react";
import type {
  CanvasResult,
  CanvasSummary,
  EnvironmentId,
  ChatAttachment,
} from "@t3tools/contracts";
import { primaryEnvironmentIdAtom } from "../../state/primaryEnvironment";
import { useMediaQuery } from "../../hooks/useMediaQuery";
import { SidebarInset } from "../ui/sidebar";
import { AttachmentFilePreview } from "../files/AttachmentFilePreview";
import { NishIcon } from "./icons";
import { NishPage, NishTitle } from "./Page";
import { SavedItems } from "./VaultPage";
import { nishDir } from "./text";
import { Board, Tool } from "./canvas/Board";
import { CreatePage, NotePage, PageTree, Sheet } from "./canvas/Pages";
import { VaultMap } from "./canvas/VaultMap";
import { device, tr, uid, useCanvas } from "./canvas/client";
import "./canvas/canvas.css";
import { Pick } from "./Pick";

type Params = { asset?: string; page?: string; folder?: string; mode?: string };
const vault = tr("الخزنة", "Vault"),
  explorer = tr("مستكشف الملفات", "File explorer"),
  knowledge = tr("المعرفة", "Knowledge"),
  memory = tr("الذاكرة", "Memory"),
  map = tr("الخريطة", "Map");
const folderLabel = tr("مجلد جديد", "New folder"),
  newVault = tr("خزنة جديدة", "New vault"),
  newDoc = tr("مستند جديد", "New document");
const defaultVault = tr("مستنداتي", "My documents");
export function Vault(props: Params) {
  const env = useAtomValue(primaryEnvironmentIdAtom);
  return env ? (
    <Connected key={env} environmentId={env} {...props} />
  ) : (
    <NishPage>
      <NishTitle title={vault} />
      {tr("بانتظار الاتصال", "Waiting for connection")}
    </NishPage>
  );
}
function focusName(input: HTMLInputElement | null) {
  input?.focus();
}
function Connected({
  asset,
  page,
  folder,
  mode,
  environmentId,
}: Params & { environmentId: EnvironmentId }) {
  const [deviceId] = useState(device);
  const call = useCanvas(environmentId);
  const load = useEffectEvent(call);
  const navigate = useNavigate();
  const [items, list] = useState<readonly CanvasSummary[]>([]);
  const [current, open] = useState<Extract<CanvasResult, { type: "open" }>>();
  const [error, fail] = useState(false);
  const [ready, loaded] = useState(false);
  const [side, show] = useState(false);
  const [file, preview] = useState<ChatAttachment>();
  const [name, rename] = useState("");
  const [kind, start] = useState<"vault" | "folder">();
  const [busy, save] = useState(false);
  const wide = useMediaQuery("(width >= 48rem)");
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- route hydration from authenticated RPC
  useEffect(() => {
    let active = true;
    void (async () => {
      const r = await load({ type: "list", library: true });
      if (!active) return;
      if (r?.type !== "list") {
        fail(true);
        return;
      }
      list(r.projects);
      if (page) {
        const doc = await load({ type: "open", projectId: page, deviceId });
        if (!active) return;
        if (doc?.type !== "open") {
          fail(true);
          return;
        }
        if (asset) preview(doc.workspace.files?.find((f) => f.refId === asset)?.attachment);
        open(doc);
      }
      loaded(true);
    })();
    return () => {
      active = false;
    };
  }, [page, deviceId, asset]);
  function go(search: Params = {}) {
    show(false);
    start(undefined);
    rename("");
    void navigate({ to: "/nish/vault", search });
  }
  async function browse() {
    const r = await call({ type: "list", library: true });
    if (r?.type === "list") list(r.projects);
    show(true);
  }
  const byId = new Map(items.map((p) => [p.projectId, p]));
  const selected = page ? (byId.get(page)?.parentPageId ?? undefined) : folder;
  const parent = selected ? byId.get(selected) : undefined;
  function root(p: CanvasSummary) {
    let item = p;
    while (item.parentPageId) {
      const next = byId.get(item.parentPageId);
      if (!next) break;
      item = next;
    }
    return item.pageKind === "vault" ? item.projectId : "";
  }
  const active = parent ? root(parent) : "";
  const visible = items.filter((p) => p.pageKind !== "vault" && root(p) === active);
  const home = selected ? { folder: selected } : {};
  const pick = (p: CanvasSummary) =>
    go(
      p.pageKind === "folder" || p.pageKind === "vault"
        ? { folder: p.projectId }
        : { page: p.projectId },
    );
  async function create() {
    if (!kind || busy || !name.trim()) return;
    save(true);
    const projectId = uid();
    const r = await call({
      type: "create",
      projectId,
      deviceId,
      version: 0,
      idempotencyKey: uid(),
      title: name.trim(),
      pageKind: kind,
      ...(kind === "folder" && selected ? { parentPageId: selected } : {}),
    });
    if (r?.type === "open") go({ folder: projectId });
    else fail(true);
    save(false);
  }
  async function openFile(p: CanvasSummary, id: string) {
    const r = await call({ type: "open", projectId: p.projectId, deviceId });
    const attachment =
      r?.type === "open" ? r.workspace.files?.find((f) => f.refId === id)?.attachment : undefined;
    if (attachment) preview(attachment);
    else fail(true);
  }
  if (error)
    return (
      <NishPage>
        <NishTitle title={vault} back />
        <button type="button" onClick={() => go()}>
          {tr("تعذّر الفتح. العودة للخزنة", "Unavailable. Return to Vault")}
        </button>
      </NishPage>
    );
  if (!ready)
    return (
      <NishPage>
        <NishTitle title={vault} />
      </NishPage>
    );
  if (current && !current.workspace.project.pageKind)
    return (
      <Navigate to="/nish/canvas" search={{ board: current.workspace.project.projectId }} replace />
    );
  const tree = (
    <div className="flex min-h-0 flex-1 flex-col gap-3">
      <div className="min-h-0 flex-1 overflow-auto">
        <PageTree
          items={visible}
          current={page ?? selected ?? ""}
          pick={pick}
          file={(p, id) => void openFile(p, id)}
        />
      </div>
      {kind && (
        <form
          className="flex rounded-xl bg-muted ps-3"
          onSubmit={(e) => {
            e.preventDefault();
            void create();
          }}
        >
          <input
            key={kind}
            ref={focusName}
            maxLength={120}
            className="min-h-11 min-w-0 flex-1 outline-none"
            aria-label={kind === "vault" ? newVault : folderLabel}
            placeholder={kind === "vault" ? newVault : folderLabel}
            value={name}
            onChange={(e) => rename(e.target.value)}
          />
          <button
            type="submit"
            className="px-3 text-sm font-medium"
            disabled={busy || !name.trim()}
          >
            {tr("إنشاء", "Create")}
          </button>
        </form>
      )}
      <div className="flex items-center justify-between border-t border-border pt-2">
        <button
          type="button"
          className="flex min-h-11 items-center gap-2 rounded-full bg-foreground px-4 text-sm text-background"
          onClick={() => go({ ...home, mode: "new" })}
        >
          <FilePlus2 size={17} />
          {newDoc}
        </button>
        <Tool
          name={folderLabel}
          click={() => {
            start(kind === "folder" ? undefined : "folder");
            rename("");
          }}
        >
          <FolderPlus />
        </Tool>
        <Tool
          name={newVault}
          click={() => {
            start(kind === "vault" ? undefined : "vault");
            rename("");
          }}
        >
          <Plus />
        </Tool>
      </div>
      <label className="flex h-12 items-center gap-2 rounded-2xl bg-muted px-4">
        <FolderOpen size={18} />
        <Pick
          aria-label={tr("تبديل الخزنة", "Switch vault")}
          className="min-w-0 flex-1 bg-transparent text-sm font-medium"
          value={active}
          onChange={(e) => go(e.target.value ? { folder: e.target.value } : {})}
        >
          <option value="">{defaultVault}</option>
          {items
            .filter((p) => p.pageKind === "vault")
            .map((p) => (
              <option key={p.projectId} value={p.projectId}>
                {p.title}
              </option>
            ))}
        </Pick>
      </label>
      {parent?.pageKind === "folder" && (
        <button
          type="button"
          className="truncate px-3 text-start text-sm text-muted-foreground"
          onClick={() => go(parent.parentPageId ? { folder: parent.parentPageId } : {})}
        >
          ↑ <bdi>{parent.title}</bdi>
        </button>
      )}
    </div>
  );
  const form = kind ? (
    <form
      className="mx-2 mb-2 flex rounded-lg bg-background ps-3"
      onSubmit={(e) => {
        e.preventDefault();
        void create();
      }}
    >
      <input
        key={kind}
        ref={focusName}
        maxLength={120}
        className="min-h-9 min-w-0 flex-1 bg-transparent text-sm outline-none"
        aria-label={kind === "vault" ? newVault : folderLabel}
        placeholder={kind === "vault" ? newVault : folderLabel}
        value={name}
        onChange={(e) => rename(e.target.value)}
      />
      <button type="submit" className="px-3 text-sm font-medium" disabled={busy || !name.trim()}>
        {tr("إنشاء", "Create")}
      </button>
    </form>
  ) : null;
  const pane = wide ? (
    <aside
      data-nish-explorer
      dir={nishDir}
      aria-label={explorer}
      className="flex w-72 shrink-0 flex-col border-e border-border"
    >
      <div className="flex items-center gap-0.5 px-2 pt-2.5 pb-1.5">
        <label className="flex h-9 min-w-0 flex-1 items-center gap-2 rounded-lg px-2 hover:bg-(--nish-fill)">
          <FolderOpen size={16} className="shrink-0 text-muted-foreground" />
          <Pick
            aria-label={tr("تبديل الخزنة", "Switch vault")}
            className="min-w-0 flex-1 truncate bg-transparent text-sm font-semibold outline-none"
            value={active}
            onChange={(e) => go(e.target.value ? { folder: e.target.value } : {})}
          >
            <option value="">{defaultVault}</option>
            {items
              .filter((p) => p.pageKind === "vault")
              .map((p) => (
                <option key={p.projectId} value={p.projectId}>
                  {p.title}
                </option>
              ))}
          </Pick>
        </label>
        <Tool name={newDoc} click={() => go({ ...home, mode: "new" })}>
          <FilePlus2 />
        </Tool>
        <Tool
          name={folderLabel}
          click={() => {
            start(kind === "folder" ? undefined : "folder");
            rename("");
          }}
        >
          <FolderPlus />
        </Tool>
        <Tool
          name={newVault}
          click={() => {
            start(kind === "vault" ? undefined : "vault");
            rename("");
          }}
        >
          <Plus />
        </Tool>
      </div>
      {form}
      <div className="min-h-0 flex-1 overflow-auto px-2 pb-2">
        <PageTree
          items={visible}
          current={page ?? selected ?? ""}
          pick={pick}
          file={(p, id) => void openFile(p, id)}
        />
      </div>
      <nav className="flex flex-col gap-0.5 border-t border-border p-2">
        <button
          type="button"
          aria-pressed={mode === "map"}
          onClick={() => go({ ...home, mode: "map" })}
          className="flex h-9 items-center gap-2.5 rounded-lg px-2.5 text-sm text-muted-foreground hover:bg-(--nish-fill) hover:text-foreground aria-pressed:bg-(--nish-fill-strong) aria-pressed:text-foreground"
        >
          <Waypoints size={16} />
          {map}
        </button>
        <button
          type="button"
          aria-pressed={mode === "memory"}
          onClick={() => go({ ...home, mode: "memory" })}
          className="flex h-9 items-center gap-2.5 rounded-lg px-2.5 text-sm text-muted-foreground hover:bg-(--nish-fill) hover:text-foreground aria-pressed:bg-(--nish-fill-strong) aria-pressed:text-foreground"
        >
          <Brain size={16} />
          {memory}
        </button>
        <button
          type="button"
          aria-pressed={mode === "saved"}
          onClick={() => go({ ...home, mode: "saved" })}
          className="flex h-9 items-center gap-2.5 rounded-lg px-2.5 text-sm text-muted-foreground hover:bg-(--nish-fill) hover:text-foreground aria-pressed:bg-(--nish-fill-strong) aria-pressed:text-foreground"
        >
          <Library size={16} />
          {tr("ملفات المشاريع والمثبّتات", "Project files and pins")}
        </button>
      </nav>
    </aside>
  ) : null;
  const back = () => go(home);
  const title = parent?.title ?? defaultVault;
  const entry = current?.workspace.project.pageKind;
  return (
    <>
      {entry === "note" && current ? (
        <NotePage
          initial={current}
          deviceId={deviceId}
          environmentId={environmentId}
          exit={back}
          browse={() => void browse()}
          pane={pane}
          pages={items}
          openPage={(id) => {
            const target = byId.get(id);
            if (target) pick(target);
          }}
        />
      ) : entry === "blueprint" && current ? (
        <Board
          initial={current}
          deviceId={deviceId}
          environmentId={environmentId}
          exit={back}
          browse={() => void browse()}
        />
      ) : (
        <SidebarInset
          data-nish-page
          dir={nishDir}
          className="h-dvh min-h-0 flex-row overflow-hidden"
        >
          {pane}
          <div className="flex min-h-0 min-w-0 flex-1 flex-col">
            <header data-nish-head="" className="nc-home flex items-center gap-1 px-2.5 pb-1">
              {mode && (
                <Tool name={tr("رجوع", "Back")} click={back}>
                  <NishIcon name="back" />
                </Tool>
              )}
              {mode !== "memory" && mode !== "map" && !wide && (
                <Tool name={explorer} click={() => show(true)}>
                  <PanelRight className="rtl:-scale-x-100" />
                </Tool>
              )}
              <h1 className="min-w-0 flex-1 truncate text-[19px] font-semibold">{vault}</h1>
              {!side && mode !== "memory" && mode !== "map" && mode !== "new" && (
                <Tool name={newDoc} click={() => go({ ...home, mode: "new" })}>
                  <Plus />
                </Tool>
              )}
            </header>
            {wide && mode === "map" ? (
              <VaultMap environmentId={environmentId} />
            ) : wide ? (
              <div className="scrollbar-gutter-both flex min-h-0 flex-1 flex-col overflow-auto px-8 pb-16">
                <div className="mx-auto flex w-full max-w-2xl flex-1 flex-col">
                  {mode === "memory" ? (
                    <Memory environmentId={environmentId} docs={items} />
                  ) : mode === "saved" ? (
                    <div className="py-6">
                      <h2 className="mb-4 text-2xl font-semibold">
                        {tr("ملفات المشاريع والمثبّتات", "Project files and pins")}
                      </h2>
                      <SavedItems />
                    </div>
                  ) : (
                    <CreatePage environmentId={environmentId} parentPageId={selected} />
                  )}
                </div>
              </div>
            ) : (
              <div
                className={
                  mode === "map"
                    ? "flex min-h-0 w-full flex-1 flex-col px-5"
                    : "mx-auto flex w-full max-w-2xl flex-1 flex-col overflow-auto px-5 pb-24"
                }
              >
                <div className="my-3 grid shrink-0 grid-cols-3 gap-1 rounded-2xl bg-muted p-1">
                  {(
                    [
                      [knowledge, Library, undefined],
                      [memory, Brain, "memory"],
                      [map, Waypoints, "map"],
                    ] as const
                  ).map(([label, Icon, to]) => (
                    <button
                      key={String(label)}
                      type="button"
                      aria-pressed={to === (mode === "memory" || mode === "map" ? mode : undefined)}
                      className="flex h-10 items-center justify-center gap-2 rounded-xl text-sm aria-pressed:bg-background aria-pressed:shadow-sm"
                      onClick={() => go(to ? { ...home, mode: to } : home)}
                    >
                      <Icon size={17} />
                      {String(label)}
                    </button>
                  ))}
                </div>
                {mode === "map" ? (
                  <div className="-mx-5 flex min-h-0 flex-1">
                    <VaultMap environmentId={environmentId} />
                  </div>
                ) : mode === "memory" ? (
                  <Memory environmentId={environmentId} docs={items} />
                ) : mode === "new" ? (
                  <CreatePage environmentId={environmentId} parentPageId={selected} />
                ) : (
                  <>
                    <div className="mb-4 flex items-center justify-between">
                      {parent && (
                        <Tool
                          name={tr("المجلد الأعلى", "Parent folder")}
                          click={() =>
                            go(parent.parentPageId ? { folder: parent.parentPageId } : {})
                          }
                        >
                          <ArrowLeft className="rtl:rotate-180" />
                        </Tool>
                      )}
                      <h2 className="min-w-0 flex-1 truncate text-2xl font-semibold">{title}</h2>
                      <Tool
                        name={folderLabel}
                        click={() => {
                          show(true);
                          start("folder");
                        }}
                      >
                        <FolderPlus />
                      </Tool>
                    </div>
                    {visible.some((p) => p.parentPageId === (selected ?? null)) ? (
                      <PageTree
                        items={
                          selected
                            ? visible.filter((item) => {
                                let id = item.parentPageId;
                                while (id) {
                                  if (id === selected) return true;
                                  id = byId.get(id)?.parentPageId ?? null;
                                }
                                return false;
                              })
                            : visible
                        }
                        current=""
                        pick={pick}
                        file={(p, id) => void openFile(p, id)}
                      />
                    ) : (
                      <CreatePage environmentId={environmentId} parentPageId={selected} />
                    )}
                    <details className="mt-8 border-t border-border py-4">
                      <summary className="cursor-pointer text-sm text-muted-foreground">
                        {tr("ملفات المشاريع والمثبّتات", "Project files and pins")}
                      </summary>
                      <SavedItems />
                    </details>
                  </>
                )}
              </div>
            )}
          </div>
        </SidebarInset>
      )}
      {side && (
        <Sheet
          side
          title={explorer}
          close={() => {
            show(false);
            start(undefined);
            rename("");
          }}
        >
          {tree}
        </Sheet>
      )}
      {file && (
        <div dir={nishDir} className="fixed inset-0 z-[90] flex flex-col bg-background">
          <AttachmentFilePreview
            name={file.name}
            sizeBytes={file.sizeBytes}
            mimeType={file.mimeType}
            asset={{ environmentId, attachmentId: file.id }}
            onClose={() => preview(undefined)}
          />
        </div>
      )}
    </>
  );
}
