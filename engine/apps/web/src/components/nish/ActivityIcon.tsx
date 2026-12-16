import type { ReactNode } from "react";
import { collectToolFilePaths } from "@t3tools/shared/toolActivity";

import type { WorkEntryIconName } from "../chat/TimelineToolActivityIcon";
import { observeVisibleAnimation } from "~/lib/visibleAnimation";
import { cn } from "~/lib/utils";
import { NishMark } from "./NishMark";

/**
 * Semantic color token per activity type, calibrated for both OLED dark (#080808) and warm ivory light (#FAF8F2).
 */
const ACTIVITY_TONE: Partial<Record<WorkEntryIconName, string>> = {
  brain: "text-[var(--nish-act-think,#C4A0FF)]",
  eye: "text-[var(--nish-act-read,#60BFFF)]",
  "square-pen": "text-[var(--nish-act-edit,#F5B759)]",
  search: "text-[var(--nish-act-search,#7AAEFF)]",
  globe: "text-[var(--nish-act-web,#96A5FF)]",
  terminal: "text-[var(--nish-act-cmd,#6BD69B)]",
  hammer: "text-[var(--nish-act-tool,#EBA66C)]",
  wrench: "text-[var(--nish-act-tool,#EBA66C)]",
  "pull-request": "text-[var(--nish-act-git,#D49BFF)]",
  bot: "text-[var(--nish-act-bot,#5CD6C6)]",
  code: "text-[var(--nish-act-code,#67D4FA)]",
  "list-todo": "text-[var(--nish-act-todo,#7ED8A0)]",
  "message-circle": "text-[var(--nish-act-ask,#F2C56B)]",
  "circle-alert": "text-[var(--nish-act-err,#FF7A68)]",
  browser: "text-[var(--nish-act-web,#96A5FF)]",
  computer: "text-[var(--nish-act-code,#67D4FA)]",
  device: "text-[var(--nish-act-bot,#5CD6C6)]",
  check: "text-[var(--nish-act-todo,#7ED8A0)]",
  x: "text-[var(--nish-act-err,#FF7A68)]",
  zap: "text-[var(--nish-act-edit,#F5B759)]",
  "t3-code": "text-foreground",
};

/**
 * What the agent is doing, as a crisp colored SVG: the part that moves is the part that does the
 * work (the eye scans, the pen writes, the lens looks, the cursor blinks, the mind pulses).
 * One family: 24px grid, 1.85 stroke. Moves only when `moving` is true, and respects reduced motion.
 */
