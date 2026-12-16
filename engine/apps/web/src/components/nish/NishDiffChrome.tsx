import {
  ChevronsDownUpIcon,
  ChevronsUpDownIcon,
  EyeIcon,
  FolderTreeIcon,
  SlidersHorizontalIcon,
  XIcon,
} from "lucide-react";
import { useState } from "react";

import { Sheet, SheetHeader, SheetPopup, SheetTitle } from "~/components/ui/sheet";
import { Switch } from "~/components/ui/switch";
import { cn } from "~/lib/utils";
import {
  classifyNishFileKind,
  isNishPreviewableFile,
  splitNishFilePath,
} from "./fileLibraryStore";
import { NishFileKindIcon } from "./NishFilesHub";
import { isArabic, nishDir } from "./text";

export interface NishDiffJumpFileItem {
  readonly path: string;
  readonly additions?: number;
  readonly deletions?: number;
}

export function NishDiffOptionsButton({
  fileCount,
  additions,
  deletions,
  allCollapsed,
  onToggleCollapseAll,
  wordWrap,
  onWordWrapChange,
  ignoreWhitespace,
  onIgnoreWhitespaceChange,
  testFileCount,
  hideTestFiles,
  onHideTestFilesChange,
  fileTreeOpen,
  onFileTreeOpenChange,
}: {
  readonly fileCount: number;
  readonly additions: number;
  readonly deletions: number;
  readonly allCollapsed: boolean;
  readonly onToggleCollapseAll: () => void;
  readonly wordWrap: boolean;
  readonly onWordWrapChange: (next: boolean) => void;
  readonly ignoreWhitespace: boolean;
  readonly onIgnoreWhitespaceChange: (next: boolean) => void;
  readonly testFileCount: number;
  readonly hideTestFiles: boolean;
  readonly onHideTestFilesChange: (next: boolean) => void;
  readonly fileTreeOpen: boolean;
  readonly onFileTreeOpenChange: (next: boolean) => void;
}) {
  const [open, setOpen] = useState(false);
  const hasActiveFilter = ignoreWhitespace || (testFileCount > 0 && hideTestFiles) || fileTreeOpen;

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label={isArabic ? "خيارات عرض التغييرات" : "Diff view options"}
        data-nish-diff-options-trigger=""
        className="relative flex size-9 shrink-0 touch-manipulation items-center justify-center rounded-xl bg-[var(--nish-surface)] text-foreground transition-colors hover:bg-[var(--nish-raised)] outline-none"
      >
        <SlidersHorizontalIcon className="size-4" />
        {hasActiveFilter ? (
          <span
            aria-hidden
            className="absolute top-1.5 end-1.5 size-1.5 rounded-full bg-emerald-400"
          />
        ) : null}
      </button>

      <Sheet open={open} onOpenChange={setOpen}>
        <SheetPopup
          side="bottom"
          showCloseButton={false}
          className="rounded-t-[26px] border-t border-foreground/8 bg-background pb-[max(1rem,env(safe-area-inset-bottom))]"
        >
          <SheetHeader className="sr-only">
            <SheetTitle>{isArabic ? "خيارات عرض التغييرات" : "Diff display options"}</SheetTitle>
          </SheetHeader>
          <div dir={nishDir} data-nish-diff-options-sheet="" className="flex flex-col gap-3 px-4 pt-3">
            <div className="mx-auto h-1 w-9 rounded-full bg-foreground/15" aria-hidden />
            <div className="flex items-start justify-between gap-3 pt-1">
              <div className="min-w-0">
                <h2 className="text-[17px] font-semibold text-foreground">
                  {isArabic ? "خيارات التغييرات" : "Diff options"}
                </h2>
                <div className="mt-0.5 flex items-center gap-2 text-[12.5px] text-muted-foreground">
                  <span>
                    {isArabic ? `${fileCount} ملفات متغيرة` : `${fileCount} changed files`}
                  </span>
                  {additions > 0 || deletions > 0 ? (
                    <span dir="ltr" className="inline-flex items-center gap-1.5 font-mono text-[12px] tabular-nums">
                      <span className="text-emerald-400">+{additions.toLocaleString("en-US")}</span>
                      <span className="text-rose-400">-{deletions.toLocaleString("en-US")}</span>
                    </span>
                  ) : null}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label={isArabic ? "إغلاق" : "Close"}
                className="flex size-9 shrink-0 items-center justify-center rounded-full text-muted-foreground hover:bg-[var(--nish-surface)] hover:text-foreground"
              >
                <XIcon className="size-4.5" />
              </button>
            </div>

            {fileCount > 0 ? (
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    onToggleCollapseAll();
                    setOpen(false);
                  }}
                  className="flex min-h-11 items-center justify-center gap-2 rounded-2xl bg-[var(--nish-surface)] px-3 text-[13.5px] font-medium text-foreground transition-colors hover:bg-[var(--nish-raised)]"
                >
                  {allCollapsed ? (
                    <ChevronsUpDownIcon className="size-4 text-muted-foreground" />
                  ) : (
                    <ChevronsDownUpIcon className="size-4 text-muted-foreground" />
                  )}
                  <span>
                    {allCollapsed
                      ? isArabic
                        ? "توسيع الكل"
                        : "Expand all"
                      : isArabic
                        ? "طيّ الكل"
                        : "Collapse all"}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onFileTreeOpenChange(!fileTreeOpen);
                    setOpen(false);
                  }}
                  className={cn(
                    "flex min-h-11 items-center justify-center gap-2 rounded-2xl px-3 text-[13.5px] font-medium transition-colors",
                    fileTreeOpen
                      ? "bg-foreground text-background"
                      : "bg-[var(--nish-surface)] text-foreground hover:bg-[var(--nish-raised)]",
                  )}
                >
                  <FolderTreeIcon className="size-4" />
                  <span>{isArabic ? "شجرة الملفات" : "File tree"}</span>
                </button>
              </div>
            ) : null}

            <div className="overflow-hidden rounded-[20px] bg-[var(--nish-surface)] divide-y divide-foreground/[0.06]">
              <label className="flex min-h-[54px] cursor-pointer items-center justify-between gap-3 px-4 py-2.5">
                <div className="min-w-0">
                  <div className="text-[14px] font-medium text-foreground">
                    {isArabic ? "التفاف السطور الطويلة" : "Wrap long lines"}
                  </div>
                  <div className="text-[12px] text-muted-foreground">
                    {isArabic
                      ? "قراءة الكود بدون تمرير أفقي على شاشة الجوال"
                      : "Read code without horizontal scrolling"}
                  </div>
                </div>
                <Switch checked={wordWrap} onCheckedChange={(v) => onWordWrapChange(Boolean(v))} />
              </label>

              <label className="flex min-h-[54px] cursor-pointer items-center justify-between gap-3 px-4 py-2.5">
                <div className="min-w-0">
                  <div className="text-[14px] font-medium text-foreground">
                    {isArabic ? "تجاهل المسافات الفارغة" : "Ignore whitespace"}
                  </div>
                  <div className="text-[12px] text-muted-foreground">
                    {isArabic
                      ? "التركيز على تغييرات الكود الفعلية فقط"
                      : "Focus on real code edits only"}
                  </div>
                </div>
                <Switch
                  checked={ignoreWhitespace}
                  onCheckedChange={(v) => onIgnoreWhitespaceChange(Boolean(v))}
                />
              </label>

              {testFileCount > 0 ? (
                <label className="flex min-h-[54px] cursor-pointer items-center justify-between gap-3 px-4 py-2.5">
                  <div className="min-w-0">
                    <div className="text-[14px] font-medium text-foreground">
                      {isArabic ? "إخفاء ملفات الاختبار" : "Hide test files"}
                    </div>
                    <div className="text-[12px] text-muted-foreground">
                      {isArabic
                        ? `${testFileCount} ملف اختبار ضمن هذه التغييرات`
                        : `${testFileCount} test files in this diff`}
                    </div>
                  </div>
                  <Switch
                    checked={hideTestFiles}
                    onCheckedChange={(v) => onHideTestFilesChange(Boolean(v))}
                  />
                </label>
              ) : null}
            </div>
          </div>
        </SheetPopup>
      </Sheet>
    </>
  );
}

