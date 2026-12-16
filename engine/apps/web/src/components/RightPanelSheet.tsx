import { T } from "gt-react";
import { createContext, type ReactNode } from "react";

import { Sheet, SheetHeader, SheetPopup, SheetTitle } from "./ui/sheet";

/** Closes the panel from inside it: on a phone it covers the chat, so it carries its own way back. */
export const PanelBackCtx = createContext<(() => void) | null>(null);

export function RightPanelSheet(props: {
  animationDurationMs: number;
  children: ReactNode;
  open: boolean;
  onClose: () => void;
}) {
  return (
    <Sheet
      open={props.open}
      onOpenChange={(open, eventDetails) => {
        if (open) return;
        // Base UI's dismiss handler fires on held Esc repeats after a nested popup closes.
        if (eventDetails.reason === "escape-key" && eventDetails.event.repeat) {
          return eventDetails.cancel();
        }
        props.onClose();
      }}
    >
      <SheetPopup
        transitionDurationMs={props.animationDurationMs}
        side="right"
        showCloseButton={false}
        keepMounted
        className="w-[min(42vw,28rem)] min-w-80 max-w-[28rem] max-[760px]:w-full max-[760px]:min-w-0 max-[760px]:max-w-none max-[760px]:border-0 [[data-nish-phone-app]_&]:w-full [[data-nish-phone-app]_&]:min-w-0 [[data-nish-phone-app]_&]:max-w-none [[data-nish-phone-app]_&]:border-0 wco:mt-(--workspace-topbar-height) wco:h-[calc(100%-var(--workspace-topbar-height))] wco:max-h-[calc(100%-var(--workspace-topbar-height))]"
      >
        <SheetHeader className="sr-only">
          <SheetTitle>
            <T>Workspace panel</T>
          </SheetTitle>
        </SheetHeader>
        <PanelBackCtx value={props.onClose}>{props.children}</PanelBackCtx>
      </SheetPopup>
    </Sheet>
  );
}
