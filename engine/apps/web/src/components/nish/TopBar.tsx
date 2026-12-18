import { useNavigate } from "@tanstack/react-router";
import {
  BotIcon,
  FolderTreeIcon,
  GitCompareArrowsIcon,
  Globe2Icon,
  LayoutPanelLeftIcon,
  MessagesSquareIcon,
  SlidersHorizontalIcon,
  TerminalIcon,
} from "lucide-react";
import type { ReactNode } from "react";

import { cn } from "../../lib/utils";
import { Menu, MenuItem, MenuPopup, MenuTrigger } from "../ui/menu";
import { SidebarTrigger } from "../ui/sidebar";
import { NishIcon } from "./icons";
import { isArabic, nishDir, nishText } from "./text";
import { shellText as t } from "./textShell";

const BUTTON =
  "relative grid size-11 shrink-0 place-items-center rounded-full outline-none transition-[background-color,scale] duration-200 active:scale-95 active:bg-[var(--nish-raised)] focus-visible:ring-2 focus-visible:ring-foreground/30 motion-reduce:transition-none";

export type NishTopBarPanelIcon =
  | "browser"
  | "files"
  | "changes"
  | "terminal"
  | "details"
  | "side"
  | "agents"
  | "panels";

export interface NishTopBarPanelItem {
  readonly id?: string;
  readonly label: string;
  readonly subtitle?: string | null;
  readonly icon?: NishTopBarPanelIcon;
  readonly active?: boolean;
  readonly pulse?: boolean;
  /** Why it cannot run yet; the item stays in the list and says so. */
  readonly disabledReason?: string | null;
  readonly run: () => void;
}

function PanelItemIcon({
  icon,
  active,
}: {
  readonly icon?: NishTopBarPanelIcon | undefined;
  readonly active?: boolean | undefined;
}) {
  const className = cn(
    "size-[19px] shrink-0",
    active ? "text-foreground" : "text-muted-foreground",
  );
  switch (icon) {
    case "browser":
      return <Globe2Icon className={className} />;
    case "files":
      return <FolderTreeIcon className={className} />;
    case "changes":
      return <GitCompareArrowsIcon className={className} />;
    case "terminal":
      return <TerminalIcon className={className} />;
    case "agents":
      return <BotIcon className={className} />;
    case "side":
      return <MessagesSquareIcon className={className} />;
    case "details":
      return <SlidersHorizontalIcon className={className} />;
    case "panels":
    default:
      return <LayoutPanelLeftIcon className={className} />;
  }
}

/**
 * The phone's top bar: drawer trigger, the chat's title, workspace tools menu, and usage bars.
 * The usage bars button keeps its original icon and placement.
 */
/** Something running on its own: agents, background commands or the browser. */
export interface NishLiveWork {
  readonly id: string;
  readonly label: string;
  readonly count: number;
  readonly attention: boolean;
  readonly run: () => void;
}

