import {
  ensureClientSettingsHydrated,
  getClientSettings,
  updateClientSettings,
} from "../../hooks/useSettings";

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

const FOLLOWS_PHONE = "nish:language-follows-phone";

/** The engine starts in English whatever the phone speaks. Once, hand the choice to the phone. */
export async function followPhoneLanguage(): Promise<void> {
  try {
    if (window.localStorage.getItem(FOLLOWS_PHONE)) return;
    await ensureClientSettingsHydrated();
    if (getClientSettings().language === "en") await updateClientSettings({ language: "system" });
    window.localStorage.setItem(FOLLOWS_PHONE, "1");
  } catch {
    // Settings could not be read or saved; the next start tries again.
  }
}
