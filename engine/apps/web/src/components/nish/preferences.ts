import { useSyncExternalStore } from "react";

const STORAGE_KEY = "nish:preferences:v1";

export type SidebarStatusStyle = "svg-label" | "svg-pulse" | "label";
export type ThinkingLanguageMode = "auto" | "arabic" | "original";

export interface NishPreferences {
  readonly showAvatars: boolean;
  /** The person's own picture as a small data URL, kept on this device only. */
  readonly photo: string | null;
  /** How sidebar thread states (working, done, approval, question) appear. */
  readonly sidebarStatusStyle: SidebarStatusStyle;
  /** Soft pulsing halo on live/waiting sidebar statuses. */
  readonly sidebarStatusPulse: boolean;
  /** Tighter row height so long sidebars stay easy to scan. */
  readonly sidebarCompact: boolean;
  /** Pin a thumb-reachable running/needs-you dock above the drawer footer. */
  readonly sidebarActiveDock: boolean;
  /** Preferred language presentation for model reasoning blocks when UI is Arabic. */
  readonly thinkingLanguage: ThinkingLanguageMode;
}

const VALID_SIDEBAR_STYLES = new Set<SidebarStatusStyle>(["svg-label", "svg-pulse", "label"]);
const VALID_THINKING_MODES = new Set<ThinkingLanguageMode>(["auto", "arabic", "original"]);

const DEFAULTS: NishPreferences = {
  showAvatars: true,
  photo: null,
  sidebarStatusStyle: "svg-label",
  sidebarStatusPulse: true,
  sidebarCompact: false,
  sidebarActiveDock: true,
  thinkingLanguage: "auto",
};

let current: NishPreferences | undefined;
const listeners = new Set<() => void>();

function read(): NishPreferences {
  try {
    const saved = JSON.parse(
      localStorage.getItem(STORAGE_KEY) ?? "null",
    ) as Partial<NishPreferences> | null;
    const style = saved?.sidebarStatusStyle;
    const thinking = saved?.thinkingLanguage;
    return {
      showAvatars: saved?.showAvatars !== false,
      photo: typeof saved?.photo === "string" ? saved.photo : null,
      sidebarStatusStyle:
        typeof style === "string" && VALID_SIDEBAR_STYLES.has(style as SidebarStatusStyle)
          ? (style as SidebarStatusStyle)
          : DEFAULTS.sidebarStatusStyle,
      sidebarStatusPulse: saved?.sidebarStatusPulse !== false,
      sidebarCompact: saved?.sidebarCompact === true,
      sidebarActiveDock: saved?.sidebarActiveDock !== false,
      thinkingLanguage:
        typeof thinking === "string" && VALID_THINKING_MODES.has(thinking as ThinkingLanguageMode)
          ? (thinking as ThinkingLanguageMode)
          : DEFAULTS.thinkingLanguage,
    };
  } catch {
    return DEFAULTS;
  }
}

const snapshot = () => (current ??= read());

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

export function setNishPreferences(patch: Partial<NishPreferences>) {
  current = { ...snapshot(), ...patch };
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(current));
  } catch {
    // Storage blocked or full: the choice lasts until the app closes.
  }
  for (const listener of listeners) listener();
}

export function useNishPreferences() {
  return useSyncExternalStore(subscribe, snapshot, snapshot);
}

/** Center-crops a chosen picture to a small square, so it costs a few kilobytes to keep. */
export async function choosePhoto(file: File) {
  const bitmap = await createImageBitmap(file);
  const side = Math.min(bitmap.width, bitmap.height);
  const canvas = document.createElement("canvas");
  canvas.width = 160;
  canvas.height = 160;
  canvas
    .getContext("2d")
    ?.drawImage(
      bitmap,
      (bitmap.width - side) / 2,
      (bitmap.height - side) / 2,
      side,
      side,
      0,
      0,
      160,
      160,
    );
  bitmap.close();
  setNishPreferences({ photo: canvas.toDataURL("image/jpeg", 0.86) });
}
