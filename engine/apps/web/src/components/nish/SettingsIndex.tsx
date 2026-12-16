/* oxlint-disable t3code/no-untranslated-copy */
import { useAtomValue } from "@effect/atom-react";
import { useNavigate } from "@tanstack/react-router";
import { useMessages } from "gt-react";
import { useState } from "react";

import {
  revealSettingsSearchTarget,
  searchSettings,
  SETTINGS_NAV_LABELS,
  settingsNavGroups,
  type SettingsPath,
  type SettingsSearchItem,
} from "../settings/settingsSearch";
import {
  useAvailableSettingsSearchItems,
  useHasSecretProvidersEnvironment,
} from "../settings/useAvailableSettingsSearchItems";
import { useTheme } from "../../hooks/useTheme";
import { primaryServerProvidersAtom } from "../../state/server";
import { NishIcon, type NishIconName } from "./icons";
import { NishFold, NishHead, NishRow, press } from "./Page";
import { NishPhoneSettings } from "./PhoneSettings";
import { useNishPreferences } from "./preferences";
import { isArabic, nishDir } from "./text";
import { collectWebSettings } from "./webSettings";

type SettingsRoutePath = SettingsPath | "/settings/open-source-licenses";
type Entry = readonly [SettingsRoutePath, NishIconName, string, string];

/** Single Arabic title source shared by SettingsIndex and SettingsBreadcrumb. */
const SETTINGS_ARABIC_TITLES: Readonly<Record<string, string>> = {
  "/settings": "الإعدادات",
  "/settings/general": "عام",
  "/settings/appearance": "المظهر",
  "/settings/chat": "المحادثة والتفكير",
  "/settings/threads": "السايدبار والمؤشرات",
  "/settings/voice": "الصوت",
  "/settings/providers": "المزودون والنماذج",
  "/settings/tools": "الإضافات وMCP",
  "/settings/secrets": "الأسرار والمفاتيح",
  "/settings/projects": "المشاريع",
  "/settings/source-control": "التحكم بالكود والمشكلات",
  "/settings/worktrees": "نسخ العمل",
  "/settings/diffs": "عرض الفروقات",
  "/settings/scheduled-tasks": "المهام المجدولة",
  "/settings/connections": "الاتصالات والبيئات",
  "/settings/devices": "الأجهزة المرتبطة",
  "/settings/browser": "المتصفح والمعاينة",
  "/settings/integrations": "المتصفح والمعاينة",
  "/settings/access": "المشاركة والأمان",
  "/settings/maintenance": "الصيانة والتخزين",
  "/settings/storage": "الصيانة والتخزين",
  "/settings/diagnostics": "التشخيص والسجلات",
  "/settings/labs": "التجارب والميزات الجديدة",
  "/settings/beta": "التجارب والميزات الجديدة",
  "/settings/archived": "المؤرشفة",
  "/settings/keybindings": "اختصارات لوحة المفاتيح",
  "/settings/snap-shot": "لقطات الواجهة",
  "/settings/about": "حول NISH",
  "/settings/open-source-licenses": "تراخيص المصادر المفتوحة",
};

export function nishSettingsRouteTitle(pathname: string): string | null {
  if (!isArabic) return null;
  const normalized = pathname.replace(/\/+$/, "") || "/";
  return SETTINGS_ARABIC_TITLES[normalized] ?? null;
}

// 6 clear NISH pillars covering EVERY settings route without hiding a single capability.
const GROUPS: ReadonlyArray<readonly [string, string, NishIconName, ReadonlyArray<Entry>]> = [
  [
    "App & Appearance",
    "التطبيق والمظهر",
    "paint",
    [
      ["/settings/general", "gear", "General", "عام"],
      ["/settings/appearance", "paint", "Appearance", "المظهر"],
      ["/settings/chat", "newchat", "Chat & thinking", "المحادثة والتفكير"],
      ["/settings/threads", "tasks", "Sidebar & indicators", "السايدبار والمؤشرات"],
      ["/settings/voice", "mic", "Voice", "الصوت"],
    ],
  ],
  [
    "Agents & Tools",
    "الوكلاء والإضافات",
    "plugins",
    [
      ["/settings/providers", "user", "Providers", "المزودون والنماذج"],
      ["/settings/tools", "plugins", "Extensions & MCP", "الإضافات وMCP"],
      ["/settings/secrets", "shield", "Secrets", "الأسرار والمفاتيح"],
    ],
  ],
  [
    "Projects & Code",
    "المشاريع والكود",
    "folder",
    [
      ["/settings/projects", "folder", "Projects", "المشاريع"],
      ["/settings/source-control", "branch", "Source control", "التحكم بالكود"],
      ["/settings/worktrees", "flow", "Worktrees", "نسخ العمل"],
      ["/settings/diffs", "code", "Diffs & PRs", "عرض الفروقات"],
      ["/settings/scheduled-tasks", "auto", "Scheduled tasks", "المهام المجدولة"],
    ],
  ],
  [
    "Devices, Sync & Safety",
    "الأجهزة والاتصال والأمان",
    "server",
    [
      ["/settings/connections", "server", "Connections", "الاتصالات والبيئات"],
      ["/settings/devices", "phone", "Devices", "الأجهزة المرتبطة"],
      ["/settings/browser", "globe", "Browser", "المتصفح والمعاينة"],
      ["/settings/access", "shield", "Access", "المشاركة والأمان"],
    ],
  ],
];

