import { useSyncExternalStore } from "react";

import { arabicCount } from "./text";

export interface NishCheckpointSummaryLike {
  readonly status: string;
  readonly completedAt: string;
  readonly files: ReadonlyArray<{
    readonly path: string;
    readonly kind: string;
    readonly additions: number;
    readonly deletions: number;
  }>;
}

export type NishFileKind = "html" | "doc" | "image" | "table" | "code" | "other";
export type NishFileFilter = "all" | "html" | "doc" | "image" | "table" | "pinned";
export type NishFilesViewMode = "chat" | "outputs" | "tree";

export interface NishRecentFileEntry {
  readonly path: string;
  readonly openedAt: number;
}

export interface NishThreadOutputFile {
  readonly path: string;
  readonly kind: string;
  readonly additions: number;
  readonly deletions: number;
  readonly completedAt: string;
}

const PINNED_STORAGE_KEY = "nish:files:pinned:v1";
const RECENT_STORAGE_KEY = "nish:files:recent:v1";
const MAX_PINNED_PER_PROJECT = 50;
const MAX_RECENT_PER_PROJECT = 40;

const HTML_EXTS = new Set(["html", "htm", "xhtml"]);
const DOC_EXTS = new Set(["md", "mdx", "markdown", "pdf", "doc", "docx", "txt", "rtf", "epub"]);
const IMAGE_EXTS = new Set(["png", "jpg", "jpeg", "webp", "gif", "svg", "avif", "ico", "bmp"]);
const TABLE_EXTS = new Set(["csv", "tsv", "xlsx", "xls", "ods"]);
const CODE_EXTS = new Set([
  "ts",
  "tsx",
  "js",
  "jsx",
  "mjs",
  "cjs",
  "json",
  "jsonc",
  "css",
  "scss",
  "less",
  "py",
  "java",
  "kt",
  "kts",
  "go",
  "rs",
  "c",
  "cpp",
  "h",
  "hpp",
  "sh",
  "bash",
  "zsh",
  "yaml",
  "yml",
  "toml",
  "xml",
  "sql",
  "swift",
  "dart",
  "rb",
  "php",
]);

export function splitNishFilePath(rawPath: string): {
  readonly name: string;
  readonly dir: string;
  readonly ext: string;
} {
  const normalized = rawPath.replaceAll("\\", "/").replace(/\/+$/, "");
  const slash = normalized.lastIndexOf("/");
  const name = slash >= 0 ? normalized.slice(slash + 1) : normalized;
  const dir = slash >= 0 ? normalized.slice(0, slash) : "";
  const dot = name.lastIndexOf(".");
  const ext = dot > 0 && dot < name.length - 1 ? name.slice(dot + 1).toLowerCase() : "";
  return { name, dir, ext };
}

export function classifyNishFileKind(rawPath: string): NishFileKind {
  const { ext } = splitNishFilePath(rawPath);
  if (!ext) return "other";
  if (HTML_EXTS.has(ext)) return "html";
  if (DOC_EXTS.has(ext)) return "doc";
  if (IMAGE_EXTS.has(ext)) return "image";
  if (TABLE_EXTS.has(ext)) return "table";
  if (CODE_EXTS.has(ext)) return "code";
  return "other";
}

export function isNishOutputFile(rawPath: string): boolean {
  const kind = classifyNishFileKind(rawPath);
  return kind === "html" || kind === "doc" || kind === "image" || kind === "table";
}

export function isNishPreviewableFile(rawPath: string): boolean {
  return isNishOutputFile(rawPath);
}

export function matchesNishFileFilter(
  rawPath: string,
  filter: NishFileFilter,
  pinnedSet: ReadonlySet<string>,
): boolean {
  if (filter === "pinned") return pinnedSet.has(rawPath);
  if (filter === "all") return true;
  return classifyNishFileKind(rawPath) === filter;
}

export function formatNishRelativeTime(
  timestampMs: number,
  arabic: boolean,
  nowMs: number = Date.now(),
): string {
  const diffSec = Math.max(0, Math.floor((nowMs - timestampMs) / 1000));
  if (diffSec < 60) return arabic ? "الآن" : "Just now";
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return arabic ? `قبل ${arabicCount(diffMin, ["دقيقة", "دقيقتين", "دقائق", "دقيقة"])}` : `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return arabic ? `قبل ${arabicCount(diffHr, ["ساعة", "ساعتين", "ساعات", "ساعة"])}` : `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay === 1) return arabic ? "أمس" : "Yesterday";
  if (diffDay < 7) return arabic ? `قبل ${arabicCount(diffDay, ["يوم", "يومين", "أيام", "يومًا"])}` : `${diffDay}d ago`;
  const diffWeek = Math.floor(diffDay / 7);
  if (diffWeek < 5) return arabic ? `قبل ${arabicCount(diffWeek, ["أسبوع", "أسبوعين", "أسابيع", "أسبوعًا"])}` : `${diffWeek}w ago`;
  const diffMonth = Math.floor(diffDay / 30);
  return arabic ? `قبل ${arabicCount(diffMonth, ["شهر", "شهرين", "أشهر", "شهرًا"])}` : `${diffMonth}mo ago`;
}

