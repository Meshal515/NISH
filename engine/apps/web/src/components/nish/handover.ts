/**
 * The app's start: its logo waits over the page until the first screen is drawn, then travels to where the page has
 * its own. This says when that is, and where (device pixels; a height of 0 means the screen has no logo).
 */
interface HandoverBridge {
  pageReady?(centerX: number, centerY: number, height: number): void;
}

const bridge = () => (window as unknown as { NishNative?: HandoverBridge }).NishNative;
const GIVE_UP_MS = 4000;

export function handOverLogo(): void {
  const native = bridge();
  if (!native?.pageReady) return;
  const root = document.documentElement;
  // The page's logo is there already when the app's arrives: it does not assemble a second time.
  root.setAttribute("data-nish-greeted", "");
  root.setAttribute("data-nish-handover", "");
  const began = performance.now();
  let last = "";
  let still = 0;
  const look = () => {
    const logo = document.querySelector("[data-nish-hero] .nish-hero");
    const drawn = logo ?? document.querySelector("[data-chat-composer-surface], [data-nish-page]");
    const box = (logo ?? drawn)?.getBoundingClientRect();
    const now = box ? [box.x, box.y, box.width, box.height].map(Math.round).join() : "";
    still = now !== "" && now === last ? still + 1 : 0;
    last = now;
    if (still < 4 && performance.now() - began < GIVE_UP_MS) {
      requestAnimationFrame(look);
      return;
    }
    const ratio = window.devicePixelRatio;
    const rect = logo?.getBoundingClientRect();
    if (rect && rect.height > 8) {
      native.pageReady?.(
        (rect.x + rect.width / 2) * ratio,
        (rect.y + rect.height / 2) * ratio,
        rect.height * ratio,
      );
    } else native.pageReady?.(0, 0, 0);
    window.setTimeout(() => root.removeAttribute("data-nish-handover"), 1200);
  };
  requestAnimationFrame(look);
}
