import type { ReactNode } from "react";

import type { AppModelOption } from "../../modelSelection";
import type { ProviderInstanceEntry } from "../../providerInstances";
import { ProviderInstanceIcon } from "../chat/ProviderInstanceIcon";
import { NishIcon } from "./icons";
import { isArabic } from "./text";

/**
 * The phone composer's model control, beside +: the provider's mark, the model's short name and
 * its effort. Tapping it opens NISH's model sheet; the sheet itself owns accounts and effort.
 */
export function NishModelChip(props: {
  readonly entry: ProviderInstanceEntry | undefined;
  readonly models: ReadonlyArray<AppModelOption> | undefined;
  readonly model: string;
  readonly effort: ReactNode;
  readonly open: boolean;
  readonly disabled: boolean;
  readonly onOpen: () => void;
}) {
  const option = props.models?.find((candidate) => candidate.slug === props.model);
  const name = option?.shortName ?? option?.name ?? props.model ?? props.entry?.displayName;
  const label = isArabic ? `النموذج: ${name}` : `Model: ${name}`;
  return (
    <button
      type="button"
      data-nish-model-chip
      aria-label={label}
      aria-haspopup="dialog"
      aria-expanded={props.open}
      disabled={props.disabled}
      onClick={props.onOpen}
      className="nish-model-chip order-first flex h-9 min-w-0 max-w-[11.5rem] shrink items-center gap-1.5 rounded-full ps-1.5 pe-2.5 text-[13px] font-medium text-foreground/90 outline-none transition-[background-color,scale] duration-150 active:scale-[0.97] focus-visible:ring-2 focus-visible:ring-foreground/30 disabled:opacity-50 motion-reduce:transition-none"
    >
      <span className="grid size-6 shrink-0 place-items-center rounded-full bg-[var(--nish-raised)]">
        {props.entry ? (
          <ProviderInstanceIcon
            driverKind={props.entry.driverKind}
            displayName={props.entry.displayName}
            showBadge={false}
          />
        ) : null}
      </span>
      <span dir="auto" className="min-w-0 truncate">
        {name}
      </span>
      {props.effort ? (
        <span className="flex shrink-0 items-center text-muted-foreground [&_svg]:size-3.5">
          {props.effort}
        </span>
      ) : null}
      <NishIcon name="fwd" className="size-3 shrink-0 rotate-90 text-muted-foreground" />
    </button>
  );
}
