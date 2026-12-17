import type { EnvironmentId, ScopedThreadRef } from "@t3tools/contracts";
import { serializeComposerFileLink } from "@t3tools/shared/composerTrigger";
import { useNavigate } from "@tanstack/react-router";
import { type ReactNode, useState } from "react";

import { useComposerHandleContext } from "../../composerHandleContext";
import { AttachmentFilePreview } from "../files/AttachmentFilePreview";
import { NishFileLibrary } from "./FileLibrary";
import {
  classifyNishFileKind,
  formatNishRelativeTime,
  recordNishRecentFile,
  splitNishFilePath,
  toggleNishPinnedFile,
  useNishPinnedFiles,
  useNishRecentFiles,
} from "./fileLibraryStore";
import { NishIcon } from "./icons";
import { type PlacedFile, useLedgerFiles } from "./ledger";
import { NishFileKindIcon } from "./NishFilesHub";
import { isArabic, nishDir } from "./text";

const t = (ar: string, en: string) => (isArabic ? ar : en);

/** This chat's own files. Every other chat's files are one tap away, on their own page. */
export function NishChatFiles(props: {
  readonly environmentId: EnvironmentId;
  readonly cwd: string;
  readonly threadRef: ScopedThreadRef;
  readonly query: string;
  readonly onOpenFile: (path: string) => void;
  readonly onSearchProject: () => void;
  /** Ready pages and documents found in the project's folders, whoever put them there. */
  readonly found: ReactNode;
}) {
  const { environmentId, cwd, threadRef } = props;
  const navigate = useNavigate();
  const composer = useComposerHandleContext();
  const ledger = useLedgerFiles([environmentId], { threadId: threadRef.threadId });
  const pinned = useNishPinnedFiles(cwd);
  const recent = useNishRecentFiles(cwd);
  const [sent, showSent] = useState<PlacedFile | null>(null);
  const words = props.query.trim().toLowerCase();
  const named = (path: string) => words === "" || path.toLowerCase().includes(words);
  const opened = recent.filter((entry) => named(entry.path));
  const kept = pinned.filter(named);
  const open = (path: string) => {
    recordNishRecentFile(cwd, path);
    props.onOpenFile(path);
  };
  return (
    <>
      <NishFileLibrary
        files={ledger.files}
        ready={ledger.ready}
        failed={ledger.failed}
        onRetry={ledger.refresh}
        query={props.query}
        onOpen={(file) => {
          if (file.from === "user") showSent(file);
          else open(file.path);
        }}
        onMention={(file) =>
          composer?.current?.insertTextAtEnd(serializeComposerFileLink(file.path), {
            ensureLeadingBoundary: true,
          })
        }
        extra={[
          {
            id: "opened",
            label: t("المفتوحة مؤخرًا", "Opened"),
            count: opened.length,
            body: (
              <Paths
                empty={t("تظهر هنا الملفات التي تفتحها.", "Files you open show up here.")}
                items={opened.map((entry) => ({
                  path: entry.path,
                  note: formatNishRelativeTime(entry.openedAt, isArabic),
                }))}
                pinned={pinned}
                cwd={cwd}
                onOpen={open}
              />
            ),
          },
          {
            id: "pinned",
            label: t("المثبّتة", "Pinned"),
            count: kept.length,
            body: (
              <Paths
                empty={t("اضغط النجمة بجانب أي ملف فتحته ليُحفظ هنا.", "Star a file you opened to keep it here.")}
                items={kept.map((path) => ({ path, note: splitNishFilePath(path).dir }))}
                pinned={pinned}
                cwd={cwd}
                onOpen={open}
              />
            ),
          },
          { id: "project", label: t("جاهزة في المشروع", "Ready in the project"), count: 0, body: props.found },
        ]}
        footer={
          <div className="mt-2 border-t border-border pt-2">
            {words ? (
              <Way label={t("البحث في المشروع كله", "Search the whole project")} onClick={props.onSearchProject} />
            ) : null}
            <Way
              label={t("المكتبة: ملفات جميع المحادثات", "Library: files from every chat")}
              onClick={() => void navigate({ to: "/nish/library" })}
            />
          </div>
        }
      />
      {sent ? <SentFile file={sent} onClose={() => showSent(null)} /> : null}
    </>
  );
}

