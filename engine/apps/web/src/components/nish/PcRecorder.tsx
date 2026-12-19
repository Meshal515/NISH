import { CheckIcon, XIcon } from "lucide-react";
import { useEffect, useState } from "react";

import { ComposerDictationLevel } from "../chat/ComposerSpeechButton";
import { clock } from "./MicButton";
import { isArabic, nishDir } from "./text";

type Phase = "recording" | "transcribing" | "post-processing";

export const isRecorderPhase = (phase: string): phase is Phase =>
  phase === "recording" || phase === "transcribing" || phase === "post-processing";

/**
 * The phone's recording transport on the PC, driven by T3's own dictation. It takes the composer's
 * footer in place, as on the phone (nish.css hides its neighbours while `data-listening` is set).
 */
export function NishPcRecorder(props: {
  readonly phase: Phase;
  readonly startedAt: number | null;
  readonly ownerKey: string;
  readonly onCancel: () => void;
  readonly onStop: () => void;
  readonly onSkip: () => void;
}) {
  const [now, setNow] = useState(() => Date.now());
  const recording = props.phase === "recording";
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- a clock for the recording's length
  useEffect(() => {
    if (!recording) return;
    const timer = window.setInterval(() => setNow(Date.now()), 500);
    return () => window.clearInterval(timer);
  }, [recording]);
  const seconds =
    props.startedAt === null ? null : Math.max(0, Math.floor((now - props.startedAt) / 1000));
  const cleaning = props.phase === "post-processing";
  const hint = recording
    ? isArabic
      ? "أستمع إليك"
      : "Listening"
    : cleaning
      ? isArabic
        ? "تصحيح النص…"
        : "Cleaning up…"
      : isArabic
        ? "جارٍ كتابة ما قلته…"
        : "Writing it down…";
  const discard = cleaning
    ? isArabic
      ? "تخطَّ التصحيح"
      : "Skip cleanup"
    : isArabic
      ? "إلغاء التسجيل"
      : "Discard recording";
  const accept = isArabic ? "تم، أضف النص" : "Done, add the text";
  return (
    <span data-nish-mic="" data-listening={props.phase} className="inline-flex">
      <span
        data-nish-mic-panel=""
        data-phase={props.phase}
        dir={nishDir}
        className="nish-mic-inline"
        onPointerDown={(event) => event.preventDefault()}
      >
        <button
          type="button"
          onClick={cleaning ? props.onSkip : props.onCancel}
          aria-label={discard}
          title={discard}
        >
          <XIcon />
        </button>
        <span className="nish-voice-center">
          <span role="status" className="nish-voice-hint">
            {hint}
          </span>
          <span className="nish-voice-level" aria-hidden dir="ltr">
            <ComposerDictationLevel size="compact" ownerKey={props.ownerKey} live={recording} />
          </span>
          {recording && seconds !== null ? <time dir="ltr">{clock(seconds)}</time> : null}
        </span>
        {cleaning ? null : (
          <button
            type="button"
            data-accept=""
            onClick={props.onStop}
            disabled={!recording}
            aria-label={accept}
            title={accept}
          >
            <CheckIcon />
          </button>
        )}
      </span>
    </span>
  );
}
