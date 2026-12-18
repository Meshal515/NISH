/**
 * NISH's glyphs under lucide-react's names: 24px grid, 1.8 stroke, cut corners where lucide rounds them.
 * `vite/nishIcons.ts` sends every app import of "lucide-react" here; names not drawn below fall through to
 * lucide. Generated from the sheet in the nish-design skill; keep one path per glyph.
 */
import { createElement, forwardRef } from "react";
import { createLucideIcon, type LucideIcon, type LucideProps } from "lucide-react";

// oxlint-disable-next-line no-restricted-imports -- every lucide name must keep resolving; the restriction is for app code.
export * from "lucide-react";

const glyph = (name: string, d: string): LucideIcon => {
  const Base = createLucideIcon(name, [["path", { d, key: "d" }]]);
  const Glyph = forwardRef<SVGSVGElement, LucideProps>((props, ref) =>
    createElement(Base, { strokeWidth: 1.8, ...props, ref }),
  );
  Glyph.displayName = Base.displayName;
  return Glyph;
};

const ActivityIcon = glyph("activity", "M3 12h4l2-5 4 10 2-5h6");
const AlarmClockIcon = glyph(
  "alarm-clock",
  "M4.5 13a7.5 7.5 0 1 0 15 0a7.5 7.5 0 1 0 -15 0M12 9.5V13l2.5 1.5M3 5l3-2.5M21 5l-3-2.5",
);
const AlertTriangleIcon = glyph("alert-triangle", "M12 3.5L2.5 20h19zM12 10v4.5M12 17.5h.01");
const ArchiveIcon = glyph("archive", "M3 4h18v5H3zM5 9v11h14V9M10 13h4");
const ArrowDownIcon = glyph("arrow-down", "M12 5v14M6 13l6 6 6-6");
const ArrowDownUpIcon = glyph("arrow-down-up", "M7 4v16M3 16l4 4 4-4M17 20V4M13 8l4-4 4 4");
const ArrowLeftIcon = glyph("arrow-left", "M19 12H5M11 6l-6 6 6 6");
const ArrowLeftRightIcon = glyph("arrow-left-right", "M4 8h16M16 4l4 4-4 4M20 16H4M8 12l-4 4 4 4");
const ArrowRightIcon = glyph("arrow-right", "M5 12h14M13 6l6 6-6 6");
const ArrowRightLeftIcon = glyph("arrow-right-left", "M4 8h16M16 4l4 4-4 4M20 16H4M8 12l-4 4 4 4");
const ArrowUpIcon = glyph("arrow-up", "M12 19V5M6 11l6-6 6 6");
const ArrowUpCircleIcon = glyph(
  "arrow-up-circle",
  "M3 12a9 9 0 1 0 18 0a9 9 0 1 0 -18 0M12 16.5v-9M8.5 11L12 7.5l3.5 3.5",
);
const ArrowUpDownIcon = glyph("arrow-up-down", "M7 20V4M3 8l4-4 4 4M17 4v16M13 16l4 4 4-4");
const ArrowUpLeftIcon = glyph("arrow-up-left", "M17 17L7 7M16 7H7v9");
const ArrowUpRightIcon = glyph("arrow-up-right", "M7 17L17 7M8 7h9v9");
const BookmarkIcon = glyph("bookmark", "M6 3h12v18l-6-4.5L6 21z");
const BotIcon = glyph("bot", "M7 8h10l3 3v6l-3 3H7l-3-3v-6zM12 8V4.5M9.5 13.5v1.5M14.5 13.5v1.5");
const BoxIcon = glyph("box", "M12 3l8 4.5v9L12 21l-8-4.5v-9zM4 7.5l8 4.5 8-4.5M12 12v9");
const BugIcon = glyph(
  "bug",
  "M9 7h6l2 2v7l-2.5 3.5h-5L7 16V9zM12 7V4M7 12.5H3M21 12.5h-4M7 17l-3 2M17 17l3 2M7 9L4 7M17 9l3-2",
);
const CalendarIcon = glyph(
  "calendar",
  "M6.5 5h11l2.5 2.5v10l-2.5 2.5h-11l-2.5 -2.5v-10zM4 10h16M8 3v4M16 3v4",
);
const CalendarClockIcon = glyph(
  "calendar-clock",
  "M20 11V7.5L17.5 5h-11L4 7.5v10L6.5 20H11M4 10h16M8 3v4M16 3v4M13.5 17a3.5 3.5 0 1 0 7 0a3.5 3.5 0 1 0 -7 0M17 15.5V17l1 .8",
);
const CameraIcon = glyph(
  "camera",
  "M4 8h3l2-3h6l2 3h3v11H4zM12 10a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7z",
);
const ChartNoAxesColumnIcon = glyph("chart-no-axes-column", "M5 19v-6M12 19V5M19 19v-9");
const CheckIcon = glyph("check", "M5 12l5 5 9-10");
const CheckCheckIcon = glyph("check-check", "M2 12l5 5 9-10M12 16l1 1 9-10");
const CheckCircle2Icon = glyph(
  "check-circle-2",
  "M3 12a9 9 0 1 0 18 0a9 9 0 1 0 -18 0M8 12.5l3 3 5-6",
);
const ChevronDownIcon = glyph("chevron-down", "M7 10l5 5 5-5");
const ChevronLeftIcon = glyph("chevron-left", "M14 7l-5 5 5 5");
const ChevronRightIcon = glyph("chevron-right", "M10 7l5 5-5 5");
const ChevronUpIcon = glyph("chevron-up", "M7 14l5-5 5 5");
const ChevronsDownUpIcon = glyph("chevrons-down-up", "M8 4l4 4 4-4M8 20l4-4 4 4");
const ChevronsLeftRightEllipsisIcon = glyph(
  "chevrons-left-right-ellipsis",
  "M7 8l-4 4 4 4M17 8l4 4-4 4M8.45 12a0.55 0.55 0 1 0 1.1 0a0.55 0.55 0 1 0 -1.1 0M11.45 12a0.55 0.55 0 1 0 1.1 0a0.55 0.55 0 1 0 -1.1 0M14.45 12a0.55 0.55 0 1 0 1.1 0a0.55 0.55 0 1 0 -1.1 0",
);
const ChevronsUpDownIcon = glyph("chevrons-up-down", "M8 9l4-4 4 4M8 15l4 4 4-4");
const CircleIcon = glyph("circle", "M3 12a9 9 0 1 0 18 0a9 9 0 1 0 -18 0");
const CircleAlertIcon = glyph(
  "circle-alert",
  "M3 12a9 9 0 1 0 18 0a9 9 0 1 0 -18 0M12 7.5v5.5M12 16.5h.01",
);
const CircleArrowUpIcon = glyph(
  "circle-arrow-up",
  "M3 12a9 9 0 1 0 18 0a9 9 0 1 0 -18 0M12 16.5v-9M8.5 11L12 7.5l3.5 3.5",
);
const CircleCheckIcon = glyph(
  "circle-check",
  "M3 12a9 9 0 1 0 18 0a9 9 0 1 0 -18 0M8 12.5l3 3 5-6",
);
const CircleDotIcon = glyph(
  "circle-dot",
  "M3 12a9 9 0 1 0 18 0a9 9 0 1 0 -18 0M9.8 12a2.2 2.2 0 1 0 4.4 0a2.2 2.2 0 1 0 -4.4 0",
);
const CircleHelpIcon = glyph(
  "circle-help",
  "M3 12a9 9 0 1 0 18 0a9 9 0 1 0 -18 0M9.8 9.3a2.3 2.3 0 1 1 2.9 2.3c-.5.2-.7.6-.7 1.2M12 16.5h.01",
);
const CircleSlashIcon = glyph("circle-slash", "M3 12a9 9 0 1 0 18 0a9 9 0 1 0 -18 0M9 15l6-6");
const CircleStopIcon = glyph(
  "circle-stop",
  "M3 12a9 9 0 1 0 18 0a9 9 0 1 0 -18 0M10 9h4l1 1v4l-1 1h-4l-1 -1v-4z",
);
const CircleXIcon = glyph("circle-x", "M3 12a9 9 0 1 0 18 0a9 9 0 1 0 -18 0M9 9l6 6M15 9l-6 6");
const ClipboardCopyIcon = glyph(
  "clipboard-copy",
  "M11 9h8l2 2v8l-2 2h-8l-2 -2v-8zM5 15l-1-1V5l1-1h9l1 1v1",
);
const ClockIcon = glyph("clock", "M12 3a9 9 0 1 0 0 18a9 9 0 0 0 0-18M12 7v5l4 2");
const Clock3Icon = glyph("clock-3", "M12 3a9 9 0 1 0 0 18a9 9 0 0 0 0-18M12 7v5h4");
const CodeIcon = glyph("code", "M8 7l-5 5 5 5M16 7l5 5-5 5");
const Code2Icon = glyph("code-2", "M8 7l-5 5 5 5M16 7l5 5-5 5M14 4l-4 16");
const Columns2Icon = glyph("columns-2", "M6 4h12l3 3v10l-3 3h-12l-3 -3v-10zM12 4v16");
const CommandIcon = glyph(
  "command",
  "M8 8h8l0 0v8l0 0h-8l0 0v-8zM8 8H6a2 2 0 1 1 2-2zM16 8V6a2 2 0 1 1 2 2zM16 16h2a2 2 0 1 1-2 2zM8 16v2a2 2 0 1 1-2-2z",
);
const CopyIcon = glyph("copy", "M11 9h8l2 2v8l-2 2h-8l-2 -2v-8zM5 15l-1-1V5l1-1h9l1 1v1");
const CornerUpRightIcon = glyph("corner-up-right", "M4 20v-7l3-3h13M15 5l5 5-5 5");
const DownloadIcon = glyph("download", "M12 4v11M7 10l5 5 5-5M4 16v2l2 2h12l2-2v-2");
const EllipsisIcon = glyph(
  "ellipsis",
  "M4.45 12a0.55 0.55 0 1 0 1.1 0a0.55 0.55 0 1 0 -1.1 0M11.45 12a0.55 0.55 0 1 0 1.1 0a0.55 0.55 0 1 0 -1.1 0M18.45 12a0.55 0.55 0 1 0 1.1 0a0.55 0.55 0 1 0 -1.1 0",
);
const EllipsisVerticalIcon = glyph(
  "ellipsis-vertical",
  "M11.45 5a0.55 0.55 0 1 0 1.1 0a0.55 0.55 0 1 0 -1.1 0M11.45 12a0.55 0.55 0 1 0 1.1 0a0.55 0.55 0 1 0 -1.1 0M11.45 19a0.55 0.55 0 1 0 1.1 0a0.55 0.55 0 1 0 -1.1 0",
);
const ExternalLinkIcon = glyph("external-link", "M11 5H7L4 8v9l3 3h9l3-3v-4M14 4h6v6M20 4l-9 9");
const EyeIcon = glyph(
  "eye",
  "M3 12c2.5-4 5.5-6 9-6s6.5 2 9 6c-2.5 4-5.5 6-9 6s-6.5-2-9-6zM12 9.5a2.5 2.5 0 1 0 0 5a2.5 2.5 0 0 0 0-5",
);
const EyeOffIcon = glyph(
  "eye-off",
  "M3 12c2.5-4 5.5-6 9-6s6.5 2 9 6c-2.5 4-5.5 6-9 6s-6.5-2-9-6zM12 9.5a2.5 2.5 0 1 0 0 5a2.5 2.5 0 0 0 0-5M4 4l16 16",
);
const FileIcon = glyph("file", "M6 3h8l4 4v14H6zM14 3v5h4");
const FileCodeIcon = glyph(
  "file-code",
  "M6 3h8l4 4v14H6zM14 3v5h4M10 12l-2 2.5 2 2.5M14 12l2 2.5-2 2.5",
);
const FileCode2Icon = glyph(
  "file-code-2",
  "M6 3h8l4 4v14H6zM14 3v5h4M10 12l-2 2.5 2 2.5M14 12l2 2.5-2 2.5",
);
const FileDiffIcon = glyph("file-diff", "M6 3h8l4 4v14H6zM14 3v5h4M12 10v5M9.5 12.5h5M9.5 17.5h5");
const FileJsonIcon = glyph(
  "file-json",
  "M6 3h8l4 4v14H6zM14 3v5h4M10 11l-1 1v1.5l-1 1 1 1V17l1 1M14 11l1 1v1.5l1 1-1 1V17l-1 1",
);
const FilePenLineIcon = glyph(
  "file-pen-line",
  "M18 11V7l-4-4H6v18h4M14 3v5h4M13 21l1-3 5-5 2 2-5 5z",
);
const FilePlus2Icon = glyph("file-plus-2", "M6 3h8l4 4v14H6zM14 3v5h4M12 11v6M9 14h6");
const FileSearchIcon = glyph(
  "file-search",
  "M6 3h8l4 4v14H6zM14 3v5h4M9 14a2.5 2.5 0 1 0 5 0a2.5 2.5 0 1 0 -5 0M13.3 15.8L15 17.5",
);
const FileSpreadsheetIcon = glyph(
  "file-spreadsheet",
  "M6 3h8l4 4v14H6zM14 3v5h4M8.5 12h7v6h-7zM8.5 15h7M12 12v6",
);
const FileTextIcon = glyph("file-text", "M6 3h8l4 4v14H6zM14 3v5h4M9 13h6M9 17h6");
const FolderIcon = glyph("folder", "M3 7l2-2h4l2 2h8l2 2v8l-2 2H5l-2-2z");
const FolderClosedIcon = glyph("folder-closed", "M3 7l2-2h4l2 2h8l2 2v8l-2 2H5l-2-2z");
const FolderCodeIcon = glyph(
  "folder-code",
  "M3 7l2-2h4l2 2h8l2 2v8l-2 2H5l-2-2zM10 11l-2 2 2 2M14 11l2 2-2 2",
);
const FolderGitIcon = glyph(
  "folder-git",
  "M3 7l2-2h4l2 2h8l2 2v8l-2 2H5l-2-2zM12 10v6M12 13h3l2-2",
);
const FolderGit2Icon = glyph(
  "folder-git-2",
  "M3 7l2-2h4l2 2h8l2 2v8l-2 2H5l-2-2zM12 10v6M12 13h3l2-2",
);
const FolderOpenIcon = glyph("folder-open", "M3 17V7l2-2h4l2 2h7l2 2v1M3 17l3-7h15l-3 9H5z");
const FolderPlusIcon = glyph("folder-plus", "M3 7l2-2h4l2 2h8l2 2v8l-2 2H5l-2-2zM12 10v6M9 13h6");
const FolderSearchIcon = glyph(
  "folder-search",
  "M3 7l2-2h4l2 2h8l2 2v8l-2 2H5l-2-2zM9.2 12.5a2.3 2.3 0 1 0 4.6 0a2.3 2.3 0 1 0 -4.6 0M13.2 14.2L15 16",
);
const FolderTreeIcon = glyph(
  "folder-tree",
  "M4 3h6v5H4zM14 10h6v5h-6zM14 17h6v4h-6zM7 8v11h7M7 12.5h7",
);
const FolderXIcon = glyph("folder-x", "M3 7l2-2h4l2 2h8l2 2v8l-2 2H5l-2-2zM10 11l4 4M14 11l-4 4");
const GitBranchIcon = glyph("git-branch", "M7 4v16M17 4v3l-4 5H7");
const GitBranchPlusIcon = glyph("git-branch-plus", "M7 4v16M17 4v3l-4 5H7M18 15v6M15 18h6");
const GitCommitIcon = glyph(
  "git-commit",
  "M8.5 12a3.5 3.5 0 1 0 7 0a3.5 3.5 0 1 0 -7 0M3 12h5.5M15.5 12H21",
);
const GitCommitHorizontalIcon = glyph(
  "git-commit-horizontal",
  "M8.5 12a3.5 3.5 0 1 0 7 0a3.5 3.5 0 1 0 -7 0M3 12h5.5M15.5 12H21",
);
const GitForkIcon = glyph("git-fork", "M7 4v4l5 5 5-5V4M12 13v7");
const GitMergeIcon = glyph("git-merge", "M7 4v16M7 8l5 5h5");
const GitPullRequestArrowIcon = glyph(
  "git-pull-request-arrow",
  "M7 6v12M17 18V9l-3-3h-2M14 3l-3 3 3 3",
);
const GlobeIcon = glyph(
  "globe",
  "M12 3a9 9 0 1 0 0 18a9 9 0 0 0 0-18M3 12h18M12 3c3 3 3 15 0 18c-3-3-3-15 0-18",
);
const Globe2Icon = glyph(
  "globe-2",
  "M12 3a9 9 0 1 0 0 18a9 9 0 0 0 0-18M3 12h18M12 3c3 3 3 15 0 18c-3-3-3-15 0-18",
);
const GripHorizontalIcon = glyph(
  "grip-horizontal",
  "M5.45 9a0.55 0.55 0 1 0 1.1 0a0.55 0.55 0 1 0 -1.1 0M11.45 9a0.55 0.55 0 1 0 1.1 0a0.55 0.55 0 1 0 -1.1 0M17.45 9a0.55 0.55 0 1 0 1.1 0a0.55 0.55 0 1 0 -1.1 0M5.45 15a0.55 0.55 0 1 0 1.1 0a0.55 0.55 0 1 0 -1.1 0M11.45 15a0.55 0.55 0 1 0 1.1 0a0.55 0.55 0 1 0 -1.1 0M17.45 15a0.55 0.55 0 1 0 1.1 0a0.55 0.55 0 1 0 -1.1 0",
);
const GripVerticalIcon = glyph(
  "grip-vertical",
  "M8.45 6a0.55 0.55 0 1 0 1.1 0a0.55 0.55 0 1 0 -1.1 0M14.45 6a0.55 0.55 0 1 0 1.1 0a0.55 0.55 0 1 0 -1.1 0M8.45 12a0.55 0.55 0 1 0 1.1 0a0.55 0.55 0 1 0 -1.1 0M14.45 12a0.55 0.55 0 1 0 1.1 0a0.55 0.55 0 1 0 -1.1 0M8.45 18a0.55 0.55 0 1 0 1.1 0a0.55 0.55 0 1 0 -1.1 0M14.45 18a0.55 0.55 0 1 0 1.1 0a0.55 0.55 0 1 0 -1.1 0",
);
const HashIcon = glyph("hash", "M4 9h16M4 15h16M10 3L8 21M16 3l-2 18");
const HistoryIcon = glyph("history", "M4 12a8 8 0 1 0 2.3-5.7M4 4v5h5M12 8v4l3 2");
const HomeIcon = glyph("home", "M4 10l8-7 8 7v8l-2 2h-3v-6H9v6H6l-2-2z");
const HourglassIcon = glyph("hourglass", "M6 3h12M6 21h12M7 3v3l5 6 5-6V3M7 21v-3l5-6 5 6v3");
const ImageIcon = glyph("image", "M7 4h10l3 3v10l-3 3H7l-3-3V7zM4 16l5-5 4 4 3-3 4 4M15.5 8.5h.01");
const ImagePlusIcon = glyph(
  "image-plus",
  "M12 4H7L4 7v10l3 3h10l3-3v-5M4 16l5-5 4 4 2-2M18 3v6M15 6h6",
);
const InboxIcon = glyph("inbox", "M7 4h10l3 3v10l-3 3H7l-3-3V7zM4 13h4l1.5 2.5h5L16 13h4");
const InfoIcon = glyph("info", "M3 12a9 9 0 1 0 18 0a9 9 0 1 0 -18 0M12 11v6M12 7.5h.01");
const KeyboardIcon = glyph(
  "keyboard",
  "M4 6h16l2 2v8l-2 2h-16l-2 -2v-8zM8 14.5h8M5.95 10a0.55 0.55 0 1 0 1.1 0a0.55 0.55 0 1 0 -1.1 0M9.45 10a0.55 0.55 0 1 0 1.1 0a0.55 0.55 0 1 0 -1.1 0M12.95 10a0.55 0.55 0 1 0 1.1 0a0.55 0.55 0 1 0 -1.1 0M16.45 10a0.55 0.55 0 1 0 1.1 0a0.55 0.55 0 1 0 -1.1 0",
);
const LanguagesIcon = glyph(
  "languages",
  "M4 6h10M9 4v2c0 5-2 8-5 10M6 10c2 3 4 5 7 6M13 20l4-9 4 9M14.5 17h5",
);
const LaptopIcon = glyph("laptop", "M7 5h10l2 2v6l-2 2h-10l-2 -2v-6zM2 19h20");
const LayersIcon = glyph("layers", "M12 3l9 5-9 5-9-5zM3 13l9 5 9-5");
const LayoutGridIcon = glyph("layout-grid", "M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z");
const LibraryIcon = glyph("library", "M4 5h4v15H4zM8 5h4v15H8zM14.2 6.6l3.8-1.1 3.6 13.4-3.8 1.1z");
const LightbulbIcon = glyph(
  "lightbulb",
  "M9 18h6M10 21h4M12 3a6 6 0 0 0-3.5 10.9V16h7v-2.1A6 6 0 0 0 12 3",
);
const LinkIcon = glyph("link", "M10 14l4-4M8 11l-3 3 5 5 3-3M16 13l3-3-5-5-3 3");
const Link2Icon = glyph("link-2", "M9 17H7l-3-3v-4l3-3h2M15 7h2l3 3v4l-3 3h-2M8 12h8");
const ListIcon = glyph("list", "M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01");
const ListChecksIcon = glyph("list-checks", "M12 7h8M12 17h8M3 7l2 2 3.5-4M3 17l2 2 3.5-4");
const ListFilterIcon = glyph("list-filter", "M4 6h16M7 12h10M10 18h4");
const ListTreeIcon = glyph("list-tree", "M4 5h16M9 12h11M9 19h11M4 5v14h3M4 12h3");
const LoaderCircleIcon = glyph("loader-circle", "M21 12a9 9 0 1 1-6.2-8.6");
const LockIcon = glyph("lock", "M7 11h10l2 2v6l-2 2h-10l-2 -2v-6zM8 11V7a4 4 0 0 1 8 0v4");
const LockOpenIcon = glyph(
  "lock-open",
  "M7 11h10l2 2v6l-2 2h-10l-2 -2v-6zM8 11V7a4 4 0 0 1 7.7-1.5",
);
const MailIcon = glyph("mail", "M5 5h14l2 2v10l-2 2h-14l-2 -2v-10zM3.5 6.5L12 13l8.5-6.5");
const MaximizeIcon = glyph("maximize", "M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5");
const Maximize2Icon = glyph("maximize-2", "M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7");
const MessageCircleIcon = glyph(
  "message-circle",
  "M12 3.5a8.5 8.5 0 0 0-7.4 12.7L3.5 20.5l4.3-1.1A8.5 8.5 0 1 0 12 3.5",
);
const MessageCircleQuestionIcon = glyph(
  "message-circle-question",
  "M12 3.5a8.5 8.5 0 0 0-7.4 12.7L3.5 20.5l4.3-1.1A8.5 8.5 0 1 0 12 3.5M10 9.5a2 2 0 1 1 2.5 2c-.5.2-.5.5-.5 1M12 15h.01",
);
const MessageSquareIcon = glyph("message-square", "M7 4h10l3 3v7l-3 3h-7l-4 3v-3.5L4 14V7z");
const MessageSquareDashedIcon = glyph(
  "message-square-dashed",
  "M7 4h10l3 3v7l-3 3h-7l-4 3v-3.5L4 14V7z",
);
const MessageSquarePlusIcon = glyph(
  "message-square-plus",
  "M7 4h10l3 3v7l-3 3h-7l-4 3v-3.5L4 14V7zM12 7.5v6M9 10.5h6",
);
const MessageSquareTextIcon = glyph(
  "message-square-text",
  "M7 4h10l3 3v7l-3 3h-7l-4 3v-3.5L4 14V7zM8 9h8M8 12.5h5",
);
const MessageSquareWarningIcon = glyph(
  "message-square-warning",
  "M7 4h10l3 3v7l-3 3h-7l-4 3v-3.5L4 14V7zM12 7.5v3.5M12 13.5h.01",
);
const MessagesSquareIcon = glyph(
  "messages-square",
  "M6 3h8l3 3v5l-3 3H9l-4 3v-3.2L3 11V6zM20 10l1 1v6l-1 1v3l-3.5-3H12l-2-2",
);
const MicIcon = glyph("mic", "M9 6a3 3 0 0 1 6 0v5a3 3 0 0 1-6 0zM6 11a6 6 0 0 0 12 0M12 17v4");
const MicOffIcon = glyph(
  "mic-off",
  "M9 6a3 3 0 0 1 6 0v5a3 3 0 0 1-6 0zM6 11a6 6 0 0 0 12 0M12 17v4M4 4l16 16",
);
const Minimize2Icon = glyph("minimize-2", "M4 14h6v6M20 10h-6V4M14 10l7-7M3 21l7-7");
const MinusIcon = glyph("minus", "M5 12h14");
const MonitorIcon = glyph("monitor", "M5 4h14l2 2v8l-2 2h-14l-2 -2v-8zM9 20h6M12 16v4");
const MoonIcon = glyph("moon", "M20 14.5A8.5 8.5 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z");
const MoreHorizontalIcon = glyph(
  "more-horizontal",
  "M4.45 12a0.55 0.55 0 1 0 1.1 0a0.55 0.55 0 1 0 -1.1 0M11.45 12a0.55 0.55 0 1 0 1.1 0a0.55 0.55 0 1 0 -1.1 0M18.45 12a0.55 0.55 0 1 0 1.1 0a0.55 0.55 0 1 0 -1.1 0",
);
const MoreVerticalIcon = glyph(
  "more-vertical",
  "M11.45 5a0.55 0.55 0 1 0 1.1 0a0.55 0.55 0 1 0 -1.1 0M11.45 12a0.55 0.55 0 1 0 1.1 0a0.55 0.55 0 1 0 -1.1 0M11.45 19a0.55 0.55 0 1 0 1.1 0a0.55 0.55 0 1 0 -1.1 0",
);
const MoveUpRightIcon = glyph("move-up-right", "M7 17L17 7M8 7h9v9");
const OctagonAlertIcon = glyph(
  "octagon-alert",
  "M8 3h8l5 5v8l-5 5H8l-5-5V8zM12 7.5v5.5M12 16.5h.01",
);
const OctagonXIcon = glyph("octagon-x", "M8 3h8l5 5v8l-5 5H8l-5-5V8zM9 9l6 6M15 9l-6 6");
const PackageIcon = glyph(
  "package",
  "M12 3l8 4.5v9L12 21l-8-4.5v-9zM4 7.5l8 4.5 8-4.5M12 12v9M8 5.3l8 4.5",
);
const PanelBottomIcon = glyph("panel-bottom", "M7 4h10l3 3v10l-3 3H7l-3-3V7zM4 15h16");
const PanelLeftIcon = glyph("panel-left", "M7 4h10l3 3v10l-3 3H7l-3-3V7zM9 4v16");
const PanelLeftCloseIcon = glyph(
  "panel-left-close",
  "M7 4h10l3 3v10l-3 3H7l-3-3V7zM9 4v16M16 9l-3 3 3 3",
);
const PanelRightIcon = glyph("panel-right", "M7 4h10l3 3v10l-3 3H7l-3-3V7zM15 4v16");
const PanelTopCloseIcon = glyph(
  "panel-top-close",
  "M7 4h10l3 3v10l-3 3H7l-3-3V7zM4 9h16M9 12l3 3 3-3",
);
const PanelTopOpenIcon = glyph(
  "panel-top-open",
  "M7 4h10l3 3v10l-3 3H7l-3-3V7zM4 9h16M9 14l3-3 3 3",
);
const PaperclipIcon = glyph(
  "paperclip",
  "M20 11l-8.3 8.3a5 5 0 0 1-7-7L13 4a3.5 3.5 0 0 1 5 5l-8.3 8.3a2 2 0 0 1-2.9-2.9L14 7",
);
const PauseIcon = glyph("pause", "M8 5v14M16 5v14");
const PenLineIcon = glyph("pen-line", "M13 20h7M15 4l5 5L9 20H4v-5z");
const PencilIcon = glyph("pencil", "M15 4l5 5L9 20H4v-5zM13 6l5 5");
const PinIcon = glyph("pin", "M9 4h6l-1 6 3 3v2H7v-2l3-3zM12 15v5");
const PinOffIcon = glyph("pin-off", "M9 4h6l-1 6 3 3v2H7v-2l3-3zM12 15v5M4 4l16 16");
const PlayIcon = glyph("play", "M7 4.5v15l12-7.5z");
const PlugIcon = glyph("plug", "M9 3v5M15 3v5M6 8h12v3l-3 4h-6l-3-4zM12 15v6");
const PlusIcon = glyph("plus", "M12 5v14M5 12h14");
const PowerIcon = glyph("power", "M12 3v9M6.3 6.3a8 8 0 1 0 11.4 0");
const QuoteIcon = glyph("quote", "M5 17l2-4H5V7h5v6l-2 4zM14 17l2-4h-2V7h5v6l-2 4z");
const Redo2Icon = glyph("redo-2", "M15 14l5-5-5-5M20 9H9a5 5 0 0 0 0 10h3");
const RefreshCwIcon = glyph(
  "refresh-cw",
  "M20 11a8 8 0 0 0-14.3-4.3M4 4v4h4M4 13a8 8 0 0 0 14.3 4.3M20 20v-4h-4",
);
const RotateCcwIcon = glyph("rotate-ccw", "M4 12a8 8 0 1 0 2.3-5.7M4 4v5h5");
const RotateCwIcon = glyph("rotate-cw", "M20 12a8 8 0 1 1-2.3-5.7M20 4v5h-5");
const Rows3Icon = glyph("rows-3", "M6 4h12l3 3v10l-3 3h-12l-3 -3v-10zM3 9.5h18M3 14.5h18");
const ScaleIcon = glyph(
  "scale",
  "M12 3v18M7 21h10M4 7h16M4 7l-2.5 6a3 3 0 0 0 5 0zM20 7l-2.5 6a3 3 0 0 0 5 0z",
);
const SearchIcon = glyph("search", "M10.5 4a6.5 6.5 0 1 0 0 13a6.5 6.5 0 0 0 0-13M15.5 15.5L20 20");
const SendIcon = glyph("send", "M12 19V6M6.5 11.5L12 6l5.5 5.5");
const SendHorizontalIcon = glyph("send-horizontal", "M5 12h13M12.5 6.5L18 12l-5.5 5.5");
const ServerIcon = glyph("server", "M4 4h16v6H4zM4 14h16v6H4zM8 7h.01M8 17h.01");
const SettingsIcon = glyph(
  "settings",
  "M12 3l7.8 4.5v9L12 21l-7.8-4.5v-9zM12 9a3 3 0 1 0 0 6a3 3 0 0 0 0-6",
);
const Settings2Icon = glyph("settings-2", "M4 7h9M17 7h3M4 17h3M11 17h9M15 5v4M9 15v4");
const ShieldIcon = glyph("shield", "M12 3l8 3v6l-3 6-5 3-5-3-3-6V6z");
const ShieldCheckIcon = glyph(
  "shield-check",
  "M12 3l8 3v6l-3 6-5 3-5-3-3-6V6zM8.5 12l2.5 2.5 4.5-5",
);
const ShieldOffIcon = glyph("shield-off", "M12 3l8 3v6l-3 6-5 3-5-3-3-6V6zM4 3l16 18");
const SlidersHorizontalIcon = glyph(
  "sliders-horizontal",
  "M4 7h9M17 7h3M4 17h3M11 17h9M15 5v4M9 15v4",
);
const SmartphoneIcon = glyph("smartphone", "M8 3h8l1 1v16l-1 1H8l-1-1V4zM11 18h2");
const SquareIcon = glyph("square", "M7.5 5h9l2.5 2.5v9l-2.5 2.5h-9l-2.5 -2.5v-9z");
const SquareArrowOutUpRightIcon = glyph(
  "square-arrow-out-up-right",
  "M11 5H7L4 8v9l3 3h9l3-3v-4M14 4h6v6M20 4l-9 9",
);
const SquarePenIcon = glyph("square-pen", "M12 4H7L4 7v10l3 3h10l3-3v-5M9 15l1-4 8-8 3 3-8 8z");
const StarIcon = glyph(
  "star",
  "M12 3l2.7 5.6 6.1.8-4.4 4.3 1 6.1L12 17l-5.4 2.8 1-6.1-4.4-4.3 6.1-.8z",
);
const SunIcon = glyph(
  "sun",
  "M8 12a4 4 0 1 0 8 0a4 4 0 1 0 -8 0M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4",
);
const TagIcon = glyph("tag", "M3 4v7l10 10 8-8L11 3H4zM7.5 7.5h.01");
const TerminalIcon = glyph("terminal", "M5 8l5 4-5 4M13 17h6");
const TerminalSquareIcon = glyph(
  "terminal-square",
  "M6 4h12l3 3v10l-3 3h-12l-3 -3v-10zM7.5 9l3.5 3-3.5 3M13 15.5h4",
);
const TextSearchIcon = glyph(
  "text-search",
  "M4 6h16M4 11h5M4 16h5M12 14a3.5 3.5 0 1 0 7 0a3.5 3.5 0 1 0 -7 0M18 16.5l2.5 2.5",
);
const TimerIcon = glyph(
  "timer",
  "M4.5 13.5a7.5 7.5 0 1 0 15 0a7.5 7.5 0 1 0 -15 0M12 13.5V10M10 3h4",
);
const TrashIcon = glyph("trash", "M5 7h14M9 7V4h6v3M7 7l1 13h8l1-13M10.5 11v5M13.5 11v5");
const Trash2Icon = glyph("trash-2", "M5 7h14M9 7V4h6v3M7 7l1 13h8l1-13M10.5 11v5M13.5 11v5");
const TriangleAlertIcon = glyph("triangle-alert", "M12 3.5L2.5 20h19zM12 10v4.5M12 17.5h.01");
const TypeIcon = glyph("type", "M4 7V5h16v2M12 5v14M9 19h6");
const Undo2Icon = glyph("undo-2", "M9 14L4 9l5-5M4 9h11a5 5 0 0 1 0 10h-3");
const UnplugIcon = glyph("unplug", "M9 3v5M15 3v5M6 8h12v3l-3 4h-6l-3-4zM12 15v6M4 4l16 16");
const UploadIcon = glyph("upload", "M12 15V4M7 9l5-5 5 5M4 16v2l2 2h12l2-2v-2");
const UserIcon = glyph("user", "M12 4a4 4 0 1 0 0 8a4 4 0 0 0 0-8M4 20v-1l3-4h10l3 4v1z");
const UserPlusIcon = glyph(
  "user-plus",
  "M10 4a4 4 0 1 0 0 8a4 4 0 0 0 0-8M3 20v-1l3-4h8l3 4v1zM19 8v6M16 11h6",
);
const UserRoundIcon = glyph(
  "user-round",
  "M12 4a4 4 0 1 0 0 8a4 4 0 0 0 0-8M4 20v-1l3-4h10l3 4v1z",
);
const UsersIcon = glyph(
  "users",
  "M9 4a3.5 3.5 0 1 0 0 7a3.5 3.5 0 0 0 0-7M2 20v-1l2.5-4h9l2.5 4v1zM16 4.5a3.5 3.5 0 0 1 0 6.5M18.5 15l3 4v1",
);
const Volume2Icon = glyph(
  "volume-2",
  "M4 9h3l5-4v14l-5-4H4zM16 9a4 4 0 0 1 0 6M19 6a8 8 0 0 1 0 12",
);
const WorkflowIcon = glyph("workflow", "M4 4h6v6H4zM14 14h6v6h-6zM7 10v4l3 3h4");
const WrenchIcon = glyph(
  "wrench",
  "M14.5 4a5 5 0 0 0-4.7 6.7L3.5 17l3.5 3.5 6.3-6.3A5 5 0 0 0 20 9.5l-3 3-3.5-3.5 3-3a5 5 0 0 0-2-.5",
);
const XIcon = glyph("x", "M6 6l12 12M18 6L6 18");
const XCircleIcon = glyph("x-circle", "M3 12a9 9 0 1 0 18 0a9 9 0 1 0 -18 0M9 9l6 6M15 9l-6 6");
const ZapIcon = glyph("zap", "M13 2L4 14h7l-1 8 9-12h-7z");

