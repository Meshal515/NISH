import { cn } from "../../lib/utils";
import { SettingsRow, SettingsSection } from "../settings/settingsLayout";
import { Switch } from "../ui/switch";
import {
  setNishPreferences,
  useNishPreferences,
  type SidebarStatusStyle,
} from "./preferences";
import { isArabic, nishDir } from "./text";
import { NishThreadStatusBadge, type NishThreadVisualState } from "./ThreadStatusBadge";

const STYLE_OPTIONS: ReadonlyArray<{
  readonly value: SidebarStatusStyle;
  readonly ar: string;
  readonly en: string;
}> = [
  { value: "svg-label", ar: "أيقونة + نص", en: "SVG + Label" },
  { value: "svg-pulse", ar: "أيقونة + نبض", en: "SVG + Pulse" },
  { value: "label", ar: "نص + نقطة", en: "Label + Dot" },
];

const PREVIEW_ROWS: ReadonlyArray<{
  readonly state: Exclude<NishThreadVisualState, "idle">;
  readonly arTitle: string;
  readonly enTitle: string;
}> = [
  { state: "working", arTitle: "تطوير واجهة الخزنة", enTitle: "Build Vault interface" },
  { state: "approval", arTitle: "نشر تحديث Beta", enTitle: "Publish Beta release" },
  { state: "question", arTitle: "اختيار نمط السايدبار", enTitle: "Choose sidebar style" },
  { state: "done", arTitle: "إصلاح حركة الـ SVG", enTitle: "Fix SVG animation" },
];

/**
 * NISH Sidebar & Status Indicator customization, shared across Threads settings
 * and Appearance settings with a live interactive preview.
 */