const DRAWINGS: Partial<Record<WorkEntryIconName, ReactNode>> = {
  // neural paths light up sequentially
  brain: (
    <>
      <path d="M12 4.5C9.5 3 6.5 4.4 6.5 7.3 4.2 7.8 3.6 11 5.2 12.6 3.8 14.8 5.2 17.6 7.6 17.6 8 20 10.7 20.6 12 19zM12 4.5c2.5-1.5 5.5-.1 5.5 2.8 2.3.5 2.9 3.7 1.3 5.3 1.4 2.2 0 5-2.4 5-.4 2.4-3.1 3-4.4 1.4z" />
      <path data-part="glow" d="M8.5 9.5l2 1.5" />
      <path data-part="glow" data-turn="2" d="M15.5 9.5l-2 1.5" />
      <path data-part="glow" data-turn="3" d="M9 14.5l1.8-1M15 14.5l-1.8-1" />
    </>
  ),
  // an attentive scanning eye: contour gently blinks while the pupil scans left to right
  eye: (
    <>
      <path
        data-part="eye-lid"
        d="M2.5 12S6.2 5.8 12 5.8 21.5 12 21.5 12 17.8 18.2 12 18.2 2.5 12 2.5 12Z"
      />
      <g data-part="eye-scan">
        <circle cx="12" cy="12" r="3" />
        <circle cx="12" cy="12" r="1.15" fill="currentColor" stroke="none" />
      </g>
    </>
  ),
  // the pen glides, the line under it grows
  "square-pen": (
    <>
      <path data-part="pen" d="M15.5 4.5l4 4L10 18l-4.8.8L6 14z" />
      <path data-part="grow" d="M4 21.5h13" />
    </>
  ),
  // the magnifying lens sweeps around
  search: (
    <g data-part="look">
      <circle cx="10.5" cy="10.5" r="6" />
      <path d="M15 15l5 5" />
    </g>
  ),
  // a meridian sweeps across the globe
  globe: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M3 12h18" />
      <ellipse data-part="turn" cx="12" cy="12" rx="4.5" ry="9" />
    </>
  ),
  // the terminal prompt blinks its cursor
  terminal: (
    <>
      <path d="M4 7l5 5-5 5" />
      <path data-part="cursor" d="M12 17h8" />
    </>
  ),
  // the hammer lifts and lands
  hammer: (
    <>
      <path data-part="strike" d="M13 5l6 6-2 2-2-2-8.5 8.5-2-2L13 9l-2-2z" />
      <path d="M13 21h7" />
    </>
  ),
  wrench: (
    <path
      data-part="strike"
      d="M19.5 7.5l-3 3-3-3 3-3A5 5 0 0 0 10 10.5L4 16.5 7.5 20l6-6a5 5 0 0 0 6-6.5z"
    />
  ),
  // branch commit node pulses
  "pull-request": (
    <>
      <path d="M7 8v8M17 16v-5l-3-3h-3" />
      <circle cx="7" cy="5.5" r="2.5" />
      <circle cx="7" cy="18.5" r="2.5" />
      <circle data-part="glow" cx="17" cy="18.5" r="2.5" />
    </>
  ),
  // subagent eyes scan
  bot: (
    <>
      <path d="M5 8h14v11H5zM12 8V4.5M3 12v3M21 12v3" />
      <path data-part="gaze" d="M9.5 12.5v2M14.5 12.5v2" />
    </>
  ),
  code: (
    <>
      <path data-part="glow" d="M8 7l-5 5 5 5" />
      <path data-part="glow" data-turn="2" d="M16 7l5 5-5 5" />
      <path d="M13.5 5l-3 14" />
    </>
  ),
  "list-todo": (
    <>
      <path data-part="draw" pathLength="1" d="M4 7l2 2 3.5-4" />
      <path d="M13 7h7M4 16h5M13 16h7" />
    </>
  ),
  "message-circle": (
    <>
      <path d="M4 5h16v11h-8l-5 4v-4H4z" />
      <path data-part="glow" d="M8.5 10.5h.01" />
      <path data-part="glow" data-turn="2" d="M12 10.5h.01" />
      <path data-part="glow" data-turn="3" d="M15.5 10.5h.01" />
    </>
  ),
  "circle-alert": (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 8v4.5M12 16h.01" />
    </>
  ),
  browser: (
    <>
      <rect x="3" y="4" width="18" height="16" rx="3" />
      <path d="M3 9h18" />
      <circle data-part="glow" cx="7" cy="6.5" r=".75" fill="currentColor" stroke="none" />
      <path data-part="grow" d="M7.5 14h9" />
    </>
  ),
  computer: (
    <>
      <rect x="3" y="4" width="18" height="12" rx="2.5" />
      <path d="M8 20h8M12 16v4" />
      <path data-part="cursor" d="M8 10h8" />
    </>
  ),
  device: (
    <>
      <rect x="6.5" y="2.5" width="11" height="19" rx="2.5" />
      <path data-part="glow" d="M10.5 18h3" />
    </>
  ),
  check: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path data-part="draw" pathLength="1" d="M8.5 12.2l2.4 2.4 4.8-5" />
    </>
  ),
  x: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M9.5 9.5l5 5M14.5 9.5l-5 5" />
    </>
  ),
  zap: (
    <path data-part="glow" d="M13 2.5L5.5 13H12l-1 8.5L18.5 11H12z" />
  ),
  "t3-code": (
    <>
      <path d="M5.5 6.5l4-2.5 9 6v3l-9-6-1.8 1.1V17l3.3 2.1-2.2 1.4-3.3-2.1z" fill="currentColor" stroke="none" />
      <path d="M14.5 5.4l2.2-1.4 3.3 2.1v11.4l-4.5 2.8-8-5.1v-2.7l8 5.1 2.2-1.4V7.5z" fill="currentColor" stroke="none" />
      <path data-part="glow" d="M8.7 11.4l1.6-1 7.2 4.8v1.6l-1.2.8-7.6-5z" fill="currentColor" stroke="none" />
    </>
  ),
};

