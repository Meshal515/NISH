// NISH's first-run welcome. Its copy is NISH's own, in both languages.
/* oxlint-disable t3code/no-untranslated-copy, shadcn/no-unknown-classes -- NISH copy in both languages; kit.css styles the welcome by these names. */
import type { EnvironmentId } from "@t3tools/contracts";
import { useRef, useState } from "react";

import { updateClientSettings } from "../../hooks/useSettings";
import { setAppearanceMode } from "../../hooks/useTheme";
import { useAtomCommand } from "../../state/use-atom-command";
import { NishIcon } from "./icons";
import { choosePhoto, setNishPreferences, useNishPreferences } from "./preferences";
import { isArabic, nishDir } from "./text";
import { rememberName, vaultCommand } from "./memoryRecords";

const SEEN = "nish.intro.v1";
const AT = "nish.intro.step";

export function nishIntroSeen(): boolean {
  try {
    return localStorage.getItem(SEEN) === "1";
  } catch {
    return true;
  }
}

type Mode = "dark" | "light" | "system";

const copy = isArabic
  ? {
      tagline: "وكلاؤك كلهم في مكان واحد، على الجوال والكمبيوتر.",
      start: "ابدأ الإعداد",
      next: "متابعة",
      back: "رجوع",
      of: (n: number, all: number) => `الخطوة ${n} من ${all}`,
      langTitle: "بأي لغة تريد NISH؟",
      nameTitle: "بماذا تريد أن نناديك؟",
      nameBody: "نحفظه أولَ سجلّ في ذاكرتك، وتعدّله متى شئت من الخزنة.",
      nameLabel: "الاسم",
      addPhoto: "أضف صورة",
      changePhoto: "غيّر الصورة",
      photoHint: "الصورة اختيارية، وتظهر بجانب رسائلك. تستطيع إخفاءها من الإعدادات.",
      you: "أنت",
      skip: "تخطَّ",
      name: "الاسم",
      nameMemory: (name: string) => `اسمي ${name}، فنادِني به.`,
      langBody: "تتغير الواجهة كلها واتجاهها. تستطيع تغييرها لاحقًا من الإعدادات.",
      lookTitle: "اختر المظهر",
      lookBody: "الداكن مريح في الليل، والفاتح أوضح في النهار، أو اترك الجهاز يقرر.",
      dark: "داكن",
      light: "فاتح",
      system: "حسب الجهاز",
      readyTitle: "بقيت خطوة واحدة",
      readyBody:
        "اربط حساب وكيل واحدًا على الأقل، مثل Claude أو Codex، لتبدأ أول محادثة. يكفي تسجيل الدخول، ولا تحتاج إلى مفتاح.",
      lang: "اللغة",
      look: "المظهر",
      connect: "اربط الوكلاء",
      reloading: "جارٍ تغيير اللغة…",
    }
  : {
      tagline: "All your agents in one place, on your phone and your computer.",
      start: "Set up",
      next: "Continue",
      back: "Back",
      of: (n: number, all: number) => `Step ${n} of ${all}`,
      langTitle: "Which language should NISH use?",
      nameTitle: "What should we call you?",
      nameBody: "It becomes the first entry in your memory. Change it anytime in the Vault.",
      nameLabel: "Name",
      addPhoto: "Add a photo",
      changePhoto: "Change photo",
      photoHint:
        "The photo is optional and shows beside your messages. You can hide it in Settings.",
      you: "You",
      skip: "Skip",
      name: "Name",
      nameMemory: (name: string) => `My name is ${name}. Call me that.`,
      langBody:
        "The whole interface and its direction change. You can change it later in Settings.",
      lookTitle: "Choose an appearance",
      lookBody: "Dark is easy at night, light is clearer by day, or let your device decide.",
      dark: "Dark",
      light: "Light",
      system: "Match device",
      readyTitle: "One step left",
      readyBody:
        "Connect at least one agent account, such as Claude or Codex, to start your first chat. Signing in is enough; no key needed.",
      lang: "Language",
      look: "Appearance",
      connect: "Connect agents",
      reloading: "Changing language…",
    };

const MARK = [
  ["nish-intro-top", "M362 401L486 327L765 508V602L486 411L435 443V812L549 885L484 928L362 852Z"],
  ["nish-intro-bottom", "M704 371L771 327L892 401V851L739 945L490 784V700L739 862L817 812V443Z"],
  ["nish-intro-mid", "M490 571L537 540L765 695V744L730 766L490 609Z"],
] as const;

