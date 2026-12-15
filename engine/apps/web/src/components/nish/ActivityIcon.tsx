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