export const hasActivityDrawing = (name: WorkEntryIconName | undefined): name is WorkEntryIconName =>
  name !== undefined && name in DRAWINGS;

export function NishActivityIcon({
  name,
  className = "size-[18px]",
  moving = false,
}: {
  readonly name: WorkEntryIconName;
  readonly className?: string;
  readonly moving?: boolean;
}) {
  const preserveOverrideTone =
    className.includes("text-tool-error") ||
    className.includes("text-destructive") ||
    className.includes("text-warning");
  return (
    <svg
      ref={moving ? observeVisibleAnimation : undefined}
      aria-hidden
      viewBox="0 0 24 24"
      data-nish-activity={name}
      data-nish-moving={moving ? "true" : undefined}
      className={cn(className, !preserveOverrideTone && ACTIVITY_TONE[name])}
      fill="none"
      stroke="currentColor"
      strokeWidth={1.85}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {DRAWINGS[name]}
    </svg>
  );
}

/**
 * The genuine geometric NISH mark animating smoothly while the agent is actively working.
 * Its three chamfered strokes separate along their 30° axis, re-assemble, and settle calmly —
 * giving an unmistakable live signal that the model is running and not frozen.
 */
export function NishWorkingMark({
  size = "md",
  className,
}: {
  readonly size?: "sm" | "md";
  readonly className?: string;
}) {
  return (
    <span
      ref={observeVisibleAnimation}
      aria-hidden
      data-nish-working-mark={size}
      className={cn(
        "inline-flex shrink-0 items-center justify-center text-foreground",
        size === "sm" ? "size-3.5" : "size-[18px]",
        className,
      )}
    >
      <NishMark className="size-full overflow-visible" />
    </span>
  );
}

interface FileBadgeSpec {
  readonly label: string;
  readonly bg: string;
  readonly fg: string;
  readonly ring: string;
}