export function extractThreadOutputFiles(
  checkpoints: ReadonlyArray<NishCheckpointSummaryLike>,
): ReadonlyArray<NishThreadOutputFile> {
  if (checkpoints.length === 0) return [];
  const byPath = new Map<string, NishThreadOutputFile>();
  // Walk newest checkpoints first so the latest status & timestamp win.
  for (let i = checkpoints.length - 1; i >= 0; i--) {
    const cp = checkpoints[i];
    if (!cp || cp.status === "stale") continue;
    for (const file of cp.files) {
      if (!file.path || byPath.has(file.path)) continue;
      byPath.set(file.path, {
        path: file.path,
        kind: file.kind,
        additions: file.additions,
        deletions: file.deletions,
        completedAt: cp.completedAt,
      });
    }
  }
  return Array.from(byPath.values());
}

type PinnedMap = Record<string, ReadonlyArray<string>>;
type RecentMap = Record<string, ReadonlyArray<NishRecentFileEntry>>;

const listeners = new Set<() => void>();
let pinnedCache: PinnedMap | null = null;
let recentCache: RecentMap | null = null;

function notify() {
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function readStorage<T>(key: string, fallback: T): T {
  try {
    if (typeof window === "undefined" || !window.localStorage) return fallback;
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as T;
    return parsed && typeof parsed === "object" ? parsed : fallback;
  } catch {
    return fallback;
  }
}

function writeStorage(key: string, value: unknown): void {
  try {
    if (typeof window === "undefined" || !window.localStorage) return;
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore quota or storage restriction errors cleanly.
  }
}

function getPinnedMap(): PinnedMap {
  if (pinnedCache === null) {
    pinnedCache = readStorage<PinnedMap>(PINNED_STORAGE_KEY, {});
  }
  return pinnedCache;
}

function getRecentMap(): RecentMap {
  if (recentCache === null) {
    recentCache = readStorage<RecentMap>(RECENT_STORAGE_KEY, {});
  }
  return recentCache;
}

const EMPTY_PINNED: ReadonlyArray<string> = [];
const EMPTY_RECENT: ReadonlyArray<NishRecentFileEntry> = [];

export function getNishPinnedFiles(projectKey: string): ReadonlyArray<string> {
  if (!projectKey) return EMPTY_PINNED;
  return getPinnedMap()[projectKey] ?? EMPTY_PINNED;
}

export function getNishRecentFiles(projectKey: string): ReadonlyArray<NishRecentFileEntry> {
  if (!projectKey) return EMPTY_RECENT;
  return getRecentMap()[projectKey] ?? EMPTY_RECENT;
}

export function toggleNishPinnedFile(projectKey: string, filePath: string): boolean {
  if (!projectKey || !filePath) return false;
  const current = getNishPinnedFiles(projectKey);
  const exists = current.includes(filePath);
  const nextList = exists
    ? current.filter((item) => item !== filePath)
    : [filePath, ...current].slice(0, MAX_PINNED_PER_PROJECT);
  pinnedCache = { ...getPinnedMap(), [projectKey]: nextList };
  writeStorage(PINNED_STORAGE_KEY, pinnedCache);
  notify();
  return !exists;
}

export function recordNishRecentFile(
  projectKey: string,
  filePath: string,
  openedAt: number = Date.now(),
): void {
  if (!projectKey || !filePath) return;
  const current = getNishRecentFiles(projectKey);
  const filtered = current.filter((entry) => entry.path !== filePath);
  const nextList: ReadonlyArray<NishRecentFileEntry> = [
    { path: filePath, openedAt },
    ...filtered,
  ].slice(0, MAX_RECENT_PER_PROJECT);
  recentCache = { ...getRecentMap(), [projectKey]: nextList };
  writeStorage(RECENT_STORAGE_KEY, recentCache);
  notify();
}

export function resetNishFileLibraryForTests(): void {
  pinnedCache = {};
  recentCache = {};
  writeStorage(PINNED_STORAGE_KEY, {});
  writeStorage(RECENT_STORAGE_KEY, {});
  notify();
}

export function useNishPinnedFiles(projectKey: string): ReadonlyArray<string> {
  return useSyncExternalStore(
    subscribe,
    () => getNishPinnedFiles(projectKey),
    () => EMPTY_PINNED,
  );
}

export function useNishRecentFiles(projectKey: string): ReadonlyArray<NishRecentFileEntry> {
  return useSyncExternalStore(
    subscribe,
    () => getNishRecentFiles(projectKey),
    () => EMPTY_RECENT,
  );
}
