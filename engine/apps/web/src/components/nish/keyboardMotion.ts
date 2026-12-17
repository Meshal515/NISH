/**
 * The composer travels with the phone's keyboard.
 *
 * Opening: the Android shell keeps the page at full height until the keyboard has arrived and
 * announces it with `__nishKeyboard(devicePixels, ms)`; the composer and the end of the chat slide up
 * next to it, and the page's real resize at the end changes nothing the eye can see.
 * Closing: the page grows at once, behind the keyboard, and the same pieces slide down with it.
 */

type KeyboardWindow = Window & {
  __nishKeyboard?: (devicePixels: number, ms: number) => void;
  NishNative?: { composerFocus?: (focused: boolean) => void };
};
const native = () => (window as KeyboardWindow).NishNative;

/** Android's own curve for the keyboard. */
const EASING = "cubic-bezier(0.2, 0, 0, 1)";
const CLOSE_MS = 240;
/** Smaller changes are a browser bar or a suggestion strip, not a keyboard. */
const KEYBOARD_MIN = 120;
const COMPOSER = '[data-chat-composer-overlay="true"]';

/** On <html> while a keyboard takes the bottom of the screen: the bottom bar gives up its room. */
const OPEN = "data-nish-keyboard";

const lists = () => [...document.querySelectorAll<HTMLElement>(".messages-timeline-scroll")];
const distanceToEnd = (list: HTMLElement) =>
  list.scrollHeight - list.scrollTop - list.clientHeight;

/** Pieces that stand on the bottom edge. The chat counts only while it shows its end. */
function standing(): HTMLElement[] {
  return [
    ...document.querySelectorAll<HTMLElement>(`${COMPOSER}, [data-scroll-to-end]`),
    // The list itself, not its content: moving the content would shorten the scroll and undo the move.
    ...lists().filter((list) => list.scrollHeight > list.clientHeight + 1 && distanceToEnd(list) < 48),
  ].filter((piece) => piece.offsetParent !== null);
}

const composerBottom = () =>
  document.querySelector("[data-chat-composer-surface]")?.getBoundingClientRect().bottom ?? 0;

const typing = () => {
  const field = document.activeElement;
  return field instanceof HTMLElement && (field.isContentEditable || field.matches("input, textarea"));
};

export function followKeyboard(): () => void {
  const root = document.documentElement;
  let height = window.innerHeight;
  let width = window.innerWidth;
  let tallest = height;
  let running: Animation[] = [];
  let timeout = 0;

  const stop = () => {
    window.clearTimeout(timeout);
    for (const animation of running) animation.cancel();
    running = [];
  };

  const slide = (from: number, to: number, ms: number) => {
    if (ms <= 0 || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    // `translate` composes with the transforms these pieces already use.
    running = standing().map((piece) =>
      piece.animate([{ translate: `0 ${from}px` }, { translate: `0 ${to}px` }], {
        duration: ms,
        easing: EASING,
        fill: to === 0 ? "none" : "forwards",
      }),
    );
  };

  const onResize = () => {
    const grown = window.innerHeight - height;
    const turned = window.innerWidth !== width;
    height = window.innerHeight;
    width = window.innerWidth;
    tallest = turned ? height : Math.max(tallest, height);
    stop();
    const open = !turned && typing() && tallest - height > KEYBOARD_MIN;
    if (grown < 0) {
      root.toggleAttribute(OPEN, open);
      // The list would find its end a frame later, which shows as a blink.
      for (const list of lists()) {
        if (distanceToEnd(list) + grown < 48) list.scrollTop = list.scrollHeight;
      }
      return;
    }
    const before = composerBottom() - grown;
    root.toggleAttribute(OPEN, open);
    // Closed by hand, the keyboard leaves the caret behind, and the next tap anywhere would bring it back.
    const field = document.activeElement;
    if (!open && !turned && grown >= KEYBOARD_MIN && field instanceof HTMLElement && field.closest(COMPOSER)) {
      field.blur();
    }
    if (!turned && grown >= KEYBOARD_MIN) slide(before - composerBottom(), 0, CLOSE_MS);
  };

  const tellFocus = () => {
    native()?.composerFocus?.(document.activeElement?.closest(COMPOSER) != null);
  };
  // Focus passes through <body> between two fields.
  const onFocusOut = () => queueMicrotask(tellFocus);

  // A tap on one of the composer's own buttons leaves the caret, and so the keyboard, where they are: losing them for a
  // moment makes the whole screen drop and come back. `mousedown` is where a tap moves the focus.
  const keepCaret = (event: MouseEvent) => {
    if (!root.hasAttribute(OPEN)) return;
    const button = event.target instanceof Element ? event.target.closest("button, [role=button]") : null;
    const composer = button?.closest(COMPOSER);
    if (composer && typing() && composer.contains(document.activeElement)) event.preventDefault();
  };
  // Only a tap on the writing itself opens the keyboard. A button, a closing menu or a finished reply that hands the
  // caret back to the composer does not.
  let wroteAt = -Infinity;
  const onPointerDown = (event: PointerEvent) => {
    const target = event.target instanceof Element ? event.target : null;
    const writing =
      target?.closest("[data-chat-composer-surface]") && !target.closest("button, [role=button], a");
    wroteAt = writing ? performance.now() : -Infinity;
  };
  const refuseCaret = (event: FocusEvent) => {
    const field = event.target;
    if (!(field instanceof HTMLElement) || !field.isContentEditable || !field.closest(COMPOSER)) return;
    if (root.hasAttribute(OPEN) || performance.now() - wroteAt < 1000) return;
    field.blur();
  };
  if (window.matchMedia("(hover: none) and (pointer: coarse)").matches) {
    document.addEventListener("mousedown", keepCaret, true);
    document.addEventListener("pointerdown", onPointerDown, true);
    document.addEventListener("focusin", refuseCaret);
  }

  const page = window as KeyboardWindow;
  page.__nishKeyboard = (devicePixels, ms) => {
    stop();
    const before = composerBottom();
    root.setAttribute(OPEN, "");
    slide(before - composerBottom(), -devicePixels / window.devicePixelRatio, ms);
    // A resize that never comes must not leave the composer in the air.
    timeout = window.setTimeout(() => {
      stop();
      root.toggleAttribute(OPEN, tallest - window.innerHeight > KEYBOARD_MIN);
    }, ms + 600);
  };
  window.addEventListener("resize", onResize);
  document.addEventListener("focusin", tellFocus);
  document.addEventListener("focusout", onFocusOut);
  return () => {
    stop();
    root.removeAttribute(OPEN);
    delete page.__nishKeyboard;
    window.removeEventListener("resize", onResize);
    document.removeEventListener("focusin", tellFocus);
    document.removeEventListener("mousedown", keepCaret, true);
    document.removeEventListener("pointerdown", onPointerDown, true);
    document.removeEventListener("focusin", refuseCaret);
    document.removeEventListener("focusout", onFocusOut);
  };
}
