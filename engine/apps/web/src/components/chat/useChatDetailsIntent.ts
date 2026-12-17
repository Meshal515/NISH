import { useState } from "react";

import type { ThreadPanelPresentation } from "../../rightPanelLayout";

export interface ChatDetailsIntent {
  open: boolean;
  setOpen: (next: boolean, presentation: ThreadPanelPresentation) => void;
}

/** A disclosure, not a saved tab: only an explicit action opens details in this mounted chat. */
export function useChatDetailsIntent(
  threadKey: string | null,
  activePanelKey: string | null,
): ChatDetailsIntent & {
  observePresentation: (presentation: ThreadPanelPresentation) => void;
} {
  const [intent, setIntent] = useState<{
    threadKey: string | null;
    activePanelKey: string | null;
    presentation: ThreadPanelPresentation | null;
  }>({ threadKey, activePanelKey, presentation: null });
  const changedThread = intent.threadKey !== threadKey;
  const newlyOpenedPanel = activePanelKey !== null && intent.activePanelKey !== activePanelKey;
  // Opening a different right-panel surface dismisses a popover, not an inline card.
  const presentation =
    changedThread || (newlyOpenedPanel && intent.presentation === "popover")
      ? null
      : intent.presentation;
  if (changedThread || intent.activePanelKey !== activePanelKey) {
    setIntent({ threadKey, activePanelKey, presentation });
  }
  return {
    open: threadKey !== null && presentation !== null,
    observePresentation: (mode) => {
      // Layout can replace the inline card with a popup (or back) without a new user click.
      if (!changedThread && intent.activePanelKey === activePanelKey && presentation && mode !== presentation) {
        setIntent({ threadKey, activePanelKey, presentation: mode });
      }
    },
    setOpen: (next, mode) => {
      if (threadKey === null) return;
      setIntent({ threadKey, activePanelKey, presentation: next ? mode : null });
    },
  };
}
