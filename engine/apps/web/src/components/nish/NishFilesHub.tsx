import type { EnvironmentId, ProjectEntry, ScopedThreadRef } from "@t3tools/contracts";
import { serializeComposerFileLink } from "@t3tools/shared/composerTrigger";
import {
  Clock3Icon,
  DownloadIcon,
  FileCode2Icon,
  FileIcon,
  FileSpreadsheetIcon,
  FileTextIcon,
  FolderTreeIcon,
  Globe2Icon,
  ImageIcon,
  MessageSquarePlusIcon,
  SparklesIcon,
  StarIcon,
} from "lucide-react";
import { useMemo, useState } from "react";

import { useComposerHandleContext } from "~/composerHandleContext";
import { cn } from "~/lib/utils";
import { useThreadCheckpointSummaries } from "~/state/entities";
import { useProjectPathSearch } from "~/state/queries";
import { isMarkdownPreviewFile } from "../files/filePreviewMode";
import {
  classifyNishFileKind,
  extractThreadOutputFiles,
  formatNishRelativeTime,
  isNishOutputFile,
  matchesNishFileFilter,
  recordNishRecentFile,
  splitNishFilePath,
  toggleNishPinnedFile,
  useNishPinnedFiles,
  useNishRecentFiles,
  type NishFileFilter,
  type NishFileKind,
  type NishFilesViewMode,
  type NishThreadOutputFile,
} from "./fileLibraryStore";
import { isArabic, nishDir } from "./text";

export interface NishFileRowData {
  readonly path: string;
  readonly badge?: string;
  readonly meta?: string;
  readonly additions?: number;
  readonly deletions?: number;
  readonly ignored?: boolean;
}

export function NishFileKindIcon({
  kind,
  ext,
  className,
}: {
  readonly kind: NishFileKind;
  readonly ext?: string;
  readonly className?: string;
}) {
  const cls = cn("size-4.5 shrink-0", className);
  if (kind === "html") return <Globe2Icon className={cn(cls, "text-emerald-400")} aria-hidden />;
  if (kind === "doc") {
    if (ext === "pdf") return <FileTextIcon className={cn(cls, "text-rose-400")} aria-hidden />;
    return <FileTextIcon className={cn(cls, "text-sky-400")} aria-hidden />;
  }
  if (kind === "image") return <ImageIcon className={cn(cls, "text-amber-400")} aria-hidden />;
  if (kind === "table")
    return <FileSpreadsheetIcon className={cn(cls, "text-emerald-400")} aria-hidden />;
  if (kind === "code") return <FileCode2Icon className={cn(cls, "text-violet-400")} aria-hidden />;
  return <FileIcon className={cn(cls, "text-muted-foreground")} aria-hidden />;
}

