import { useEffect, useRef, useState } from "react";

import { stackedThreadToast, toastManager } from "../ui/toast";
import { Button } from "../ui/button";
import { MicIcon, XIcon } from "lucide-react";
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

/** Tap to talk, tap again to finish. The words land at the end of the draft. */
export function NishMicButton(props: { disabled: boolean; onText: (text: string) => void }) {
  const [listening, setListening] = useState(false);
  const [heard, setHeard] = useState("");
  const [status, setStatus] = useState("");
  const [level, setLevel] = useState(0);
  const onText = useRef(props.onText);
  onText.current = props.onText;

  useEffect(() => {
    if (!listening) return;
    const hear = (event: Event) => {
      const { type, text } = (event as CustomEvent<{ type: string; text: string }>).detail;
      if (type === "partial") setHeard(text);
      else if (type === "level") setLevel(Number(text) || 0);
      else if (type === "status") setStatus(text);
      else {
        setListening(false);
        if (type === "final" && text) onText.current(text);
        else if (text) toastManager.add(stackedThreadToast({ type: "warning", title: text }));
      }
    };
    window.addEventListener("nish-mic", hear);
    return () => window.removeEventListener("nish-mic", hear);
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

  const toggle = () => {
    if (listening) {
      bridge()?.micFinish();
      return;
    }
    setHeard("");
    setStatus("");
    setLevel(0);
    setListening(true);
    bridge()?.micStart();
  };

  return (
    <span className="relative inline-flex">
      {listening ? (
        <span
          dir={nishDir}
          role="status"
          className="absolute end-0 bottom-full mb-3 flex w-[min(20rem,80vw)] items-center gap-2 rounded-2xl border bg-popover py-1 ps-4 pe-1 text-sm text-popover-foreground shadow-lg duration-200 animate-in fade-in slide-in-from-bottom-1 motion-reduce:animate-none"
        >
          <span dir="auto" className="min-w-0 flex-1 truncate">
            {heard || status || (isArabic ? "أستمع إليك…" : "Listening…")}
          </span>
          <button
            type="button"
            aria-label={isArabic ? "إلغاء" : "Cancel"}
            onClick={() => {
              bridge()?.micCancel();
              setListening(false);
            }}
            className="grid size-9 shrink-0 place-items-center rounded-full text-muted-foreground outline-none focus-visible:ring-2 focus-visible:ring-foreground/30"
          >
            <XIcon className="size-4" />
          </button>
        </span>
      ) : null}
      <Button
        type="button"
        size="icon-sm"
        variant={listening ? "default" : "ghost"}
        disabled={props.disabled}
        aria-label={isArabic ? "إدخال صوتي" : "Voice input"}
        aria-pressed={listening}
        onPointerDown={(event) => event.preventDefault()}
        onClick={toggle}
        className="rounded-full"
        style={
          listening
            ? { boxShadow: `0 0 0 ${2 + Math.min(level, 1) * 7}px color-mix(in srgb, currentColor 18%, transparent)` }
            : undefined
        }
      >
        <MicIcon />
      </Button>
    </span>
  );
}
