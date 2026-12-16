/* oxlint-disable t3code/no-untranslated-copy */
import { cn } from "../../lib/utils";
import { SettingsRow, SettingsSection } from "../settings/settingsLayout";
import {
  setNishPreferences,
  useNishPreferences,
  type ThinkingLanguageMode,
} from "./preferences";
import { isArabic, nishDir } from "./text";

const OPTIONS: ReadonlyArray<{
  readonly value: ThinkingLanguageMode;
  readonly ar: string;
  readonly en: string;
  readonly arHint: string;
  readonly enHint: string;
}> = [
  {
    value: "auto",
    ar: "ذكي",
    en: "Smart",
    arHint: "يبقى التفكير بلغة النموذج الأصلية لأعلى ذكاء ودقة برمجية، مع زر ترجمة فورية بضغطة واحدة.",
    enHint: "Keeps native model reasoning for peak accuracy, with 1-tap Arabic translation when needed.",
  },
  {
    value: "arabic",
    ar: "عربي تلقائي",
    en: "Auto Arabic",
    arHint: "عند فتح بطاقة التفكير تبدأ الترجمة العربية تلقائيًا مع إمكانية التبديل للنص الأصلي فورًا.",
    enHint: "Automatically translates reasoning into Arabic when expanded, with instant switch back to original.",
  },
  {
    value: "original",
    ar: "الأصلي فقط",
    en: "Original",
    arHint: "يعرض تفكير النموذج كما هو مع زر النسخ والترجمة اليدوية فقط عند الطلب.",
    enHint: "Shows raw reasoning with 1-tap copy and manual translation on demand.",
  },
];

/**
 * NISH Thinking / Reasoning presentation preference inside /settings/chat.
 */
export function NishChatThinkingSettings() {
  const { thinkingLanguage } = useNishPreferences();
  const active = OPTIONS.find((option) => option.value === thinkingLanguage) ?? OPTIONS[0]!;

  return (
    <SettingsSection
      id="nish-thinking-language"
      title={isArabic ? "تفكير النموذج والترجمة" : "Model reasoning & translation"}
    >
      <SettingsRow
        id="nish-thinking-language-mode"
        title={isArabic ? "لغة عرض التفكير" : "Reasoning display mode"}
        description={
          isArabic
            ? "يحافظ على تفكير النموذج بأقوى أداء دون استهلاك توكنز إضافية في الردود."
            : "Preserves peak reasoning intelligence without burning extra reasoning tokens."
        }
        control={
          <div
            dir={nishDir}
            role="radiogroup"
            aria-label={isArabic ? "لغة عرض التفكير" : "Reasoning display mode"}
            className="inline-grid w-full grid-cols-3 gap-1 rounded-[14px] border border-border/70 bg-background/70 p-1 sm:w-auto"
          >
            {OPTIONS.map((option) => {
              const selected = thinkingLanguage === option.value;
              return (
                <button
                  key={option.value}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  onClick={() => setNishPreferences({ thinkingLanguage: option.value })}
                  className={cn(
                    "min-h-9 rounded-[10px] px-2.5 text-xs font-medium transition-[background-color,color,transform] active:scale-[0.98]",
                    selected
                      ? "bg-foreground text-background shadow-xs"
                      : "text-muted-foreground hover:bg-muted/60 hover:text-foreground",
                  )}
                >
                  {isArabic ? option.ar : option.en}
                </button>
              );
            })}
          </div>
        }
      />
      <div
        dir={nishDir}
        className="px-4 py-3 text-xs leading-relaxed text-muted-foreground"
      >
        {isArabic ? active.arHint : active.enHint}
      </div>
    </SettingsSection>
  );
}
