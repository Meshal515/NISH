import { type CSSProperties, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

import { stackedThreadToast, toastManager } from "../ui/toast";
import { Button } from "../ui/button";
import { CheckIcon, MicIcon, SparklesIcon, XIcon } from "lucide-react";
import { isArabic, nishDir } from "./text";

/** The phone's own dictation, offered by the app around this screen (Android's recognizer or the chosen engine). */
interface MicBridge {
  micStart(): void;
  micFinish(): void;
  micCancel(): void;
}

const bridge = (): MicBridge | null => {
  if (typeof window === "undefined") return null;
  const native = (window as unknown as { NishNative?: Partial<MicBridge> }).NishNative;
  return native?.micStart ? (native as MicBridge) : null;
};

export const hasPhoneMic = () => bridge() !== null;

/** T3's transcript cleanup, as `useNishDictationCleanup` offers it to this draft. */
export interface DictationCleanup {
  readonly available: boolean;
  readonly on: boolean;
  readonly toggle: () => void;
  readonly clean: (transcript: string, before: string, signal: AbortSignal) => Promise<string> | null;
}

const BARS = 28;

function clock(seconds: number) {
  const m = Math.floor(seconds / 60);
  const r = seconds % 60;
  return `${m}:${r < 10 ? "0" : ""}${r}`;
}

const joinWords = (base: string, words: string) =>
  !words ? base : base && !/\s$/.test(base) ? `${base} ${words}` : `${base}${words}`;

type Phase = "listening" | "finishing" | "polishing";
type Frame = { left: number; width: number; bottom: number; height: number };

/**
 * Tap to talk, ✓ to finish. Only ✓ or ✕ ends it: the phone restarts its recognizer through pauses and keeps what
 * it heard. The panel lies over the composer itself (one bar, never a second one above it), shows the settled words
 * plainly and the ones still changing faded, and on ✓ runs T3's transcript cleanup when it is on. The words are
 * written into the draft as they are heard, so nothing shown is ever lost; ✕ takes them out again.
 */
export function NishMicButton(props: {
  disabled: boolean;
  readDraft: () => string;
  writeDraft: (text: string) => void;
  cleanup?: DictationCleanup;
}) {
  const [phase, setPhase] = useState<Phase | null>(null);
  const [heard, setHeard] = useState({ text: "", kept: 0 });
  const [status, setStatus] = useState("");
  const [levels, setLevels] = useState<ReadonlyArray<number>>(() => Array(BARS).fill(0));
  const [seconds, setSeconds] = useState(0);
  const [frame, setFrame] = useState<Frame | null>(null);
  const button = useRef<HTMLSpanElement>(null);
  const words = useRef<HTMLSpanElement>(null);
  const polishing = useRef<AbortController | null>(null);
  const draft = useRef(props);
  draft.current = props;
  // the draft before this recording, the words of it shown, and words already in the draft after typing meanwhile
  const session = useRef({ base: "", shown: "", skip: "" });
  const show = (said: string) => {
    const spoken = said.trim();
    const s = session.current;
    const current = draft.current.readDraft();
    if (current !== joinWords(s.base, s.shown)) {
      s.base = current;
      s.skip = `${s.skip} ${s.shown}`.trim();
      s.shown = "";
    }
    const fresh = spoken.startsWith(s.skip) ? spoken.slice(s.skip.length).trim() : spoken;
    s.shown = fresh;
    draft.current.writeDraft(joinWords(s.base, fresh));
  };
  const showRef = useRef(show);
  showRef.current = show;
  const listening = phase !== null;

  const close = () => {
    setPhase(null);
    setFrame(null);
  };

  /** ✓ heard everything: cleanup, when on, replaces the words it wrote, unless the draft changed meanwhile. */
  const settle = (text: string) => {
    showRef.current(text);
    const s = session.current;
    const controller = new AbortController();
    const job = s.shown && draft.current.cleanup?.on ? draft.current.cleanup.clean(s.shown, s.base, controller.signal) : null;
    if (!job) return close();
    polishing.current = controller;
    setHeard({ text: s.shown, kept: 0 });
    setPhase("polishing");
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
            title: isArabic ? "تعذّر تصحيح النص، فبقي كما سُمع." : "Cleanup failed; the words stay as heard.",
          }),
        );
      })
      .finally(() => {
        if (polishing.current === controller) polishing.current = null;
        if (!controller.signal.aborted) close();
      });
  };
  const settleRef = useRef(settle);
  settleRef.current = settle;

  useEffect(() => {
    if (phase !== "listening" && phase !== "finishing") return;
    const hear = (event: Event) => {
      const { type, text, kept } = (event as CustomEvent<{ type: string; text: string; kept?: number }>).detail;
      if (type === "partial") {
        setHeard({ text, kept: Math.min(kept ?? 0, text.length) });
        showRef.current(text);
      } else if (type === "level") {
        const value = Math.max(0, Math.min(1, Number(text) || 0));
        setLevels((previous) => [...previous.slice(1), value]);
      } else if (type === "status") setStatus(text);
      else if (type === "final" && text) settleRef.current(text);
      else {
        // what was shown stays in the draft; a message (no microphone, an error) is told, not written
        close();
        if (text) toastManager.add(stackedThreadToast({ type: "warning", title: text }));
      }
    };
    window.addEventListener("nish-mic", hear);
    return () => window.removeEventListener("nish-mic", hear);
  }, [phase]);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- a one-second clock for the recording's length
  useEffect(() => {
    if (!listening) return;
    const timer = window.setInterval(() => setSeconds((value) => value + 1), 1000);
    return () => window.clearInterval(timer);
  }, [listening]);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- follows the composer's box (keyboard, growing draft) so the panel never strands mid-screen
  useEffect(() => {
    if (!listening) return;
    const form = button.current?.closest("form");
    if (!form) return;
    const measure = () => {
      const box = form.getBoundingClientRect();
      setFrame({
        left: box.left,
        width: box.width,
        bottom: Math.max(0, window.innerHeight - box.bottom),
        height: box.height,
      });
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(form);
    window.addEventListener("resize", measure);
    window.visualViewport?.addEventListener("resize", measure);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", measure);
      window.visualViewport?.removeEventListener("resize", measure);
    };
  }, [listening]);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- the newest words stay in sight as the text grows
  useEffect(() => {
    const box = words.current;
    if (box) box.scrollTop = box.scrollHeight;
  }, [heard.text]);

  // Leaving this draft drops the recording, so words never land in another chat.
  const live = useRef(false);
  live.current = phase === "listening" || phase === "finishing";
  useEffect(
    () => () => {
      if (live.current) bridge()?.micCancel();
      polishing.current?.abort();
    },
    [],
  );

  const start = () => {
    setHeard({ text: "", kept: 0 });
    session.current = { base: draft.current.readDraft(), shown: "", skip: "" };
    setStatus("");
    setLevels(Array(BARS).fill(0));
    setSeconds(0);
    setPhase("listening");
    bridge()?.micStart();
  };
  const finish = () => {
    setPhase("finishing");
    bridge()?.micFinish();
  };
  const cancel = () => {
    if (phase === "polishing") {
      // the words stay as heard: only the cleanup is skipped
      polishing.current?.abort();
      polishing.current = null;
      return close();
    }
    bridge()?.micCancel();
    const s = session.current;
    if (draft.current.readDraft() === joinWords(s.base, s.shown)) draft.current.writeDraft(s.base);
    close();
  };

  const cleanup = props.cleanup;
  const settled = heard.text.slice(0, heard.kept);
  const changing = heard.text.slice(heard.kept);
  const hint =
    status ||
    (phase === "finishing"
      ? isArabic
        ? "أكتب ما قلته…"
        : "Writing it down…"
      : isArabic
        ? "تكلّم، أنا أسمعك."
        : "Go ahead, I'm listening.");

  const panel =
    listening && frame ? (
      <span
        dir={nishDir}
        role="status"
        aria-live="polite"
        data-nish-mic-panel
        data-phase={phase}
        style={{ left: frame.left, width: frame.width, bottom: frame.bottom, minHeight: frame.height }}
        className="nish-mic-panel fixed z-50 flex flex-col justify-end gap-1.5 rounded-[22px] bg-popover p-2 text-popover-foreground"
      >
        <span
          ref={words}
          dir="auto"
          className="nish-mic-words block max-h-[38vh] min-h-6 overflow-y-auto px-3 pt-1.5 text-[15px] leading-6 whitespace-pre-wrap"
        >
          {heard.text ? (
            phase === "polishing" ? (
              <span className="nish-mic-polish">{heard.text}</span>
            ) : (
              <>
                {settled}
                <span className="text-foreground/45">{changing}</span>
              </>
            )
          ) : (
            <span className="text-muted-foreground">{hint}</span>
          )}
        </span>
        <span className="flex items-center gap-2">
          <button
            type="button"
            aria-label={
              phase === "polishing"
                ? isArabic
                  ? "تخطَّ التصحيح"
                  : "Skip cleanup"
                : isArabic
                  ? "إلغاء التسجيل"
                  : "Discard recording"
            }
            onPointerDown={(event) => event.preventDefault()}
            onClick={cancel}
            className="grid size-10 shrink-0 place-items-center rounded-full bg-[var(--nish-raised)] text-muted-foreground outline-none transition-[scale] duration-150 active:scale-95 focus-visible:ring-2 focus-visible:ring-foreground/30"
          >
            <XIcon className="size-4" />
          </button>
          {phase === "polishing" ? (
            <span className="flex h-10 min-w-0 flex-1 items-center gap-2 px-1 text-sm text-muted-foreground">
              <SparklesIcon className="nish-mic-spark size-4 shrink-0" />
              {isArabic ? "أصحّح النص…" : "Cleaning up…"}
            </span>
          ) : (
            <>
              <span dir="ltr" aria-hidden className="flex h-10 min-w-0 flex-1 items-center gap-[3px] overflow-hidden px-1">
                {levels.map((level, index) => (
                  <span
                    // oxlint-disable-next-line react/no-array-index-key -- fixed slots of a rolling meter
                    key={index}
                    className="nish-mic-bar w-[3px] shrink-0 rounded-full bg-foreground/70"
                    style={{ height: `${Math.max(3, Math.round(4 + level * 26))}px` }}
                  />
                ))}
              </span>
              {cleanup?.available ? (
                <button
                  type="button"
                  aria-pressed={cleanup.on}
                  aria-label={isArabic ? "تصحيح النص بعد الانتهاء" : "Clean up the text when done"}
                  onPointerDown={(event) => event.preventDefault()}
                  onClick={cleanup.toggle}
                  className="nish-mic-cleanup grid size-8 shrink-0 place-items-center rounded-full outline-none transition-[scale,background-color,color] duration-150 active:scale-95 focus-visible:ring-2 focus-visible:ring-foreground/30"
                >
                  <SparklesIcon className="size-4" />
                </button>
              ) : null}
              <span dir="ltr" className="shrink-0 font-mono text-xs tabular-nums text-muted-foreground">
                {clock(seconds)}
              </span>
            </>
          )}
          <button
            type="button"
            aria-label={isArabic ? "تم، أضف النص" : "Done, add the text"}
            disabled={phase !== "listening"}
            onPointerDown={(event) => event.preventDefault()}
            onClick={finish}
            className="grid size-10 shrink-0 place-items-center rounded-full bg-foreground text-background outline-none transition-[scale,opacity] duration-150 active:scale-95 disabled:opacity-60 focus-visible:ring-2 focus-visible:ring-foreground/30"
          >
            <CheckIcon className="size-4" />
          </button>
        </span>
      </span>
    ) : null;

  return (
    <span
      ref={button}
      data-nish-mic=""
      data-listening={listening ? "" : undefined}
      // the voice's level, for the ring around the button while it listens
      style={{ "--nish-mic-level": String(levels[levels.length - 1] ?? 0) } as CSSProperties}
      className="relative inline-flex"
    >
      {panel ? createPortal(panel, document.body) : null}
      <Button
        type="button"
        size="icon-sm"
        variant={listening ? "default" : "ghost"}
        disabled={props.disabled}
        aria-label={
          listening ? (isArabic ? "إنهاء التسجيل" : "Finish recording") : isArabic ? "إدخال صوتي" : "Voice input"
        }
        aria-pressed={listening}
        onPointerDown={(event) => event.preventDefault()}
        onClick={phase === "listening" ? finish : phase === null ? start : undefined}
        className="rounded-full"
      >
        <MicIcon />
      </Button>
    </span>
  );
}