const FILE_BADGE_MAP: Record<string, FileBadgeSpec> = {
  js: { label: "JS", bg: "bg-[#F7DF1E]/18", fg: "text-[#A18200] dark:text-[#F7DF1E]", ring: "ring-[#F7DF1E]/35" },
  mjs: { label: "JS", bg: "bg-[#F7DF1E]/18", fg: "text-[#A18200] dark:text-[#F7DF1E]", ring: "ring-[#F7DF1E]/35" },
  cjs: { label: "JS", bg: "bg-[#F7DF1E]/18", fg: "text-[#A18200] dark:text-[#F7DF1E]", ring: "ring-[#F7DF1E]/35" },
  jsx: { label: "JSX", bg: "bg-[#61DAFB]/16", fg: "text-[#0284C7] dark:text-[#61DAFB]", ring: "ring-[#61DAFB]/35" },
  ts: { label: "TS", bg: "bg-[#3178C6]/18", fg: "text-[#2563EB] dark:text-[#68A8F8]", ring: "ring-[#3178C6]/35" },
  mts: { label: "TS", bg: "bg-[#3178C6]/18", fg: "text-[#2563EB] dark:text-[#68A8F8]", ring: "ring-[#3178C6]/35" },
  tsx: { label: "TSX", bg: "bg-[#38BDF8]/18", fg: "text-[#0369A1] dark:text-[#61DAFB]", ring: "ring-[#38BDF8]/35" },
  css: { label: "CSS", bg: "bg-[#818CF8]/18", fg: "text-[#4F46E5] dark:text-[#A5B4FC]", ring: "ring-[#818CF8]/35" },
  scss: { label: "CSS", bg: "bg-[#EC4899]/16", fg: "text-[#BE185D] dark:text-[#F472B6]", ring: "ring-[#EC4899]/35" },
  html: { label: "HTML", bg: "bg-[#F97316]/18", fg: "text-[#C2410C] dark:text-[#FB923C]", ring: "ring-[#F97316]/35" },
  json: { label: "JSON", bg: "bg-[#EAB308]/16", fg: "text-[#A16207] dark:text-[#FACC15]", ring: "ring-[#EAB308]/35" },
  md: { label: "MD", bg: "bg-[#94A3B8]/18", fg: "text-[#475569] dark:text-[#CBD5E1]", ring: "ring-[#94A3B8]/35" },
  mdx: { label: "MDX", bg: "bg-[#94A3B8]/18", fg: "text-[#475569] dark:text-[#CBD5E1]", ring: "ring-[#94A3B8]/35" },
  py: { label: "PY", bg: "bg-[#3B82F6]/16", fg: "text-[#1D4ED8] dark:text-[#7CC4FA]", ring: "ring-[#3B82F6]/35" },
  java: { label: "JAVA", bg: "bg-[#EA580C]/16", fg: "text-[#C2410C] dark:text-[#FB923C]", ring: "ring-[#EA580C]/35" },
  kt: { label: "KT", bg: "bg-[#A855F7]/18", fg: "text-[#7E22CE] dark:text-[#C084FC]", ring: "ring-[#A855F7]/35" },
  sh: { label: "SH", bg: "bg-[#10B981]/18", fg: "text-[#047857] dark:text-[#6EE7B7]", ring: "ring-[#10B981]/35" },
  bash: { label: "SH", bg: "bg-[#10B981]/18", fg: "text-[#047857] dark:text-[#6EE7B7]", ring: "ring-[#10B981]/35" },
  sql: { label: "SQL", bg: "bg-[#14B8A6]/18", fg: "text-[#0F766E] dark:text-[#5EEAD4]", ring: "ring-[#14B8A6]/35" },
  svg: { label: "SVG", bg: "bg-[#F43F5E]/16", fg: "text-[#BE123C] dark:text-[#FDA4AF]", ring: "ring-[#F43F5E]/35" },
  png: { label: "IMG", bg: "bg-[#EC4899]/16", fg: "text-[#BE185D] dark:text-[#F9A8D4]", ring: "ring-[#EC4899]/35" },
  jpg: { label: "IMG", bg: "bg-[#EC4899]/16", fg: "text-[#BE185D] dark:text-[#F9A8D4]", ring: "ring-[#EC4899]/35" },
  jpeg: { label: "IMG", bg: "bg-[#EC4899]/16", fg: "text-[#BE185D] dark:text-[#F9A8D4]", ring: "ring-[#EC4899]/35" },
  webp: { label: "IMG", bg: "bg-[#EC4899]/16", fg: "text-[#BE185D] dark:text-[#F9A8D4]", ring: "ring-[#EC4899]/35" },
  yaml: { label: "YML", bg: "bg-[#2DD4BF]/16", fg: "text-[#0F766E] dark:text-[#5EEAD4]", ring: "ring-[#2DD4BF]/35" },
  yml: { label: "YML", bg: "bg-[#2DD4BF]/16", fg: "text-[#0F766E] dark:text-[#5EEAD4]", ring: "ring-[#2DD4BF]/35" },
  toml: { label: "TOML", bg: "bg-[#2DD4BF]/16", fg: "text-[#0F766E] dark:text-[#5EEAD4]", ring: "ring-[#2DD4BF]/35" },
  rs: { label: "RS", bg: "bg-[#F97316]/16", fg: "text-[#C2410C] dark:text-[#FDBA74]", ring: "ring-[#F97316]/35" },
  go: { label: "GO", bg: "bg-[#06B6D4]/18", fg: "text-[#0E7490] dark:text-[#67E8F9]", ring: "ring-[#06B6D4]/35" },
  xml: { label: "XML", bg: "bg-[#F59E0B]/16", fg: "text-[#B45309] dark:text-[#FCD34D]", ring: "ring-[#F59E0B]/35" },
  gradle: { label: "GRD", bg: "bg-[#10B981]/16", fg: "text-[#047857] dark:text-[#6EE7B7]", ring: "ring-[#10B981]/35" },
};

