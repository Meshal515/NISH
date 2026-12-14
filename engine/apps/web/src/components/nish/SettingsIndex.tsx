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
import { isArabic, nishDir } from "./text";

type Entry = readonly [SettingsPath, NishIconName, string, string];

// The Figma order (12 Settings). Anything upstream adds later still lands under "Advanced".
const GROUPS: ReadonlyArray<readonly [string, string, ReadonlyArray<Entry>]> = [
  [
    "App",
    "التطبيق",
    [
      ["/settings/general", "gear", "General", "عام"],
      ["/settings/appearance", "paint", "Appearance", "المظهر"],
      ["/settings/chat", "newchat", "Chat", "المحادثة"],
      ["/settings/threads", "tasks", "Threads and indicators", "المحادثات والمؤشرات"],
      ["/settings/voice", "mic", "Voice", "الصوت"],
      ["/settings/about", "info", "About", "حول"],
    ],
  ],
  [
    "Agents",
    "الوكلاء",
    [
      ["/settings/providers", "user", "Providers", "المزودون"],
      ["/settings/tools", "plugins", "Tools and MCP", "الأدوات و MCP"],
      ["/settings/secrets", "shield", "Secrets", "الأسرار"],
    ],
  ],
  [
    "Projects",
    "المشاريع",
    [
      ["/settings/projects", "folder", "Projects", "المشاريع"],
      ["/settings/source-control", "branch", "Source control", "التحكم بالكود"],
      ["/settings/worktrees", "flow", "Worktrees", "نسخ العمل"],
      ["/settings/diffs", "code", "Diffs", "عرض الفروقات"],
      ["/settings/scheduled-tasks", "auto", "Scheduled tasks", "المهام المجدولة"],
    ],
  ],
  [
    "Connections and safety",
    "الاتصال والأمان",
    [
      ["/settings/connections", "server", "Connections", "الاتصالات"],
      ["/settings/devices", "server", "Devices", "الأجهزة"],
      ["/settings/browser", "globe", "Browser", "المتصفح"],
      ["/settings/access", "shield", "Access", "الوصول"],
    ],
  ],
];

const EXTRA: ReadonlyArray<Entry> = [
  ["/settings/maintenance", "server", "Maintenance", "الصيانة"],
  ["/settings/diagnostics", "info", "Diagnostics", "التشخيص"],
  ["/settings/labs", "flow", "Labs", "التجارب"],
  ["/settings/archived", "archive", "Archived", "المؤرشفة"],
];

// What is used every day stays on the page; the rest is one line each until it is asked for.
const FOLDED = new Set(["Projects", "Connections and safety"]);

/** Set while the reader goes from the list into a page, so Back returns to the list. */
export const settingsFromList = { current: false };

export function NishSettingsIndex() {
  const navigate = useNavigate();
  const m = useMessages();
  const [query, setQuery] = useState("");
  const searchable = useAvailableSettingsSearchItems();
  const hasSecrets = useHasSecretProvidersEnvironment();
  const [openGroup, setOpenGroup] = useState<string | null>(null);
  const { theme } = useTheme();
  const ready = useAtomValue(primaryServerProvidersAtom).filter(
    (provider) => provider.auth.status === "authenticated",
  ).length;
  // The answer to "how is it set up?" without opening the page.
  const values: Partial<Record<string, string>> = {
    "/settings/appearance":
      theme === "dark"
        ? isArabic ? "داكن" : "Dark"
        : theme === "light"
          ? isArabic ? "فاتح" : "Light"
          : theme === "system"
            ? isArabic ? "حسب الجهاز" : "Same as phone"
            : "",
    "/settings/providers": ready ? (isArabic ? `${ready} جاهز` : `${ready} ready`) : "",
  };
  // Keyboard shortcuts and window snapshots belong to a computer; search still reaches them.
  const known = new Set<string>([
    ...[...GROUPS.flatMap((group) => group[2]), ...EXTRA].map((entry) => entry[0]),
    "/settings/keybindings",
    "/settings/snap-shot",
  ]);
  const added: ReadonlyArray<Entry> = settingsNavGroups(hasSecrets, true)
    .flatMap((group) => group.paths)
    .filter((path) => !known.has(path))
    .map((path) => {
      const label = SETTINGS_NAV_LABELS[path];
      const text = typeof label === "string" ? label : m(label);
      return [path, "gear", text, text] as const;
    });
  const results = query.trim() ? searchSettings(query, searchable, m) : [];

  const open = (to: SettingsPath) => {
    settingsFromList.current = true;
    void navigate({ to, replace: true });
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
      status={entries.map(([, , en, ar]) => (isArabic ? ar : en)).join(isArabic ? "، " : ", ")}
      open={openGroup === key}
      onToggle={(next) => setOpenGroup(next ? key : null)}
    >
      {rows(entries)}
    </NishFold>
  );

  return (
    <div dir={nishDir} className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-8 duration-200 ease-out animate-in fade-in motion-reduce:animate-none">
      <label className="flex h-11 items-center gap-3 rounded-[14px] bg-[var(--nish-surface)] px-3 text-muted-foreground focus-within:ring-1 focus-within:ring-foreground/30">
        <NishIcon name="search" className="size-[19px] shrink-0" />
        <input
          dir="auto"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder={isArabic ? "ابحث في الإعدادات" : "Search settings"}
          className="min-w-0 flex-1 bg-transparent text-base text-foreground outline-none placeholder:text-muted-foreground"
        />
      </label>
      {query.trim() ? (
        <div className="mt-2">
          {results.length === 0 ? (
            <p className="py-10 text-center text-sm text-muted-foreground">
              {isArabic ? "لا توجد نتائج" : "No results"}
            </p>
          ) : null}
          {results.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => reveal(item)}
              className={`flex min-h-12 w-full items-center rounded-xl text-start text-[15px] ${press}`}
            >
              {m(item.title)}
            </button>
          ))}
        </div>
      ) : (
        <>
          {GROUPS.filter(([en]) => !FOLDED.has(en)).map(([en, ar, entries]) => (
            <section key={en}>
              <NishHead>{isArabic ? ar : en}</NishHead>
              {rows(entries)}
            </section>
          ))}
          <div className="mt-4">
            {GROUPS.filter(([en]) => FOLDED.has(en)).map(([en, ar, entries]) =>
              fold(en, isArabic ? ar : en, entries[0]![1], entries),
            )}
            {fold("Advanced", isArabic ? "متقدم" : "Advanced", "gear", [...EXTRA, ...added])}
          </div>
        </>
      )}
    </div>
  );
}
