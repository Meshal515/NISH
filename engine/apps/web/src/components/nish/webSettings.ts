// The screen's own settings live in this WebView, not in the engine, so a phone backup carries them by hand.
const KEYS = ["t3code:client-settings:v1", "t3code:environment-themes:v1"];

export function collectWebSettings(): string {
  const found: Record<string, string> = {};
  try {
    for (const key of KEYS) {
      const value = window.localStorage.getItem(key);
      if (value !== null) found[key] = value;
    }
  } catch {
    return "";
  }
  return JSON.stringify(found);
}

/** After a restore the app hands the saved settings back once; the page reloads to read them. */
export function applyRestoredWebSettings(): void {
  const native = (window as unknown as { NishNative?: { restoredSettings?(): string } }).NishNative;
  const saved = native?.restoredSettings?.();
  if (!saved) return;
  try {
    const found = JSON.parse(saved) as Record<string, unknown>;
    for (const key of KEYS) {
      const value = found[key];
      if (typeof value === "string") window.localStorage.setItem(key, value);
    }
  } catch {
    return;
  }
  window.location.reload();
}
