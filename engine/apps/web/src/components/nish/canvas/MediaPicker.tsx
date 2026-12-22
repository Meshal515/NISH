import { useRef, useState } from "react";
import {
  Camera,
  Check,
  ChevronLeft,
  File,
  Files,
  FolderOpen,
  Image,
  Library,
  MessageSquare,
  Search,
} from "lucide-react";
import {
  PROVIDER_SEND_TURN_MAX_FILE_BYTES,
  type AssetResource,
  type CanvasRestore,
  type EnvironmentId,
} from "@t3tools/contracts";
import { resolveAssetUrl } from "../../../assets/assetUrls";
import { assetEnvironment } from "../../../state/assets";
import { readPreparedConnection } from "../../../state/session";
import { useAtomQueryRunner } from "../../../state/use-atom-query-runner";
import { useProjectPathSearch } from "../../../state/queries";
import { useNishProjects } from "../data";
import { useLedgerFiles } from "../ledger";
import { Sheet } from "./Pages";
import { tr } from "./client";
import { Pick } from "../Pick";

type Item = {
  key: string;
  name: string;
  path: string;
  resource: AssetResource;
  mime?: string | undefined;
};
export function useSourceFile(environmentId: EnvironmentId) {
  const createUrl = useAtomQueryRunner(assetEnvironment.createUrl, {
    reportFailure: false,
    refresh: true,
  });
  return async (resource: AssetResource, name: string, mime?: string) => {
    const base = readPreparedConnection(environmentId)?.httpBaseUrl;
    if (!base) throw new Error("offline");
    const result = await createUrl({ environmentId, input: { resource } });
    if (result._tag === "Failure") throw new Error("unavailable");
    const url = resolveAssetUrl(base, result.value.relativeUrl);
    if (!url) throw new Error("unavailable");
    const response = await fetch(url);
    if (
      !response.ok ||
      Number(response.headers.get("Content-Length")) > PROVIDER_SEND_TURN_MAX_FILE_BYTES
    ) {
      await response.body?.cancel();
      throw new Error("unavailable");
    }
    const blob = await response.blob();
    if (blob.size > PROVIDER_SEND_TURN_MAX_FILE_BYTES) throw new Error("size");
    const types: Record<string, string> = {
      jpg: "image/jpeg",
      jpeg: "image/jpeg",
      png: "image/png",
      gif: "image/gif",
      webp: "image/webp",
      pdf: "application/pdf",
    };
    return new window.File([blob], name, {
      type: mime || types[name.toLowerCase().split(".").pop() ?? ""] || blob.type,
    });
  };
}
const tile =
  "flex min-h-24 flex-col items-start justify-between rounded-2xl bg-muted/60 p-4 text-start text-sm font-medium hover:bg-muted focus-visible:ring-2 focus-visible:ring-inset";
const row =
  "flex w-full min-w-0 items-center gap-3 rounded-xl px-3 py-3 text-start text-sm hover:bg-muted";
