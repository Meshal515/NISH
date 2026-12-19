import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import { useNavigate } from "@tanstack/react-router";
import { type ReactNode, useState } from "react";

import { useAssetUrlState } from "../../assets/assetUrls";
import { useRightPanelStore } from "../../rightPanelStore";
import { useEnvironments } from "../../state/environments";
import { buildThreadRouteParams } from "../../threadRoutes";
import { SidebarInset } from "../ui/sidebar";
import { SentFile } from "./ChatFiles";
import { entryKey, FilesByDay, Nothing, type PlacedEntry, Row, SOFT, useChatTitles, Waiting, chatKey } from "./FileLibrary";
import { byLibraryKind, latestFiles, LIBRARY_KINDS, type LibraryKind, shelfOf } from "./fileLibrary.logic";
import { formatNishRelativeTime, splitNishFilePath } from "./fileLibraryStore";
import { NishIcon } from "./icons";
import { type PlacedFile, useLedgerFiles } from "./ledger";
import { NishFileKindIcon } from "./NishFilesHub";
import { NishTitle } from "./Page";
import { isArabic, nishDir } from "./text";

const t = (ar: string, en: string) => (isArabic ? ar : en);

const KINDS: Record<LibraryKind, { readonly label: string; readonly icon: "image" | "html" | "doc" | "table" | "code" | "other" }> = {
  image: { label: t("الصور", "Images"), icon: "image" },
  html: { label: "HTML", icon: "html" },
  md: { label: t("مستندات MD", "Markdown"), icon: "doc" },
  doc: { label: t("مستندات وPDF", "Documents and PDF"), icon: "doc" },
  table: { label: t("جداول", "Tables"), icon: "table" },
  code: { label: t("الكود", "Code"), icon: "code" },
  other: { label: t("ملفات أخرى", "Other files"), icon: "other" },
};

export const isLibraryKind = (value: unknown): value is LibraryKind =>
  LIBRARY_KINDS.some((kind) => kind === value);

type Source = "all" | "agent" | "user";

