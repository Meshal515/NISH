import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { MicIcon, MicOffIcon, PhoneOffIcon, HandIcon } from "lucide-react";

import { phoneCall } from "./phoneCall";
import { isArabic, nishDir } from "./text";
import type { CallComposer, CallMessage, CallPhase } from "./voiceCall";

const L = isArabic
  ? {
      call: "مكالمة صوتية",
      listening: "أستمع إليك",
      sending: "أرسل كلامك",
      held: "كلامك في الحقل، أرسله من هناك",
      working: "يعمل على طلبك",
      speaking: "يتحدث",
      muted: "الميكروفون مكتوم",
      attention: "يحتاج ردّك في المحادثة",
      noVoice: "الرد مكتوب فقط: النطق يحتاج إلى تحديث التطبيق",
      mute: "كتم",
      unmute: "تحدّث",
      interrupt: "قاطعه",
      end: "إنهاء",
    }
  : {
      call: "Voice call",
      listening: "Listening",
      sending: "Sending what you said",
      held: "Your words are in the box. Send them there",
      working: "Working on it",
      speaking: "Speaking",
      muted: "Microphone muted",
      attention: "Needs your answer in the chat",
      noVoice: "Replies are only written: speaking needs an app update",
      mute: "Mute",
      unmute: "Talk",
      interrupt: "Interrupt",
      end: "End",
    };

const BARS = 17;
/** The slant of the NISH mark's cuts. */
const SLANT = Math.tan(Math.PI / 6);

/** How tall bar `i` stands, 0..1. Speech travels outward from the middle, as the mark's strokes do. */
function height(phase: CallPhase, i: number, time: number, levels: Float32Array) {
  const middle = (BARS - 1) / 2;
  const away = Math.abs(i - middle);
  const arch = 0.3 + 0.7 * Math.cos((away / middle) * (Math.PI / 2));
  // uneven like speech, the same on every frame
  const grain = 0.72 + 0.28 * Math.cos(i * 2.4);
  if (phase === "listening" || phase === "sending")
    // quiet talk still moves them: loudness is felt on a curve, not a line
    return 0.14 + arch * grain * Math.sqrt(levels[Math.round(away)] ?? 0) * 0.86;
  if (phase === "speaking") {
    const syllable = 0.5 + 0.5 * Math.sin(time * 5.1 - away * 0.75);
    const phrase = 0.6 + 0.4 * Math.sin(time * 1.7 + i * 0.35);
    return 0.16 + arch * grain * (0.25 + 0.75 * syllable) * phrase * 0.84;
  }
  if (phase === "working") return 0.14 + 0.34 * Math.max(0, Math.sin(time * 2.4 - i * 0.42)) ** 2;
  return 0.14;
}