export function NishTopBar(props: {
  readonly children: ReactNode;
  readonly panels?: ReadonlyArray<NishTopBarPanelItem>;
  readonly live?: ReadonlyArray<NishLiveWork>;
}) {
  const live = props.live ?? [];
  const navigate = useNavigate();
  const hasActivePanel = Boolean(props.panels?.some((panel) => panel.active));

  return (
    <div data-nish-topbar dir={nishDir} className="flex w-full min-w-0 items-center gap-1.5 px-2.5">
      <SidebarTrigger className={BUTTON} />
      <div className="flex min-w-0 flex-1 items-center justify-center px-1">{props.children}</div>
      <NishLiveWorkPill live={live} />
      {props.panels && props.panels.length > 0 ? (
        <>
          <Menu>
            <MenuTrigger className={BUTTON} aria-label={t.more} data-nish-topbar-more="">
              <NishIcon name="more" className="size-5" />
              {hasActivePanel ? (
                <span
                  aria-hidden
                  className="pointer-events-none absolute top-2.5 end-2.5 size-2 rounded-full bg-[#7ED8A0] ring-2 ring-background"
                />
              ) : null}
            </MenuTrigger>
            <MenuPopup
              align="end"
              side="bottom"
              dir={nishDir}
              data-nish-tools-menu=""
              className="min-w-60"
            >
              {props.panels.map((panel) => (
                <MenuItem
                  key={panel.id ?? panel.label}
                  data-nish-tools-item={panel.id ?? panel.icon ?? "item"}
                  onClick={panel.run}
                  disabled={Boolean(panel.disabledReason)}
                  className="gap-3"
                >
                  <PanelItemIcon icon={panel.icon} active={panel.active} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate">{panel.label}</span>
                    {panel.disabledReason ? (
                      <span className="block text-xs text-muted-foreground">
                        {panel.disabledReason}
                      </span>
                    ) : null}
                  </span>
                  {panel.active ? (
                    <span className="shrink-0 text-xs text-[#15803D] dark:text-[#7ED8A0]">
                      {isArabic ? "نشط" : "Live"}
                    </span>
                  ) : panel.subtitle ? (
                    <span
                      dir="ltr"
                      className="max-w-28 shrink-0 truncate text-xs text-muted-foreground"
                    >
                      {panel.subtitle}
                    </span>
                  ) : null}
                </MenuItem>
              ))}
            </MenuPopup>
          </Menu>
        </>
      ) : null}
      <button
        type="button"
        aria-label={t.usage}
        className={BUTTON}
        onClick={() => void navigate({ to: "/usage" })}
      >
        <NishIcon name="usage" className="size-[22px]" />
      </button>
    </div>
  );
}

/**
 * What runs on its own right now, in one pill: agents, commands left running, the browser. A tap
 * lists them; each opens where it runs. With nothing running, the team stays one tap away.
 */
export function NishLiveWorkPill(props: {
  readonly live: ReadonlyArray<NishLiveWork>;
  readonly onTeam?: (() => void) | undefined;
}) {
  const live = props.live;
  const attention = live.some((item) => item.attention);
  const total = live.reduce((sum, item) => sum + Math.max(item.count, 1), 0);
  if (live.length === 0) {
    return props.onTeam ? (
      <button
        type="button"
        data-nish-team-open=""
        aria-label={nishText.team}
        onClick={props.onTeam}
        className="grid size-9 shrink-0 place-items-center rounded-full outline-none transition-transform duration-150 active:scale-95 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-foreground/30 motion-reduce:transition-none"
      >
        <BotIcon aria-hidden className="size-4" />
      </button>
    ) : null;
  }
  return (
    <Menu>
      <MenuTrigger
        data-nish-live-work=""
        aria-label={`${nishText.workingNow}: ${total}`}
        className="flex h-9 shrink-0 items-center gap-1.5 rounded-full bg-[var(--nish-fill)] ps-2.5 pe-3 text-[13px] font-medium outline-none transition-[background-color,scale] duration-150 active:scale-95 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-foreground/30"
      >
        <span
          aria-hidden
          className={cn(
            "nish-live-dot size-2 rounded-full",
            attention ? "bg-amber-400" : "bg-[#7ED8A0]",
          )}
        />
        <span className="tabular-nums">{total}</span>
        <BotIcon aria-hidden className="size-4" />
      </MenuTrigger>
      <MenuPopup align="end" side="bottom" dir={nishDir} className="min-w-64">
        <p className="px-3 pt-2 pb-1 text-xs text-muted-foreground">{nishText.workingNow}</p>
        {live.map((item) => (
          <MenuItem key={item.id} onClick={item.run} className="gap-3">
            <PanelItemIcon
              icon={
                item.id === "browser" ? "browser" : item.id === "commands" ? "terminal" : "agents"
              }
              active
            />
            <span className="min-w-0 flex-1 truncate">
              <bdi>{item.label}</bdi>
            </span>
            {item.count > 0 ? (
              <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
                {item.count}
              </span>
            ) : null}
            {item.attention ? (
              <span className="shrink-0 text-xs text-amber-500">
                {isArabic ? "ينتظرك" : "Needs you"}
              </span>
            ) : null}
          </MenuItem>
        ))}
        {props.onTeam ? (
          <MenuItem onClick={props.onTeam}>
            <PanelItemIcon icon="agents" />
            <span className="min-w-0 flex-1 truncate">{nishText.team}</span>
          </MenuItem>
        ) : null}
      </MenuPopup>
    </Menu>
  );
}
