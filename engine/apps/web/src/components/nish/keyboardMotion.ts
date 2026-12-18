/**
 * The phone's keyboard is a layer over the page: nothing is laid out again. The shell calls
 * `__nishKeyboardLayer(devicePixels, ms)` with how far the keyboard reaches over the page and how long it takes, and
 * only what is being written in rides above it. `__nishKeyboardGone()` says the keyboard has gone.
 */

type KeyboardWindow = Window & {
  __nishKeyboardLayer?: (devicePixels: number, ms: number) => void;
  __nishKeyboardGone?: () => void;
};

/** Android's own curve for the keyboard. */
const EASING = "cubic-bezier(0.2, 0, 0, 1)";
const CLOSE_MS = 240;
/** Smaller changes are a browser bar or a suggestion strip, not a keyboard. */
const KEYBOARD_MIN = 120;
/** Room left between a field that is not a composer and the keyboard. */
const FIELD_GAP = 12;
const COMPOSER = '[data-chat-composer-overlay="true"]';
/** On what rides above the keyboard: it hides what it passes over (nish.css). */
const RIDING = "data-nish-riding";

/** On <html> while a keyboard takes the bottom of the screen in a browser, which resizes the page. */
const OPEN = "data-nish-keyboard";
/** On <html> while the shell's keyboard is over the page; `--nish-kb` holds its height. */
export const KEYBOARD_LAYER = "data-nish-keyboard-layer";
export const KEYBOARD_LAYER_EVENT = "nish-keyboard-layer";
/**
 * The screen's height without a keyboard, on <html>. What is laid out on the whole screen (the home, a side chat's
 * sheet) uses it rather than `dvh`, which follows a browser's keyboard.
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

/** What rides above the keyboard for the field being written in, and the bottom edge it must keep clear. */
function rider(field: HTMLElement): { piece: HTMLElement; edge: HTMLElement; gap: number } | null {
  const composer = field.closest<HTMLElement>(COMPOSER);
  if (composer) {
    // A side chat's sheet rises whole: its own composer at its foot.
    const sheet = composer.closest<HTMLElement>('[data-nish-side-chat="sheet"]');
    if (sheet) return { piece: sheet, edge: sheet, gap: 0 };
    // The home's composer leaves the home where it is, standing over it, like the keyboard.
    if (composer.hasAttribute("data-nish-hero")) {
      const stack = composer.querySelector<HTMLElement>("[data-chat-composer-stack]");
      const lane = [...(stack?.children ?? [])].find(
        (child): child is HTMLElement =>
          child instanceof HTMLElement && child.contains(field) && !child.matches(".absolute"),
      );
      return lane ? { piece: lane, edge: lane, gap: 8 } : null;
    }
    return { piece: composer, edge: composer, gap: 0 };
  }
  const popup = field.closest<HTMLElement>(
    '[data-slot="sheet-popup"], [data-slot="dialog-popup"], [data-slot="popover-popup"]',
  );
  return popup ? { piece: popup, edge: field, gap: FIELD_GAP } : null;
}

type Riding = Animation & { nishKeyboard?: true };
/** How far a piece is drawn lifted now, mid-way through a slide included. */
const drawnLift = (piece: HTMLElement) =>
  Number.parseFloat(getComputedStyle(piece).translate.split(" ")[1] ?? "") || 0;