export function MediaPicker({
  initial = "home",
  environmentId,
  workspace,
  close,
  vault,
  add,
}: {
  environmentId: EnvironmentId;
  initial?: "home" | "project" | "chat";
  workspace?: CanvasRestore;
  close: () => void;
  vault?: () => void;
  add: (files: File[]) => void;
}) {
  const photos = useRef<HTMLInputElement>(null),
    camera = useRef<HTMLInputElement>(null),
    files = useRef<HTMLInputElement>(null);
  const [mode, setMode] = useState<"home" | "project" | "chat">(initial);
  const [query, search] = useState("");
  const [selected, pick] = useState<Item[]>([]);
  const [busy, wait] = useState(false);
  const [error, fail] = useState("");
  function accept(input: HTMLInputElement) {
    const batch = Array.from(input.files ?? []);
    input.value = "";
    if (batch.length) add(batch);
  }
  const read = useSourceFile(environmentId);
  async function importFiles() {
    wait(true);
    fail("");
    const batch: File[] = [];
    for (const item of selected) {
      const f = await read(item.resource, item.name, item.mime).catch(() => null);
      if (!f) {
        fail(
          tr(
            "تعذّر فتح الملف. تحقّق من توفره وحجمه ثم أعد المحاولة. ",
            "Check file availability and size, then retry. ",
          ) + item.name,
        );
        wait(false);
        return;
      }
      batch.push(f);
    }
    wait(false);
    add(batch);
  }
  const home = mode === "home";
  return (
    <Sheet
      title={
        home
          ? tr("من أين تريد الإضافة؟", "Add from")
          : mode === "project"
            ? tr("ملفات المشروع", "Project files")
            : tr("مرفقات المحادثات", "Chat attachments")
      }
      close={() => {
        if (!busy) close();
      }}
    >
      {home ? (
        <>
          <div className="grid grid-cols-2 gap-2">
            <button className={tile} type="button" onClick={() => photos.current?.click()}>
              <Image size={22} />
              {tr("مكتبة الصور", "Photo library")}
            </button>
            <button className={tile} type="button" onClick={() => camera.current?.click()}>
              <Camera size={22} />
              {tr("التقاط صورة", "Take a photo")}
            </button>
            <button className={tile} type="button" onClick={() => files.current?.click()}>
              <Files size={22} />
              {tr("ملفات الجهاز", "Device files")}
            </button>
            <button className={tile} type="button" onClick={() => setMode("project")}>
              <FolderOpen size={22} />
              {tr("ملفات المشروع", "Project files")}
            </button>
          </div>
          <input
            type="file"
            accept="image/*"
            hidden
            multiple
            ref={photos}
            onChange={(e) => accept(e.currentTarget)}
          />
          <input
            type="file"
            accept="image/*"
            capture="environment"
            hidden
            ref={camera}
            onChange={(e) => accept(e.currentTarget)}
          />
          <input
            type="file"
            accept="*/*"
            hidden
            multiple
            ref={files}
            onChange={(e) => accept(e.currentTarget)}
          />
          {workspace?.agents.length ? (
            <button type="button" className={row + " mt-2"} onClick={() => setMode("chat")}>
              <MessageSquare size={18} />
              {tr("مرفقات محادثات الفريق", "Team chat attachments")}
              <ChevronLeft size={16} className="ms-auto ltr:rotate-180" />
            </button>
          ) : null}
          {vault && (
            <button className={row} type="button" onClick={vault}>
              <Library size={18} />
              {tr("ملاحظة أو مخطط من الخزنة", "Vault note or Blueprint")}
              <ChevronLeft size={16} className="ms-auto ltr:rotate-180" />
            </button>
          )}
          <p className="px-2 pt-2 text-xs leading-relaxed text-muted-foreground">
            {tr(
              "يمكنك اختيار عدة صور أو ملفات دفعة واحدة.",
              "Select several images or files at once.",
            )}
          </p>
        </>
      ) : (
        <>
          <button
            type="button"
            disabled={busy}
            className="mb-3 flex items-center gap-2 text-sm text-muted-foreground"
            onClick={() => {
              setMode("home");
              search("");
              pick([]);
              fail("");
            }}
          >
            <ChevronLeft size={16} className="rtl:rotate-180" />
            {tr("كل المصادر", "All sources")}
          </button>
          <label className="flex items-center gap-2 rounded-xl bg-muted/60 px-3">
            <Search size={17} />
            <input
              type="search"
              className="h-11 min-w-0 flex-1 text-base outline-none"
              dir="auto"
              placeholder={tr("بحث بالاسم أو المسار", "Search name or path")}
              value={query}
              onChange={(e) => search(e.target.value)}
            />
          </label>
          <fieldset disabled={busy}>
            <Sources
              chat={mode === "chat"}
              environmentId={environmentId}
              workspace={workspace}
              query={query}
              selected={selected}
              toggle={(item) =>
                pick((old) =>
                  old.some((i) => i.key === item.key)
                    ? old.filter((i) => i.key !== item.key)
                    : [...old, item],
                )
              }
            />
          </fieldset>
          {error && (
            <p role="alert" className="py-2 text-sm text-destructive">
              {error}
            </p>
          )}
          <button
            type="button"
            className="mt-3 min-h-11 w-full rounded-full bg-foreground text-sm font-medium text-background disabled:opacity-40"
            disabled={!selected.length || busy}
            onClick={() => void importFiles()}
          >
            {busy
              ? tr("جارٍ فتح الملفات…", "Opening files…")
              : tr("إضافة المحدد", "Add selected") + " · " + selected.length}
          </button>
        </>
      )}
    </Sheet>
  );
}
function Sources({
  chat,
  environmentId,
  workspace,
  query,
  selected,
  toggle,
}: {
  chat: boolean;
  environmentId: EnvironmentId;
  workspace: CanvasRestore | undefined;
  query: string;
  selected: Item[];
  toggle: (item: Item) => void;
}) {
  const agents =
    workspace?.agents.filter((a) => a.environmentId === environmentId && a.state !== "Archived") ??
    [];
  const projects = useNishProjects()
    .flatMap((p) => p.memberProjects)
    .filter((p) => p.environmentId === environmentId);
  const [root, choose] = useState("");
  const linked = projects.find((p) =>
    workspace?.project.repositories.some(
      (r) => r.environmentId === environmentId && r.projectId === p.id,
    ),
  );
  const project = projects.find((p) => p.id === root) ?? linked ?? projects[0];
  const thread = agents.find((a) => a.agentId === root) ?? agents[0];
  const cwd = chat ? null : (project?.workspaceRoot ?? null);
  const search = useProjectPathSearch({ environmentId, cwd, query, kind: "file" }, 120, {
    allowEmptyQuery: true,
  });
  const files = useLedgerFiles(chat && thread ? [environmentId] : [], {
    threadId: thread?.threadId,
  });
  const items: Item[] = chat
    ? files.files.flatMap((f) =>
        f.attachmentId &&
        f.threadId === thread?.threadId &&
        f.path.toLowerCase().includes(query.trim().toLowerCase())
          ? [
              {
                key: f.attachmentId,
                path: f.path,
                name: f.path.split("/").at(-1) ?? f.path,
                mime: f.mimeType,
                resource: { _tag: "attachment" as const, attachmentId: f.attachmentId },
              },
            ]
          : [],
      )
    : cwd && search.searchedTarget.cwd === cwd
      ? search.entries.map((e) => ({
          key: JSON.stringify([cwd, e.path]),
          path: e.path,
          name: e.path.split("/").at(-1) ?? e.path,
          resource: {
            _tag: "draft-workspace-file" as const,
            cwd,
            path: e.path,
            disposition: "attachment" as const,
          },
        }))
      : [];
  const loading = chat ? thread && !files.ready : search.isPending;
  const error = chat ? files.failed : search.error;
  return (
    <>
      <Pick
        className="mt-2 min-h-11 w-full rounded-xl border border-border bg-background px-2 text-sm"
        aria-label={chat ? tr("الوكيل", "Agent") : tr("المشروع", "Project")}
        value={chat ? thread?.agentId : project?.id}
        onChange={(e) => choose(e.target.value)}
      >
        {chat
          ? agents.map((a) => (
              <option key={a.agentId} value={a.agentId}>
                {a.name}
              </option>
            ))
          : projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.title}
              </option>
            ))}
      </Pick>
      <div className="mt-2 max-h-[38dvh] min-h-24 overflow-y-auto">
        {loading ? (
          <p role="status" className={row}>
            {tr("جارٍ البحث…", "Searching…")}
          </p>
        ) : error ? (
          <button
            type="button"
            className={row}
            onClick={() => (chat ? files.refresh() : search.refresh())}
          >
            {tr("تعذّر التحميل، أعد المحاولة", "Unavailable, retry")}
          </button>
        ) : !items.length ? (
          <p className={row}>
            {tr("لا توجد ملفات مطابقة في هذا المصدر.", "No matching files in this source.")}
          </p>
        ) : (
          Array.from(new Map(items.map((i) => [i.key, i])).values()).map((item) => {
            const checked = selected.some((i) => i.key === item.key);
            return (
              <button
                type="button"
                key={item.key}
                aria-pressed={checked}
                className={row + " aria-pressed:bg-muted"}
                onClick={() => toggle(item)}
              >
                <File size={18} className="shrink-0" />
                <span className="min-w-0 flex-1">
                  <bdi className="block truncate">{item.name}</bdi>
                  {item.path !== item.name && (
                    <span dir="ltr" className="block truncate text-xs text-muted-foreground">
                      {item.path.slice(0, -item.name.length)}
                    </span>
                  )}
                </span>
                {checked && <Check size={17} />}
              </button>
            );
          })
        )}
      </div>
    </>
  );
}
