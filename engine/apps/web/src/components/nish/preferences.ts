import { useSyncExternalStore } from "react";

const STORAGE_KEY = "nish:preferences:v1";

export type SidebarStatusStyle = "svg-label" | "svg-pulse" | "label";
export type ThinkingLanguageMode = "app" | "device" | "en";

/** The shade of NISH's own look. Ink is the mark's black and ivory; the others tint the same surfaces. */
export const NISH_TONES = ["ink", "night", "forest", "clay", "lilac", "sand"] as const;
export type NishTone = (typeof NISH_TONES)[number];

export interface ThinkingLanguageInfo {
  readonly code: string;
  readonly englishName: string;
  readonly nativeName: string;
  readonly rtl: boolean;
}

/** 12 languages supported seamlessly for automatic background reasoning translation. */
export const SUPPORTED_THINKING_LANGUAGES: Readonly<Record<string, ThinkingLanguageInfo>> = {
  ar: { code: "ar", englishName: "Arabic", nativeName: "العربية", rtl: true },
  en: { code: "en", englishName: "English", nativeName: "English", rtl: false },
  fr: { code: "fr", englishName: "French", nativeName: "Français", rtl: false },
  es: { code: "es", englishName: "Spanish", nativeName: "Español", rtl: false },
  de: { code: "de", englishName: "German", nativeName: "Deutsch", rtl: false },
  tr: { code: "tr", englishName: "Turkish", nativeName: "Türkçe", rtl: false },
  ja: { code: "ja", englishName: "Japanese", nativeName: "日本語", rtl: false },
  ko: { code: "ko", englishName: "Korean", nativeName: "한국어", rtl: false },
  zh: { code: "zh", englishName: "Simplified Chinese", nativeName: "中文", rtl: false },
  ru: { code: "ru", englishName: "Russian", nativeName: "Русский", rtl: false },
  pt: { code: "pt", englishName: "Portuguese", nativeName: "Português", rtl: false },
  it: { code: "it", englishName: "Italian", nativeName: "Italiano", rtl: false },
};

function normalizeLangCode(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const base = raw.trim().toLowerCase().split(/[-_]/)[0] ?? "";
  return base in SUPPORTED_THINKING_LANGUAGES ? base : null;
}

/** Resolves the concrete target language info for automatic reasoning translation. */
export function resolveThinkingTargetLanguage(mode: ThinkingLanguageMode): ThinkingLanguageInfo {
  if (mode === "en") return SUPPORTED_THINKING_LANGUAGES.en!;
  if (mode === "device") {
    const navLangs =
      typeof navigator !== "undefined" ? [...(navigator.languages ?? []), navigator.language] : [];
    for (const candidate of navLangs) {
      const code = normalizeLangCode(candidate);
      if (code) return SUPPORTED_THINKING_LANGUAGES[code]!;
    }
    return SUPPORTED_THINKING_LANGUAGES.en!;
  }
  const docLang =
    typeof document !== "undefined" ? normalizeLangCode(document.documentElement.lang) : null;
  if (docLang) return SUPPORTED_THINKING_LANGUAGES[docLang]!;
  const navLang = typeof navigator !== "undefined" ? normalizeLangCode(navigator.language) : null;
  return SUPPORTED_THINKING_LANGUAGES[navLang ?? "en"]!;
}

export interface NishPreferences {
  readonly showAvatars: boolean;
  /** The person's own picture as a small data URL, kept on this device only. */
  readonly photo: string | null;
  /** What the person asked to be called; their memory holds it for the agents. */
  readonly name: string | null;
  /** How sidebar thread states (working, done, approval, question) appear. */
  readonly sidebarStatusStyle: SidebarStatusStyle;
  /** Soft pulsing halo on live/waiting sidebar statuses. */
  readonly sidebarStatusPulse: boolean;
  /** Tighter row height so long sidebars stay easy to scan. */
  readonly sidebarCompact: boolean;
  /** Pin a thumb-reachable running/needs-you dock above the drawer footer. */
  readonly sidebarActiveDock: boolean;
  /** Automatic background language mode for model reasoning ("app" | "device" | "en"). */
  readonly thinkingLanguage: ThinkingLanguageMode;
  readonly tone: NishTone;
  /** On a wide screen: the long list with dragging, groups and multiple selection, in place of NISH's. */
  readonly detailedSidebar: boolean;
  /** The thinking level in the model picker: the night-sky track, or a plain list. */
  readonly effortStyle: "track" | "list";
}

const VALID_SIDEBAR_STYLES = new Set<SidebarStatusStyle>(["svg-label", "svg-pulse", "label"]);
const VALID_THINKING_MODES = new Set<ThinkingLanguageMode>(["app", "device", "en"]);

const DEFAULTS: NishPreferences = {
  showAvatars: true,
  photo: null,
  name: null,
  sidebarStatusStyle: "svg-label",
  sidebarStatusPulse: true,
  sidebarCompact: false,
  sidebarActiveDock: true,
  thinkingLanguage: "app",
  tone: "ink",
  detailedSidebar: false,
  effortStyle: "track",
};

function migrateThinkingMode(raw: unknown): ThinkingLanguageMode {
  if (typeof raw !== "string") return DEFAULTS.thinkingLanguage;
  if (VALID_THINKING_MODES.has(raw as ThinkingLanguageMode)) {
    return raw as ThinkingLanguageMode;
  }
  if (raw === "original") return "en";
  return "app";
}

let current: NishPreferences | undefined;
const listeners = new Set<() => void>();

function read(): NishPreferences {
  try {
    const saved = JSON.parse(
      localStorage.getItem(STORAGE_KEY) ?? "null",
    ) as Partial<NishPreferences> | null;
    const style = saved?.sidebarStatusStyle;
    return {
      showAvatars: saved?.showAvatars !== false,
      photo: typeof saved?.photo === "string" ? saved.photo : null,
      name: typeof saved?.name === "string" && saved.name.trim() ? saved.name.trim() : null,
      sidebarStatusStyle:
        typeof style === "string" && VALID_SIDEBAR_STYLES.has(style as SidebarStatusStyle)
          ? (style as SidebarStatusStyle)
          : DEFAULTS.sidebarStatusStyle,
      sidebarStatusPulse: saved?.sidebarStatusPulse !== false,
      sidebarCompact: saved?.sidebarCompact === true,
      sidebarActiveDock: saved?.sidebarActiveDock !== false,
      thinkingLanguage: migrateThinkingMode(saved?.thinkingLanguage),
      tone: NISH_TONES.find((tone) => tone === saved?.tone) ?? DEFAULTS.tone,
      detailedSidebar: saved?.detailedSidebar === true,
      effortStyle: saved?.effortStyle === "list" ? "list" : "track",
    };
  } catch {
    return DEFAULTS;
  }
}

const snapshot = () => (current ??= read());

/** On the page before anything is drawn; the stylesheet does the rest. */
function paintTone() {
  if (typeof document !== "undefined") document.documentElement.dataset.nishTone = snapshot().tone;
}
paintTone();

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
  paintTone();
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
