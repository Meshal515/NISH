import { useLayoutEffect, useRef } from "react";

import type { ProviderInstanceEntry } from "../../providerInstances";
import { accountColour } from "./family";

/** The chat wears the colour of the account that will answer: send, live marks, the caret, switches. */
export function NishAccountTint(props: {
  readonly entries: ReadonlyArray<ProviderInstanceEntry>;
  readonly instanceId: string;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const entry = props.entries.find((candidate) => candidate.instanceId === props.instanceId);
  const colour = entry ? accountColour(props.entries, entry) : null;
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- the colour belongs to the chat column, an ancestor this part does not render
  useLayoutEffect(() => {
    const column = ref.current?.closest<HTMLElement>("[data-chat-column]");
    if (!column || !colour) return;
    column.style.setProperty("--nish-account", colour);
    return () => void column.style.removeProperty("--nish-account");
  }, [colour]);
  return <span ref={ref} hidden />;
}
