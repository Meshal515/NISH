import { useAtomValue } from "@effect/atom-react";
import type { AssistantCitation, EnvironmentId, MessageId } from "@t3tools/contracts";
import { scopeThreadRef, scopedThreadKey } from "@t3tools/client-runtime/environment";
import { useNavigate } from "@tanstack/react-router";
import { type ReactNode, useState } from "react";

import { useAssetUrlState } from "../../assets/assetUrls";
import { useCopyToClipboard } from "../../hooks/useCopyToClipboard";
import { openAssistantCitation } from "../../lib/assistantCitationNavigation";
import { cn } from "../../lib/utils";
import { deriveProviderInstanceEntries } from "../../providerInstances";
import { readThreadShell, useThreadShells } from "../../state/entities";
import { primaryServerProvidersAtom } from "../../state/server";
import { buildThreadRouteParams } from "../../threadRoutes";
import { useFileDownload } from "../files/useFileDownload";
import { Menu, MenuItem, MenuPopup, MenuTrigger } from "../ui/menu";
import { accountColour } from "./family";
import {
  clock,
  dayLabel,
  type FileShelf,
  groupBy,
  shelve,
  type ShelvedFile,
  sizeLabel,
} from "./fileLibrary.logic";
import {
  classifyNishFileKind,
  formatNishRelativeTime,
  splitNishFilePath,
} from "./fileLibraryStore";
import type { PlacedFile } from "./ledger";
import { NishFileKindIcon } from "./NishFilesHub";
import { NishIcon } from "./icons";
import { arabicCount, isArabic, nishDir } from "./text";

const t = (ar: string, en: string) => (isArabic ? ar : en);

const SHELVES: ReadonlyArray<{ readonly id: FileShelf; readonly label: string; readonly empty: string }> = [
  {
    id: "handed",
    label: t("المستلمة", "Handed over"),
    empty: t("لم يسلّمك أي وكيل ملفًا هنا بعد.", "No agent has handed you a file here yet."),
  },
  { id: "images", label: t("الصور", "Images"), empty: t("لا توجد صور هنا بعد.", "No images here yet.") },
  {
    id: "code",
    label: t("التعديلات", "Edits"),
    empty: t("لم يُعدَّل أي ملف هنا بعد.", "No files were edited here yet."),
  },
  {
    id: "sent",
    label: t("المرسلة", "Sent by you"),
    empty: t("لم ترسل أي ملف هنا بعد.", "You have not sent any files here yet."),
  },
];

export type PlacedEntry = ShelvedFile & { readonly file: PlacedFile };

export interface FileLibraryProps {
  readonly files: ReadonlyArray<PlacedFile>;
  readonly ready: boolean;
  readonly failed: boolean;
  readonly onRetry: () => void;
  /** Every chat's files: each one then says which chat it came from. */
  readonly everyChat?: boolean;
  readonly query?: string;
  readonly onOpen: (file: PlacedFile) => void;
  readonly onMention?: ((file: PlacedFile) => void) | undefined;
  /** More shelves the host keeps itself, such as files opened lately. */
  readonly extra?: ReadonlyArray<{ readonly id: string; readonly label: string; readonly count: number; readonly body: ReactNode }>;
  readonly footer?: ReactNode;
}

