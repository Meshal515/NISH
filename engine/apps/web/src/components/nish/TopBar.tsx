import { useNavigate } from "@tanstack/react-router";
import {
  FolderTreeIcon,
  GitCompareArrowsIcon,
  Globe2Icon,
  LayoutPanelLeftIcon,
  SlidersHorizontalIcon,
  TerminalIcon,
} from "lucide-react";
import { useState, type ReactNode } from "react";

import { cn } from "../../lib/utils";
import { Sheet, SheetPopup, SheetTitle } from "../ui/sheet";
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
  | "panels";

export interface NishTopBarPanelItem {
  readonly id?: string;
  readonly label: string;
  readonly subtitle?: string | null;
  readonly icon?: NishTopBarPanelIcon;
  readonly active?: boolean;
  readonly pulse?: boolean;
  readonly run: () => void;
}

function PanelItemIcon({
  icon,
  active,
}: {
  readonly icon?: NishTopBarPanelIcon | undefined;
  readonly active?: boolean | undefined;
}) {
  switch (icon) {
    case "browser":
      return (
        <Globe2Icon
          className={cn("size-[19px] shrink-0", active ? "text-emerald-400" : "text-sky-400")}
        />
      );
    case "files":
      return <FolderTreeIcon className="size-[19px] shrink-0 text-amber-400" />;
    case "changes":
      return <GitCompareArrowsIcon className="size-[19px] shrink-0 text-violet-400" />;
    case "terminal":
      return <TerminalIcon className="size-[19px] shrink-0 text-emerald-400" />;
    case "details":
      return <SlidersHorizontalIcon className="size-[19px] shrink-0 text-foreground/80" />;
    case "panels":
    default:
      return <LayoutPanelLeftIcon className="size-[19px] shrink-0 text-muted-foreground" />;
  }
}

/**
 * The phone's top bar: drawer trigger, the chat's title, workspace tools sheet, and usage bars.
 * The usage bars button keeps its original icon and placement.
 */
export function NishTopBar(props: {
  readonly children: ReactNode;
  readonly panels?: ReadonlyArray<NishTopBarPanelItem>;
}) {
  const navigate = useNavigate();
  const [toolsOpen, setToolsOpen] = useState(false);
  const hasActivePanel = Boolean(props.panels?.some((panel) => panel.active));

  return (
    <div data-nish-topbar dir={nishDir} className="flex w-full min-w-0 items-center gap-1.5 px-2.5">
      <SidebarTrigger className={BUTTON} />
      <div className="flex min-w-0 flex-1 items-center justify-center px-1">{props.children}</div>
      {props.panels && props.panels.length > 0 ? (
        <>
          <button
            type="button"
            className={BUTTON}
            aria-label={t.more}
            aria-expanded={toolsOpen}
            data-nish-topbar-more=""
            onClick={() => setToolsOpen(true)}
          >
            <NishIcon name="more" className="size-5" />
            {hasActivePanel ? (
              <span
                aria-hidden
                className="pointer-events-none absolute top-2.5 end-2.5 size-2 rounded-full bg-emerald-400 ring-2 ring-background motion-safe:animate-status-pulse"
              />
            ) : null}
          </button>
          <Sheet open={toolsOpen} onOpenChange={setToolsOpen}>
            <SheetPopup
              side="bottom"
              showCloseButton={false}
              data-nish="sheet"
              data-nish-tools-sheet=""
              dir={nishDir}
              className="rounded-t-[28px] border-t border-border/60 bg-background px-4 pt-2.5 pb-[max(env(safe-area-inset-bottom),1.125rem)]"
            >
              <div className="mx-auto mb-3 h-1 w-9 rounded-full bg-foreground/20" aria-hidden />
              <SheetTitle className="px-1 pb-2.5 text-[13px] font-medium text-muted-foreground">
                {isArabic ? "أدوات المحادثة" : "Workspace tools"}
              </SheetTitle>
              <div className="flex flex-col gap-1">
                {props.panels.map((panel) => (
                  <button
                    key={panel.id ?? panel.label}
                    type="button"
                    data-nish-tools-item={panel.id ?? panel.icon ?? "item"}
                    onClick={() => {
                      setToolsOpen(false);
                      panel.run();
                    }}
                    className={cn(
                      "flex min-h-12 w-full touch-manipulation items-center gap-3.5 rounded-2xl px-3.5 py-2.5 text-start outline-none transition-[background-color,scale] duration-150 active:scale-[0.985] active:bg-[var(--nish-raised)] focus-visible:ring-2 focus-visible:ring-foreground/30",
                      panel.active ? "bg-[var(--nish-surface)]" : "hover:bg-[var(--nish-surface)]",
                    )}
                  >
                    <PanelItemIcon icon={panel.icon} active={panel.active} />
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span className="truncate text-[15px] font-medium text-foreground">
                        {panel.label}
                      </span>
                      {panel.subtitle ? (
                        <span
                          dir="ltr"
                          className="truncate text-start text-[12px] text-muted-foreground"
                        >
                          {panel.subtitle}
                        </span>
                      ) : null}
                    </span>
                    {panel.active ? (
                      <span className="inline-flex shrink-0 items-center gap-1.5 text-[11.5px] font-medium text-emerald-400">
                        <span
                          aria-hidden
                          className={cn(
                            "size-2 rounded-full bg-emerald-400",
                            panel.pulse && "motion-safe:animate-status-pulse",
                          )}
                        />
                        <span>{isArabic ? "نشط" : "Live"}</span>
                      </span>
                    ) : null}
                  </button>
                ))}
              </div>
            </SheetPopup>
          </Sheet>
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
