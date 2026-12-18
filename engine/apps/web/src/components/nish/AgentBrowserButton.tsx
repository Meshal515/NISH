import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import type { EnvironmentId, ThreadId } from "@t3tools/contracts";
import { useNavigate } from "@tanstack/react-router";
import { GlobeIcon } from "lucide-react";

import { cn } from "../../lib/utils";
import { useThreadPreviewState } from "../../previewStateStore";
import { useRightPanelStore } from "../../rightPanelStore";
import { buildThreadRouteParams } from "../../threadRoutes";
import { usePreviewSession } from "../preview/usePreviewSession";
import { nishText } from "./text";

function openTabOf(state: ReturnType<typeof useThreadPreviewState>): string | null {
  const open = Object.values(state.sessions).filter((s) => !state.closingTabIds.has(s.tabId));
  if (open.length === 0) return null;
  return state.activeTabId && state.sessions[state.activeTabId]
    ? state.activeTabId
    : (open.at(-1)?.tabId ?? null);
}

/**
 * The browser one agent is using, on that agent's own row: each agent has its own. Nothing when
 * it has none open. Another agent's browser opens in that agent's chat.
 */
export function NishAgentBrowserButton(props: {
  readonly environmentId: EnvironmentId;
  readonly threadId: ThreadId;
  readonly current?: boolean;
  readonly compact?: boolean;
}) {
  const navigate = useNavigate();
  const ref = scopeThreadRef(props.environmentId, props.threadId);
  usePreviewSession(ref);
  const tabId = openTabOf(useThreadPreviewState(ref));
  if (!tabId) return null;
  return (
    <button
      type="button"
      data-nish-agent-browser=""
      data-nish-team-action=""
      aria-label={nishText.browser}
      className={cn(
        "inline-flex shrink-0 touch-manipulation items-center justify-center gap-1.5 rounded-full border text-xs text-foreground outline-none transition-colors focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-foreground/30",
        props.compact ? "size-8" : "h-9 px-3",
      )}
      onClick={(event) => {
        event.stopPropagation();
        useRightPanelStore.getState().openBrowser(ref, tabId);
        if (!props.current) {
          void navigate({ to: "/$environmentId/$threadId", params: buildThreadRouteParams(ref) });
        }
      }}
    >
      <GlobeIcon aria-hidden className="size-3.5" />
      {props.compact ? null : <span>{nishText.browser}</span>}
    </button>
  );
}
