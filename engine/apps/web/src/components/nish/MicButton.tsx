import { useEffect, useRef, useState } from "react";

import { stackedThreadToast, toastManager } from "../ui/toast";
import { Button } from "../ui/button";
import { CheckIcon, MicIcon, XIcon } from "lucide-react";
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

const BARS = 28;

function clock(seconds: number) {
  const m = Math.floor(seconds / 60);
  const r = seconds % 60;
  return `${m}:${r < 10 ? "0" : ""}${r}`;
}

/**
 * Tap to talk, tap ✓ to finish. It keeps listening through pauses (the phone restarts its recognizer
 * and keeps what it heard); only ✓ or ✕ ends it. The words land at the end of the draft.
 */
export function NishMicButton(props: { disabled: boolean; onText: (text: string) => void }) {
  const [listening, setListening] = useState(false);
  const [heard, setHeard] = useState("");
  const [status, setStatus] = useState("");
  const [levels, setLevels] = useState<ReadonlyArray<number>>(() => Array(BARS).fill(0));
  const [seconds, setSeconds] = useState(0);
  const [finishing, setFinishing] = useState(false);
  const [anchor, setAnchor] = useState(0);
  const button = useRef<HTMLSpanElement>(null);
  const onText = useRef(props.onText);
  onText.current = props.onText;

  useEffect(() => {
    if (!listening) return;
    const hear = (event: Event) => {
      const { type, text } = (event as CustomEvent<{ type: string; text: string }>).detail;
      if (type === "partial") setHeard(text);
      else if (type === "level") {
        const value = Math.max(0, Math.min(1, Number(text) || 0));
        setLevels((previous) => [...previous.slice(1), value]);
      } else if (type === "status") setStatus(text);
      else {
        setListening(false);
        setFinishing(false);
        if (type === "final" && text) onText.current(text);
        else if (text) toastManager.add(stackedThreadToast({ type: "warning", title: text }));
      }
    };
    window.addEventListener("nish-mic", hear);
    // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- a one-second clock for the recording's length
    const timer = window.setInterval(() => setSeconds((value) => value + 1), 1000);
    return () => {
      window.removeEventListener("nish-mic", hear);
      window.clearInterval(timer);
    };
  }, [listening]);

  // Leaving this draft drops the recording, so words never land in another chat.
  const live = useRef(false);
  live.current = listening;
  useEffect(
    () => () => {
      if (live.current) bridge()?.micCancel();
    },
    [],
  );

  const start = () => {
    // The panel sits just above the composer, across the screen's width.
    const box = button.current?.closest("form")?.getBoundingClientRect() ?? button.current?.getBoundingClientRect();
    setAnchor(box ? Math.max(12, window.innerHeight - box.top + 10) : 160);
    setHeard("");
    setStatus("");
    setLevels(Array(BARS).fill(0));
    setSeconds(0);
    setFinishing(false);
    setListening(true);
    bridge()?.micStart();
  };
  const finish = () => {
    setFinishing(true);
    bridge()?.micFinish();
  };
  const cancel = () => {
    bridge()?.micCancel();
    setListening(false);
    setFinishing(false);
  };

  return (
    <span ref={button} className="relative inline-flex">
      {listening ? (
        <span
          dir={nishDir}
          role="status"
          aria-live="polite"
          data-nish-mic-panel
          style={{ bottom: anchor }}
          className="nish-mic-panel fixed inset-x-3 z-40 mx-auto flex max-w-xl flex-col gap-2 rounded-[22px] bg-popover p-2 text-popover-foreground"
        >
          <span
            dir="auto"
            className={
              "line-clamp-3 min-h-6 px-3 pt-1 text-[15px] leading-6 " +
              (heard ? "text-foreground" : "text-muted-foreground")
            }
          >
            {heard ||
              status ||
              (finishing
                ? isArabic
                  ? "أكتب ما قلته…"
                  : "Writing it down…"
                : isArabic
                  ? "تكلّم، وأنا أسمعك. خذ راحتك."
                  : "Go ahead, I'm listening. Take your time.")}
          </span>
          <span className="flex items-center gap-2">
            <button
              type="button"
              aria-label={isArabic ? "إلغاء التسجيل" : "Discard recording"}
              onPointerDown={(event) => event.preventDefault()}
              onClick={cancel}
              className="grid size-10 shrink-0 place-items-center rounded-full bg-[var(--nish-raised)] text-muted-foreground outline-none transition-[scale] duration-150 active:scale-95 focus-visible:ring-2 focus-visible:ring-foreground/30"
            >
              <XIcon className="size-4" />
            </button>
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
            <span dir="ltr" className="shrink-0 font-mono text-xs tabular-nums text-muted-foreground">
              {clock(seconds)}
            </span>
            <button
              type="button"
              aria-label={isArabic ? "تم، أضف النص" : "Done, add the text"}
              disabled={finishing}
              onPointerDown={(event) => event.preventDefault()}
              onClick={finish}
              className="grid size-10 shrink-0 place-items-center rounded-full bg-foreground text-background outline-none transition-[scale,opacity] duration-150 active:scale-95 disabled:opacity-60 focus-visible:ring-2 focus-visible:ring-foreground/30"
            >
              <CheckIcon className="size-4" />
            </button>
          </span>
        </span>
      ) : null}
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
        onClick={listening ? finish : start}
        className="rounded-full"
      >
        <MicIcon />
      </Button>
    </span>
  );
}
