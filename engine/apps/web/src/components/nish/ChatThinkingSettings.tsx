/* oxlint-disable t3code/no-untranslated-copy */
import { cn } from "../../lib/utils";
import { SettingsRow, SettingsSection } from "../settings/settingsLayout";
import {
  resolveThinkingTargetLanguage,
  setNishPreferences,
  useNishPreferences,
  type ThinkingLanguageMode,
} from "./preferences";
import { isArabic, nishDir } from "./text";

const OPTIONS: ReadonlyArray<{
  readonly value: ThinkingLanguageMode;
  readonly ar: string;
  readonly en: string;
}> = [
  { value: "app", ar: "لغة التطبيق", en: "App language" },
  { value: "device", ar: "لغة الجهاز", en: "Device language" },
  { value: "en", ar: "الإنجليزية", en: "English" },
];

/**
 * Automatic background model-reasoning language setting inside /settings/chat.
 */
export function NishChatThinkingSettings() {
  const { thinkingLanguage } = useNishPreferences();
  const target = resolveThinkingTargetLanguage(thinkingLanguage);

  return (
    <SettingsSection
      id="nish-thinking-language"
      title={isArabic ? "لغة تفكير النموذج" : "Model reasoning language"}
    >
      <SettingsRow
        id="nish-thinking-language-mode"
        title={isArabic ? "الترجمة التلقائية للتفكير" : "Automatic reasoning translation"}
        description={
          isArabic
            ? "يترجم تفكير النموذج تلقائيًا في الخلفية بأسلوب طبيعي مع إبقاء الأكواد والمصطلحات التقنية (مثل HTML وGitHub) كما هي. يدعم 12 لغة."
            : "Silently translates model reasoning in the background into natural language while keeping code and technical terms (HTML, GitHub, paths) intact. Supports 12 languages."
        }
        control={
          <div
            dir={nishDir}
            role="radiogroup"
            aria-label={isArabic ? "لغة تفكير النموذج" : "Model reasoning language"}
            className="inline-grid w-full grid-cols-3 gap-1 rounded-[14px] bg-background/75 p-1 sm:w-auto"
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
                    "min-h-9 rounded-[10px] px-2.5 text-xs font-medium whitespace-nowrap transition-[background-color,color,transform] active:scale-[0.98]",
                    selected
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
      <div
        dir={nishDir}
        className="flex items-center justify-between gap-3 px-4 py-3 text-xs text-muted-foreground"
      >
        <span>
          {isArabic
            ? `اللغة النشطة حاليًا: ${target.nativeName}`
            : `Active language: ${target.nativeName}`}
        </span>
        <span className="text-[11px] opacity-75">
          {isArabic ? "تلقائي بالكامل" : "Fully automatic"}
        </span>
      </div>
    </SettingsSection>
  );
}

/** How the model picker shows the thinking level: NISH's night-sky track, or a plain list. */
export function NishEffortStyleSettings() {
  const { effortStyle } = useNishPreferences();
  const options = [
    { value: "track", ar: "المسار الليلي", en: "Night track" },
    { value: "list", ar: "قائمة", en: "List" },
  ] as const;
  return (
    <SettingsSection id="nish-effort-style" title={isArabic ? "مستوى التفكير" : "Thinking level"}>
      <SettingsRow
        id="nish-effort-style-mode"
        title={isArabic ? "شكل اختيار مستوى التفكير" : "Thinking level picker"}
        description={
          isArabic
            ? "المسار الليلي يزداد ازدحامًا كلما ارتفع المستوى، والقائمة تعرض المستويات أسماءً."
            : "The night track grows busier with each level; the list shows the levels by name."
        }
        control={
          <div
            dir={nishDir}
            role="radiogroup"
            aria-label={isArabic ? "شكل اختيار مستوى التفكير" : "Thinking level picker"}
            className="inline-grid w-full grid-cols-2 gap-1 rounded-[14px] bg-background/75 p-1 sm:w-auto"
          >
            {options.map((option) => {
              const selected = effortStyle === option.value;
              return (
                <button
                  key={option.value}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  onClick={() => setNishPreferences({ effortStyle: option.value })}
                  className={cn(
                    "min-h-9 rounded-[10px] px-3 text-xs font-medium whitespace-nowrap transition-[background-color,color,transform] active:scale-[0.98]",
                    selected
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
    </SettingsSection>
  );
}