/** Every file from every chat on every connected device: a section for each kind, then that kind day by day. */
export function Library({ kind }: { readonly kind?: LibraryKind | undefined }) {
  const navigate = useNavigate();
  const { environments } = useEnvironments();
  const ledger = useLedgerFiles(
    environments
      .filter((environment) => environment.connection.phase === "connected")
      .map((environment) => environment.environmentId),
  );
  const titles = useChatTitles();
  const [query, setQuery] = useState("");
  const [source, setSource] = useState<Source>("all");
  const [shown, show] = useState<PlacedFile | null>(null);
  const words = query.trim().toLowerCase();
  const entries = (latestFiles(ledger.files) as PlacedEntry[]).filter(
    ({ file }) =>
      words === "" ||
      file.path.toLowerCase().includes(words) ||
      titles.get(chatKey(file))?.toLowerCase().includes(words),
  );
  const kinds = byLibraryKind(entries);
  const open = (file: PlacedFile) => {
    if (file.from === "user" || byLibraryKind([{ file, times: 1 }]).image.length > 0) {
      show(file);
      return;
    }
    const ref = scopeThreadRef(file.environmentId, file.threadId);
    useRightPanelStore.getState().openFile(ref, file.path);
    void navigate({ to: "/$environmentId/$threadId", params: buildThreadRouteParams(ref) });
  };
  const shared = { titles, everyChat: true, onOpen: open } as const;
  const title = kind ? KINDS[kind].label : t("المكتبة", "Library");

  let body: ReactNode;
  if (!ledger.ready) body = <Waiting />;
  else if (ledger.failed)
    body = (
      <Nothing text={t("تعذّر قراءة ملفاتك.", "Your files could not be read.")}>
        <button type="button" onClick={ledger.refresh} className={SOFT}>
          {t("أعد المحاولة", "Try again")}
        </button>
      </Nothing>
    );
  else if (entries.length === 0)
    body = (
      <Nothing
        text={
          words
            ? t("لا يوجد ملف أو محادثة بهذا الاسم.", "No file or chat has that name.")
            : t("تُحفظ هنا كل صورة ترسلها وكل ملف يسلّمه لك وكيل.", "Every picture you send and every file an agent hands you is kept here.")
        }
      />
    );
  else if (kind) {
    const all = kinds[kind];
    const both = all.some(({ file }) => file.from === "user") && all.some(({ file }) => file.from === "agent");
    const rows = both && source !== "all" ? all.filter(({ file }) => file.from === source) : all;
    body = (
      <>
        {both ? <Sources value={source} onChange={setSource} /> : null}
        {rows.length === 0 ? (
          <Nothing text={t("لا توجد ملفات من هذا النوع.", "No files of this kind.")} />
        ) : (
          <FilesByDay rows={rows} as={kind === "image" ? "pictures" : kind === "code" ? "replies" : "files"} {...shared} />
        )}
      </>
    );
  } else {
    const handed = entries.filter(({ file }) => shelfOf(file) === "handed");
    body = (
      <div className="grid gap-x-8 gap-y-7 @4xl/library:grid-cols-2">
        {handed.length > 0 && !words ? (
          <Section title={t("أحدث الملفات المستلمة", "Latest handed to you")}>
            <Rows entries={handed.slice(0, 3)} {...shared} />
          </Section>
        ) : null}
        {LIBRARY_KINDS.map((item) => {
          const own = kinds[item];
          if (own.length === 0) return null;
          const more = () => void navigate({ to: "/nish/library", search: { kind: item } });
          return (
            <Section key={item} title={KINDS[item].label} count={own.length} onMore={more}>
              {item === "image" ? (
                <Strip entries={own.slice(0, 12)} onOpen={open} />
              ) : (
                <Rows entries={own.slice(0, words ? 8 : 3)} {...shared} />
              )}
            </Section>
          );
        })}
      </div>
    );
  }

  return (
    <SidebarInset dir={nishDir} data-nish-page className="h-dvh min-h-0 overflow-hidden bg-background text-foreground">
      <div className="@container/library flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain px-5 pt-[max(env(safe-area-inset-top),0.5rem)] pb-28 [scrollbar-width:none] md:px-8 md:pb-12 [&::-webkit-scrollbar]:hidden">
        <div className="mx-auto w-full max-w-md md:max-w-3xl md:pt-2">
          <NishTitle title={title} back={kind !== undefined} />
          <label className="mb-6 flex h-12 items-center gap-3 rounded-2xl bg-[var(--nish-surface)] px-4 text-muted-foreground focus-within:ring-1 focus-within:ring-foreground/25">
            <NishIcon name="search" className="size-[18px] shrink-0" />
            <input
              dir={query ? "auto" : nishDir}
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={t("اسم الملف أو المحادثة", "File or chat name")}
              aria-label={t("ابحث في المكتبة", "Search the Library")}
              className="min-w-0 flex-1 bg-transparent py-1 text-base leading-7 text-foreground outline-none placeholder:text-muted-foreground"
            />
            {query ? (
              <button
                type="button"
                onClick={() => setQuery("")}
                aria-label={t("مسح البحث", "Clear search")}
                className="-me-2 grid size-9 shrink-0 place-items-center rounded-full hover:text-foreground"
              >
                <NishIcon name="close" className="size-4" />
              </button>
            ) : null}
          </label>
          {body}
        </div>
      </div>
      {shown ? <SentFile file={shown} onClose={() => show(null)} /> : null}
    </SidebarInset>
  );
}

function Section(props: {
  readonly title: string;
  readonly count?: number;
  readonly onMore?: () => void;
  readonly children: ReactNode;
}) {
  return (
    <section className="@container/library min-w-0">
      <div className="mb-2.5 flex min-h-9 items-center gap-2 px-1">
        <h2 className="text-[16px] font-semibold">{props.title}</h2>
        {props.count ? <span className="text-[13px] text-muted-foreground tabular-nums">{props.count}</span> : null}
        {props.onMore ? (
          <button
            type="button"
            onClick={props.onMore}
            aria-label={t(`كل ${props.title}`, `All ${props.title}`)}
            className="ms-auto -me-2 flex h-9 touch-manipulation items-center gap-1 rounded-full px-2.5 text-[13.5px] text-muted-foreground outline-none transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-foreground/30"
          >
            {t("الكل", "All")}
            <NishIcon name="fwd" className="size-4" />
          </button>
        ) : null}
      </div>
      {props.children}
    </section>
  );
}