/** Files by what they are to the person: handed over, pictures, edits, and what they sent. Newest first, by day. */
export function NishFileLibrary(props: FileLibraryProps) {
  const words = (props.query ?? "").trim().toLowerCase();
  const titles = useChatTitles();
  const found = words
    ? props.files.filter(
        (file) =>
          file.path.toLowerCase().includes(words) ||
          titles.get(chatKey(file))?.toLowerCase().includes(words),
      )
    : props.files;
  const shelves = shelve(found) as Record<FileShelf, PlacedEntry[]>;
  const [picked, pick] = useState<string | null>(null);
  const extra = props.extra ?? [];
  const firstFull = SHELVES.find((shelf) => shelves[shelf.id].length > 0)?.id;
  const current = picked ?? firstFull ?? "handed";
  const own = extra.find((shelf) => shelf.id === current);
  const shelf = SHELVES.find((item) => item.id === current) ?? SHELVES[0]!;
  const rows = shelves[shelf.id];
  return (
    <div dir={nishDir} data-nish-library="" className="@container/library flex min-h-0 min-w-0 flex-1 flex-col">
      <div
        role="tablist"
        aria-label={t("أنواع الملفات", "Kinds of files")}
        className="flex shrink-0 gap-1.5 overflow-x-auto px-4 pt-1 pb-3 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {[
          ...SHELVES.map((item) => ({ id: item.id as string, label: item.label, count: shelves[item.id].length })),
          ...extra,
        ].map((item) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={item.id === current}
            data-nish-shelf={item.id}
            onClick={() => pick(item.id)}
            className="flex h-9 shrink-0 touch-manipulation items-center gap-2 rounded-full border border-border px-3.5 text-[13.5px] text-muted-foreground outline-none transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-foreground/30 aria-selected:border-foreground aria-selected:bg-foreground aria-selected:text-background"
          >
            {item.label}
            {item.count > 0 ? <span className="text-[12px] tabular-nums opacity-70">{item.count}</span> : null}
          </button>
        ))}
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-8">
        {own ? (
          own.body
        ) : !props.ready ? (
          <Waiting />
        ) : props.failed && rows.length === 0 ? (
          <Nothing text={t("تعذّر قراءة الملفات.", "The files could not be read.")}>
            <button type="button" onClick={props.onRetry} className={SOFT}>
              {t("أعد المحاولة", "Try again")}
            </button>
          </Nothing>
        ) : rows.length === 0 ? (
          <Nothing text={words ? t("لا يوجد ملف بهذا الاسم هنا.", "No file here has that name.") : shelf.empty} />
        ) : (
          <FilesByDay
            rows={rows}
            as={shelf.id === "images" ? "pictures" : shelf.id === "code" ? "replies" : "files"}
            titles={titles}
            {...props}
          />
        )}
        {props.footer}
      </div>
    </div>
  );
}

/** Newest day first; pictures as a grid, edits reply by reply, everything else as a list. */
export function FilesByDay({
  rows,
  as,
  ...props
}: Pick<EntryProps, "titles" | "everyChat" | "onOpen" | "onMention"> & {
  readonly rows: ReadonlyArray<PlacedEntry>;
  readonly as: "pictures" | "replies" | "files";
}) {
  return groupBy(rows, ({ file }) => dayLabel(file.at, isArabic)).map((day) => (
    <section key={day.key} className="mb-6">
      <h3 className="py-2 text-[13px] font-medium text-muted-foreground">{day.key}</h3>
      {as === "pictures" ? (
        <ul className="grid grid-cols-2 gap-3 @md/library:grid-cols-[repeat(auto-fill,minmax(11rem,1fr))]">
          {day.items.map((entry) => (
            <Picture key={entryKey(entry)} entry={entry} {...props} />
          ))}
        </ul>
      ) : as === "replies" ? (
        groupBy(day.items, ({ file }) => `${chatKey(file)}\n${file.runId ?? file.at}`).map((reply) => (
          <Reply key={reply.key} entries={reply.items} {...props} />
        ))
      ) : (
        <ul className="nish-card divide-y divide-border">
          {day.items.map((entry) => (
            <Row key={entryKey(entry)} entry={entry} {...props} />
          ))}
        </ul>
      )}
    </section>
  ));
}

export const SOFT =
  "h-11 rounded-full border border-border px-5 text-[14px] font-medium outline-none transition-[scale,background-color] hover:bg-[var(--nish-surface)] active:scale-[0.98] focus-visible:ring-2 focus-visible:ring-foreground/30";

export const chatKey = (file: PlacedFile) => scopedThreadKey(scopeThreadRef(file.environmentId, file.threadId));
export const entryKey = ({ file }: PlacedEntry) => `${chatKey(file)}\n${file.attachmentId ?? file.path}\n${file.at}`;

export function useChatTitles() {
  const titles = new Map<string, string>();
  for (const thread of useThreadShells())
    titles.set(scopedThreadKey(scopeThreadRef(thread.environmentId, thread.id)), thread.title);
  return titles;
}

/** Whose work a file is, in that account's colour. */
function Who({ file }: { readonly file: PlacedFile }) {
  const entries = deriveProviderInstanceEntries(useAtomValue(primaryServerProvidersAtom));
  if (file.from === "user") return <span>{t("أنت", "You")}</span>;
  const entry = entries.find((item) => item.instanceId === file.providerInstanceId);
  return (
    <bdi style={entry ? { color: accountColour(entries, entry) } : undefined}>
      {entry?.displayName ?? file.providerInstanceId ?? t("الوكيل", "Agent")}
    </bdi>
  );
}

