// NISH's first-run intro. Its copy is NISH's own, in both languages.
/* oxlint-disable t3code/no-untranslated-copy, shadcn/no-unknown-classes -- NISH copy in both languages; kit.css styles the intro by these names. */
import { useEffect, useState } from "react";

import { setAppearanceMode } from "../../hooks/useTheme";
import { NishIcon, type NishIconName } from "./icons";
import { isArabic, nishDir } from "./text";

const SEEN = "nish.intro.v1";

export function nishIntroSeen(): boolean {
  try {
    return localStorage.getItem(SEEN) === "1";
  } catch {
    return true;
  }
}

const words = isArabic
  ? ["فكرتك", "وكلاؤك", "مشروعك", "بين يديك"]
  : ["Your idea", "Your agents", "Your project", "In your hands"];

const copy = isArabic
  ? {
      tagline: "كل وكلائك في مكان واحد. على الجوال والكمبيوتر.",
      start: "ابدأ",
      next: "التالي",
      back: "رجوع",
      skip: "تخطي",
      lookTitle: "اختر شكل NISH",
      lookBody: "تقدر تغيّره لاحقًا من الإعدادات.",
      dark: "داكن",
      light: "فاتح",
      system: "حسب الجهاز",
      tourTitle: "هذا NISH",
      readyTitle: "كل شيء جاهز",
      readyBody: "بقي أن تربط مزوّدًا واحدًا على الأقل، ثم ابدأ أول محادثة.",
      connect: "اربط المزوّدين",
      steps: ["الشكل", "التعريف", "جاهز"],
    }
  : {
      tagline: "All your agents in one place. On your phone and your computer.",
      start: "Start",
      next: "Next",
      back: "Back",
      skip: "Skip",
      lookTitle: "Choose how NISH looks",
      lookBody: "You can change this later in Settings.",
      dark: "Dark",
      light: "Light",
      system: "Match device",
      tourTitle: "This is NISH",
      readyTitle: "You're set",
      readyBody: "Connect at least one provider, then start your first chat.",
      connect: "Connect providers",
      steps: ["Look", "Tour", "Ready"],
    };

const tour: ReadonlyArray<readonly [NishIconName, string, string]> = isArabic
  ? [
      [
        "newchat",
        "المحادثة",
        "اكتب لأي وكيل: Claude أو Codex أو غيرهما، وبدّل النموذج من نفس السطر.",
      ],
      ["canvas", "الكانفاس", "لوحة واسعة ترتّب عليها الأفكار والمهام والوكلاء جنبًا إلى جنب."],
      ["vault", "الخزنة", "ما يجب أن يتذكره NISH عنك وعن مشاريعك، في مكان واحد آمن."],
      ["library", "المكتبة", "كل ما صنعه الوكلاء من ملفات وصفحات، تجده وتشاركه."],
      ["phone", "الجوال والكمبيوتر", "اربط الجهازين على نفس الشبكة، وتابع المحادثة من أيهما."],
    ]
  : [
      [
        "newchat",
        "Chat",
        "Talk to any agent, Claude, Codex or others, and switch model in the same line.",
      ],
      ["canvas", "Canvas", "A wide board to lay out ideas, tasks and agents side by side."],
      [
        "vault",
        "Vault",
        "What NISH should remember about you and your projects, in one safe place.",
      ],
      ["library", "Library", "Everything your agents made, files and pages, to find and share."],
      [
        "phone",
        "Phone and computer",
        "Link both on the same network and pick up a chat on either.",
      ],
    ];

