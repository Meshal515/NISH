import { useNavigate } from "@tanstack/react-router";
import {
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
import { isArabic, nishDir } from "./text";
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
  const className = cn("size-[19px] shrink-0", active ? "text-foreground" : "text-muted-foreground");
  switch (icon) {
    case "browser":
      return <Globe2Icon className={className} />;
    case "files":
      return <FolderTreeIcon className={className} />;
    case "changes":
      return <GitCompareArrowsIcon className={className} />;
    case "terminal":
      return <TerminalIcon className={className} />;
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
export function NishTopBar(props: {
  readonly children: ReactNode;
  readonly panels?: ReadonlyArray<NishTopBarPanelItem>;
}) {
  const navigate = useNavigate();
  const hasActivePanel = Boolean(props.panels?.some((panel) => panel.active));

  return (
    <div data-nish-topbar dir={nishDir} className="flex w-full min-w-0 items-center gap-1.5 px-2.5">
      <SidebarTrigger className={BUTTON} />
      <div className="flex min-w-0 flex-1 items-center justify-center px-1">{props.children}</div>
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
            <MenuPopup align="end" side="bottom" dir={nishDir} data-nish-tools-menu="" className="min-w-60">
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
                      <span className="block text-xs text-muted-foreground">{panel.disabledReason}</span>
                    ) : null}
                  </span>
                  {panel.active ? (
                    <span className="shrink-0 text-xs text-[#15803D] dark:text-[#7ED8A0]">
                      {isArabic ? "نشط" : "Live"}
                    </span>
                  ) : panel.subtitle ? (
                    <span dir="ltr" className="max-w-28 shrink-0 truncate text-xs text-muted-foreground">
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