export function NishDiffJumpStrip({
  files,
  selectedPath,
  totalAdditions,
  totalDeletions,
  onRevealFile,
  onOpenFile,
}: {
  readonly files: ReadonlyArray<NishDiffJumpFileItem>;
  readonly selectedPath: string | null;
  readonly totalAdditions: number;
  readonly totalDeletions: number;
  readonly onRevealFile: (path: string) => void;
  readonly onOpenFile: (path: string) => void;
}) {
  if (files.length === 0) return null;

  return (
    <div
      dir={nishDir}
      data-nish-diff-jump-strip=""
      className="flex shrink-0 flex-col gap-2 border-b border-foreground/[0.06] bg-background px-3 py-2.5"
    >
      <div className="flex items-center justify-between gap-2 text-[12px]">
        <span className="font-medium text-muted-foreground">
          {isArabic
            ? `${files.length} ${files.length === 1 ? "ملف متغيّر" : "ملفات متغيّرة"}`
            : `${files.length} changed ${files.length === 1 ? "file" : "files"}`}
        </span>
        {totalAdditions > 0 || totalDeletions > 0 ? (
          <span dir="ltr" className="inline-flex items-center gap-1.5 font-mono text-[12px] font-medium tabular-nums">
            <span className="text-emerald-400">+{totalAdditions.toLocaleString("en-US")}</span>
            <span className="text-rose-400">-{totalDeletions.toLocaleString("en-US")}</span>
          </span>
        ) : null}
      </div>

      <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {files.map((file) => {
          const { name, ext } = splitNishFilePath(file.path);
          const kind = classifyNishFileKind(file.path);
          const active = selectedPath === file.path;
          const previewable = isNishPreviewableFile(file.path);
          return (
            <div
              key={file.path}
              data-nish-diff-pill={file.path}
              className={cn(
                "flex min-h-9 shrink-0 items-center gap-1 rounded-xl px-2.5 transition-colors",
                active
                  ? "bg-foreground text-background"
                  : "bg-[var(--nish-surface)] text-foreground hover:bg-[var(--nish-raised)]",
              )}
            >
              <button
                type="button"
                onClick={() => onRevealFile(file.path)}
                className="flex min-h-9 touch-manipulation items-center gap-1.5 outline-none"
              >
                <NishFileKindIcon
                  kind={kind}
                  ext={ext}
                  className={cn("size-3.5", active && "opacity-90")}
                />
                <span dir="ltr" className="max-w-36 truncate text-[12.5px] font-medium">
                  {name}
                </span>
                {(file.additions ?? 0) > 0 || (file.deletions ?? 0) > 0 ? (
                  <span dir="ltr" className="inline-flex items-center gap-1 font-mono text-[11px] tabular-nums opacity-85">
                    {(file.additions ?? 0) > 0 ? (
                      <span className={active ? "text-emerald-600 dark:text-emerald-700" : "text-emerald-400"}>
                        +{file.additions}
                      </span>
                    ) : null}
                    {(file.deletions ?? 0) > 0 ? (
                      <span className={active ? "text-rose-600 dark:text-rose-700" : "text-rose-400"}>
                        -{file.deletions}
                      </span>
                    ) : null}
                  </span>
                ) : null}
              </button>
              {previewable ? (
                <button
                  type="button"
                  onClick={() => onOpenFile(file.path)}
                  aria-label={isArabic ? `معاينة ${name}` : `Preview ${name}`}
                  className={cn(
                    "ms-0.5 flex size-7 items-center justify-center rounded-lg transition-colors",
                    active
                      ? "text-background/80 hover:bg-background/15"
                      : "text-muted-foreground hover:bg-foreground/10 hover:text-foreground",
                  )}
                >
                  <EyeIcon className="size-3.5" />
                </button>
              ) : null}
            </div>
          );
        })}
      </div>
    </div>
  );
}