const ADVANCED_ENTRIES: ReadonlyArray<Entry> = [
  ["/settings/maintenance", "server", "Maintenance & storage", "الصيانة والتخزين"],
  ["/settings/diagnostics", "pulse", "Diagnostics", "التشخيص والسجلات"],
  ["/settings/labs", "flow", "Labs", "التجارب والميزات الجديدة"],
  ["/settings/archived", "archive", "Archived", "المؤرشفة"],
  ["/settings/keybindings", "code", "Keybindings", "اختصارات لوحة المفاتيح"],
  ["/settings/snap-shot", "camera", "SnapShots", "لقطات الواجهة"],
  ["/settings/about", "info", "About NISH", "حول NISH"],
  ["/settings/open-source-licenses", "file", "Open source licenses", "تراخيص المصادر المفتوحة"],
];

// Daily essentials stay open on top; deeper pillars fold cleanly inside one unified card.
const FOLDED = new Set(["Projects & Code", "Devices, Sync & Safety"]);

/** Set while the reader goes from the list into a page, so Back returns to the list. */
export const settingsFromList = { current: false };

const nativeBridge = () =>
  typeof window === "undefined"
    ? undefined
    : (window as unknown as {
        NishNative?: { phoneState?: () => string; openBackup?: (settings: string) => void };
      }).NishNative;

