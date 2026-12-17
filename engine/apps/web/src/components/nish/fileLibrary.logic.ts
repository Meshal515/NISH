import type { NishLedgerFile } from "@t3tools/contracts";

import { classifyNishFileKind } from "./fileLibraryStore";

/** Where a file is listed. Each file is in one place only, so pictures never sit among documents. */
export type FileShelf = "handed" | "images" | "code" | "sent";

const PACKED = /\.(zip|apk|aab|tar|gz|7z|rar|mp3|m4a|wav|ogg|mp4|webm|mov|pptx?|epub|ics|ipynb)$/i;

export function shelfOf(file: Pick<NishLedgerFile, "from" | "path" | "change" | "handedOver" | "mimeType">): FileShelf {
  if (file.from === "user") return "sent";
  const kind = classifyNishFileKind(file.path);
  if (kind === "image" || file.mimeType?.startsWith("image/")) return "images";
  if (kind === "code") return "code";
  const product = kind !== "other" || PACKED.test(file.path);
  // An agent's reply links to a file it made for you; a new page or document is one even unnamed.
  return file.handedOver || (product && file.change === "added") ? "handed" : "code";
}

/** What a file is, for the Library. One kind each, so nothing is listed twice. */
export type LibraryKind = "image" | "html" | "md" | "doc" | "table" | "code" | "other";

export const LIBRARY_KINDS: ReadonlyArray<LibraryKind> = ["image", "html", "md", "doc", "table", "code", "other"];

export function libraryKindOf(file: Pick<NishLedgerFile, "path" | "mimeType">): LibraryKind {
  const kind = classifyNishFileKind(file.path);
  if (kind === "image" || file.mimeType?.startsWith("image/")) return "image";
  if (kind === "doc") return /\.(md|mdx|markdown|txt)$/i.test(file.path) ? "md" : "doc";
  if (/\.pptx?$/i.test(file.path)) return "doc";
  return kind;
}

export function byLibraryKind<T extends ShelvedFile>(entries: ReadonlyArray<T>): Record<LibraryKind, T[]> {
  const kinds: Record<LibraryKind, T[]> = { image: [], html: [], md: [], doc: [], table: [], code: [], other: [] };
  for (const entry of entries) kinds[libraryKindOf(entry.file)].push(entry);
  return kinds;
}

export interface ShelvedFile {
  readonly file: NishLedgerFile;
  /** How many replies wrote this same file, the shown one included. */
  readonly times: number;
}

/** The newest state of each file, with how many replies wrote it. Files sent twice stay two files. */
export function latestFiles(files: ReadonlyArray<NishLedgerFile>): ShelvedFile[] {
  const seen = new Map<string, { file: NishLedgerFile; times: number }>();
  for (const file of files) {
    const key = file.attachmentId ?? `${file.root ?? ""}\n${file.path}`;
    const known = seen.get(key);
    if (!known) seen.set(key, { file, times: 1 });
    // Made in one reply and fixed in the next: still the file that was handed over.
    else
      seen.set(key, {
        file: {
          ...known.file,
          handedOver: known.file.handedOver || file.handedOver,
          change: file.change === "added" && known.file.change === "modified" ? "added" : known.file.change,
        },
        times: known.times + 1,
      });
  }
  return [...seen.values()];
}

export function shelve(files: ReadonlyArray<NishLedgerFile>): Record<FileShelf, ShelvedFile[]> {
  const shelves: Record<FileShelf, ShelvedFile[]> = { handed: [], images: [], code: [], sent: [] };
  for (const entry of latestFiles(files)) shelves[shelfOf(entry.file)].push(entry);
  return shelves;
}

const dayStart = (ms: number) => new Date(ms).setHours(0, 0, 0, 0);

/** Today, yesterday, then the weekday, then the date. */
export function dayLabel(iso: string, arabic: boolean, now = Date.now()): string {
  const at = Date.parse(iso);
  const days = Math.round((dayStart(now) - dayStart(at)) / 86_400_000);
  if (days <= 0) return arabic ? "اليوم" : "Today";
  if (days === 1) return arabic ? "أمس" : "Yesterday";
  return new Intl.DateTimeFormat(arabic ? "ar-u-ca-gregory-nu-latn" : "en", {
    weekday: "long",
    ...(days > 6 ? { day: "numeric", month: "long" } : {}),
  }).format(at);
}

export function clock(iso: string, arabic: boolean): string {
  return new Intl.DateTimeFormat(arabic ? "ar-u-nu-latn" : "en", {
    hour: "numeric",
    minute: "2-digit",
  }).format(Date.parse(iso));
}

export function sizeLabel(bytes: number | undefined): string | null {
  if (bytes === undefined) return null;
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

/** Runs of neighbours that share a key, in order. */
export function groupBy<T>(items: ReadonlyArray<T>, keyOf: (item: T) => string): Array<{ key: string; items: T[] }> {
  const groups: Array<{ key: string; items: T[] }> = [];
  for (const item of items) {
    const key = keyOf(item);
    const last = groups.at(-1);
    if (last?.key === key) last.items.push(item);
    else groups.push({ key, items: [item] });
  }
  return groups;
}
