import { type ReactNode, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

/**
 * NISH on a phone: the model and effort chip sits in the strip above the composer (beside project · branch ·
 * permissions), not inside it. The composer renders its own controls through this, so they keep every state and
 * handler; only where they are drawn moves. Until the strip is there (a chat with no strip), they stay in place.
 */
export function NishModelSlot(props: { readonly children: ReactNode }) {
  const anchor = useRef<HTMLSpanElement>(null);
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- finds the strip's slot, which ChatView renders beside the composer
  useLayoutEffect(() => {
    const shell = anchor.current?.closest('[data-slot="composer-shell"]');
    const found = shell?.querySelector<HTMLElement>("[data-nish-model-slot]") ?? null;
    setSlot(found);
  });
  return (
    <>
      <span ref={anchor} hidden />
      {slot ? createPortal(props.children, slot) : props.children}
    </>
  );
}
