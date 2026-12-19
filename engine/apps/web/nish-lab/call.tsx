import { createRoot } from "react-dom/client";
import { useState } from "react";
import "./phone.css";

// The call's panel alone, over a stand-in for the Android microphone and voice: ?phase= picks the state shown.
const params = new URLSearchParams(location.search);
let key = "";
let meter = 0;
const tell = (name: string, detail: object) => window.dispatchEvent(new CustomEvent(name, { detail }));
const mic = (type: string, text = "") => tell("nish-mic", { type, text, session: key });
(window as unknown as { NishNative: object }).NishNative = {
  micStartSession: (next: string) => {
    key = next;
    meter = window.setInterval(() => mic("level", String(0.1 + Math.random() * 0.18)), 80);
  },
  micFinish: () => {
    window.clearInterval(meter);
    mic("final");
  },
  micCancel: () => window.clearInterval(meter),
  speak: () => {},
  speakStop: () => {},
};
document.documentElement.lang = navigator.language;
document.documentElement.dir = navigator.language.startsWith("ar") ? "rtl" : "ltr";
if (params.get("theme") === "light") document.documentElement.classList.remove("dark");

const { VoiceCallPanel } = await import("../src/components/nish/VoiceCallPanel");
const { phoneCall } = await import("../src/components/nish/phoneCall");

function Lab() {
  const [draft, setDraft] = useState("");
  return (
    <div className="mx-auto flex min-h-dvh max-w-md flex-col justify-end bg-background px-3 pb-4 text-foreground">
      <VoiceCallPanel
        composer={{
          readDraft: () => draft,
          writeDraft: setDraft,
          submit: () => true,
          stopRun: () => {},
        }}
      />
      <p className="min-h-12 rounded-3xl bg-[var(--nish-surface)] px-4 py-3 text-base">{draft}</p>
    </div>
  );
}
createRoot(document.getElementById("root")!).render(<Lab />);
phoneCall.start("lab");
const phase = params.get("phase");
window.setTimeout(() => {
  if (phase === "muted") phoneCall.toggleMute();
  if (phase === "working" || phase === "speaking") phoneCall.feed("lab", [], true, false);
  if (phase === "speaking")
    phoneCall.feed("lab", [{ id: "1", role: "assistant", text: "Hi", streaming: false }], true, false);
}, 300);