/** Waves of speech cut like the mark: upright strokes with slanted ends, leaning away from each other. */
function CallWaves({ phase }: { phase: CallPhase }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    const context = canvas?.getContext("2d");
    if (!canvas || !context) return;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const levels = new Float32Array(BARS);
    const shown = new Float32Array(BARS).fill(0.1);
    let frame = 0;
    let last = 0;
    const draw = (now: number) => {
      const moving = phase !== "muted" && phase !== "held";
      if (moving && !still) frame = requestAnimationFrame(draw);
      if (now - last < 32 && last !== 0) return;
      last = now;
      const ratio = Math.min(window.devicePixelRatio || 1, 2);
      const { clientWidth: width, clientHeight: tall } = canvas;
      if (canvas.width !== Math.round(width * ratio)) canvas.width = Math.round(width * ratio);
      if (canvas.height !== Math.round(tall * ratio)) canvas.height = Math.round(tall * ratio);
      context.setTransform(ratio, 0, 0, ratio, 0, 0);
      context.clearRect(0, 0, width, tall);
      context.fillStyle = getComputedStyle(canvas).color;
      levels.copyWithin(1, 0);
      levels[0] = phoneCall.level;
      const stroke = Math.min(9, width / (BARS * 1.75));
      const step = stroke * 1.75;
      const left = (width - step * (BARS - 1) - stroke) / 2;
      const cut = stroke * SLANT;
      for (let i = 0; i < BARS; i++) {
        const target = still ? 0.1 + 0.5 * Math.sin((i / (BARS - 1)) * Math.PI) : height(phase, i, now / 1000, levels);
        shown[i] = still ? target : (shown[i] ?? 0) + (target - (shown[i] ?? 0)) * 0.45;
        const half = Math.max(cut, ((shown[i] ?? 0) * tall) / 2);
        const x = left + i * step;
        const y = tall / 2;
        // the halves lean opposite ways, like the two strokes of the mark
        const lean = i < BARS / 2 ? cut : -cut;
        context.beginPath();
        context.moveTo(x, y - half + (lean > 0 ? lean : 0));
        context.lineTo(x + stroke, y - half + (lean > 0 ? 0 : -lean));
        context.lineTo(x + stroke, y + half - (lean > 0 ? lean : 0));
        context.lineTo(x, y + half - (lean > 0 ? 0 : -lean));
        context.fill();
      }
    };
    frame = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(frame);
  }, [phase]);
  return <canvas ref={ref} aria-hidden data-nish-call-waves={phase} />;
}

function Clock({ since }: { since: number }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);
  const seconds = Math.max(0, Math.floor((now - since) / 1000));
  return (
    <time dir="ltr">
      {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, "0")}
    </time>
  );
}

/** The call, above the chat's composer: the chat, its draft and its attachments stay in use during it. */
export function VoiceCallPanel(props: { composer: CallComposer }) {
  const call = useSyncExternalStore(phoneCall.subscribe, phoneCall.getSnapshot);
  const latest = useRef(props.composer);
  useLayoutEffect(() => {
    latest.current = props.composer;
  });
  useEffect(
    () =>
      phoneCall.attach({
        readDraft: () => latest.current.readDraft(),
        writeDraft: (text) => latest.current.writeDraft(text),
        submit: () => latest.current.submit(),
        stopRun: () => latest.current.stopRun(),
      }),
    [],
  );
  if (call.threadId === null) return null;
  const { phase } = call;
  const muted = phase === "muted";
  const status = call.attention && phase !== "speaking" ? L.attention : L[phase];
  return (
    <section data-nish-call={phase} dir={nishDir} aria-label={L.call}>
      <CallWaves phase={phase} />
      <p className="nish-call-state">
        <span role="status">{status}</span>
        <Clock since={call.startedAt} />
      </p>
      {call.notice || !call.voice ? (
        <p className="nish-call-note">{call.notice || L.noVoice}</p>
      ) : null}
      {/* pressing a control never takes the keyboard or the draft's place */}
      <div className="nish-call-controls" onPointerDown={(event) => event.preventDefault()}>
        <button type="button" data-on={muted || undefined} onClick={() => phoneCall.toggleMute()}>
          {muted ? <MicOffIcon /> : <MicIcon />}
          {muted ? L.unmute : L.mute}
        </button>
        <button
          type="button"
          disabled={phase !== "speaking" && phase !== "working"}
          onClick={() => phoneCall.interrupt()}
        >
          <HandIcon />
          {L.interrupt}
        </button>
        <button type="button" data-end="" onClick={() => phoneCall.end()}>
          <PhoneOffIcon />
          {L.end}
        </button>
      </div>
    </section>
  );
}

/** Tells the call what the chat on screen says. Renders nothing. */
export function VoiceCallFeed(props: {
  threadId: string | null;
  messages: ReadonlyArray<CallMessage>;
  running: boolean;
  attention: boolean;
}) {
  const { threadId, messages, running, attention } = props;
  useEffect(() => {
    if (threadId !== null) phoneCall.feed(threadId, messages, running, attention);
  });
  return null;
}