/** A file or picture on the whole screen, without leaving the list. */
export function SentFile({ file, onClose }: { readonly file: PlacedFile; readonly onClose: () => void }) {
  return (
    <div dir={nishDir} className="fixed inset-0 z-[90] flex flex-col bg-background">
      <AttachmentFilePreview
        name={splitNishFilePath(file.path).name}
        sizeBytes={file.sizeBytes ?? 0}
        mimeType={file.mimeType ?? "application/octet-stream"}
        asset={
          file.attachmentId
            ? { environmentId: file.environmentId, attachmentId: file.attachmentId }
            : {
                environmentId: file.environmentId,
                resource: {
                  _tag: "media-file",
                  threadId: file.threadId,
                  path: file.root ? `${file.root.replace(/\/$/, "")}/${file.path}` : file.path,
                },
              }
        }
        onClose={onClose}
      />
    </div>
  );
}

function Way({ label, onClick }: { readonly label: string; readonly onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex min-h-12 w-full touch-manipulation items-center gap-3 rounded-xl px-2 text-start text-[14.5px] outline-none transition-colors hover:bg-[var(--nish-surface)] focus-visible:ring-2 focus-visible:ring-foreground/30"
    >
      <span className="flex-1">{label}</span>
      <NishIcon name="fwd" className="size-4 text-[var(--nish-faint)]" />
    </button>
  );
}

function Paths(props: {
  readonly items: ReadonlyArray<{ readonly path: string; readonly note: string }>;
  readonly empty: string;
  readonly pinned: ReadonlyArray<string>;
  readonly cwd: string;
  readonly onOpen: (path: string) => void;
}) {
  if (props.items.length === 0)
    return <p className="px-6 py-14 text-center text-[15px] leading-7 text-muted-foreground">{props.empty}</p>;
  return (
    <ul className="nish-card divide-y divide-border">
      {props.items.map(({ path, note }) => {
        const { name, ext } = splitNishFilePath(path);
        const kept = props.pinned.includes(path);
        return (
          <li key={path} className="flex items-center pe-1">
            <button
              type="button"
              onClick={() => props.onOpen(path)}
              className="flex min-h-14 min-w-0 flex-1 touch-manipulation items-center gap-3 rounded-[inherit] ps-4 text-start outline-none transition-colors hover:bg-[var(--nish-surface)] focus-visible:bg-[var(--nish-surface)]"
            >
              <NishFileKindIcon kind={classifyNishFileKind(path)} ext={ext} className="size-6" />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[15px] leading-6 font-medium">
                  <bdi>{name}</bdi>
                </span>
                <span className="block truncate text-[12.5px] leading-5 text-muted-foreground">
                  <bdi>{note}</bdi>
                </span>
              </span>
            </button>
            <button
              type="button"
              aria-pressed={kept}
              aria-label={kept ? t(`إلغاء تثبيت ${name}`, `Unpin ${name}`) : t(`تثبيت ${name}`, `Pin ${name}`)}
              onClick={() => toggleNishPinnedFile(props.cwd, path)}
              className="grid size-11 shrink-0 touch-manipulation place-items-center rounded-full text-muted-foreground outline-none transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-foreground/30 aria-pressed:text-[#B7791F] dark:aria-pressed:text-[#E5C07B]"
            >
              <svg viewBox="0 0 24 24" aria-hidden className="size-[18px]" fill={kept ? "currentColor" : "none"} stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round">
                <path d="m12 3.6 2.6 5.3 5.8.8-4.2 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8-4.2-4.1 5.8-.8z" />
              </svg>
            </button>
          </li>
        );
      })}
    </ul>
  );
}
