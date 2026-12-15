import { useState } from "react";
import { createRoot } from "react-dom/client";
import "./phone.css";

// A stand-in for the Android recognizer: the lab drives it with window.say(text, kept) and window.done().
const params = new URLSearchParams(location.search);
const emit = (type: string, text = "", kept?: number) =>
  window.dispatchEvent(new CustomEvent("nish-mic", { detail: { type, text, ...(kept === undefined ? {} : { kept }) } }));
let heard = "";
let meter = 0;
(window as unknown as { NishNative: object }).NishNative = {
  micStart: () => {
    meter = window.setInterval(() => emit("level", String(Math.random())), 120);
  },
  micFinish: () => {
    window.clearInterval(meter);
    window.setTimeout(() => emit("final", heard), 200);
  },
  micCancel: () => window.clearInterval(meter),
};
Object.assign(window, {
  say: (text: string, kept: number) => {
    heard = text;
    emit("partial", text, kept);
  },
});
document.documentElement.lang = navigator.language;
document.documentElement.dir = navigator.language.startsWith("ar") ? "rtl" : "ltr";
if (params.get("theme") === "light") document.documentElement.classList.remove("dark");

const { NishMicButton } = await import("../src/components/nish/MicButton");

function Lab() {
  const [draft, setDraft] = useState("");
  const [on, setOn] = useState(true);
  return (
    <div dir={document.documentElement.dir} className="mx-auto flex min-h-dvh max-w-md flex-col justify-end bg-background px-3 pb-4 text-foreground">
      <p className="mb-auto pt-6 text-sm text-muted-foreground">رسالة سابقة في المحادثة…</p>
      <form className="rounded-[22px] border border-border bg-card p-2">
        <textarea
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          placeholder="اكتب رسالتك…"
          className="block min-h-12 w-full resize-none bg-transparent px-2 text-[15px] outline-none"
        />
        <div className="flex items-center justify-between">
          <span className="text-xs text-muted-foreground">Claude · Opus</span>
          <NishMicButton
            disabled={false}
            readDraft={() => draft}
            writeDraft={setDraft}
            cleanup={{
              available: true,
              on,
              toggle: () => setOn((value) => !value),
              clean: (text) =>
                new Promise((resolve) => window.setTimeout(() => resolve(text.replace("بيت", "باهت") + "."), Number(params.get("polish") ?? 1500))),
            }}
          />
        </div>
      </form>
    </div>
  );
}
createRoot(document.getElementById("root")!).render(<Lab />);
