import { canonicalJsonDigest, type CanvasVaultRef } from "@t3tools/contracts";
import { ArrowUpRight, BookOpen, FileText, Search, X } from "lucide-react";
import { useRef, useState } from "react";
import { createPortal } from "react-dom";
import ChatMarkdown from "../ChatMarkdown";
import { isArabic, nishDir } from "./text";
import { useNishProjects } from "./data";
import { markdownVault, vaultKey } from "./markdownVault";
import { Pick } from "./Pick";

const t = (ar: string, en: string) => (isArabic ? ar : en);
const unavailable = t(
  "تعذّر فتح الملاحظة. تحقق من المصدر والصلاحية.",
  "Could not open note. Check its source and access.",
);
export function VaultNotes({ link }: { link?: (ref: CanvasVaultRef) => void }) {
  const projects = useNishProjects().flatMap((p) => p.memberProjects);
  const [key, select] = useState("");
  const [query, setQuery] = useState("");
  const [items, list] = useState<readonly CanvasVaultRef[]>([]);
  const [message, report] = useState("");
  const [active, open] = useState<CanvasVaultRef | null>(null);
  const revision = useRef(0);
  async function search(id: string) {
    const token = revision.current + 1;
    revision.current = token;
    select(id);
    list([]);
    report("");
    const project = projects.find((p) => vaultKey(p) === id);
    if (!project) return;
    try {
      const refs = await markdownVault(project).searchRefs(query);
      if (token !== revision.current) return;
      list(refs);
      if (!refs.length) report(t("لا توجد ملاحظات مطابقة", "No matching notes"));
    } catch {
      if (token === revision.current) report(unavailable);
    }
  }
  async function choose(item: CanvasVaultRef) {
    if (!link) {
      open(item);
      return;
    }
    const project = projects.find((p) => vaultKey(p) === item.providerId);
    const resolved = project && (await markdownVault(project).resolveRef(item.sourceId));
    if (resolved) link(resolved);
    else report(unavailable);
  }
  return (
    <div className="min-w-0 px-2 py-2">
      <label className="flex items-center gap-2 text-sm">
        <BookOpen size={16} />
        <Pick
          className="h-10 min-w-0 flex-1 truncate bg-background"
          aria-label={t("مصدر الملاحظات", "Note source")}
          value={key}
          onChange={(e) => void search(e.target.value)}
        >
          <option value="">{t("ملاحظات Markdown", "Markdown notes")}</option>
          {projects.map((p) => (
            <option key={vaultKey(p)} value={vaultKey(p)}>
              {p.title}
            </option>
          ))}
        </Pick>
      </label>
      {key && (
        <form
          className="flex items-center gap-2 rounded-xl bg-muted/50 px-2"
          onSubmit={(e) => {
            e.preventDefault();
            void search(key);
          }}
        >
          <input
            type="search"
            maxLength={256}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="h-10 min-w-0 flex-1 text-sm outline-none"
            placeholder={t("بحث بالاسم", "Find a note")}
          />
          <button type="submit" style={{ width: 36, padding: 6 }} aria-label={t("بحث", "Search")}>
            <Search size={16} />
          </button>
        </form>
      )}
      {message && (
        <p role="status" className="text-xs text-muted-foreground">
          {message}
        </p>
      )}
      {items.map((item) => (
        <button
          className="flex min-h-11 w-full items-center gap-2 text-start text-sm"
          type="button"
          key={item.sourceId}
          onClick={() => void choose(item)}
        >
          <FileText size={15} className="shrink-0" />
          <bdi className="truncate">{item.sourceId}</bdi>
        </button>
      ))}
      {active && <NoteReader note={active} close={() => open(null)} />}
    </div>
  );
}
export function VaultNoteCard({ note }: { note: CanvasVaultRef }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <div className="flex items-center gap-2 py-3 text-xs text-muted-foreground">
        <BookOpen size={16} />
        {t("الخزنة", "Vault")}
      </div>
      <button
        className="flex items-center gap-2 text-start"
        type="button"
        onClick={() => setOpen(true)}
      >
        <bdi className="min-w-0 flex-1 truncate">{note.sourceId.split("/").at(-1)}</bdi>
        <ArrowUpRight size={16} />
      </button>
      <bdi className="truncate py-2 text-xs text-muted-foreground">{note.sourceId}</bdi>
      {open && <NoteReader note={note} close={() => setOpen(false)} />}
    </>
  );
}
function NoteReader({ note, close }: { note: CanvasVaultRef; close: () => void }) {
  const project = useNishProjects()
    .flatMap((p) => p.memberProjects)
    .find((p) => vaultKey(p) === note.providerId);
  const [text, setText] = useState<string | null>(null);
  const [error, setError] = useState(false);
  const [mount] = useState(() => (element: HTMLDivElement | null) => {
    if (!element || !project) return;
    let live = true;
    void markdownVault(project)
      .readContent(note)
      .then(
        (value) => {
          if (live) setText(value);
        },
        () => {
          if (live) setError(true);
        },
      );
    return () => {
      live = false;
    };
  });
  const changed =
    note.versionHash !== "pending" &&
    text !== null &&
    canonicalJsonDigest(text) !== note.versionHash;
  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      dir={nishDir}
      ref={mount}
      className="fixed inset-0 z-50 overflow-auto scrollbar-gutter-both bg-background px-5 py-6 text-foreground"
      onPointerDown={(e) => e.stopPropagation()}
      onKeyDown={(e) => {
        if (e.key === "Escape") close();
      }}
    >
      <div className="mx-auto max-w-2xl">
        <header className="mb-6 flex items-center gap-2 border-b border-border pb-3">
          <bdi className="min-w-0 flex-1 truncate text-sm text-muted-foreground">
            {note.sourceId}
          </bdi>
          <button
            type="button"
            className="grid size-10 place-items-center"
            onClick={close}
            aria-label={t("إغلاق", "Close")}
          >
            <X size={18} />
          </button>
        </header>
        {changed && (
          <p className="mb-4 text-sm text-muted-foreground">
            {t(
              "تغيّرت الملاحظة منذ ربطها. هذه النسخة الحالية.",
              "The note changed since linking. This is the current version.",
            )}
          </p>
        )}
        {error || !project ? (
          <p>{unavailable}</p>
        ) : (
          text !== null && (
            <ChatMarkdown
              text={text}
              cwd={project.workspaceRoot}
              environmentId={project.environmentId}
            />
          )
        )}
      </div>
    </div>,
    document.body,
  );
}
