import { readAloudController } from "../../speech/readAloud";
import { getClientSettings } from "../../hooks/useSettings";
import { isArabic } from "./text";
import { VoiceCall, type CallMicEvent } from "./voiceCall";

/** What the app around this screen offers a call (NishActivity). `speak` came after the microphone. */
interface PhoneCallBridge {
  micStartSession(key: string): void;
  micFinish(): void;
  micCancel(): void;
  speak?(id: string, text: string): void;
  speakStop?(): void;
}

const bridge = () => {
  if (typeof window === "undefined") return null;
  const native = (window as unknown as { NishNative?: Partial<PhoneCallBridge> }).NishNative;
  return native?.micStartSession ? (native as PhoneCallBridge) : null;
};

export const canCall = () => bridge() !== null;

let spoken = 0;
let finishSpeech: ((error?: Error) => void) | null = null;
const READ_ID = "nish-call";

/** The voice set up under Read aloud, where the phone's own cannot be reached. */
const cloudVoice = () => {
  const settings = getClientSettings().readAloud;
  return settings.provider === "off" || settings.provider === "system" ? null : settings;
};

export const phoneCall = new VoiceCall(
  {
    start: (key) => bridge()?.micStartSession(key),
    finish: () => bridge()?.micFinish(),
    cancel: () => bridge()?.micCancel(),
  },
  {
    available: () => Boolean(bridge()?.speak) || cloudVoice() !== null,
    speak: (text) =>
      new Promise<void>((resolve, reject) => {
        const native = bridge();
        const settings = cloudVoice();
        if (native?.speak) {
          const id = `${READ_ID}-${++spoken}`;
          const hear = (event: Event) => {
            const detail = (event as CustomEvent<{ id: string; type: string }>).detail;
            if (detail?.id === id) finishSpeech?.(detail.type === "error" ? new Error() : undefined);
          };
          finishSpeech = (error) => {
            finishSpeech = null;
            window.removeEventListener("nish-speak", hear);
            if (error) reject(error);
            else resolve();
          };
          window.addEventListener("nish-speak", hear);
          native.speak(id, text);
        } else if (settings) {
          const id = `${READ_ID}-${++spoken}`;
          void readAloudController.toggle(id, text, settings).then(() => {
            const result = readAloudController.getSnapshot();
            if (result.id === id && result.status === "error") reject(new Error(result.error));
            else resolve();
          }, reject);
        } else reject(new Error("No voice"));
      }),
    stop: () => {
      const native = bridge();
      if (native?.speak) native.speakStop?.();
      else readAloudController.stop();
      finishSpeech?.();
    },
  },
  isArabic ? "والبقية مكتوبة في المحادثة." : "The rest is written in the chat.",
);

if (typeof window !== "undefined") {
  window.addEventListener("nish-mic", (event) =>
    phoneCall.hear((event as CustomEvent<CallMicEvent>).detail),
  );
  // out of sight Android closes the microphone: the call waits instead of opening it again and again
  document.addEventListener("visibilitychange", () => {
    if (document.hidden && phoneCall.getSnapshot().phase === "listening") phoneCall.toggleMute();
  });
}
