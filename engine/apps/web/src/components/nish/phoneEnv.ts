/**
 * Phone environment detection that stays true across BOTH portrait and landscape on Android
 * WebView (`NishNative`) and touch-primary phones rotated sideways, without affecting desktop
 * browsers, tablets, Electron, or jsdom unit tests.
 */

const PHONE_LANDSCAPE_MEDIA = "(pointer: coarse) and (max-height: 540px) and (max-width: 1024px)";

export function isNishPhoneWindow(view: Window | null | undefined): boolean {
  if (!view) return false;
  if ("NishNative" in view && (view as { NishNative?: unknown }).NishNative != null) {
    return true;
  }
  try {
    return typeof view.matchMedia === "function" && view.matchMedia(PHONE_LANDSCAPE_MEDIA).matches;
  } catch {
    return false;
  }
}

/**
 * Matches pure upper-bound phone width queries (`max-sm`, `max-md`, `(width < 48rem)`,
 * `(max-width: 767px)`, etc.) so rotating a phone into landscape never falls back to desktop UI.
 */
export function isPhoneWidthMediaQuery(mediaQuery: string): boolean {
  const normalized = mediaQuery.trim().toLowerCase();
  if (normalized.includes("min-width") || normalized.includes("width >")) return false;
  const maxWidthPx = /^\(max-width:\s*(\d+(?:\.\d+)?)px\)$/.exec(normalized);
  if (maxWidthPx) {
    const px = Number(maxWidthPx[1]);
    return Number.isFinite(px) && px <= 768;
  }
  const widthLtRem = /^\(width\s*<\s*(\d+(?:\.\d+)?)rem\)$/.exec(normalized);
  if (widthLtRem) {
    const rem = Number(widthLtRem[1]);
    return Number.isFinite(rem) && rem <= 48;
  }
  const widthLtPx = /^\(width\s*<\s*(\d+(?:\.\d+)?)px\)$/.exec(normalized);
  if (widthLtPx) {
    const px = Number(widthLtPx[1]);
    return Number.isFinite(px) && px <= 768;
  }
  return false;
}

export function subscribeNishPhoneWindow(view: Window, callback: () => void): () => void {
  if (typeof view.matchMedia !== "function") return () => {};
  const mql = view.matchMedia(PHONE_LANDSCAPE_MEDIA);
  mql.addEventListener("change", callback);
  return () => mql.removeEventListener("change", callback);
}

/** Keeps `html[data-nish-phone-app]` in sync for CSS rules that follow the phone shell in landscape. */
export function initNishPhoneEnv(): () => void {
  if (typeof window === "undefined" || typeof document === "undefined") return () => {};
  const sync = () => {
    const active = isNishPhoneWindow(window);
    document.documentElement.toggleAttribute("data-nish-phone-app", active);
  };
  sync();
  const stopLandscape = subscribeNishPhoneWindow(window, sync);
  window.addEventListener("orientationchange", sync);
  return () => {
    stopLandscape();
    window.removeEventListener("orientationchange", sync);
  };
}