const when = (file: PlacedFile) => formatNishRelativeTime(Date.parse(file.at), isArabic);

/** Back to the reply that made the file. */
function useGoToReply() {
  const navigate = useNavigate();
  return (file: PlacedFile) => {
    const ref = scopeThreadRef(file.environmentId, file.threadId);
    if (file.messageId && file.quote && file.from === "agent") {
      const citation: AssistantCitation = {
        version: 1,
        environmentId: file.environmentId,
        threadId: file.threadId,
        messageId: file.messageId as MessageId,
        text: file.quote,
        start: 0,
        end: file.quote.length,
        prefix: "",
        suffix: "",
      };
      openAssistantCitation(navigate, citation, readThreadShell(ref));
      return;
    }
    void navigate({ to: "/$environmentId/$threadId", params: buildThreadRouteParams(ref) });
  };
}

interface EntryProps extends Pick<FileLibraryProps, "everyChat" | "onOpen" | "onMention"> {
  readonly titles: ReadonlyMap<string, string>;
}

function FileMenu({ file, onMention, className }: { readonly file: PlacedFile; readonly onMention?: ((file: PlacedFile) => void) | undefined; readonly className?: string }) {
  const go = useGoToReply();
  const download = useFileDownload(file.environmentId);
  const { copyToClipboard } = useCopyToClipboard();
  const full = file.root ? `${file.root.replace(/\/$/, "")}/${file.path}` : file.path;
  const there = file.from === "agent" && file.change !== "deleted" && file.sizeBytes !== undefined;
  return (
    <Menu>
      <MenuTrigger
        aria-label={t(`خيارات ${splitNishFilePath(file.path).name}`, `Options for ${splitNishFilePath(file.path).name}`)}
        className={cn(
          "grid size-11 shrink-0 touch-manipulation place-items-center rounded-full text-muted-foreground outline-none transition-colors hover:text-foreground active:bg-[var(--nish-raised)] focus-visible:ring-2 focus-visible:ring-foreground/30",
          className,
        )}
      >
        <NishIcon name="more" className="size-[18px]" />
      </MenuTrigger>
      <MenuPopup align="end" dir={nishDir} className="min-w-52">
        <MenuItem onClick={() => go(file)}>
          {file.from === "user" ? t("الانتقال إلى المحادثة", "Go to the chat") : t("الانتقال إلى الرد الذي أنشأه", "Go to the reply that made it")}
        </MenuItem>
        {there && download ? (
          <MenuItem onClick={() => download(file.root ?? "/", file.root ? file.path : file.path.replace(/^\//, ""))}>
            {t("تنزيل", "Download")}
          </MenuItem>
        ) : null}
        {there && onMention ? (
          <MenuItem onClick={() => onMention(file)}>{t("إضافة إلى رسالتك", "Add to your message")}</MenuItem>
        ) : null}
        {file.from === "agent" ? (
          <MenuItem onClick={() => copyToClipboard(full)}>{t("نسخ المسار", "Copy path")}</MenuItem>
        ) : null}
      </MenuPopup>
    </Menu>
  );
}

const gone = (file: PlacedFile) =>
  file.change === "deleted" || (file.from === "agent" && file.sizeBytes === undefined);

export function Row({ entry, titles, everyChat, onOpen, onMention }: EntryProps & { readonly entry: PlacedEntry }) {
  const { file, times } = entry;
  const { name, dir, ext } = splitNishFilePath(file.path);
  const missing = gone(file);
  return (
    <li className="flex items-center pe-1" data-nish-library-file={file.path}>
      <button
        type="button"
        disabled={missing}
        onClick={() => onOpen(file)}
        className="grid min-h-16 min-w-0 flex-1 touch-manipulation grid-cols-[2.25rem_minmax(0,1fr)] items-center gap-x-3 rounded-[inherit] py-2.5 ps-4 text-start outline-none transition-colors enabled:hover:bg-[var(--nish-surface)] focus-visible:bg-[var(--nish-surface)] disabled:opacity-50 @2xl/library:grid-cols-[2.25rem_minmax(0,1.5fr)_minmax(0,1fr)_auto]"
      >
        <NishFileKindIcon kind={classifyNishFileKind(file.path)} ext={ext} className="mx-auto size-6" />
        <span className="min-w-0">
          <span className="block truncate text-[15px] leading-6 font-medium">
            <bdi>{name}</bdi>
          </span>
          <span className="block truncate text-[12.5px] leading-5 text-muted-foreground">
            <Who file={file} /> · <span className="tabular-nums">{when(file)}</span>
            {missing
              ? ` · ${t("لم يعد موجودًا", "No longer there")}`
              : times > 1
                ? ` · ${t(`عُدِّل ${arabicCount(times, ["مرة", "مرتين", "مرات", "مرة"])}`, `Written ${times} times`)}`
                : null}
          </span>
          {everyChat ? (
            <span className="block truncate text-[12.5px] leading-5 text-[var(--nish-faint)] @2xl/library:hidden">
              <bdi>{titles.get(chatKey(file)) ?? t("محادثة محذوفة", "Deleted chat")}</bdi>
            </span>
          ) : null}
        </span>
        <span className="hidden min-w-0 truncate text-[13px] text-muted-foreground @2xl/library:block">
          <bdi>{everyChat ? (titles.get(chatKey(file)) ?? t("محادثة محذوفة", "Deleted chat")) : dir}</bdi>
        </span>
        <span dir="ltr" className="hidden w-32 text-end text-[12.5px] text-muted-foreground tabular-nums @2xl/library:block">
          {[sizeLabel(file.sizeBytes), clock(file.at, isArabic)].filter(Boolean).join(" · ")}
        </span>
      </button>
      <FileMenu file={file} onMention={onMention} />
    </li>
  );
}

export function Picture({ entry, titles, everyChat, onOpen, onMention }: EntryProps & { readonly entry: PlacedEntry }) {
  const { file } = entry;
  const missing = gone(file);
  const asset = useAssetUrlState(
    missing ? null : file.environmentId,
    file.attachmentId
      ? { _tag: "attachment", attachmentId: file.attachmentId, disposition: "inline" }
      : file.root
        ? { _tag: "workspace-file", threadId: file.threadId, path: file.path }
        : { _tag: "media-file", threadId: file.threadId, path: file.path },
  );
  const { name, ext } = splitNishFilePath(file.path);
  return (
    <li className="relative min-w-0" data-nish-library-file={file.path}>
      <button
        type="button"
        disabled={missing}
        onClick={() => onOpen(file)}
        className="block w-full touch-manipulation rounded-2xl text-start outline-none focus-visible:ring-2 focus-visible:ring-foreground/30 disabled:opacity-50"
      >
        <span className="grid aspect-[4/3] place-items-center overflow-hidden rounded-2xl border border-border bg-[var(--nish-surface)]">
          {asset._tag === "Success" ? (
            <img src={asset.url} alt="" loading="lazy" decoding="async" className="size-full object-cover" />
          ) : (
            <NishFileKindIcon kind="image" ext={ext} className="size-7" />
          )}
        </span>
        <span className="mt-2 block truncate pe-9 text-[13.5px] leading-5 font-medium">
          <bdi>{name}</bdi>
        </span>
        <span className="block truncate text-[12px] leading-5 text-muted-foreground">
          <Who file={file} /> · {when(file)}
        </span>
        {everyChat ? (
          <span className="block truncate text-[12px] leading-5 text-[var(--nish-faint)]">
            <bdi>{titles.get(chatKey(file)) ?? ""}</bdi>
          </span>
        ) : null}
      </button>
      <FileMenu file={file} onMention={onMention} className="absolute end-0 bottom-3 size-9" />
    </li>
  );
}

/** One reply's edits together: who, when and how much, then each file with its own count. */
export function Reply({ entries, titles, everyChat, onOpen }: EntryProps & { readonly entries: ReadonlyArray<PlacedEntry> }) {
  const go = useGoToReply();
  const file = entries[0]!.file;
  const added = entries.reduce((sum, entry) => sum + entry.file.additions, 0);
  const removed = entries.reduce((sum, entry) => sum + entry.file.deletions, 0);
  return (
    <div className="nish-card mb-3 overflow-hidden">
      <button
        type="button"
        onClick={() => go(file)}
        className="flex min-h-14 w-full touch-manipulation items-center gap-3 border-b border-border px-4 py-2 text-start outline-none transition-colors hover:bg-[var(--nish-surface)] focus-visible:bg-[var(--nish-surface)]"
      >
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[14px] leading-6 font-medium">
            <bdi>{everyChat ? (titles.get(chatKey(file)) ?? "") : (file.quote ?? t("رد الوكيل", "Agent reply"))}</bdi>
          </span>
          <span className="block truncate text-[12.5px] leading-5 text-muted-foreground">
            <Who file={file} /> · {when(file)} ·{" "}
            {t(
              arabicCount(entries.length, ["ملف واحد", "ملفان", "ملفات", "ملفًا"]),
              entries.length === 1 ? "1 file" : `${entries.length} files`,
            )}
          </span>
        </span>
        <Counts added={added} removed={removed} />
      </button>
      <ul>
        {entries.map((entry) => {
          const { name, dir, ext } = splitNishFilePath(entry.file.path);
          const missing = gone(entry.file);
          return (
            <li key={entryKey(entry)} data-nish-library-file={entry.file.path}>
              <button
                type="button"
                disabled={missing}
                onClick={() => onOpen(entry.file)}
                className="flex min-h-12 w-full touch-manipulation items-center gap-3 px-4 py-1.5 text-start outline-none transition-colors enabled:hover:bg-[var(--nish-surface)] focus-visible:bg-[var(--nish-surface)] disabled:opacity-50"
              >
                <NishFileKindIcon kind={classifyNishFileKind(entry.file.path)} ext={ext} />
                <span className="min-w-0 flex-1 truncate text-[14px]">
                  <bdi>{name}</bdi>
                  {dir ? (
                    <span className="ms-2 text-[12.5px] text-[var(--nish-faint)]">
                      <bdi>{dir}</bdi>
                    </span>
                  ) : null}
                </span>
                {entry.file.change === "added" || entry.file.change === "deleted" ? (
                  <span className="shrink-0 text-[12px] text-muted-foreground">
                    {entry.file.change === "added" ? t("جديد", "New") : t("محذوف", "Deleted")}
                  </span>
                ) : null}
                <Counts added={entry.file.additions} removed={entry.file.deletions} />
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function Counts({ added, removed }: { readonly added: number; readonly removed: number }) {
  if (added + removed === 0) return null;
  return (
    <span dir="ltr" className="shrink-0 font-mono text-[12px] tabular-nums">
      {added > 0 ? <span className="text-[#15803D] dark:text-[#7ED8A0]">+{added}</span> : null}
      {removed > 0 ? <span className="ms-1.5 text-[#B42318] dark:text-[#FF8B7C]">−{removed}</span> : null}
    </span>
  );
}

export function Nothing({ text, children }: { readonly text: string; readonly children?: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-4 px-6 py-14 text-center md:items-start md:px-1 md:text-start">
      <p className="text-[15px] leading-7 text-muted-foreground">{text}</p>
      {children}
    </div>
  );
}

export const Waiting = () => (
  <div role="status" aria-label={t("جارٍ قراءة الملفات", "Reading files")} className="space-y-3 pt-2">
    {[0, 1, 2].map((row) => (
      <div key={row} className="h-16 animate-pulse rounded-[1.25rem] bg-[var(--nish-surface)] motion-reduce:animate-none" />
    ))}
  </div>
);

/** Under an open file's name: who made it, when, and the way back to that reply. */
export function NishFileOrigin(props: {
  readonly files: ReadonlyArray<PlacedFile>;
  readonly path: string;
  readonly environmentId: EnvironmentId;
}) {
  const go = useGoToReply();
  const titles = useChatTitles();
  const same = props.files.filter(
    (file) => file.from === "agent" && file.path === props.path && file.environmentId === props.environmentId,
  );
  const file = same[0];
  if (!file) return null;
  const title = titles.get(chatKey(file));
  return (
    <button
      type="button"
      dir={nishDir}
      data-nish-file-origin=""
      onClick={() => go(file)}
      className="flex min-h-11 w-full shrink-0 touch-manipulation items-center gap-2 border-b border-border px-4 py-1.5 text-start text-[12.5px] text-muted-foreground outline-none transition-colors hover:text-foreground focus-visible:bg-[var(--nish-surface)]"
    >
      <span className="min-w-0 flex-1 truncate">
        <Who file={file} /> · {when(file)} · <span className="tabular-nums">{clock(file.at, isArabic)}</span>
        {title ? (
          <>
            {" · "}
            <bdi>{title}</bdi>
          </>
        ) : null}
        {same.length > 1 ? ` · ${t(arabicCount(same.length, ["تعديل", "تعديلان", "تعديلات", "تعديلًا"]), `${same.length} edits`)}` : null}
      </span>
      <span className="shrink-0 text-foreground">{t("الرد", "Reply")}</span>
      <NishIcon name="fwd" className="size-3.5 shrink-0" />
    </button>
  );
}
