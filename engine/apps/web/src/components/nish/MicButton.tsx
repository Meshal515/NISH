import { useEffect, useRef, useState } from "react";

import { stackedThreadToast, toastManager } from "../ui/toast";
import { Button } from "../ui/button";
import { CheckIcon, MicIcon, SparklesIcon, XIcon } from "lucide-react";
import { asMeant } from "./heard.logic";
import { isArabic, nishDir } from "./text";

/** The phone's own dictation, offered by the app around this screen (Android's recognizer or the chosen engine). */
interface MicBridge {
  micStart(): void;
  micStartSession?(key: string): void;
  micFinish(): void;
  micCancel(): void;
}

const bridge = (): MicBridge | null => {
  if (typeof window === "undefined") return null;
  const native = (window as unknown as { NishNative?: Partial<MicBridge> }).NishNative;
  return native?.micStart ? (native as MicBridge) : null;
};

export const hasPhoneMic = () => bridge() !== null;

/** Distinct sibling key for NishMicButton beside ComposerFooterPrimaryActions (`${envId}:${threadId}`). */
export const phoneMicKey = (ownerKey: string) => `phone-mic:${ownerKey}`;

/** T3's transcript cleanup, as `useNishDictationCleanup` offers it to this draft. */
export interface DictationCleanup {
  readonly available: boolean;
  readonly on: boolean;
  readonly toggle: () => void;
  readonly clean: (
    transcript: string,
    before: string,
    signal: AbortSignal,
  ) => Promise<string> | null;
}

type MicEvent = CustomEvent<{ type: string; text: string; session?: string }>;
const BARS = 22;
let nextRecording = 0;

export function clock(seconds: number) {
  const m = Math.floor(seconds / 60);
  const r = seconds % 60;
  return `${m}:${r < 10 ? "0" : ""}${r}`;
}

const joinWords = (base: string, words: string) =>
  !words ? base : base && !/\s$/.test(base) ? `${base} ${words}` : `${base}${words}`;

const normalizeDraftCompare = (value: string) => value.replace(/\s+/g, " ").trim();

export interface DictationDraftState {
  base: string;
  shown: string;
  skip: string;
  written: string;
  lastSpoken: string;
}

/**
 * Reconciles incremental speech recognition output into the composer draft without duplicating words
 * when Tiptap normalizes whitespace, while still preserving manual user edits mid-dictation.
 */
export function applyDictationPartial(
  s: DictationDraftState,
  said: string,
  currentDraft: string,
): string {
  const spoken = said.trim();
  if (!spoken) return currentDraft;
  const expected = s.written || joinWords(s.base, s.shown);
  if (normalizeDraftCompare(currentDraft) !== normalizeDraftCompare(expected)) {
    s.base = currentDraft;
    s.skip = s.lastSpoken || `${s.skip} ${s.shown}`.trim();
    s.shown = "";
  }
  s.lastSpoken = spoken;
  const fresh = s.skip && spoken.startsWith(s.skip) ? spoken.slice(s.skip.length).trim() : spoken;
  // What was heard stays in lastSpoken, so the next partial still lines up; the draft gets what was meant.
  s.shown = asMeant(fresh);
  const next = joinWords(s.base, s.shown);
  s.written = next;
  return next;
}

