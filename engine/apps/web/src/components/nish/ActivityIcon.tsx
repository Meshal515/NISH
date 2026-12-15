import type { ReactNode } from "react";

import type { WorkEntryIconName } from "../chat/TimelineToolActivityIcon";

/**
 * What the agent is doing, as a small moving drawing: the part that moves is the part that does the
 * work (the scan line reads, the pen writes, the lens looks). One family: 24px grid, 1.8 stroke.
 * Every row draws with them (T3's WorkEntryIcon falls back here); only a live row lets one move, and it pauses
 * off screen, in the background and with reduced motion.
 */
const DRAWINGS: Partial<Record<WorkEntryIconName, ReactNode>> = {
  // paths inside the mind light up in turn
  brain: (
    <>
      <path d="M12 4.5C9.5 3 6.5 4.4 6.5 7.3 4.2 7.8 3.6 11 5.2 12.6 3.8 14.8 5.2 17.6 7.6 17.6 8 20 10.7 20.6 12 19zM12 4.5c2.5-1.5 5.5-.1 5.5 2.8 2.3.5 2.9 3.7 1.3 5.3 1.4 2.2 0 5-2.4 5-.4 2.4-3.1 3-4.4 1.4z" />
      <path data-part="glow" d="M8.5 9.5l2 1.5" />
      <path data-part="glow" data-turn="2" d="M15.5 9.5l-2 1.5" />
      <path data-part="glow" data-turn="3" d="M9 14.5l1.8-1M15 14.5l-1.8-1" />
    </>
  ),
  // a line scans down the page
  eye: (
    <>
      <path d="M6 3h8l4 4v14H6zM14 3v4h4" />
      <path data-part="scan" d="M8.5 10h7" />
    </>
  ),
  // the pen moves, the line under it grows
  "square-pen": (
    <>
      <path data-part="pen" d="M15.5 4.5l4 4L10 18l-4.8.8L6 14z" />
      <path data-part="grow" d="M4 21.5h13" />
    </>
  ),
  // the lens looks around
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
  // the prompt waits with a blinking cursor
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
  // the branch's commit travels to the trunk
  "pull-request": (
    <>
      <path d="M7 8v8M17 16v-5l-3-3h-3" />
      <circle cx="7" cy="5.5" r="2.5" />
      <circle cx="7" cy="18.5" r="2.5" />
      <circle data-part="glow" cx="17" cy="18.5" r="2.5" />
    </>
  ),
  // another agent: its eyes look about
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
};

export const hasActivityDrawing = (name: WorkEntryIconName | undefined): name is WorkEntryIconName =>
  name !== undefined && name in DRAWINGS;

export function NishActivityIcon({
  name,
  className = "size-[18px] text-foreground",
}: {
  readonly name: WorkEntryIconName;
  readonly className?: string;
}) {
  return (
    <svg
      aria-hidden
      viewBox="0 0 24 24"
      data-nish-activity={name}
      className={className}
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {DRAWINGS[name]}
    </svg>
  );
}