export {
  ActivityIcon,
  ActivityIcon as Activity,
  ActivityIcon as LucideActivity,
  AlarmClockIcon,
  AlarmClockIcon as AlarmClock,
  AlarmClockIcon as LucideAlarmClock,
  AlertTriangleIcon,
  AlertTriangleIcon as AlertTriangle,
  AlertTriangleIcon as LucideAlertTriangle,
  ArchiveIcon,
  ArchiveIcon as Archive,
  ArchiveIcon as LucideArchive,
  ArrowDownIcon,
  ArrowDownIcon as ArrowDown,
  ArrowDownIcon as LucideArrowDown,
  ArrowDownUpIcon,
  ArrowDownUpIcon as ArrowDownUp,
  ArrowDownUpIcon as LucideArrowDownUp,
  ArrowLeftIcon,
  ArrowLeftIcon as ArrowLeft,
  ArrowLeftIcon as LucideArrowLeft,
  ArrowLeftRightIcon,
  ArrowLeftRightIcon as ArrowLeftRight,
  ArrowLeftRightIcon as LucideArrowLeftRight,
  ArrowRightIcon,
  ArrowRightIcon as ArrowRight,
  ArrowRightIcon as LucideArrowRight,
  ArrowRightLeftIcon,
  ArrowRightLeftIcon as ArrowRightLeft,
  ArrowRightLeftIcon as LucideArrowRightLeft,
  ArrowUpIcon,
  ArrowUpIcon as ArrowUp,
  ArrowUpIcon as LucideArrowUp,
  ArrowUpCircleIcon,
  ArrowUpCircleIcon as ArrowUpCircle,
  ArrowUpCircleIcon as LucideArrowUpCircle,
  ArrowUpDownIcon,
  ArrowUpDownIcon as ArrowUpDown,
  ArrowUpDownIcon as LucideArrowUpDown,
  ArrowUpLeftIcon,
  ArrowUpLeftIcon as ArrowUpLeft,
  ArrowUpLeftIcon as LucideArrowUpLeft,
  ArrowUpRightIcon,
  ArrowUpRightIcon as ArrowUpRight,
  ArrowUpRightIcon as LucideArrowUpRight,
  BookmarkIcon,
  BookmarkIcon as Bookmark,
  BookmarkIcon as LucideBookmark,
  BotIcon,
  BotIcon as Bot,
  BotIcon as LucideBot,
  BoxIcon,
  BoxIcon as Box,
  BoxIcon as LucideBox,
  BugIcon,
  BugIcon as Bug,
  BugIcon as LucideBug,
  CalendarIcon,
  CalendarIcon as Calendar,
  CalendarIcon as LucideCalendar,
  CalendarClockIcon,
  CalendarClockIcon as CalendarClock,
  CalendarClockIcon as LucideCalendarClock,
  CameraIcon,
  CameraIcon as Camera,
  CameraIcon as LucideCamera,
  ChartNoAxesColumnIcon,
  ChartNoAxesColumnIcon as ChartNoAxesColumn,
  ChartNoAxesColumnIcon as LucideChartNoAxesColumn,
  CheckIcon,
  CheckIcon as Check,
  CheckIcon as LucideCheck,
  CheckCheckIcon,
  CheckCheckIcon as CheckCheck,
  CheckCheckIcon as LucideCheckCheck,
  CheckCircle2Icon,
  CheckCircle2Icon as CheckCircle2,
  CheckCircle2Icon as LucideCheckCircle2,
  ChevronDownIcon,
  ChevronDownIcon as ChevronDown,
  ChevronDownIcon as LucideChevronDown,
  ChevronLeftIcon,
  ChevronLeftIcon as ChevronLeft,
  ChevronLeftIcon as LucideChevronLeft,
  ChevronRightIcon,
  ChevronRightIcon as ChevronRight,
  ChevronRightIcon as LucideChevronRight,
  ChevronUpIcon,
  ChevronUpIcon as ChevronUp,
  ChevronUpIcon as LucideChevronUp,
  ChevronsDownUpIcon,
  ChevronsDownUpIcon as ChevronsDownUp,
  ChevronsDownUpIcon as LucideChevronsDownUp,
  ChevronsLeftRightEllipsisIcon,
  ChevronsLeftRightEllipsisIcon as ChevronsLeftRightEllipsis,
  ChevronsLeftRightEllipsisIcon as LucideChevronsLeftRightEllipsis,
  ChevronsUpDownIcon,
  ChevronsUpDownIcon as ChevronsUpDown,
  ChevronsUpDownIcon as LucideChevronsUpDown,
  CircleIcon,
  CircleIcon as Circle,
  CircleIcon as LucideCircle,
  CircleAlertIcon,
  CircleAlertIcon as CircleAlert,
  CircleAlertIcon as LucideCircleAlert,
  CircleArrowUpIcon,
  CircleArrowUpIcon as CircleArrowUp,
  CircleArrowUpIcon as LucideCircleArrowUp,
  CircleCheckIcon,
  CircleCheckIcon as CircleCheck,
  CircleCheckIcon as LucideCircleCheck,
  CircleDotIcon,
  CircleDotIcon as CircleDot,
  CircleDotIcon as LucideCircleDot,
  CircleHelpIcon,
  CircleHelpIcon as CircleHelp,
  CircleHelpIcon as LucideCircleHelp,
  CircleSlashIcon,
  CircleSlashIcon as CircleSlash,
  CircleSlashIcon as LucideCircleSlash,
  CircleStopIcon,
  CircleStopIcon as CircleStop,
  CircleStopIcon as LucideCircleStop,
  CircleXIcon,
  CircleXIcon as CircleX,
  CircleXIcon as LucideCircleX,
  ClipboardCopyIcon,
  ClipboardCopyIcon as ClipboardCopy,
  ClipboardCopyIcon as LucideClipboardCopy,
  ClockIcon,
  ClockIcon as Clock,
  ClockIcon as LucideClock,
  Clock3Icon,
  Clock3Icon as Clock3,
  Clock3Icon as LucideClock3,
  CodeIcon,
  CodeIcon as Code,
  CodeIcon as LucideCode,
  Code2Icon,
  Code2Icon as Code2,
  Code2Icon as LucideCode2,
  Columns2Icon,
  Columns2Icon as Columns2,
  Columns2Icon as LucideColumns2,
  CommandIcon,
  CommandIcon as Command,
  CommandIcon as LucideCommand,
  CopyIcon,
  CopyIcon as Copy,
  CopyIcon as LucideCopy,
  CornerUpRightIcon,
  CornerUpRightIcon as CornerUpRight,
  CornerUpRightIcon as LucideCornerUpRight,
  DownloadIcon,
  DownloadIcon as Download,
  DownloadIcon as LucideDownload,
  EllipsisIcon,
  EllipsisIcon as Ellipsis,
  EllipsisIcon as LucideEllipsis,
  EllipsisVerticalIcon,
  EllipsisVerticalIcon as EllipsisVertical,
  EllipsisVerticalIcon as LucideEllipsisVertical,
  ExternalLinkIcon,
  ExternalLinkIcon as ExternalLink,
  ExternalLinkIcon as LucideExternalLink,
  EyeIcon,
  EyeIcon as Eye,
  EyeIcon as LucideEye,
  EyeOffIcon,
  EyeOffIcon as EyeOff,
  EyeOffIcon as LucideEyeOff,
  FileIcon,
  FileIcon as File,
  FileIcon as LucideFile,
  FileCodeIcon,
  FileCodeIcon as FileCode,
  FileCodeIcon as LucideFileCode,
  FileCode2Icon,
  FileCode2Icon as FileCode2,
  FileCode2Icon as LucideFileCode2,
  FileDiffIcon,
  FileDiffIcon as FileDiff,
  FileDiffIcon as LucideFileDiff,
  FileJsonIcon,
  FileJsonIcon as FileJson,
  FileJsonIcon as LucideFileJson,
  FilePenLineIcon,
  FilePenLineIcon as FilePenLine,
  FilePenLineIcon as LucideFilePenLine,
  FilePlus2Icon,
  FilePlus2Icon as FilePlus2,
  FilePlus2Icon as LucideFilePlus2,
  FileSearchIcon,
  FileSearchIcon as FileSearch,
  FileSearchIcon as LucideFileSearch,
  FileSpreadsheetIcon,
  FileSpreadsheetIcon as FileSpreadsheet,
  FileSpreadsheetIcon as LucideFileSpreadsheet,
  FileTextIcon,
  FileTextIcon as FileText,
  FileTextIcon as LucideFileText,
  FolderIcon,
  FolderIcon as Folder,
  FolderIcon as LucideFolder,
  FolderClosedIcon,
  FolderClosedIcon as FolderClosed,
  FolderClosedIcon as LucideFolderClosed,
  FolderCodeIcon,
  FolderCodeIcon as FolderCode,
  FolderCodeIcon as LucideFolderCode,
  FolderGitIcon,
  FolderGitIcon as FolderGit,
  FolderGitIcon as LucideFolderGit,
  FolderGit2Icon,
  FolderGit2Icon as FolderGit2,
  FolderGit2Icon as LucideFolderGit2,
  FolderOpenIcon,
  FolderOpenIcon as FolderOpen,
  FolderOpenIcon as LucideFolderOpen,
  FolderPlusIcon,
  FolderPlusIcon as FolderPlus,
  FolderPlusIcon as LucideFolderPlus,
  FolderSearchIcon,
  FolderSearchIcon as FolderSearch,
  FolderSearchIcon as LucideFolderSearch,
  FolderTreeIcon,
  FolderTreeIcon as FolderTree,
  FolderTreeIcon as LucideFolderTree,
  FolderXIcon,
  FolderXIcon as FolderX,
  FolderXIcon as LucideFolderX,
  GitBranchIcon,
  GitBranchIcon as GitBranch,
  GitBranchIcon as LucideGitBranch,
  GitBranchPlusIcon,
  GitBranchPlusIcon as GitBranchPlus,
  GitBranchPlusIcon as LucideGitBranchPlus,
  GitCommitIcon,
  GitCommitIcon as GitCommit,
  GitCommitIcon as LucideGitCommit,
  GitCommitHorizontalIcon,
  GitCommitHorizontalIcon as GitCommitHorizontal,
  GitCommitHorizontalIcon as LucideGitCommitHorizontal,
  GitForkIcon,
  GitForkIcon as GitFork,
  GitForkIcon as LucideGitFork,
  GitMergeIcon,
  GitMergeIcon as GitMerge,
  GitMergeIcon as LucideGitMerge,
  GitPullRequestArrowIcon,
  GitPullRequestArrowIcon as GitPullRequestArrow,
  GitPullRequestArrowIcon as LucideGitPullRequestArrow,
  GlobeIcon,
  GlobeIcon as Globe,
  GlobeIcon as LucideGlobe,
  Globe2Icon,
  Globe2Icon as Globe2,
  Globe2Icon as LucideGlobe2,
  GripHorizontalIcon,
  GripHorizontalIcon as GripHorizontal,
  GripHorizontalIcon as LucideGripHorizontal,
  GripVerticalIcon,
  GripVerticalIcon as GripVertical,
  GripVerticalIcon as LucideGripVertical,
  HashIcon,
  HashIcon as Hash,
  HashIcon as LucideHash,
  HistoryIcon,
  HistoryIcon as History,
  HistoryIcon as LucideHistory,
  HomeIcon,
  HomeIcon as Home,
  HomeIcon as LucideHome,
  HourglassIcon,
  HourglassIcon as Hourglass,
  HourglassIcon as LucideHourglass,
  ImageIcon,
  ImageIcon as Image,
  ImageIcon as LucideImage,
  ImagePlusIcon,
  ImagePlusIcon as ImagePlus,
  ImagePlusIcon as LucideImagePlus,
  InboxIcon,
  InboxIcon as Inbox,
  InboxIcon as LucideInbox,
  InfoIcon,
  InfoIcon as Info,
  InfoIcon as LucideInfo,
  KeyboardIcon,
  KeyboardIcon as Keyboard,
  KeyboardIcon as LucideKeyboard,
  LanguagesIcon,
  LanguagesIcon as Languages,
  LanguagesIcon as LucideLanguages,
  LaptopIcon,
  LaptopIcon as Laptop,
  LaptopIcon as LucideLaptop,
  LayersIcon,
  LayersIcon as Layers,
  LayersIcon as LucideLayers,
  LayoutGridIcon,
  LayoutGridIcon as LayoutGrid,
  LayoutGridIcon as LucideLayoutGrid,
  LibraryIcon,
  LibraryIcon as Library,
  LibraryIcon as LucideLibrary,
  LightbulbIcon,
  LightbulbIcon as Lightbulb,
  LightbulbIcon as LucideLightbulb,
  LinkIcon,
  LinkIcon as Link,
  LinkIcon as LucideLink,
  Link2Icon,
  Link2Icon as Link2,
  Link2Icon as LucideLink2,
  ListIcon,
  ListIcon as List,
  ListIcon as LucideList,
  ListChecksIcon,
  ListChecksIcon as ListChecks,
  ListChecksIcon as LucideListChecks,
  ListFilterIcon,
  ListFilterIcon as ListFilter,
  ListFilterIcon as LucideListFilter,
  ListTreeIcon,
  ListTreeIcon as ListTree,
  ListTreeIcon as LucideListTree,
  LoaderCircleIcon,
  LoaderCircleIcon as LoaderCircle,
  LoaderCircleIcon as LucideLoaderCircle,
  LockIcon,
  LockIcon as Lock,
  LockIcon as LucideLock,
  LockOpenIcon,
  LockOpenIcon as LockOpen,
  LockOpenIcon as LucideLockOpen,
  MailIcon,
  MailIcon as Mail,
  MailIcon as LucideMail,
  MaximizeIcon,
  MaximizeIcon as Maximize,
  MaximizeIcon as LucideMaximize,
  Maximize2Icon,
  Maximize2Icon as Maximize2,
  Maximize2Icon as LucideMaximize2,
  MessageCircleIcon,
  MessageCircleIcon as MessageCircle,
  MessageCircleIcon as LucideMessageCircle,
  MessageCircleQuestionIcon,
  MessageCircleQuestionIcon as MessageCircleQuestion,
  MessageCircleQuestionIcon as LucideMessageCircleQuestion,
  MessageSquareIcon,
  MessageSquareIcon as MessageSquare,
  MessageSquareIcon as LucideMessageSquare,
  MessageSquareDashedIcon,
  MessageSquareDashedIcon as MessageSquareDashed,
  MessageSquareDashedIcon as LucideMessageSquareDashed,
  MessageSquarePlusIcon,
  MessageSquarePlusIcon as MessageSquarePlus,
  MessageSquarePlusIcon as LucideMessageSquarePlus,
  MessageSquareTextIcon,
  MessageSquareTextIcon as MessageSquareText,
  MessageSquareTextIcon as LucideMessageSquareText,
  MessageSquareWarningIcon,
  MessageSquareWarningIcon as MessageSquareWarning,
  MessageSquareWarningIcon as LucideMessageSquareWarning,
  MessagesSquareIcon,
  MessagesSquareIcon as MessagesSquare,
  MessagesSquareIcon as LucideMessagesSquare,
  MicIcon,
  MicIcon as Mic,
  MicIcon as LucideMic,
  MicOffIcon,
  MicOffIcon as MicOff,
  MicOffIcon as LucideMicOff,
  Minimize2Icon,
  Minimize2Icon as Minimize2,
  Minimize2Icon as LucideMinimize2,
  MinusIcon,
  MinusIcon as Minus,
  MinusIcon as LucideMinus,
  MonitorIcon,
  MonitorIcon as Monitor,
  MonitorIcon as LucideMonitor,
  MoonIcon,
  MoonIcon as Moon,
  MoonIcon as LucideMoon,
  MoreHorizontalIcon,
  MoreHorizontalIcon as MoreHorizontal,
  MoreHorizontalIcon as LucideMoreHorizontal,
  MoreVerticalIcon,
  MoreVerticalIcon as MoreVertical,
  MoreVerticalIcon as LucideMoreVertical,
  MoveUpRightIcon,
  MoveUpRightIcon as MoveUpRight,
  MoveUpRightIcon as LucideMoveUpRight,
  OctagonAlertIcon,
  OctagonAlertIcon as OctagonAlert,
  OctagonAlertIcon as LucideOctagonAlert,
  OctagonXIcon,
  OctagonXIcon as OctagonX,
  OctagonXIcon as LucideOctagonX,
  PackageIcon,
  PackageIcon as Package,
  PackageIcon as LucidePackage,
  PanelBottomIcon,
  PanelBottomIcon as PanelBottom,
  PanelBottomIcon as LucidePanelBottom,
  PanelLeftIcon,
  PanelLeftIcon as PanelLeft,
  PanelLeftIcon as LucidePanelLeft,
  PanelLeftCloseIcon,
  PanelLeftCloseIcon as PanelLeftClose,
  PanelLeftCloseIcon as LucidePanelLeftClose,
  PanelRightIcon,
  PanelRightIcon as PanelRight,
  PanelRightIcon as LucidePanelRight,
  PanelTopCloseIcon,
  PanelTopCloseIcon as PanelTopClose,
  PanelTopCloseIcon as LucidePanelTopClose,
  PanelTopOpenIcon,
  PanelTopOpenIcon as PanelTopOpen,
  PanelTopOpenIcon as LucidePanelTopOpen,
  PaperclipIcon,
  PaperclipIcon as Paperclip,
  PaperclipIcon as LucidePaperclip,
  PauseIcon,
  PauseIcon as Pause,
  PauseIcon as LucidePause,
  PenLineIcon,
  PenLineIcon as PenLine,
  PenLineIcon as LucidePenLine,
  PencilIcon,
  PencilIcon as Pencil,
  PencilIcon as LucidePencil,
  PinIcon,
  PinIcon as Pin,
  PinIcon as LucidePin,
  PinOffIcon,
  PinOffIcon as PinOff,
  PinOffIcon as LucidePinOff,
  PlayIcon,
  PlayIcon as Play,
  PlayIcon as LucidePlay,
  PlugIcon,
  PlugIcon as Plug,
  PlugIcon as LucidePlug,
  PlusIcon,
  PlusIcon as Plus,
  PlusIcon as LucidePlus,
  PowerIcon,
  PowerIcon as Power,
  PowerIcon as LucidePower,
  QuoteIcon,
  QuoteIcon as Quote,
  QuoteIcon as LucideQuote,
  Redo2Icon,
  Redo2Icon as Redo2,
  Redo2Icon as LucideRedo2,
  RefreshCwIcon,
  RefreshCwIcon as RefreshCw,
  RefreshCwIcon as LucideRefreshCw,
  RotateCcwIcon,
  RotateCcwIcon as RotateCcw,
  RotateCcwIcon as LucideRotateCcw,
  RotateCwIcon,
  RotateCwIcon as RotateCw,
  RotateCwIcon as LucideRotateCw,
  Rows3Icon,
  Rows3Icon as Rows3,
  Rows3Icon as LucideRows3,
  ScaleIcon,
  ScaleIcon as Scale,
  ScaleIcon as LucideScale,
  SearchIcon,
  SearchIcon as Search,
  SearchIcon as LucideSearch,
  SendIcon,
  SendIcon as Send,
  SendIcon as LucideSend,
  SendHorizontalIcon,
  SendHorizontalIcon as SendHorizontal,
  SendHorizontalIcon as LucideSendHorizontal,
  ServerIcon,
  ServerIcon as Server,
  ServerIcon as LucideServer,
  SettingsIcon,
  SettingsIcon as Settings,
  SettingsIcon as LucideSettings,
  Settings2Icon,
  Settings2Icon as Settings2,
  Settings2Icon as LucideSettings2,
  ShieldIcon,
  ShieldIcon as Shield,
  ShieldIcon as LucideShield,
  ShieldCheckIcon,
  ShieldCheckIcon as ShieldCheck,
  ShieldCheckIcon as LucideShieldCheck,
  ShieldOffIcon,
  ShieldOffIcon as ShieldOff,
  ShieldOffIcon as LucideShieldOff,
  SlidersHorizontalIcon,
  SlidersHorizontalIcon as SlidersHorizontal,
  SlidersHorizontalIcon as LucideSlidersHorizontal,
  SmartphoneIcon,
  SmartphoneIcon as Smartphone,
  SmartphoneIcon as LucideSmartphone,
  SquareIcon,
  SquareIcon as Square,
  SquareIcon as LucideSquare,
  SquareArrowOutUpRightIcon,
  SquareArrowOutUpRightIcon as SquareArrowOutUpRight,
  SquareArrowOutUpRightIcon as LucideSquareArrowOutUpRight,
  SquarePenIcon,
  SquarePenIcon as SquarePen,
  SquarePenIcon as LucideSquarePen,
  StarIcon,
  StarIcon as Star,
  StarIcon as LucideStar,
  SunIcon,
  SunIcon as Sun,
  SunIcon as LucideSun,
  TagIcon,
  TagIcon as Tag,
  TagIcon as LucideTag,
  TerminalIcon,
  TerminalIcon as Terminal,
  TerminalIcon as LucideTerminal,
  TerminalSquareIcon,
  TerminalSquareIcon as TerminalSquare,
  TerminalSquareIcon as LucideTerminalSquare,
  TextSearchIcon,
  TextSearchIcon as TextSearch,
  TextSearchIcon as LucideTextSearch,
  TimerIcon,
  TimerIcon as Timer,
  TimerIcon as LucideTimer,
  TrashIcon,
  TrashIcon as Trash,
  TrashIcon as LucideTrash,
  Trash2Icon,
  Trash2Icon as Trash2,
  Trash2Icon as LucideTrash2,
  TriangleAlertIcon,
  TriangleAlertIcon as TriangleAlert,
  TriangleAlertIcon as LucideTriangleAlert,
  TypeIcon,
  TypeIcon as Type,
  TypeIcon as LucideType,
  Undo2Icon,
  Undo2Icon as Undo2,
  Undo2Icon as LucideUndo2,
  UnplugIcon,
  UnplugIcon as Unplug,
  UnplugIcon as LucideUnplug,
  UploadIcon,
  UploadIcon as Upload,
  UploadIcon as LucideUpload,
  UserIcon,
  UserIcon as User,
  UserIcon as LucideUser,
  UserPlusIcon,
  UserPlusIcon as UserPlus,
  UserPlusIcon as LucideUserPlus,
  UserRoundIcon,
  UserRoundIcon as UserRound,
  UserRoundIcon as LucideUserRound,
  UsersIcon,
  UsersIcon as Users,
  UsersIcon as LucideUsers,
  Volume2Icon,
  Volume2Icon as Volume2,
  Volume2Icon as LucideVolume2,
  WorkflowIcon,
  WorkflowIcon as Workflow,
  WorkflowIcon as LucideWorkflow,
  WrenchIcon,
  WrenchIcon as Wrench,
  WrenchIcon as LucideWrench,
  XIcon,
  XIcon as X,
  XIcon as LucideX,
  XCircleIcon,
  XCircleIcon as XCircle,
  XCircleIcon as LucideXCircle,
  ZapIcon,
  ZapIcon as Zap,
  ZapIcon as LucideZap,
};