export function NishSidebarSettings() {
  const { sidebarStatusStyle, sidebarStatusPulse, sidebarCompact, sidebarActiveDock } =
    useNishPreferences();

  return (
    <SettingsSection
      id="nish-sidebar-indicators"
      title={isArabic ? "السايدبار ومؤشرات الحالة" : "Sidebar & status indicators"}
    >
      <div
        dir={nishDir}
        data-nish-sidebar-preview=""
        className="mb-1 overflow-hidden rounded-[20px] border border-border/75 bg-[var(--nish-surface)] p-2.5"
      >
        <div className="mb-1.5 flex items-center justify-between px-2">
          <span className="text-[11px] font-medium text-muted-foreground">
            {isArabic ? "معاينة مباشرة" : "Live preview"}
          </span>
          <span className="text-[10.5px] text-muted-foreground/80">
            {sidebarCompact
              ? isArabic
                ? "مضغوط"
                : "Compact"
              : isArabic
                ? "مريح"
                : "Comfortable"}
          </span>
        </div>
        <div className="flex flex-col gap-0.5">
          {PREVIEW_ROWS.map((row) => (
            <div
              key={row.state}
              className={cn(
                "flex items-center justify-between gap-2.5 rounded-xl px-2.5 transition-[min-height] duration-150",
                sidebarCompact ? "min-h-9 py-1" : "min-h-11 py-1.5",
                row.state === "working" && "bg-background/70 ring-1 ring-inset ring-border/60",
              )}
            >
              <span className="min-w-0 flex-1 truncate text-[13.5px] text-foreground">
                {isArabic ? row.arTitle : row.enTitle}
              </span>
              <NishThreadStatusBadge
                state={row.state}
                style={sidebarStatusStyle}
                pulse={sidebarStatusPulse}
              />
            </div>
          ))}
        </div>
        {sidebarActiveDock ? (
          <div className="mt-2 flex items-center gap-1.5 border-t border-border/60 px-2 pt-2">
            <span className="inline-flex h-5.5 items-center gap-1 rounded-full bg-[#60BFFF]/12 px-2 text-[10.5px] font-medium text-[#0284C7] ring-1 ring-inset ring-[#60BFFF]/25 dark:text-[#7CCBFF] tabular-nums">
              <span className="size-1.5 rounded-full bg-[#0284C7] dark:bg-[#60BFFF]" />
              {isArabic ? "يعمل الآن (1)" : "Working (1)"}
            </span>
            <span className="inline-flex h-5.5 items-center gap-1 rounded-full bg-[#F5B759]/15 px-2 text-[10.5px] font-medium text-[#B45309] ring-1 ring-inset ring-[#F5B759]/30 dark:text-[#F7C774] tabular-nums">
              <span className="size-1.5 rounded-full bg-[#D97706] dark:bg-[#F5B759]" />
              {isArabic ? "تحتاجك (2)" : "Needs you (2)"}
            </span>
          </div>
        ) : null}
      </div>

      <SettingsRow
        title={isArabic ? "شكل مؤشر المحادثة" : "Thread status indicator"}
        description={
          isArabic
            ? "اختر كيف تظهر حالات «يعمل، خلص، موافقة، سؤال» في السايدبار."
            : "Choose how Working, Done, Approval, and Question states appear in the sidebar."
        }
        control={
          <div
            role="radiogroup"
            aria-label={isArabic ? "شكل مؤشر المحادثة" : "Thread status indicator"}
            className="grid w-full grid-cols-3 gap-1 rounded-2xl bg-[var(--nish-surface)] p-1 ring-1 ring-inset ring-border/70 sm:w-auto"
          >
            {STYLE_OPTIONS.map((option) => {
              const active = sidebarStatusStyle === option.value;
              return (
                <button
                  key={option.value}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  onClick={() => setNishPreferences({ sidebarStatusStyle: option.value })}
                  className={cn(
                    "min-h-9 rounded-xl px-2.5 text-xs font-medium whitespace-nowrap transition-colors",
                    active
                      ? "bg-foreground text-background shadow-xs"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  {isArabic ? option.ar : option.en}
                </button>
              );
            })}
          </div>
        }
      />

      <SettingsRow
        title={isArabic ? "نبض الحالات الحية" : "Live status pulse"}
        description={
          isArabic
            ? "نبض هادئ على المحادثات الجارية أو التي تنتظر موافقة أو سؤالاً."
            : "Subtle pulse halo on running threads or ones waiting on approval or input."
        }
        control={
          <Switch
            checked={sidebarStatusPulse}
            onCheckedChange={(checked) =>
              setNishPreferences({ sidebarStatusPulse: Boolean(checked) })
            }
            aria-label={isArabic ? "نبض الحالات الحية" : "Live status pulse"}
          />
        }
      />

      <SettingsRow
        title={isArabic ? "قائمة سايدبار مضغوطة" : "Compact sidebar list"}
        description={
          isArabic
            ? "صفوف أكثر إحكاماً لتصفّح أسرع عندما يطول السايدبار وتكثر المحادثات."
            : "Tighter row spacing so long sidebars with many threads stay easy to scan."
        }
        control={
          <Switch
            checked={sidebarCompact}
            onCheckedChange={(checked) => setNishPreferences({ sidebarCompact: Boolean(checked) })}
            aria-label={isArabic ? "قائمة سايدبار مضغوطة" : "Compact sidebar list"}
          />
        }
      />

      <SettingsRow
        title={isArabic ? "شريط المهام الجارية أسفل السايدبار" : "Active dock at bottom of sidebar"}
        description={
          isArabic
            ? "تثبيت شريط تفاعلي أسفل السايدبار للوصول السريع للمحادثات الجارية أو التي تحتاج ردّك."
            : "Pin a thumb-reachable dock above the sidebar footer for running chats and requests waiting on you."
        }
        control={
          <Switch
            checked={sidebarActiveDock}
            onCheckedChange={(checked) =>
              setNishPreferences({ sidebarActiveDock: Boolean(checked) })
            }
            aria-label={
              isArabic ? "شريط المهام الجارية أسفل السايدبار" : "Active dock at bottom of sidebar"
            }
          />
        }
      />
    </SettingsSection>
  );
}