export function fileBadgeSpecForPath(filePath: string | null | undefined): FileBadgeSpec | null {
  if (!filePath) return null;
  const clean = filePath.trim().replace(/[?#].*$/, "");
  const base = clean.split(/[\\/]/).pop() ?? "";
  const dot = base.lastIndexOf(".");
  if (dot <= 0 || dot === base.length - 1) return null;
  const ext = base.slice(dot + 1).toLowerCase();
  return FILE_BADGE_MAP[ext] ?? null;
}

/** Compact colored language/file-type badge displayed beside read/edit file names (e.g. JS, TS, MD, CSS). */
export function FileTypeBadge({
  path,
  className,
}: {
  readonly path: string | null | undefined;
  readonly className?: string;
}) {
  const spec = fileBadgeSpecForPath(path);
  if (!spec) return null;
  return (
    <span
      dir="ltr"
      aria-hidden
      data-nish-file-badge={spec.label}
      className={cn(
        "inline-flex h-[17px] shrink-0 items-center justify-center rounded-[5px] px-1 font-mono text-[9.5px] leading-none font-semibold tracking-tight ring-1 ring-inset",
        spec.bg,
        spec.fg,
        spec.ring,
        className,
      )}
    >
      {spec.label}
    </span>
  );
}

export function extractActivityFilePath(entry: {
  readonly changedFiles?: ReadonlyArray<string>;
  readonly viewedImagePath?: string;
  readonly toolData?: unknown;
  readonly structuredPayload?: { readonly type: string; readonly input?: unknown } | undefined;
  readonly detail?: string;
}): string | null {
  if (entry.changedFiles && entry.changedFiles.length > 0 && entry.changedFiles[0]) {
    return entry.changedFiles[0];
  }
  if (entry.viewedImagePath) return entry.viewedImagePath;
  if (entry.structuredPayload?.type === "dynamic_tool") {
    const paths = collectToolFilePaths({ input: entry.structuredPayload.input });
    if (paths[0]) return paths[0];
  }
  const fromData = collectToolFilePaths(entry.toolData);
  if (fromData[0]) return fromData[0];
  const detail = entry.detail?.trim();
  if (detail && !/[\r\n\s]/.test(detail) && /\.[a-z0-9]{1,6}$/i.test(detail)) {
    return detail;
  }
  return null;
}

/**
 * Formats a file path so narrow mobile rows never waste the entire width on `/root/.nish/data/userdata/...`
 * hashes, keeping the last meaningful 2 segments (e.g. `impeccable/SKILL.md` or `nish/Extensions.tsx`).
 */
export function formatCompactActivityPath(rawPath: string, workspaceRoot?: string): string {
  const normalized = rawPath.trim().replace(/\\/g, "/");
  if (!normalized) return "";
  if (workspaceRoot) {
    const root = workspaceRoot.replace(/\\/g, "/").replace(/\/+$/, "");
    if (normalized.startsWith(`${root}/`)) {
      const rel = normalized.slice(root.length + 1);
      const parts = rel.split("/").filter(Boolean);
      return parts.length <= 3 ? rel : parts.slice(-2).join("/");
    }
  }
  const parts = normalized.split("/").filter(Boolean);
  if (parts.length <= 2) return normalized.replace(/^\/+/, "");
  return parts.slice(-2).join("/");
}

export type ActivityFileAction = "read" | "create" | "edit" | "delete";

export interface ActivityFileChangeSummary {
  readonly action: ActivityFileAction;
  readonly additions: number | null;
  readonly deletions: number | null;
}

function countNonEmptyLines(text: string): number {
  if (!text) return 0;
  const trimmed = text.endsWith("\n") ? text.slice(0, -1) : text;
  if (!trimmed) return 0;
  return trimmed.split("\n").length;
}

function countDiffLines(diffStr: string): { additions: number; deletions: number } | null {
  let additions = 0;
  let deletions = 0;
  let sawHunk = false;
  for (const line of diffStr.split("\n")) {
    if (line.startsWith("@@")) {
      sawHunk = true;
      continue;
    }
    if (line.startsWith("+++") || line.startsWith("---")) continue;
    if (line.startsWith("+")) additions += 1;
    else if (line.startsWith("-")) deletions += 1;
  }
  if (!sawHunk && additions === 0 && deletions === 0) return null;
  return { additions, deletions };
}

function countLineDelta(oldStr: string, newStr: string): { additions: number; deletions: number } {
  const oldLines = oldStr ? oldStr.split("\n") : [];
  const newLines = newStr ? newStr.split("\n") : [];
  let start = 0;
  while (start < oldLines.length && start < newLines.length && oldLines[start] === newLines[start]) {
    start += 1;
  }
  let endOld = oldLines.length - 1;
  let endNew = newLines.length - 1;
  while (endOld >= start && endNew >= start && oldLines[endOld] === newLines[endNew]) {
    endOld -= 1;
    endNew -= 1;
  }
  return {
    additions: Math.max(0, endNew - start + 1),
    deletions: Math.max(0, endOld - start + 1),
  };
}

/**
 * Extracts whether a timeline work row read, created, edited, or deleted a file, plus real
 * `+additions / -deletions` counts whenever the provider item or tool payload provides them.
 */
export function extractFileChangeSummary(
  entry: {
    readonly action?: string;
    readonly label?: string;
    readonly toolData?: unknown;
    readonly structuredPayload?: { readonly type: string; readonly toolName?: string; readonly input?: unknown } | undefined;
    readonly projectedItem?: { readonly item: Record<string, unknown> } | undefined;
  },
  iconName: WorkEntryIconName,
): ActivityFileChangeSummary {
  if (iconName === "eye") {
    return { action: "read", additions: null, deletions: null };
  }
  const item =
    entry.projectedItem?.item ??
    (entry.toolData && typeof entry.toolData === "object"
      ? (entry.toolData as Record<string, unknown>)
      : undefined);
  const toolName = (
    (entry.structuredPayload?.type === "dynamic_tool" ? entry.structuredPayload.toolName : undefined) ??
    (typeof item?.toolName === "string" ? item.toolName : "")
  ).toLowerCase();

  let action: ActivityFileAction = "edit";
  let additions: number | null = null;
  let deletions: number | null = null;

  if (item?.type === "file_change") {
    const changes = Array.isArray(item.changes) ? item.changes : [];
    const ops = changes
      .map((c) => {
        if (!c || typeof c !== "object") return "";
        const rec = c as { operation?: unknown; kind?: unknown };
        return String(rec.operation ?? rec.kind ?? "").toLowerCase();
      })
      .filter(Boolean);
    if (ops.length > 0 && ops.every((k) => k === "create" || k === "add" || k === "added")) {
      action = "create";
    } else if (ops.length > 0 && ops.every((k) => k === "delete" || k === "remove" || k === "deleted")) {
      action = "delete";
    }
    const diffText =
      typeof item.diffStr === "string" && item.diffStr.trim()
        ? item.diffStr
        : typeof item.patch === "string" && item.patch.trim()
          ? item.patch
          : changes
              .map((c) =>
                c && typeof c === "object" && typeof (c as { diff?: unknown }).diff === "string"
                  ? ((c as { diff: string }).diff)
                  : "",
              )
              .filter(Boolean)
              .join("\n");
    if (diffText) {
      if (/(^|\n)---\s+\/dev\/null\b|(^|\n)@@\s+-0,0\s+\+/m.test(diffText)) {
        action = "create";
      } else if (/(^|\n)\+\+\+\s+\/dev\/null\b|(^|\n)@@\s+-\d+(?:,\d+)?\s+\+0,0\s+@@/m.test(diffText)) {
        action = "delete";
      }
    }
    if (typeof item.additions === "number" || typeof item.deletions === "number") {
      additions = typeof item.additions === "number" ? item.additions : 0;
      deletions = typeof item.deletions === "number" ? item.deletions : 0;
    } else if (diffText) {
      const counts = countDiffLines(diffText);
      if (counts) {
        additions = counts.additions;
        deletions = counts.deletions;
      }
    } else if (typeof item.oldStr === "string" || typeof item.newStr === "string") {
      const oldS = typeof item.oldStr === "string" ? item.oldStr : "";
      const newS = typeof item.newStr === "string" ? item.newStr : "";
      if (!oldS && newS) {
        action = "create";
        additions = countNonEmptyLines(newS);
        deletions = 0;
      } else if (oldS && !newS) {
        action = "delete";
        additions = 0;
        deletions = countNonEmptyLines(oldS);
      } else {
        const delta = countLineDelta(oldS, newS);
        additions = delta.additions;
        deletions = delta.deletions;
      }
    }
  }

  // Dynamic tool fallback (write_file, edit_file, Write, Edit, delete_file, etc.)
  const rawInput =
    (entry.structuredPayload?.type === "dynamic_tool" ? entry.structuredPayload.input : undefined) ??
    (entry.toolData && typeof entry.toolData === "object" && "input" in entry.toolData
      ? (entry.toolData as { input?: unknown }).input
      : entry.toolData);
  const input = rawInput && typeof rawInput === "object" ? (rawInput as Record<string, unknown>) : null;

  if (/(^|[._-])(write|create)(_file)?$|^write_to_file$/i.test(toolName)) {
    action = input?.Overwrite === true || input?.Append === true ? "edit" : "create";
  } else if (/(^|[._-])(delete|remove)(_file)?$/i.test(toolName)) {
    action = "delete";
  } else if (entry.label && /\b(created?|wrote|new file)\b|أنشأ|ينشئ/i.test(entry.label)) {
    action = "create";
  } else if (entry.label && /\b(deleted?|removed?)\b|حذف|يحذف/i.test(entry.label)) {
    action = "delete";
  }

  if (additions === null && deletions === null && input) {
    if (Array.isArray(input.Edits) && input.Edits.length > 0) {
      let a = 0;
      let d = 0;
      for (const e of input.Edits) {
        if (!e || typeof e !== "object") continue;
        const rec = e as Record<string, unknown>;
        const delta = countLineDelta(
          typeof rec.Target === "string" ? rec.Target : "",
          typeof rec.Replacement === "string" ? rec.Replacement : "",
        );
        a += delta.additions;
        d += delta.deletions;
      }
      additions = a;
      deletions = d;
    } else if (typeof input.Target === "string" || typeof input.Replacement === "string") {
      const delta = countLineDelta(
        typeof input.Target === "string" ? input.Target : "",
        typeof input.Replacement === "string" ? input.Replacement : "",
      );
      additions = delta.additions;
      deletions = delta.deletions;
    } else if (typeof input.old_string === "string" || typeof input.new_string === "string") {
      const delta = countLineDelta(
        typeof input.old_string === "string" ? input.old_string : "",
        typeof input.new_string === "string" ? input.new_string : "",
      );
      additions = delta.additions;
      deletions = delta.deletions;
    } else if (typeof input.Content === "string" || typeof input.content === "string") {
      const body = typeof input.Content === "string" ? input.Content : (input.content as string);
      additions = countNonEmptyLines(body);
      deletions = 0;
    }
  }

  return { action, additions, deletions };
}

export function activityFileActionVerb(
  action: ActivityFileAction,
  executing: boolean,
  arabic: boolean,
): string {
  if (arabic) {
    if (action === "read") return executing ? "يقرأ" : "قرأ";
    if (action === "create") return executing ? "ينشئ" : "أنشأ";
    if (action === "delete") return executing ? "يحذف" : "حذف";
    return executing ? "يعدّل" : "عدّل";
  }
  if (action === "read") return executing ? "Reading" : "Read";
  if (action === "create") return executing ? "Creating" : "Created";
  if (action === "delete") return executing ? "Deleting" : "Deleted";
  return executing ? "Editing" : "Edited";
}

/**
 * Single-file edits/reads arrive with a group `displayLabel` (e.g. "Changed 1 file"), which must NOT
 * suppress the rich file row (action verb + language badge + compact path + `+N -M` diff counts).
 */
export function shouldRenderRichFileRow(input: {
  readonly entryFilePath: string | null;
  readonly compactFilePath: string | null;
  readonly fileChangeSummary: ActivityFileChangeSummary | null;
  readonly expanded: boolean;
}): boolean {
  return Boolean(
    input.entryFilePath && input.compactFilePath && input.fileChangeSummary && !input.expanded,
  );
}

/** Compact inline +additions / -deletions diff indicator for edited and created files. */
export function FileDiffCounts({
  additions,
  deletions,
}: {
  readonly additions: number | null;
  readonly deletions: number | null;
}) {
  if (additions === null && deletions === null) return null;
  if ((additions ?? 0) === 0 && (deletions ?? 0) === 0) return null;
  return (
    <span
      dir="ltr"
      data-nish-diff-counts=""
      className="inline-flex shrink-0 items-center gap-1 font-mono text-[11px] font-medium tabular-nums"
    >
      {(additions ?? 0) > 0 ? <span className="text-diff-addition">+{additions}</span> : null}
      {(deletions ?? 0) > 0 ? <span className="text-diff-deletion">-{deletions}</span> : null}
    </span>
  );
}