function Rows({
  entries,
  ...props
}: {
  readonly entries: ReadonlyArray<PlacedEntry>;
  readonly titles: ReadonlyMap<string, string>;
  readonly everyChat: boolean;
  readonly onOpen: (file: PlacedFile) => void;
}) {
  return (
    <ul className="nish-card divide-y divide-border">
      {entries.map((entry) => (
        <Row key={entryKey(entry)} entry={entry} {...props} />
      ))}
    </ul>
  );
}

/** Pictures side by side, newest first; whose each is, and when, underneath. */
function Strip({ entries, onOpen }: { readonly entries: ReadonlyArray<PlacedEntry>; readonly onOpen: (file: PlacedFile) => void }) {
  return (
    <ul className="-mx-5 flex snap-x scroll-px-5 gap-3 overflow-x-auto px-5 [scrollbar-width:none] md:mx-0 md:px-0 [&::-webkit-scrollbar]:hidden">
      {entries.map((entry) => (
        <li key={entryKey(entry)} className="w-36 shrink-0 snap-start">
          <Thumb file={entry.file} onOpen={onOpen} />
        </li>
      ))}
    </ul>
  );
}

function Thumb({ file, onOpen }: { readonly file: PlacedFile; readonly onOpen: (file: PlacedFile) => void }) {
  const missing = file.from === "agent" && file.sizeBytes === undefined;
  const asset = useAssetUrlState(
    missing ? null : file.environmentId,
    file.attachmentId
      ? { _tag: "attachment", attachmentId: file.attachmentId, disposition: "inline" }
      : file.root
        ? { _tag: "workspace-file", threadId: file.threadId, path: file.path }
        : { _tag: "media-file", threadId: file.threadId, path: file.path },
  );
  return (
    <button
      type="button"
      disabled={missing}
      onClick={() => onOpen(file)}
      aria-label={splitNishFilePath(file.path).name}
      className="block w-full touch-manipulation rounded-2xl text-start outline-none focus-visible:ring-2 focus-visible:ring-foreground/30 disabled:opacity-50"
    >
      <span className="grid aspect-square place-items-center overflow-hidden rounded-2xl border border-border bg-[var(--nish-surface)]">
        {asset._tag === "Success" ? (
          <img src={asset.url} alt="" loading="lazy" decoding="async" className="size-full object-cover" />
        ) : (
          <NishFileKindIcon kind="image" className="size-7" />
        )}
      </span>
      <span className="mt-2 block truncate px-0.5 text-[12.5px] leading-5 text-muted-foreground">
        {file.from === "user" ? t("مرسلة", "You sent") : t("مستلمة", "Received")} ·{" "}
        {formatNishRelativeTime(Date.parse(file.at), isArabic)}
      </span>
    </button>
  );
}

function Sources({ value, onChange }: { readonly value: Source; readonly onChange: (next: Source) => void }) {
  return (
    <div
      role="radiogroup"
      aria-label={t("المصدر", "Where from")}
      className="mb-3 grid max-w-sm grid-cols-3 gap-1 rounded-2xl bg-[var(--nish-surface)] p-1"
    >
      {(
        [
          ["all", t("الكل", "All")],
          ["agent", t("المستلمة", "Received")],
          ["user", t("المرسلة", "Sent")],
        ] as const
      ).map(([id, label]) => (
        <button
          key={id}
          type="button"
          role="radio"
          aria-checked={value === id}
          onClick={() => onChange(id)}
          className="min-h-10 touch-manipulation rounded-xl text-[13.5px] font-medium text-muted-foreground outline-none transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-foreground/30 aria-checked:bg-background aria-checked:text-foreground"
        >
          {label}
        </button>
      ))}
    </div>
  );
}