/** The first-run intro: the mark opens, then look, tour and ready, before providers are connected. */
export function NishIntro(props: { readonly onDone: () => void }) {
  const [step, setStep] = useState(0);
  const [word, setWord] = useState(0);
  const [mode, setMode] = useState<"dark" | "light" | "system">("system");

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- a timer cycles the words in the mark's gap.
  useEffect(() => {
    if (step !== 0) return;
    const id = window.setInterval(() => setWord((w) => (w + 1) % words.length), 1400);
    return () => window.clearInterval(id);
  }, [step]);

  const finish = () => {
    try {
      localStorage.setItem(SEEN, "1");
    } catch {
      // Private mode: the intro shows again next time.
    }
    props.onDone();
  };
  const pick = (next: "dark" | "light" | "system") => {
    setMode(next);
    setAppearanceMode(next);
  };

  return (
    <div
      dir={nishDir}
      data-nish-intro
      data-step={step}
      className="scrollbar-gutter-both fixed inset-0 z-[90] overflow-y-auto bg-background text-foreground"
    >
      {step === 0 ? (
        <section className="nish-intro-open flex min-h-dvh flex-col items-center justify-center gap-10 px-6 py-12 text-center">
          <div className="nish-intro-mark relative">
            <svg
              aria-hidden
              viewBox="362 327 530 618"
              className="h-56 w-auto md:h-80"
              fill="currentColor"
            >
              <path
                className="nish-intro-top"
                d="M362 401L486 327L765 508V602L486 411L435 443V812L549 885L484 928L362 852Z"
              />
              <path
                className="nish-intro-bottom"
                d="M704 371L771 327L892 401V851L739 945L490 784V700L739 862L817 812V443Z"
              />
              <path className="nish-intro-mid" d="M490 571L537 540L765 695V744L730 766L490 609Z" />
            </svg>
            <p
              key={word}
              aria-live="polite"
              className="nish-intro-word absolute inset-0 grid place-items-center text-2xl font-semibold md:text-4xl"
            >
              {words[word]}
            </p>
          </div>
          <div className="nish-intro-rise flex flex-col items-center gap-3">
            <h1 className="text-4xl font-semibold tracking-tight md:text-6xl">NISH</h1>
            <p className="max-w-md text-base text-muted-foreground md:text-lg">{copy.tagline}</p>
          </div>
          <button
            type="button"
            onClick={() => setStep(1)}
            className="nish-intro-rise nish-intro-cta h-12 min-w-44 rounded-2xl bg-foreground px-8 text-base font-semibold text-background"
          >
            {copy.start}
          </button>
        </section>
      ) : (
        <section className="mx-auto flex min-h-dvh w-full max-w-5xl flex-col px-6 py-8 md:px-12 md:py-12">
          <header className="flex items-center justify-between gap-4">
            <ol className="flex items-center gap-2" aria-label={copy.steps.join(" · ")}>
              {copy.steps.map((name, i) => (
                <li
                  key={name}
                  aria-current={step === i + 1 ? "step" : undefined}
                  className="h-1.5 w-10 rounded-full bg-foreground/15 aria-[current]:bg-foreground"
                />
              ))}
            </ol>
            <button
              type="button"
              onClick={finish}
              className="h-10 rounded-xl px-3 text-sm text-muted-foreground hover:text-foreground"
            >
              {copy.skip}
            </button>
          </header>

          <div
            key={step}
            className="nish-intro-step flex flex-1 flex-col justify-center gap-8 py-10"
          >
            {step === 1 ? (
              <>
                <div className="flex flex-col gap-2">
                  <h2 className="text-3xl font-semibold md:text-5xl">{copy.lookTitle}</h2>
                  <p className="text-muted-foreground md:text-lg">{copy.lookBody}</p>
                </div>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  {(["dark", "light", "system"] as const).map((m) => (
                    <button
                      key={m}
                      type="button"
                      aria-pressed={mode === m}
                      onClick={() => pick(m)}
                      className="nish-intro-choice flex flex-col items-start gap-4 rounded-2xl border border-border p-4 text-start aria-pressed:border-foreground"
                    >
                      <span data-swatch={m} className="nish-intro-swatch h-24 w-full rounded-xl" />
                      <span className="text-lg font-medium">{copy[m]}</span>
                    </button>
                  ))}
                </div>
              </>
            ) : step === 2 ? (
              <>
                <h2 className="text-3xl font-semibold md:text-5xl">{copy.tourTitle}</h2>
                <ul className="grid grid-cols-1 gap-x-10 gap-y-6 md:grid-cols-2">
                  {tour.map(([icon, title, body], i) => (
                    <li
                      key={title}
                      style={{ animationDelay: `${i * 70}ms` }}
                      className="nish-intro-item flex items-start gap-4"
                    >
                      <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-(--nish-fill)">
                        <NishIcon name={icon} className="size-6" />
                      </span>
                      <span className="flex flex-col gap-1">
                        <span className="text-lg font-semibold">{title}</span>
                        <span className="text-muted-foreground">{body}</span>
                      </span>
                    </li>
                  ))}
                </ul>
              </>
            ) : (
              <div className="flex flex-col items-center gap-6 text-center">
                <svg
                  aria-hidden
                  viewBox="362 327 530 618"
                  className="nish-intro-ready h-24 w-auto"
                  fill="currentColor"
                >
                  <path d="M362 401L486 327L765 508V602L486 411L435 443V812L549 885L484 928L362 852Z" />
                  <path d="M704 371L771 327L892 401V851L739 945L490 784V700L739 862L817 812V443Z" />
                  <path d="M490 571L537 540L765 695V744L730 766L490 609Z" />
                </svg>
                <h2 className="text-3xl font-semibold md:text-5xl">{copy.readyTitle}</h2>
                <p className="max-w-md text-muted-foreground md:text-lg">{copy.readyBody}</p>
              </div>
            )}
          </div>

          <footer className="flex items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => setStep((s) => s - 1)}
              className="h-12 rounded-2xl px-5 text-base text-muted-foreground hover:text-foreground"
            >
              {copy.back}
            </button>
            <button
              type="button"
              onClick={() => (step === 3 ? finish() : setStep((s) => s + 1))}
              className="h-12 min-w-40 rounded-2xl bg-foreground px-6 text-base font-semibold text-background"
            >
              {step === 3 ? copy.connect : copy.next}
            </button>
          </footer>
        </section>
      )}
    </div>
  );
}
