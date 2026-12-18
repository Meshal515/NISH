import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import type { EnvironmentId, ThreadId } from "@t3tools/contracts";
import { useNavigate } from "@tanstack/react-router";
import { GlobeIcon } from "lucide-react";
import type { ReactNode } from "react";

import { useThreadPreviewState } from "../../previewStateStore";
import { useRightPanelStore } from "../../rightPanelStore";
import { buildThreadRouteParams } from "../../threadRoutes";
import { usePreviewSession } from "../preview/usePreviewSession";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";
import { nishText } from "./text";

function openTabOf(state: ReturnType<typeof useThreadPreviewState>): string | null {
  const open = Object.values(state.sessions).filter((s) => !state.closingTabIds.has(s.tabId));
  if (open.length === 0) return null;
  return state.activeTabId && state.sessions[state.activeTabId]
    ? state.activeTabId
    : (open.at(-1)?.tabId ?? null);
}

/** A bare icon in the team: no outline, its name on hover and to screen readers. */
export function NishTeamIcon(props: {
  readonly label: string;
  readonly disabled?: boolean;
  readonly onClick: () => void;
  readonly children: ReactNode;
  readonly attrs?: Record<`data-${string}`, string>;
}) {
  return (
    <Tooltip>
      <TooltipTrigger
        delay={300}
        render={
          <button
            type="button"
            {...props.attrs}
            data-nish-team-icon=""
            aria-label={props.label}
            disabled={props.disabled}
            className="inline-flex size-9 shrink-0 touch-manipulation items-center justify-center rounded-full text-foreground outline-none transition-colors focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-foreground/30 disabled:opacity-45 pointer-coarse:size-11"
            onClick={(event) => {
              event.stopPropagation();
              props.onClick();
            }}
          />
        }
      >
        {props.children}
      </TooltipTrigger>
      <TooltipPopup side="top">{props.label}</TooltipPopup>
    </Tooltip>
  );
}

/**
 * The browser one agent is using, on that agent's own row: each agent has its own. Nothing when
 * it has none open. Another agent's browser opens in that agent's chat.
 */
export function NishAgentBrowserButton(props: {
  readonly environmentId: EnvironmentId;
  readonly threadId: ThreadId;
  readonly current?: boolean;
}) {
  const navigate = useNavigate();
  const ref = scopeThreadRef(props.environmentId, props.threadId);
  usePreviewSession(ref);
  const tabId = openTabOf(useThreadPreviewState(ref));
  if (!tabId) return null;
  return (
    <NishTeamIcon
      label={nishText.browser}
      attrs={{ "data-nish-agent-browser": "" }}
      onClick={() => {
        useRightPanelStore.getState().openBrowser(ref, tabId);
        if (!props.current) {
          void navigate({ to: "/$environmentId/$threadId", params: buildThreadRouteParams(ref) });
        }
      }}
    >
      <GlobeIcon aria-hidden className="size-4" />
    </NishTeamIcon>
  );
}
