import { useComposerDraftStore, type ComposerThreadTarget } from "../../composerDraftStore";
import { cn } from "../../lib/utils";
import type { ProviderInteractionMode } from "@t3tools/contracts";
import { NishIcon } from "./icons";
import { isArabic } from "./text";

/** Plan first, then build. The engine supports it; upstream has no button for it. */
export function NishPlanToggle(props: {
  readonly target: ComposerThreadTarget;
  readonly threadMode: ProviderInteractionMode | undefined;
}) {
  const draftMode = useComposerDraftStore(
    (store) => store.getComposerDraft(props.target)?.interactionMode ?? null,
  );
  const setMode = useComposerDraftStore((store) => store.setInteractionMode);
  const planning = (draftMode ?? props.threadMode) === "plan";
  return (
    // On a phone this shows only while planning; the + sheet turns it on.
    <button
      type="button"
      data-nish-plan-toggle=""
      aria-label={isArabic ? "خطّط أولًا" : "Plan first"}
      aria-pressed={planning}
      onClick={() => setMode(props.target, planning ? "default" : "plan")}
      className={cn(
        "flex h-8 shrink-0 items-center gap-1.5 rounded-full border px-2.5 text-[13px] outline-none transition-[background-color,border-color,color] duration-200 focus-visible:ring-2 focus-visible:ring-foreground/30 motion-reduce:transition-none",
        planning
          ? "border-[var(--nish-edge)] bg-[var(--nish-raised)] text-foreground"
          : "border-transparent text-muted-foreground max-sm:hidden",
      )}
    >
      <NishIcon name="flow" className="size-4" />
      <span>
        {isArabic ? "خطّط أولًا" : "Plan first"}
      </span>
    </button>
  );
}