// NISH in the mark's own bar width (72), cap height 430, centred on it, each gap 38.
const LETTERS = [
  "M1000 850V420L1230 850V420",
  "M1340 420V850",
  "M1654 456H1450V635H1618V814H1414",
  "M1764 420V850M1764 635H1958M1958 420V850",
] as const;

const STEPS = 4;

/** The first-run welcome: the mark opens, then language, a name, appearance and the way into agent setup. */
export function NishIntro(props: {
  readonly environmentId: EnvironmentId;
  readonly onDone: () => void;
}) {
  const [step, setStep] = useState(() => {
    try {
      return Number(sessionStorage.getItem(AT) ?? 0) || 0;
    } catch {
      return 0;
    }
  });
  const [mode, setMode] = useState<Mode>("system");
  const [reloading, setReloading] = useState(false);
  const preferences = useNishPreferences();
  const [name, setName] = useState(preferences.name ?? "");
  const photoInput = useRef<HTMLInputElement>(null);
  const runVault = useAtomCommand(vaultCommand, { reportFailure: false });
  const trimmed = name.trim();

  const go = (next: number) => {
    try {
      sessionStorage.setItem(AT, String(next));
    } catch {
      // The step is only kept across a language reload.
    }
    setStep(next);
  };
  const finish = () => {
    try {
      localStorage.setItem(SEEN, "1");
      sessionStorage.removeItem(AT);
    } catch {
      // Private mode: the welcome shows again next time.
    }
    props.onDone();
  };
  const chooseLanguage = (language: "ar" | "en") => {
    if ((language === "ar") === isArabic) return go(2);
    try {
      localStorage.setItem("nish:language-follows-phone", "1");
      sessionStorage.setItem(AT, "2");
    } catch {
      // Settings still carry the choice.
    }
    setReloading(true);
    void updateClientSettings({ language }).finally(() => window.location.reload());
  };
  // The name lives on this device for NISH's own screens, and in memory for the agents.
  const keepName = () => {
    setNishPreferences({ name: trimmed || null });
    if (trimmed) void rememberName(runVault, props.environmentId, copy.nameMemory(trimmed));
  };
  const advance = () => {
    if (step === 2) keepName();
    if (step === STEPS) finish();
    else go(step + 1);
  };
  const pick = (next: Mode) => {
    setMode(next);
    setAppearanceMode(next);
  };

  if (step === 0) {
    return (
      <div
        dir={nishDir}
        data-nish-intro
        data-step={0}
        className="scrollbar-gutter-both fixed inset-0 z-[90] overflow-y-auto bg-background text-foreground"
      >
        <section className="flex min-h-dvh flex-col items-center justify-center gap-12 px-6 py-12 text-center">
          {/* The mark grows, turns and settles, then NISH is drawn beside it in the same strokes. */}
          <svg
            role="img"
            aria-label="NISH"
            viewBox="362 327 1632 618"
            className="nish-intro-wordmark h-auto w-full max-w-xl"
          >
            <g className="nish-intro-turn" fill="currentColor">
              {MARK.map(([name, d]) => (
                <path key={name} d={d} />
              ))}
            </g>
            <clipPath id="nish-intro-cap">
              <rect x="960" y="420" width="1040" height="430" />
            </clipPath>
            {/* Mitred joins, cut flat at the cap and base lines, keep the letters' corners square. */}
            <g
              clipPath="url(#nish-intro-cap)"
              fill="none"
              stroke="currentColor"
              strokeWidth={72}
              strokeLinejoin="miter"
              strokeMiterlimit={12}
              strokeLinecap="butt"
            >
              {LETTERS.map((d, index) => (
                <path
                  key={d}
                  d={d}
                  pathLength={1}
                  className="nish-intro-letter"
                  style={{ animationDelay: `${1.9 + index * 0.12}s` }}
                />
              ))}
            </g>
          </svg>
          <div className="nish-intro-rise flex flex-col items-center gap-4">
            <h1 className="sr-only">NISH</h1>
            <p className="max-w-lg text-lg text-balance text-muted-foreground md:text-xl">
              {copy.tagline}
            </p>
          </div>
          <button
            type="button"
            onClick={() => go(1)}
            className="nish-intro-rise nish-intro-primary h-14 min-w-52 rounded-2xl px-8 text-lg font-semibold"
          >
            {copy.start}
          </button>
        </section>
      </div>
    );
  }

  const choice = (on: boolean) =>
    `nish-intro-choice flex items-center gap-4 rounded-2xl p-4 text-start outline-none transition-colors focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-foreground ${on ? "is-on" : ""}`;

  return (
    <div
      dir={nishDir}
      data-nish-intro
      data-step={step}
      className="scrollbar-gutter-both fixed inset-0 z-[90] overflow-y-auto bg-background text-foreground"
    >
      <div className="grid min-h-dvh md:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
        <section className="flex flex-col px-6 py-8 md:px-16 md:py-14">
          <header className="flex items-center gap-3">
            <svg aria-hidden viewBox="362 327 530 618" className="h-7 w-auto" fill="currentColor">
              {MARK.map(([name, d]) => (
                <path key={name} d={d} />
              ))}
            </svg>
            <span className="text-lg font-semibold">NISH</span>
            <span className="ms-auto text-sm text-muted-foreground">{copy.of(step, STEPS)}</span>
          </header>
          <div className="mt-4 flex gap-1.5" aria-hidden>
            {Array.from({ length: STEPS }, (_, i) => (
              <span
                key={`bar-${String(i)}`}
                className={`h-1 flex-1 rounded-full ${i < step ? "bg-foreground" : "bg-foreground/12"}`}
              />
            ))}
          </div>

          <div
            key={step}
            className="nish-intro-step flex flex-1 flex-col justify-center gap-8 py-12"
          >
            {step === 1 ? (
              <>
                <div className="flex flex-col gap-3">
                  <h2 className="text-3xl font-semibold md:text-5xl">{copy.langTitle}</h2>
                  <p className="max-w-md text-muted-foreground md:text-lg">{copy.langBody}</p>
                </div>
                <div className="flex flex-col gap-3">
                  {(
                    [
                      ["ar", "العربية", "Arabic"],
                      ["en", "English", "الإنجليزية"],
                    ] as const
                  ).map(([id, name, other]) => {
                    const on = (id === "ar") === isArabic;
                    return (
                      <button
                        key={id}
                        type="button"
                        aria-pressed={on}
                        disabled={reloading}
                        onClick={() => chooseLanguage(id)}
                        className={choice(on)}
                      >
                        <span className="grid size-12 shrink-0 place-items-center rounded-xl bg-(--nish-fill) text-xl font-semibold">
                          {id === "ar" ? "ع" : "A"}
                        </span>
                        <span className="flex min-w-0 flex-1 flex-col">
                          <span className="text-lg font-semibold">{name}</span>
                          <span className="text-sm text-muted-foreground">{other}</span>
                        </span>
                        {on ? <NishIcon name="check" className="size-5" /> : null}
                      </button>
                    );
                  })}
                </div>
                {reloading ? (
                  <p className="text-sm text-muted-foreground">{copy.reloading}</p>
                ) : null}
              </>
            ) : step === 2 ? (
              <>
                <div className="flex flex-col gap-3">
                  <h2 className="text-3xl font-semibold md:text-5xl">{copy.nameTitle}</h2>
                  <p className="max-w-md text-muted-foreground md:text-lg">{copy.nameBody}</p>
                </div>
                <div className="flex items-end gap-4">
                  <button
                    type="button"
                    aria-label={preferences.photo ? copy.changePhoto : copy.addPhoto}
                    onClick={() => photoInput.current?.click()}
                    className="nish-intro-face size-16 shrink-0 rounded-full outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-foreground md:size-20"
                  >
                    {preferences.photo ? (
                      <img src={preferences.photo} alt="" />
                    ) : (
                      <NishIcon name="camera" className="size-6" />
                    )}
                  </button>
                  <label className="flex min-w-0 flex-1 flex-col gap-2">
                    <span className="text-sm text-muted-foreground">{copy.nameLabel}</span>
                    <input
                      value={name}
                      maxLength={40}
                      autoComplete="nickname"
                      enterKeyHint="next"
                      dir="auto"
                      onChange={(event) => setName(event.target.value)}
                      onKeyDown={(event) => {
                        if (event.key === "Enter" && !event.nativeEvent.isComposing) advance();
                      }}
                      className="nish-intro-input h-14 w-full min-w-0 rounded-2xl px-4 text-lg outline-none"
                    />
                  </label>
                </div>
                <p className="max-w-md text-sm text-muted-foreground">{copy.photoHint}</p>
                <input
                  ref={photoInput}
                  type="file"
                  accept="image/*"
                  hidden
                  onChange={(event) => {
                    const file = event.target.files?.[0];
                    event.target.value = "";
                    if (file) void choosePhoto(file).catch(() => undefined);
                  }}
                />
              </>
            ) : step === 3 ? (
              <>
                <div className="flex flex-col gap-3">
                  <h2 className="text-3xl font-semibold md:text-5xl">{copy.lookTitle}</h2>
                  <p className="max-w-md text-muted-foreground md:text-lg">{copy.lookBody}</p>
                </div>
                <div className="flex flex-col gap-3">
                  {(["dark", "light", "system"] as const).map((m) => (
                    <button
                      key={m}
                      type="button"
                      aria-pressed={mode === m}
                      onClick={() => pick(m)}
                      className={choice(mode === m)}
                    >
                      <span
                        data-swatch={m}
                        className="nish-intro-swatch size-12 shrink-0 rounded-xl"
                      />
                      <span className="flex-1 text-lg font-semibold">{copy[m]}</span>
                      {mode === m ? <NishIcon name="check" className="size-5" /> : null}
                    </button>
                  ))}
                </div>
              </>
            ) : (
              <div className="flex flex-col gap-6">
                <h2 className="text-3xl font-semibold md:text-5xl">{copy.readyTitle}</h2>
                <p className="max-w-md text-muted-foreground md:text-lg">{copy.readyBody}</p>
                <dl className="flex flex-col divide-y divide-foreground/8 rounded-2xl bg-(--nish-fill) px-4">
                  {trimmed ? (
                    <div className="flex items-center justify-between gap-4 py-3">
                      <dt className="text-muted-foreground">{copy.name}</dt>
                      <dd className="min-w-0 truncate font-medium">
                        <bdi>{trimmed}</bdi>
                      </dd>
                    </div>
                  ) : null}
                  <div className="flex items-center justify-between py-3">
                    <dt className="text-muted-foreground">{copy.lang}</dt>
                    <dd className="font-medium">{isArabic ? "العربية" : "English"}</dd>
                  </div>
                  <div className="flex items-center justify-between py-3">
                    <dt className="text-muted-foreground">{copy.look}</dt>
                    <dd className="font-medium">{copy[mode]}</dd>
                  </div>
                </dl>
              </div>
            )}
          </div>

          <footer className="flex items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => go(step - 1)}
              className="h-12 rounded-2xl px-4 text-base text-muted-foreground hover:text-foreground"
            >
              {copy.back}
            </button>
            <button
              type="button"
              disabled={reloading}
              onClick={advance}
              className="nish-intro-primary h-12 min-w-44 rounded-2xl px-6 text-base font-semibold"
            >
              {step === STEPS ? copy.connect : step === 2 && !trimmed ? copy.skip : copy.next}
            </button>
          </footer>
        </section>

        <aside aria-hidden className="nish-intro-stage hidden md:grid">
          <div
            key={`${step}-${mode}`}
            className="nish-intro-preview"
            data-look={step === 3 ? mode : undefined}
          >
            {step === 1 ? (
              <span className="nish-intro-glyph">{isArabic ? "ع" : "A"}</span>
            ) : step === 2 ? (
              // The root of the person's own tree: NISH, then them.
              <div className="nish-intro-root">
                <svg viewBox="362 327 530 618" className="h-12 w-auto" fill="currentColor">
                  {MARK.map(([part, d]) => (
                    <path key={part} d={d} />
                  ))}
                </svg>
                <span className="nish-intro-root-line" />
                <span className="nish-intro-face size-32 rounded-full text-5xl font-semibold">
                  {preferences.photo ? (
                    <img src={preferences.photo} alt="" />
                  ) : (
                    (Array.from(trimmed)[0] ?? <NishIcon name="user" className="size-12" />)
                  )}
                </span>
                <span className="nish-intro-root-name">
                  <bdi>{trimmed || copy.you}</bdi>
                </span>
              </div>
            ) : (
              <div className="nish-intro-screen">
                <div className="nish-intro-screen-side">
                  <svg viewBox="362 327 530 618" className="h-5 w-auto" fill="currentColor">
                    {MARK.map(([name, d]) => (
                      <path key={name} d={d} />
                    ))}
                  </svg>
                  {[70, 55, 62, 48, 58].map((w) => (
                    <span key={w} style={{ width: `${w}%` }} />
                  ))}
                </div>
                <div className="nish-intro-screen-main">
                  <span className="nish-intro-bubble" />
                  <span style={{ width: "72%" }} />
                  <span style={{ width: "58%" }} />
                  <span className="nish-intro-composer" />
                </div>
              </div>
            )}
          </div>
        </aside>
      </div>
    </div>
  );
}
