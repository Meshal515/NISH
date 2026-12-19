import type { ReactNode } from "react";

import { normalizeProviderAccentColor } from "@t3tools/client-runtime/state/provider-instance-display";

import type { AppModelOption } from "../../modelSelection";
import type { ProviderInstanceEntry } from "../../providerInstances";
import { ProviderInstanceIcon } from "../chat/ProviderInstanceIcon";
import { NishIcon } from "./icons";
import { isArabic } from "./text";

/**
 * The phone composer's model control, above the field: the model opens accounts and models, the effort
 * beside it opens how hard to think. Two targets, so neither is changed on the way to the other.
 */
export function NishModelChip(props: {
  readonly entry: ProviderInstanceEntry | undefined;
  readonly models: ReadonlyArray<AppModelOption> | undefined;
  readonly model: string;
  readonly effort: ReactNode;
  readonly open: "model" | "effort" | null;
  readonly disabled: boolean;
  readonly onOpen: (part: "model" | "effort") => void;
}) {
  const option = props.models?.find((candidate) => candidate.slug === props.model);
  const name = option?.shortName ?? option?.name ?? props.model ?? props.entry?.displayName;
  const accent = normalizeProviderAccentColor(props.entry?.accentColor);
  const part =
    "flex h-full min-w-0 items-center gap-1.5 outline-none transition-[background-color] duration-150 active:bg-foreground/10 focus-visible:rounded-full focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-foreground/30 disabled:opacity-50";
  return (
    <div
      data-nish-model-chip
      className="nish-model-chip order-first flex h-9 min-w-0 max-w-full items-center overflow-hidden rounded-full text-[13px]"
    >
      <button
        type="button"
        data-nish-model
        aria-label={isArabic ? `النموذج: ${name}` : `Model: ${name}`}
        aria-haspopup="dialog"
        aria-expanded={props.open === "model"}
        disabled={props.disabled}
        onClick={() => props.onOpen("model")}
        className={`${part} ps-2.5 font-medium text-foreground ${props.effort ? "pe-1.5" : "pe-3"}`}
      >
        {/* The name first, in its account's colour when it has one; the logo after it, alone. */}
        <span dir="auto" className="min-w-0 truncate" style={{ color: accent }}>
          {name}
        </span>
        {props.entry ? (
          <ProviderInstanceIcon
            driverKind={props.entry.driverKind}
            displayName={props.entry.displayName}
            acpRegistryAgentId={props.entry.acpRegistryAgentId}
            acpRegistryIconUrl={props.entry.acpRegistryIconUrl}
            showBadge={false}
          />
        ) : null}
      </button>
      {props.effort ? (
        <button
          type="button"
          data-nish-effort
          aria-label={isArabic ? "مستوى التفكير والسرعة" : "Thinking and speed"}
          aria-haspopup="dialog"
          aria-expanded={props.open === "effort"}
          disabled={props.disabled}
          onClick={() => props.onOpen("effort")}
          className={`${part} shrink-0 ps-1.5 pe-2.5 text-muted-foreground [&_svg]:size-3.5`}
        >
          {props.effort}
          <NishIcon name="fwd" className="size-3 shrink-0 -rotate-90 rtl:rotate-90" />
        </button>
      ) : null}
    </div>
  );
}