type Phase = "listening" | "finishing" | "polishing";
/** A stable child of the editor surface. The editor itself is the only transcript. */
export function NishMicButton(props: {
  disabled: boolean;
  readDraft: () => string;
  writeDraft: (text: string) => void;
  cleanup?: DictationCleanup;
  onRecordingChange?: (active: boolean) => void;
}) {
  const [phase, setPhase] = useState<Phase | null>(null);
  const [seconds, setSeconds] = useState(0);
  const [status, setStatus] = useState("");
  const meter = useRef<HTMLSpanElement>(null);
  const levels = useRef(new Float32Array(BARS));
  const root = useRef<HTMLSpanElement>(null);
  const polishing = useRef<AbortController | null>(null);
  const live = useRef<Phase | null>(null);
  const recording = useRef("");
  const started = useRef(0);
  const draft = useRef(props);
  draft.current = props;
  // the draft before this recording, the words of it shown, and words already in the draft after typing meanwhile
  const session = useRef<DictationDraftState>({
    base: "",
    shown: "",
    skip: "",
    written: "",
    lastSpoken: "",
  });
  const show = (said: string) => {
    const next = applyDictationPartial(session.current, said, draft.current.readDraft());
    draft.current.writeDraft(next);
  };
  const changePhase = (next: Phase | null) => {
    live.current = next;
    setPhase(next);
    draft.current.onRecordingChange?.(next !== null);
  };
  const close = () => changePhase(null);

  /** ✓ heard everything: cleanup, when on, replaces the words it wrote, unless the draft changed meanwhile. */
  const settle = (text: string) => {
    if (text.trim()) show(text);
    const s = session.current;
    const controller = new AbortController();
    const job =
      s.shown && draft.current.cleanup?.on
        ? draft.current.cleanup.clean(s.shown, s.base, controller.signal)
        : null;
    if (!job) return close();
    polishing.current = controller;
    changePhase("polishing");
    const raw = joinWords(s.base, s.shown);
    job
      .then((cleaned) => {
        if (controller.signal.aborted) return;
        if (cleaned.trim() && draft.current.readDraft() === raw) {
          s.shown = cleaned.trim();
          draft.current.writeDraft(joinWords(s.base, s.shown));
        }
      })
      .catch(() => {
        if (controller.signal.aborted) return;
        toastManager.add(
          stackedThreadToast({
            type: "warning",
            title: isArabic
              ? "تعذّر تصحيح النص، فبقي كما سُمع."
              : "Cleanup failed. Your original words are still in the draft.",
          }),
        );
      })
      .finally(() => {
        if (polishing.current === controller) polishing.current = null;
        if (!controller.signal.aborted) close();
      });
  };
  const receive = useRef<((event: MicEvent) => void) | null>(null);
  receive.current = ({ detail }) => {
    if (!detail || (live.current !== "listening" && live.current !== "finishing")) return;
    if (detail.session && detail.session !== recording.current) return;
    const { type, text } = detail;
    if (type === "level") {
      // Meter updates stay out of the editor's render loop. The narrowest meter
      // still includes its newest sample because all of its bars share the width.
      const bars = meter.current?.children;
      if (bars?.length) {
        const values = levels.current;
        values.copyWithin(0, 1);
        values[BARS - 1] = Math.max(0, Math.min(1, Number(text) || 0));
        for (let i = 0; i < bars.length; i++) {
          const bar = bars[i] as HTMLElement;
          bar.style.transform = `scaleY(${0.13 + (values[i] ?? 0) * 0.87})`;
        }
      }
    } else if (type === "partial" && text?.trim()) {
      setStatus("");
      show(text);
      const editor = root.current?.closest("form")?.querySelector<HTMLElement>(".composer-tiptap");
      if (editor)
        requestAnimationFrame(() => {
          if (editor.isConnected && live.current) editor.scrollTop = editor.scrollHeight;
        });
    } else if (type === "status") {
      setStatus(text || "");
    } else if (type === "final") {
      settle(text);
    } else if (type === "end") {
      close();
      if (text) toastManager.add(stackedThreadToast({ type: "warning", title: text }));
    }
  };

  useEffect(() => {
    // Install before the first tap, including permission failures delivered synchronously.
    const hear = (event: Event) => receive.current?.(event as MicEvent);
    window.addEventListener("nish-mic", hear);
    return () => {
      window.removeEventListener("nish-mic", hear);
      const active = live.current;
      live.current = null;
      polishing.current?.abort();
      if (active === "listening" || active === "finishing") bridge()?.micCancel();
      if (active) draft.current.onRecordingChange?.(false);
    };
  }, []);

  useEffect(() => {
    if (phase !== "listening") return;
    const timer = window.setInterval(
      () => setSeconds(Math.floor((performance.now() - started.current) / 1000)),
      1000,
    );
    return () => window.clearInterval(timer);
  }, [phase]);

  useEffect(() => {
    if (phase !== "finishing" && phase !== "polishing") return;
    const timer = window.setTimeout(
      () => {
        if (live.current !== phase) return;
        cancel(true);
        toastManager.add(
          stackedThreadToast({
            type: "warning",
            title: isArabic
              ? "انتهت المهلة. حُفظ النص في المسودة."
              : "Timed out. The draft was kept.",
          }),
        );
      },
      phase === "finishing" ? 9000 : 30000,
    );
    return () => window.clearTimeout(timer);
  }, [phase]);

  const start = () => {
    const native = bridge();
    if (!native || live.current) return;
    const initial = draft.current.readDraft();
    session.current = { base: initial, shown: "", skip: "", written: initial, lastSpoken: "" };
    recording.current = `${Date.now()}-${++nextRecording}`;
    started.current = performance.now();
    levels.current.fill(0);
    setSeconds(0);
    setStatus("");
    changePhase("listening");
    if (native.micStartSession) native.micStartSession(recording.current);
    else native.micStart();
  };
  const finish = () => {
    if (live.current !== "listening") return;
    changePhase("finishing");
    bridge()?.micFinish();
  };
  function cancel(keep = false) {
    const previous = live.current;
    if (!previous) return;
    close();
    if (previous === "polishing") {
      polishing.current?.abort();
      polishing.current = null;
      return;
    }
    bridge()?.micCancel();
    const s = session.current;
    if (
      !keep &&
      normalizeDraftCompare(draft.current.readDraft()) ===
        normalizeDraftCompare(s.written || joinWords(s.base, s.shown))
    )
      draft.current.writeDraft(s.base);
  }

  const cleanup = props.cleanup;
  const hint =
    phase === "polishing"
      ? isArabic
        ? "تصحيح النص…"
        : "Cleaning up…"
      : phase === "finishing"
        ? isArabic
          ? "جارٍ إنهاء الإملاء…"
          : "Finishing…"
        : status || (isArabic ? "أستمع إليك" : "Listening");
  return (
    <span ref={root} data-nish-mic="" data-listening={phase ?? undefined} className="inline-flex">
      {phase === null ? (
        <Button
          type="button"
          size="icon-sm"
          variant="ghost"
          disabled={props.disabled}
          aria-label={isArabic ? "إدخال صوتي" : "Voice input"}
          onPointerDown={(event) => event.preventDefault()}
          onClick={start}
          className="rounded-full"
        >
          <MicIcon />
        </Button>
      ) : (
        <span
          data-nish-mic-panel=""
          data-phase={phase}
          dir={nishDir}
          className="nish-mic-inline"
          onPointerDown={(event) => event.preventDefault()}
        >
          <button
            type="button"
            onClick={() => cancel()}
            aria-label={
              phase === "polishing"
                ? isArabic
                  ? "تخطَّ التصحيح"
                  : "Skip cleanup"
                : isArabic
                  ? "إلغاء التسجيل"
                  : "Discard recording"
            }
          >
            <XIcon />
          </button>
          <span className="nish-voice-center">
            <span role="status" className="nish-voice-state">
              <span>{hint}</span>
              <time dir="ltr">{clock(seconds)}</time>
            </span>
            {phase === "listening" && (
              <span className="nish-voice-wave" aria-hidden dir="ltr" ref={meter}>
                {Array.from({ length: BARS }, (_, i) => (
                  <i key={i} />
                ))}
              </span>
            )}
          </span>
          {cleanup?.available && phase === "listening" && (
            <button
              type="button"
              aria-pressed={cleanup.on}
              onClick={cleanup.toggle}
              aria-label={isArabic ? "تصحيح النص بعد الانتهاء" : "Clean up the text when done"}
            >
              <SparklesIcon />
            </button>
          )}
          {phase !== "polishing" && (
            <button
              type="button"
              data-accept=""
              onClick={finish}
              aria-label={isArabic ? "تم، أضف النص" : "Done, add the text"}
              disabled={phase !== "listening"}
            >
              <CheckIcon />
            </button>
          )}
        </span>
      )}
    </span>
  );
}
