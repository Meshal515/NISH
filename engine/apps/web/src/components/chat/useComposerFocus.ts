import type { ComposerHandleRef } from "../../composerHandleContext";
import { useStableCallback } from "../../hooks/useStableCallback";
import { useOwnerWindow } from "../../lib/ownerWindow";
import { isModelPickerOpen } from "../../modelPickerVisibility";
import { isNishPhoneWindow } from "../nish/phoneEnv";

// Kept out of ChatView: a compiler-memoized closure there pins its render's scope, which pins the
// previous render's, so every thread copy ChatView showed stayed alive until it unmounted.
export function useComposerFocus(composerRef: ComposerHandleRef) {
  const view = useOwnerWindow();
  const focusComposer = useStableCallback(() => {
    composerRef.current?.focusAtEnd();
  });
  const scheduleComposerFocus = useStableCallback(() => {
    const isTouchPhone =
      isNishPhoneWindow(view) ||
      (typeof view.matchMedia === "function" && view.matchMedia("(pointer: coarse)").matches);
    // On phones, never summon the software keyboard when the user taps a toolbar, picker, or
    // control button; only preserve focus if the composer editor is already focused.
    if (isTouchPhone) {
      const active = view.document.activeElement;
      if (!active || !active.closest('[data-testid="composer-editor"]')) return;
    }
    view.requestAnimationFrame(() => {
      // The model picker stays open through its own changes, so it keeps focus.
      if (!isModelPickerOpen(view.document)) focusComposer();
    });
  });
  return { focusComposer, scheduleComposerFocus };
}