export function NishFilesModeBar({
  mode,
  onModeChange,
  outputsCount,
  recentCount,
}: {
  readonly mode: NishFilesViewMode;
  readonly onModeChange: (next: NishFilesViewMode) => void;
  readonly outputsCount?: number;
  readonly recentCount?: number;
}) {
  const tabs: ReadonlyArray<{
    readonly id: NishFilesViewMode;
    readonly label: string;
    readonly icon: typeof SparklesIcon;
    readonly count?: number;
  }> = [
    {
      id: "outputs",
      label: isArabic ? "المخرجات" : "Outputs",
      icon: SparklesIcon,
      ...(outputsCount !== undefined && outputsCount > 0 ? { count: outputsCount } : {}),
    },
    {
      id: "recent",
      label: isArabic ? "الأخيرة" : "Recent",
      icon: Clock3Icon,
      ...(recentCount !== undefined && recentCount > 0 ? { count: recentCount } : {}),
    },
    {
      id: "tree",
      label: isArabic ? "المشروع" : "Project",
      icon: FolderTreeIcon,
    },
  ];

  return (
    <div
      dir={nishDir}
      data-nish-files-tabs=""
      role="tablist"
      aria-label={isArabic ? "عرض الملفات" : "Files view"}
      className="mx-3 my-2 grid shrink-0 grid-cols-3 gap-1 rounded-2xl bg-[var(--nish-surface)] p-1"
    >
      {tabs.map((tab) => {
        const Icon = tab.icon;
        const active = mode === tab.id;
        return (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={active}
            data-nish-files-tab={tab.id}
            onClick={() => onModeChange(tab.id)}
            className={cn(
              "flex min-h-9 touch-manipulation items-center justify-center gap-1.5 rounded-xl px-2 text-[13px] font-medium transition-colors outline-none",
              active
                ? "bg-foreground text-background shadow-xs"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            <Icon className="size-3.5 shrink-0" aria-hidden />
            <span className="truncate">{tab.label}</span>
            {tab.count !== undefined ? (
              <span
                className={cn(
                  "text-[11px] tabular-nums",
                  active ? "text-background/75" : "text-muted-foreground/75",
                )}
              >
                {tab.count > 99 ? "99+" : tab.count}
              </span>
            ) : null}
          </button>
        );
      })}
    </div>
  );
}

export function NishFileRowCard({
  item,
  pinned,
  selected = false,
  onOpen,
  onTogglePin,
  onDownload,
  onAddToChat,
}: {
  readonly item: NishFileRowData;
  readonly pinned: boolean;
  readonly selected?: boolean;
  readonly onOpen: () => void;
  readonly onTogglePin: () => void;
  readonly onDownload?: () => void;
  readonly onAddToChat?: () => void;
}) {
  const { name, dir, ext } = splitNishFilePath(item.path);
  const kind = classifyNishFileKind(item.path);

  return (
    <div
      dir={nishDir}
      data-nish-file-row={item.path}
      data-nish-file-kind={kind}
      className={cn(
        "group flex min-h-[60px] items-center gap-2.5 rounded-2xl px-3 py-2 transition-colors",
        selected
          ? "bg-[var(--nish-raised)] ring-1 ring-inset ring-foreground/15"
          : "bg-[var(--nish-surface)] hover:bg-[var(--nish-raised)]/80",
      )}
    >
      <button
        type="button"
        onClick={onOpen}
        className="flex min-w-0 flex-1 touch-manipulation items-center gap-3 text-start outline-none"
      >
        <NishFileKindIcon kind={kind} ext={ext} />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <span
              dir="ltr"
              className="min-w-0 truncate text-[14px] font-medium text-foreground"
            >
              {name}
            </span>
            {ext ? (
              <span className="shrink-0 font-mono text-[10.5px] font-semibold uppercase tracking-wide text-muted-foreground">
                {ext}
              </span>
            ) : null}
            {item.badge ? (
              <span className="shrink-0 text-[11px] font-medium text-emerald-400">
                {item.badge}
              </span>
            ) : null}
          </div>
          <div className="mt-0.5 flex items-center gap-2 text-[12px] text-muted-foreground">
            {dir ? (
              <span dir="ltr" className="min-w-0 truncate opacity-80">
                {dir}
              </span>
            ) : (
              <span className="opacity-70">{isArabic ? "المجلد الرئيسي" : "Root"}</span>
            )}
            {item.additions !== undefined || item.deletions !== undefined ? (
              <span dir="ltr" className="inline-flex shrink-0 items-center gap-1 font-mono text-[11px] tabular-nums">
                {(item.additions ?? 0) > 0 ? (
                  <span className="text-emerald-400">+{item.additions}</span>
                ) : null}
                {(item.deletions ?? 0) > 0 ? (
                  <span className="text-rose-400">-{item.deletions}</span>
                ) : null}
              </span>
            ) : null}
            {item.meta ? (
              <span className="shrink-0 text-[11.5px] text-muted-foreground/80">· {item.meta}</span>
            ) : null}
          </div>
        </div>
      </button>

      <div className="flex shrink-0 items-center gap-0.5">
        <button
          type="button"
          onClick={onTogglePin}
          aria-label={
            pinned
              ? isArabic
                ? `إلغاء تثبيت ${name}`
                : `Unpin ${name}`
              : isArabic
                ? `تثبيت ${name}`
                : `Pin ${name}`
          }
          aria-pressed={pinned}
          data-nish-file-pin={item.path}
          className={cn(
            "flex size-9 touch-manipulation items-center justify-center rounded-xl transition-colors outline-none",
            pinned
              ? "text-amber-400 hover:bg-foreground/10"
              : "text-muted-foreground/70 hover:bg-foreground/8 hover:text-foreground",
          )}
        >
          <StarIcon className={cn("size-4", pinned && "fill-current")} />
        </button>
        {onDownload ? (
          <button
            type="button"
            onClick={onDownload}
            aria-label={isArabic ? `تنزيل ${name}` : `Download ${name}`}
            className="flex size-9 touch-manipulation items-center justify-center rounded-xl text-muted-foreground/75 transition-colors hover:bg-foreground/8 hover:text-foreground outline-none"
          >
            <DownloadIcon className="size-4" />
          </button>
        ) : null}
        {onAddToChat ? (
          <button
            type="button"
            onClick={onAddToChat}
            aria-label={isArabic ? `إضافة ${name} للمحادثة` : `Add ${name} to chat`}
            className="flex size-9 touch-manipulation items-center justify-center rounded-xl text-muted-foreground/75 transition-colors hover:bg-foreground/8 hover:text-foreground outline-none"
          >
            <MessageSquarePlusIcon className="size-4" />
          </button>
        ) : null}
      </div>
    </div>
  );
}

export interface NishFilesHubProps {
  readonly environmentId: EnvironmentId;
  readonly cwd: string;
  readonly threadRef?: ScopedThreadRef | null;
  readonly mode: "outputs" | "recent";
  readonly query: string;
  readonly searchEntries: ReadonlyArray<ProjectEntry>;
  readonly searchPending: boolean;
  readonly selectedPath: string | null;
  readonly hostFolder?: boolean;
  readonly onOpenFile: (relativePath: string) => void;
  readonly onOpenFilePreview?: (relativePath: string) => void;
  readonly onDownloadFile?: (relativePath: string) => void;
  readonly onSwitchToTree: () => void;
}

const FILTERS: ReadonlyArray<{ readonly id: NishFileFilter; readonly labelAr: string; readonly labelEn: string }> = [
  { id: "all", labelAr: "الكل", labelEn: "All" },
  { id: "html", labelAr: "HTML", labelEn: "HTML" },
  { id: "doc", labelAr: "مستندات", labelEn: "Docs" },
  { id: "image", labelAr: "صور", labelEn: "Images" },
  { id: "table", labelAr: "جداول", labelEn: "Tables" },
  { id: "pinned", labelAr: "المثبّتة", labelEn: "Pinned" },
];

export function NishFilesHub({
  environmentId,
  cwd,
  threadRef = null,
  mode,
  query,
  searchEntries,
  searchPending,
  selectedPath,
  hostFolder = false,
  onOpenFile,
  onOpenFilePreview,
  onDownloadFile,
  onSwitchToTree,
}: NishFilesHubProps) {
  const composerRef = useComposerHandleContext();
  const [filter, setFilter] = useState<NishFileFilter>("all");
  const pinnedList = useNishPinnedFiles(cwd);
  const recentList = useNishRecentFiles(cwd);
  const pinnedSet = useMemo(() => new Set(pinnedList), [pinnedList]);

  const checkpoints = useThreadCheckpointSummaries(threadRef);
  const threadOutputs = useMemo<ReadonlyArray<NishThreadOutputFile>>(
    () => extractThreadOutputFiles(checkpoints),
    [checkpoints],
  );

  // Project-wide fast discovery for HTML, documents, images & tables so old outputs are never lost.
  const searchCwd = hostFolder || mode !== "outputs" ? null : cwd;
  const htmlSearch = useProjectPathSearch(
    {
      environmentId,
      cwd: filter === "all" || filter === "html" ? searchCwd : null,
      query: ".html",
      kind: "file",
    },
    120,
  );
  const mdSearch = useProjectPathSearch(
    {
      environmentId,
      cwd: filter === "all" || filter === "doc" ? searchCwd : null,
      query: ".md",
      kind: "file",
    },
    80,
  );
  const pdfSearch = useProjectPathSearch(
    {
      environmentId,
      cwd: filter === "all" || filter === "doc" ? searchCwd : null,
      query: ".pdf",
      kind: "file",
    },
    60,
  );
  const imageSearch = useProjectPathSearch(
    {
      environmentId,
      cwd: filter === "image" ? searchCwd : null,
      query: "",
      kind: "file",
      imageOnly: true,
    },
    100,
    { allowEmptyQuery: true },
  );
  const tableSearch = useProjectPathSearch(
    {
      environmentId,
      cwd: filter === "table" ? searchCwd : null,
      query: ".csv",
      kind: "file",
    },
    60,
  );
  const xlsxSearch = useProjectPathSearch(
    {
      environmentId,
      cwd: filter === "table" ? searchCwd : null,
      query: ".xlsx",
      kind: "file",
    },
    60,
  );

  const openPath = (relativePath: string) => {
    recordNishRecentFile(cwd, relativePath);
    if (onOpenFilePreview && isMarkdownPreviewFile(relativePath)) {
      onOpenFilePreview(relativePath);
      return;
    }
    onOpenFile(relativePath);
  };

  const addMention = (relativePath: string) => {
    composerRef?.current?.insertTextAtEnd(serializeComposerFileLink(relativePath), {
      ensureLeadingBoundary: true,
    });
  };

  const trimmedQuery = query.trim();

  // Global search results rendered as NISH file cards
  const searchCardItems = useMemo<ReadonlyArray<NishFileRowData>>(() => {
    if (!trimmedQuery) return [];
    return searchEntries
      .filter((entry) => entry.kind === "file")
      .map((entry) => ({
        path: entry.path,
        ...(entry.ignored ? { ignored: true } : {}),
      }));
  }, [searchEntries, trimmedQuery]);

  // Project-wide discovered outputs (deduplicated, non-ignored first, excluding paths already in pinned/thread)
  const discoveredOutputs = useMemo<ReadonlyArray<NishFileRowData>>(() => {
    const raw: ProjectEntry[] = [];
    if (filter === "all" || filter === "html") raw.push(...htmlSearch.entries);
    if (filter === "all" || filter === "doc") {
      raw.push(...mdSearch.entries, ...pdfSearch.entries);
    }
    if (filter === "image") raw.push(...imageSearch.entries);
    if (filter === "table") raw.push(...tableSearch.entries, ...xlsxSearch.entries);

    const seen = new Set<string>();
    const list: NishFileRowData[] = [];
    for (const entry of raw) {
      if (entry.kind !== "file" || seen.has(entry.path)) continue;
      if (!matchesNishFileFilter(entry.path, filter, pinnedSet)) continue;
      // In "All", prioritize genuine deliverable outputs (HTML/PDF/MD/Images/Tables) and skip noisy README/node_modules
      if (filter === "all") {
        if (entry.ignored) continue;
        if (!isNishOutputFile(entry.path)) continue;
      }
      seen.add(entry.path);
      list.push({ path: entry.path, ...(entry.ignored ? { ignored: true } : {}) });
    }
    list.sort((a, b) => {
      // HTML files first in "All" since users look for interactive HTML outputs most frequently.
      const aHtml = classifyNishFileKind(a.path) === "html" ? 0 : 1;
      const bHtml = classifyNishFileKind(b.path) === "html" ? 0 : 1;
      if (aHtml !== bHtml) return aHtml - bHtml;
      return a.path.localeCompare(b.path);
    });
    return list;
  }, [
    filter,
    htmlSearch.entries,
    imageSearch.entries,
    mdSearch.entries,
    pdfSearch.entries,
    pinnedSet,
    tableSearch.entries,
    xlsxSearch.entries,
  ]);

  const filteredPinned = useMemo(
    () => pinnedList.filter((path) => matchesNishFileFilter(path, filter, pinnedSet)),
    [filter, pinnedList, pinnedSet],
  );

  const filteredThreadOutputs = useMemo(
    () =>
      threadOutputs.filter(
        (item) =>
          !pinnedSet.has(item.path) && matchesNishFileFilter(item.path, filter, pinnedSet),
      ),
    [filter, pinnedSet, threadOutputs],
  );

  const pinnedAndThreadSet = useMemo(() => {
    const s = new Set<string>(filteredPinned);
    for (const item of filteredThreadOutputs) s.add(item.path);
    return s;
  }, [filteredPinned, filteredThreadOutputs]);

  const remainingProjectOutputs = useMemo(
    () => discoveredOutputs.filter((item) => !pinnedAndThreadSet.has(item.path)),
    [discoveredOutputs, pinnedAndThreadSet],
  );

  const isDiscovering =
    htmlSearch.isPending ||
    mdSearch.isPending ||
    pdfSearch.isPending ||
    imageSearch.isPending ||
    tableSearch.isPending ||
    xlsxSearch.isPending;

  // Recent combined list (opened files + thread touched files)
  const combinedRecent = useMemo<ReadonlyArray<NishFileRowData>>(() => {
    const seen = new Set<string>();
    const items: NishFileRowData[] = [];
    for (const entry of recentList) {
      if (seen.has(entry.path)) continue;
      seen.add(entry.path);
      items.push({
        path: entry.path,
        meta: formatNishRelativeTime(entry.openedAt, isArabic),
      });
    }
    for (const item of threadOutputs) {
      if (seen.has(item.path)) continue;
      seen.add(item.path);
      const parsedTime = Date.parse(item.completedAt);
      items.push({
        path: item.path,
        ...(item.kind === "added" ? { badge: isArabic ? "جديد" : "New" } : {}),
        additions: item.additions,
        deletions: item.deletions,
        ...(Number.isFinite(parsedTime)
          ? { meta: formatNishRelativeTime(parsedTime, isArabic) }
          : {}),
      });
    }
    return items;
  }, [recentList, threadOutputs]);

  if (trimmedQuery) {
    return (
      <div
        dir={nishDir}
        data-nish-files-hub="search"
        className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto px-3 pb-6"
      >
        <div className="flex items-center justify-between px-1 pt-1 text-[12px] text-muted-foreground">
          <span>
            {searchPending
              ? isArabic
                ? "جارٍ البحث في المشروع…"
                : "Searching project…"
              : isArabic
                ? `${searchCardItems.length} نتيجة مطابقة`
                : `${searchCardItems.length} matching files`}
          </span>
        </div>
        {searchCardItems.length === 0 && !searchPending ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-2 py-12 text-center text-[13px] text-muted-foreground">
            <FileIcon className="size-6 opacity-40" />
            <p>{isArabic ? "لا توجد ملفات مطابقة لهذا البحث." : "No matching files found."}</p>
          </div>
        ) : (
          <div className="flex flex-col gap-2">
            {searchCardItems.map((item) => (
              <NishFileRowCard
                key={item.path}
                item={item}
                pinned={pinnedSet.has(item.path)}
                selected={selectedPath === item.path}
                onOpen={() => openPath(item.path)}
                onTogglePin={() => toggleNishPinnedFile(cwd, item.path)}
                {...(onDownloadFile ? { onDownload: () => onDownloadFile(item.path) } : {})}
                onAddToChat={() => addMention(item.path)}
              />
            ))}
          </div>
        )}
      </div>
    );
  }

  if (mode === "recent") {
    return (
      <div
        dir={nishDir}
        data-nish-files-hub="recent"
        className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto px-3 pb-6"
      >
        {combinedRecent.length === 0 ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-3 px-6 py-12 text-center">
            <Clock3Icon className="size-7 text-muted-foreground/45" />
            <div className="space-y-1">
              <p className="text-[14px] font-medium text-foreground">
                {isArabic ? "لا توجد ملفات مفتوحة مؤخرًا" : "No recent files yet"}
              </p>
              <p className="text-[12.5px] text-muted-foreground">
                {isArabic
                  ? "كل ملف تفتحه أو ينشئه الوكيل سيظهر هنا فورًا لسهولة الرجوع إليه."
                  : "Files you open or the agent creates will appear here."}
              </p>
            </div>
            <button
              type="button"
              onClick={onSwitchToTree}
              className="mt-1 min-h-10 rounded-xl bg-[var(--nish-surface)] px-4 text-[13px] font-medium text-foreground transition-colors hover:bg-[var(--nish-raised)]"
            >
              {isArabic ? "تصفح ملفات المشروع" : "Browse project tree"}
            </button>
          </div>
        ) : (
          <div className="flex flex-col gap-2 pt-1">
            {combinedRecent.map((item) => (
              <NishFileRowCard
                key={item.path}
                item={item}
                pinned={pinnedSet.has(item.path)}
                selected={selectedPath === item.path}
                onOpen={() => openPath(item.path)}
                onTogglePin={() => toggleNishPinnedFile(cwd, item.path)}
                {...(onDownloadFile ? { onDownload: () => onDownloadFile(item.path) } : {})}
                onAddToChat={() => addMention(item.path)}
              />
            ))}
          </div>
        )}
      </div>
    );
  }

  const totalVisible =
    filteredPinned.length + filteredThreadOutputs.length + remainingProjectOutputs.length;

  return (
    <div
      dir={nishDir}
      data-nish-files-hub="outputs"
      className="flex min-h-0 flex-1 flex-col overflow-hidden"
    >
      {/* Smart file-type filter chips */}
      <div
        data-nish-files-filters=""
        className="flex shrink-0 items-center gap-1.5 overflow-x-auto px-3 pb-2.5 pt-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {FILTERS.map((chip) => {
          const active = filter === chip.id;
          return (
            <button
              key={chip.id}
              type="button"
              data-nish-files-filter={chip.id}
              aria-pressed={active}
              onClick={() => setFilter(chip.id)}
              className={cn(
                "flex min-h-8 shrink-0 touch-manipulation items-center gap-1.5 rounded-full px-3 text-[12.5px] font-medium transition-colors outline-none",
                active
                  ? "bg-foreground text-background"
                  : "bg-[var(--nish-surface)] text-muted-foreground hover:text-foreground",
              )}
            >
              <span>{isArabic ? chip.labelAr : chip.labelEn}</span>
              {chip.id === "pinned" && pinnedList.length > 0 ? (
                <span className="tabular-nums opacity-75">{pinnedList.length}</span>
              ) : null}
            </button>
          );
        })}
      </div>

      {/* Grouped Output Sections */}
      <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-3 pb-6">
        {filteredPinned.length > 0 ? (
          <section className="flex flex-col gap-2">
            <h3 className="px-1 text-[12px] font-medium text-muted-foreground">
              {isArabic ? "المثبّتة" : "Pinned"}
            </h3>
            {filteredPinned.map((path) => (
              <NishFileRowCard
                key={`pin:${path}`}
                item={{ path }}
                pinned
                selected={selectedPath === path}
                onOpen={() => openPath(path)}
                onTogglePin={() => toggleNishPinnedFile(cwd, path)}
                {...(onDownloadFile ? { onDownload: () => onDownloadFile(path) } : {})}
                onAddToChat={() => addMention(path)}
              />
            ))}
          </section>
        ) : null}

        {filteredThreadOutputs.length > 0 ? (
          <section className="flex flex-col gap-2">
            <h3 className="px-1 text-[12px] font-medium text-muted-foreground">
              {isArabic ? "مخرجات هذه المحادثة" : "Created & edited in this chat"}
            </h3>
            {filteredThreadOutputs.map((item) => (
              <NishFileRowCard
                key={`thread:${item.path}`}
                item={{
                  path: item.path,
                  ...(item.kind === "added"
                    ? { badge: isArabic ? "جديد" : "New" }
                    : {}),
                  additions: item.additions,
                  deletions: item.deletions,
                }}
                pinned={pinnedSet.has(item.path)}
                selected={selectedPath === item.path}
                onOpen={() => openPath(item.path)}
                onTogglePin={() => toggleNishPinnedFile(cwd, item.path)}
                {...(onDownloadFile ? { onDownload: () => onDownloadFile(item.path) } : {})}
                onAddToChat={() => addMention(item.path)}
              />
            ))}
          </section>
        ) : null}

        {remainingProjectOutputs.length > 0 ? (
          <section className="flex flex-col gap-2">
            <h3 className="px-1 text-[12px] font-medium text-muted-foreground">
              {filter === "html"
                ? isArabic
                  ? "ملفات HTML في المشروع"
                  : "HTML files in project"
                : filter === "doc"
                  ? isArabic
                    ? "المستندات والتقارير"
                    : "Documents & reports"
                  : filter === "image"
                    ? isArabic
                      ? "الصور والرسوم"
                      : "Images & graphics"
                    : filter === "table"
                      ? isArabic
                        ? "الجداول والبيانات"
                        : "Spreadsheets & CSV"
                      : isArabic
                        ? "ملفات HTML والمستندات في المشروع"
                        : "HTML & documents in project"}
            </h3>
            {remainingProjectOutputs.map((item) => (
              <NishFileRowCard
                key={`proj:${item.path}`}
                item={item}
                pinned={pinnedSet.has(item.path)}
                selected={selectedPath === item.path}
                onOpen={() => openPath(item.path)}
                onTogglePin={() => toggleNishPinnedFile(cwd, item.path)}
                {...(onDownloadFile ? { onDownload: () => onDownloadFile(item.path) } : {})}
                onAddToChat={() => addMention(item.path)}
              />
            ))}
          </section>
        ) : null}

        {totalVisible === 0 && !isDiscovering ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-3 px-6 py-10 text-center">
            <SparklesIcon className="size-7 text-muted-foreground/45" />
            <div className="space-y-1">
              <p className="text-[14px] font-medium text-foreground">
                {filter === "pinned"
                  ? isArabic
                    ? "لا توجد ملفات مثبّتة بعد"
                    : "No pinned files yet"
                  : filter === "html"
                    ? isArabic
                      ? "لا توجد ملفات HTML في هذا المشروع"
                      : "No HTML files in this project"
                    : isArabic
                      ? "لا توجد مخرجات مطابقة لهذا الفلتر"
                      : "No matching outputs"}
              </p>
              <p className="text-[12.5px] text-muted-foreground">
                {filter === "pinned"
                  ? isArabic
                    ? "اضغط على أيقونة النجمة بجانب أي ملف لتثبيته هنا والوصول إليه فورًا."
                    : "Tap the star next to any file to pin it here."
                  : isArabic
                    ? "يمكنك التبديل إلى «المشروع» لتصفح جميع المجلدات والملفات."
                    : "Switch to Project to browse all workspace folders."}
              </p>
            </div>
            <button
              type="button"
              onClick={onSwitchToTree}
              className="mt-1 min-h-10 rounded-xl bg-[var(--nish-surface)] px-4 text-[13px] font-medium text-foreground transition-colors hover:bg-[var(--nish-raised)]"
            >
              {isArabic ? "فتح شجرة المشروع" : "Open project tree"}
            </button>
          </div>
        ) : null}

        {isDiscovering && totalVisible === 0 ? (
          <div className="flex flex-col gap-2 pt-1">
            {[0, 1, 2].map((i) => (
              <div
                key={i}
                className="h-[60px] animate-pulse rounded-2xl bg-[var(--nish-surface)]/70"
              />
            ))}
          </div>
        ) : null}
      </div>
    </div>
  );
}
