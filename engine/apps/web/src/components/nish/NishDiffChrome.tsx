import {
  ChevronsDownUpIcon,
  ChevronsUpDownIcon,
  SlidersHorizontalIcon,
} from "lucide-react";

import {
  Menu,
  MenuCheckboxItem,
  MenuItem,
  MenuPopup,
  MenuSeparator,
  MenuTrigger,
} from "~/components/ui/menu";
import { isArabic, nishDir } from "./text";

export function NishDiffOptionsButton({
  fileCount,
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
  const hasActiveFilter = ignoreWhitespace || (testFileCount > 0 && hideTestFiles) || fileTreeOpen;

  return (
    <Menu>
      <MenuTrigger
        aria-label={isArabic ? "خيارات عرض التغييرات" : "Diff view options"}
        data-nish-diff-options-trigger=""
        className="relative grid size-11 shrink-0 touch-manipulation place-items-center rounded-full text-foreground outline-none transition-colors active:bg-[var(--nish-surface)] focus-visible:ring-2 focus-visible:ring-foreground/30"
      >
        <SlidersHorizontalIcon className="size-[19px]" />
        {hasActiveFilter ? (
          <span
            aria-hidden
            className="absolute top-2.5 end-2.5 size-2 rounded-full bg-[var(--nish-account,var(--foreground))]"
          />
        ) : null}
      </MenuTrigger>
      <MenuPopup align="end" side="bottom" dir={nishDir} data-nish-diff-options="" className="min-w-60">
        {fileCount > 0 ? (
          <>
            <MenuItem onClick={onToggleCollapseAll}>
              {allCollapsed ? <ChevronsUpDownIcon /> : <ChevronsDownUpIcon />}
              {allCollapsed
                ? isArabic ? "توسيع الكل" : "Expand all"
                : isArabic ? "طيّ الكل" : "Collapse all"}
            </MenuItem>
            <MenuSeparator />
          </>
        ) : null}
        <MenuCheckboxItem variant="switch" checked={fileTreeOpen} onCheckedChange={onFileTreeOpenChange}>
          {isArabic ? "شجرة الملفات" : "File tree"}
        </MenuCheckboxItem>
        <MenuCheckboxItem variant="switch" checked={wordWrap} onCheckedChange={onWordWrapChange}>
          {isArabic ? "لفّ السطور الطويلة" : "Wrap long lines"}
        </MenuCheckboxItem>
        <MenuCheckboxItem variant="switch" checked={ignoreWhitespace} onCheckedChange={onIgnoreWhitespaceChange}>
          {isArabic ? "تجاهل المسافات" : "Ignore whitespace"}
        </MenuCheckboxItem>
        {testFileCount > 0 ? (
          <MenuCheckboxItem variant="switch" checked={hideTestFiles} onCheckedChange={onHideTestFilesChange}>
            {isArabic ? `إخفاء ملفات الاختبار (${testFileCount})` : `Hide test files (${testFileCount})`}
          </MenuCheckboxItem>
        ) : null}
      </MenuPopup>
    </Menu>
  );
}