export function followKeyboard(): () => void {
  const root = document.documentElement;
  const page = window as KeyboardWindow;
  let height = window.innerHeight;
  let width = window.innerWidth;
  let tallest = height;
  const measure = () => root.style.setProperty(SCREEN, `${tallest}px`);
  measure();
  let running: Animation[] = [];

  /** The keyboard's reach over the page in CSS pixels, from the shell. */
  let over = 0;
  /** What rides above it, and by how much it is lifted. */
  const lifted = new Map<HTMLElement, number>();
  const keyboardUp = () => over > 0 || root.hasAttribute(OPEN);

  const stop = () => {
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

  /** Moves each rider to its place over a keyboard of `over` pixels, from where it is now. */
  const ride = (ms: number) => {
    const field = document.activeElement;
    const wanted = new Map<HTMLElement, number>();
    const target = over > 0 && field instanceof HTMLElement ? rider(field) : null;
    if (target) {
      // Where it stands with nothing lifted: a sheet lifted around it lifts it too.
      let resting = target.edge.getBoundingClientRect().bottom;
      for (const piece of new Set([target.piece, ...lifted.keys()])) {
        if (piece.contains(target.edge)) resting -= drawnLift(piece);
      }
      const lift = Math.min(0, Math.round(window.innerHeight - over - target.gap - resting));
      if (lift < 0) wanted.set(target.piece, lift);
    } else if (over > 0 && field instanceof HTMLElement && typing()) {
      // A field in the page itself: its list scrolls it clear, nothing moves.
      const hidden = field.getBoundingClientRect().bottom + FIELD_GAP - (window.innerHeight - over);
      if (hidden > 0) scrollBy(field, hidden);
    }
    // The chat's "scroll to end" stands on its composer and follows it (nish.css).
    const composerLift = target?.piece.matches(`${COMPOSER}:not([data-nish-hero])`)
      ? -(wanted.get(target.piece) ?? 0)
      : 0;
    root.style.setProperty("--nish-lift", `${composerLift}px`);
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    for (const piece of new Set([...lifted.keys(), ...wanted.keys()])) {
      const from = lifted.get(piece) ?? 0;
      const to = wanted.get(piece) ?? 0;
      if (from === to) continue;
      // From where it is drawn now: a keyboard that turns back halfway must not make it jump.
      const drawn = drawnLift(piece);
      for (const animation of piece.getAnimations() as Riding[]) {
        if (animation.nishKeyboard) animation.cancel();
      }
      const animation: Riding = piece.animate(
        [{ translate: `0 ${drawn}px` }, { translate: `0 ${to}px` }],
        { duration: reduced ? 0 : ms, easing: EASING, fill: "forwards" },
      );
      animation.nishKeyboard = true;
      if (to === 0) {
        lifted.delete(piece);
        animation.onfinish = () => {
          animation.cancel();
          if (!lifted.has(piece)) piece.removeAttribute(RIDING);
        };
      } else {
        lifted.set(piece, to);
        piece.setAttribute(RIDING, "");
      }
    }
  };

  page.__nishKeyboardLayer = (devicePixels, ms) => {
    const next = Math.max(0, Math.round(devicePixels / window.devicePixelRatio));
    if (next === over) return;
    over = next;
    root.style.setProperty("--nish-kb", `${over}px`);
    root.toggleAttribute(KEYBOARD_LAYER, over > 0);
    window.dispatchEvent(new Event(KEYBOARD_LAYER_EVENT));
    ride(ms);
  };

  // A side chat that grows to the whole screen, or a composer that moves to another place, takes the rider with it.
  const replace = () => {
    if (over > 0) requestAnimationFrame(() => ride(CLOSE_MS));
  };
  const watch = new MutationObserver(replace);
  watch.observe(document.body, {
    attributes: true,
    attributeFilter: ["data-nish-side-chat"],
    subtree: true,
  });

  // A browser resizes the page with its keyboard: the bottom pieces follow the resize instead.
  const onResize = () => {
    const grown = window.innerHeight - height;
    const turned = window.innerWidth !== width;
    height = window.innerHeight;
    width = window.innerWidth;
    tallest = turned ? height : Math.max(tallest, height);
    measure();
    if (over > 0) {
      replace();
      return;
    }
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

  // Focus that moves to another field while the keyboard stays: the new field rides instead.
  const onFocusIn = () => {
    if (over > 0) queueMicrotask(() => ride(CLOSE_MS));
  };

  // A tap on one of the composer's own buttons leaves the caret, and so the keyboard, where they are: losing them for a
  // moment makes the keyboard drop and come back. `mousedown` is where a tap moves the focus.
  const keepCaret = (event: MouseEvent) => {
    if (!keyboardUp()) return;
    const button =
      event.target instanceof Element ? event.target.closest("button, [role=button]") : null;
    // A side chat's own buttons (make it bigger, smaller) keep the caret too.
    const writing = button?.closest(`${COMPOSER}, [data-nish-side-chat]`);
    if (writing && typing() && writing.contains(document.activeElement)) event.preventDefault();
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
    if (keyboardUp() || performance.now() - wroteAt < 1000) return;
    field.blur();
  };
  if (window.matchMedia("(hover: none) and (pointer: coarse)").matches) {
    document.addEventListener("mousedown", keepCaret, true);
    document.addEventListener("pointerdown", onPointerDown, true);
    document.addEventListener("focusin", refuseCaret);
  }

  // The shell says when the keyboard has gone, whatever closed it (the back gesture, its own button): the caret
  // goes with it, so it neither lingers in the box nor brings the keyboard back on the next tap elsewhere.
  page.__nishKeyboardGone = () => {
    // A keyboard that hides for an instant while a fresh tap brings it back is not a close.
    if (performance.now() - wroteAt < 600) return;
    const field = document.activeElement;
    if (field instanceof HTMLElement && field.closest(COMPOSER) && typing()) field.blur();
  };

  window.addEventListener("resize", onResize);
  document.addEventListener("focusin", onFocusIn);
  return () => {
    stop();
    watch.disconnect();
    for (const piece of lifted.keys()) piece.removeAttribute(RIDING);
    lifted.clear();
    root.removeAttribute(OPEN);
    root.removeAttribute(KEYBOARD_LAYER);
    root.style.removeProperty("--nish-kb");
    root.style.removeProperty("--nish-lift");
    delete page.__nishKeyboardLayer;
    delete page.__nishKeyboardGone;
    root.style.removeProperty(SCREEN);
    window.removeEventListener("resize", onResize);
    document.removeEventListener("focusin", onFocusIn);
    document.removeEventListener("mousedown", keepCaret, true);
    document.removeEventListener("pointerdown", onPointerDown, true);
    document.removeEventListener("focusin", refuseCaret);
  };
}

/** Scrolls the nearest scrolling box of `field` by `by` pixels. */
function scrollBy(field: HTMLElement, by: number) {
  for (let box = field.parentElement; box; box = box.parentElement) {
    const { overflowY } = getComputedStyle(box);
    if ((overflowY === "auto" || overflowY === "scroll") && box.scrollHeight > box.clientHeight) {
      box.scrollTop += by;
      return;
    }
  }
}