export function NishSettingsIndex() {
  const navigate = useNavigate();
  const m = useMessages();
  const [query, setQuery] = useState("");
  const searchable = useAvailableSettingsSearchItems();
  const hasSecrets = useHasSecretProvidersEnvironment();
  const [openGroup, setOpenGroup] = useState<string | null>(null);
  const { theme } = useTheme();
  const { sidebarStatusStyle, thinkingLanguage } = useNishPreferences();
  const ready = useAtomValue(primaryServerProvidersAtom).filter(
    (provider) => provider.auth.status === "authenticated",
  ).length;
  const native = nativeBridge();
  const hasNativePhone = Boolean(native?.phoneState);

  // Live at-a-glance status text without opening each page.
  const values: Partial<Record<string, string>> = {
    "/settings/appearance":
      theme === "dark"
        ? isArabic ? "داكن" : "Dark"
        : theme === "light"
          ? isArabic ? "فاتح" : "Light"
          : theme === "system"
            ? isArabic ? "حسب الجهاز" : "System"
            : "",
    "/settings/chat":
      thinkingLanguage === "device"
        ? isArabic ? "لغة الجهاز" : "Device"
        : thinkingLanguage === "en"
          ? isArabic ? "الإنجليزية" : "English"
          : isArabic ? "لغة التطبيق" : "App language",
    "/settings/threads":
      sidebarStatusStyle === "svg-label"
        ? isArabic ? "أيقونة + نص" : "SVG + Label"
        : sidebarStatusStyle === "svg-pulse"
          ? isArabic ? "أيقونة + نبض" : "SVG + Pulse"
          : isArabic ? "نص + نقطة" : "Label + Dot",
    "/settings/providers": ready ? (isArabic ? `${ready} جاهز` : `${ready} ready`) : "",
  };

  // Every known route plus automatic discovery of any future upstream settings routes.
  const known = new Set<string>(
    [...GROUPS.flatMap((group) => group[3]), ...ADVANCED_ENTRIES].map((entry) => entry[0]),
  );
  const added: ReadonlyArray<Entry> = settingsNavGroups(hasSecrets, true)
    .flatMap((group) => group.paths)
    .filter((path) => !known.has(path))
    .map((path) => {
      const label = SETTINGS_NAV_LABELS[path];
      const text = typeof label === "string" ? label : m(label);
      return [path, "gear", text, nishSettingsRouteTitle(path) ?? text] as const;
    });
  const results = query.trim() ? searchSettings(query, searchable, m) : [];

  const open = (to: SettingsRoutePath) => {
    settingsFromList.current = true;
    void navigate({ to, replace: true } as never);
  };
  const reveal = (item: SettingsSearchItem) => {
    settingsFromList.current = true;
    const targetId = item.targetId ?? item.id;
    revealSettingsSearchTarget(targetId);
    void navigate({
      to: item.to,
      hash: targetId,
      replace: true,
      hashScrollIntoView: false,
      state: { settingsTargetHighlight: true },
    });
  };
  const rows = (entries: ReadonlyArray<Entry>) =>
    entries
      .filter(([path]) => path !== "/settings/secrets" || hasSecrets)
      .map(([path, icon, en, ar]) => (
        <NishRow
          key={path}
          icon={icon}
          label={isArabic ? ar : en}
          value={values[path]}
          onClick={() => open(path)}
        />
      ));

  const fold = (key: string, title: string, icon: NishIconName, entries: ReadonlyArray<Entry>) => (
    <NishFold
      key={key}
      icon={<NishIcon name={icon} className="size-5" />}
      title={title}
      status={entries
        .slice(0, 4)
        .map(([, , en, ar]) => (isArabic ? ar : en))
        .join(isArabic ? " · " : " · ")}
      open={openGroup === key}
      onToggle={(next) => setOpenGroup(next ? key : null)}
    >
      <div className="divide-y divide-[var(--nish-line)]/70">{rows(entries)}</div>
    </NishFold>
  );

  return (
    <div
      dir={nishDir}
      className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-10 duration-200 ease-out animate-in fade-in motion-reduce:animate-none"
    >
      <label className="mt-1 flex h-11 items-center gap-3 rounded-[14px] bg-[var(--nish-surface)] px-3.5 text-muted-foreground focus-within:ring-1 focus-within:ring-foreground/25">
        <NishIcon name="search" className="size-[18px] shrink-0" />
        <input
          dir="auto"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder={isArabic ? "ابحث في الإعدادات..." : "Search settings..."}
          className="min-w-0 flex-1 bg-transparent text-base text-foreground outline-none placeholder:text-muted-foreground"
        />
        {query ? (
          <button
            type="button"
            onClick={() => setQuery("")}
            aria-label={isArabic ? "مسح البحث" : "Clear search"}
            className="grid size-7 shrink-0 place-items-center rounded-full text-muted-foreground hover:text-foreground"
          >
            <NishIcon name="close" className="size-3.5" />
          </button>
        ) : null}
      </label>

      {query.trim() ? (
        <div className="mt-3 divide-y divide-[var(--nish-line)]/70 overflow-hidden rounded-[20px] bg-[var(--nish-surface)] px-4">
          {results.length === 0 ? (
            <p className="py-10 text-center text-sm text-muted-foreground">
              {isArabic ? "لا توجد نتائج مطابقة" : "No matching settings"}
            </p>
          ) : null}
          {results.map((item) => {
            const section = nishSettingsRouteTitle(item.to) ?? item.to.replace("/settings/", "");
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => reveal(item)}
                className={`flex min-h-12 w-full items-center justify-between gap-3 py-2 text-start text-[15px] ${press}`}
              >
                <span className="min-w-0 flex-1 truncate">{m(item.title)}</span>
                <span className="shrink-0 text-xs text-muted-foreground">{section}</span>
              </button>
            );
          })}
        </div>
      ) : (
        <>
          {GROUPS.filter(([en]) => !FOLDED.has(en)).map(([en, ar, , entries]) => (
            <section key={en}>
              <NishHead>{isArabic ? ar : en}</NishHead>
              <div className="divide-y divide-[var(--nish-line)]/70 overflow-hidden rounded-[20px] bg-[var(--nish-surface)] px-4">
                {rows(entries)}
              </div>
            </section>
          ))}

          <section>
            <NishHead>{isArabic ? "المزيد" : "More"}</NishHead>
            <div className="overflow-hidden rounded-[20px] bg-[var(--nish-surface)] px-4">
              {GROUPS.filter(([en]) => FOLDED.has(en)).map(([en, ar, icon, entries]) =>
                fold(en, isArabic ? ar : en, icon, entries),
              )}

              {hasNativePhone ? (
                <NishFold
                  key="Phone & Engine"
                  icon={<NishIcon name="phone" className="size-5" />}
                  title={isArabic ? "الهاتف والمحرك" : "Phone & Engine"}
                  status={
                    isArabic
                      ? "التحكم · الأذونات · صحة المحرك · الطرفية"
                      : "Control · permissions · health · terminal"
                  }
                  open={openGroup === "Phone & Engine"}
                  onToggle={(next) => setOpenGroup(next ? "Phone & Engine" : null)}
                >
                  <NishPhoneSettings
                    {...(native?.openBackup
                      ? { backup: () => native.openBackup?.(collectWebSettings()) }
                      : {})}
                  />
                </NishFold>
              ) : null}

              {fold(
                "System & Advanced",
                isArabic ? "النظام والمتقدم" : "System & Advanced",
                "gear",
                [...ADVANCED_ENTRIES, ...added],
              )}
            </div>
          </section>
        </>
      )}
    </div>
  );
}
