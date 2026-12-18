/**
 * The composer travels with the phone's keyboard. Opening: the shell keeps the page tall until the keyboard is there
 * and calls `__nishKeyboard(devicePixels, ms)`; the bottom pieces slide up with it. Closing: the page grows at once
 * behind the keyboard and the same pieces slide down. `__nishKeyboardGone()` says the keyboard has gone.
 */

type KeyboardWindow = Window & {
  __nishKeyboard?: (devicePixels: number, ms: number) => void;
  __nishKeyboardGone?: () => void;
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
/**
 * The screen's height without a keyboard, on <html>. What is laid out on the whole screen (the home, a side chat's
 * sheet) uses it rather than `dvh`, which follows the keyboard: following it squeezes them and makes them jump.
 */
const SCREEN = "--nish-screen";

const lists = () => [...document.querySelectorAll<HTMLElement>(".messages-timeline-scroll")];
const distanceToEnd = (list: HTMLElement) => list.scrollHeight - list.scrollTop - list.clientHeight;

/** Pieces that stand on the bottom edge. The chat counts only while it shows its end. */
function standing(): HTMLElement[] {
  return [
    ...document.querySelectorAll<HTMLElement>(`${COMPOSER}, [data-scroll-to-end]`),
    // The list itself, not its content: moving the content would shorten the scroll and undo the move.
    ...lists().filter(
      (list) => list.scrollHeight > list.clientHeight + 1 && distanceToEnd(list) < 48,
    ),
  ].filter((piece) => piece.offsetParent !== null);
}

/** The composer being written in: a side chat's sheet covers the chat's own composer, which is first in the page. */
const composerBottom = () => {
  const field = document.activeElement;
  const surface =
    (field instanceof Element
      ? field.closest(COMPOSER)?.querySelector("[data-chat-composer-surface]")
      : null) ??
    [...document.querySelectorAll("[data-chat-composer-surface]")].findLast(
      (piece) => piece instanceof HTMLElement && piece.offsetParent !== null,
    );
  return surface?.getBoundingClientRect().bottom ?? 0;
};

const typing = () => {
  const field = document.activeElement;
  return (
    field instanceof HTMLElement && (field.isContentEditable || field.matches("input, textarea"))
  );
};

export function followKeyboard(): () => void {
  const root = document.documentElement;
  let height = window.innerHeight;
  let width = window.innerWidth;
  let tallest = height;
  const measure = () => root.style.setProperty(SCREEN, `${tallest}px`);
  measure();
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
    measure();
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
    if (
      !open &&
      !turned &&
      grown >= KEYBOARD_MIN &&
      field instanceof HTMLElement &&
      field.closest(COMPOSER)
    ) {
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
    const button =
      event.target instanceof Element ? event.target.closest("button, [role=button]") : null;
    const composer = button?.closest(COMPOSER);
    if (composer && typing() && composer.contains(document.activeElement)) event.preventDefault();
  };
  // Only a tap on the writing itself opens the keyboard. A button, a closing menu or a finished reply that hands the
  // caret back to the composer does not.
  let wroteAt = -Infinity;
  const onPointerDown = (event: PointerEvent) => {
    const target = event.target instanceof Element ? event.target : null;
    // The whole box is the writing, not only the line of text: a tap beside the words must not open the keyboard
    // and have it refused a moment later.
    const writing =
      target?.closest(COMPOSER) &&
      !target.closest(
        "button, [role=button], [role=menuitem], a, input, select, [data-slot=menu-popup]",
      );
    wroteAt = writing ? performance.now() : -Infinity;
  };
  const refuseCaret = (event: FocusEvent) => {
    const field = event.target;
    if (!(field instanceof HTMLElement) || !field.isContentEditable || !field.closest(COMPOSER))
      return;
    if (root.hasAttribute(OPEN) || performance.now() - wroteAt < 1000) return;
    field.blur();
  };
  if (window.matchMedia("(hover: none) and (pointer: coarse)").matches) {
    document.addEventListener("mousedown", keepCaret, true);
    document.addEventListener("pointerdown", onPointerDown, true);
    document.addEventListener("focusin", refuseCaret);
  }

  // The shell says when the keyboard has gone, whatever closed it (the back gesture, its own button): the caret
  // goes with it, so it neither lingers in the box nor brings the keyboard back on the next tap elsewhere.
  const letGo = () => {
    // A keyboard that hides for an instant while a fresh tap brings it back is not a close.
    if (performance.now() - wroteAt < 600) return;
    const field = document.activeElement;
    if (field instanceof HTMLElement && field.closest(COMPOSER) && typing()) field.blur();
  };

  const page = window as KeyboardWindow;
  page.__nishKeyboardGone = letGo;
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
    delete page.__nishKeyboardGone;
    root.style.removeProperty(SCREEN);
    window.removeEventListener("resize", onResize);
    document.removeEventListener("focusin", tellFocus);
    document.removeEventListener("mousedown", keepCaret, true);
    document.removeEventListener("pointerdown", onPointerDown, true);
    document.removeEventListener("focusin", refuseCaret);
    document.removeEventListener("focusout", onFocusOut);
  };
}
