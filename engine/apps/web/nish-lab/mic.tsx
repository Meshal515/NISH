import { useState, useRef } from "react";
import { ArrowUp, Plus } from "lucide-react";
import { createRoot } from "react-dom/client";
import "./phone.css";

// A stand-in for the Android recognizer: the lab drives it with window.say(text, kept).
const params = new URLSearchParams(location.search);
let session = "";
const emit = (type: string, text = "", kept?: number, key = session) =>
  window.dispatchEvent(
    new CustomEvent("nish-mic", {
      detail: { type, text, session: key, ...(kept === undefined ? {} : { kept }) },
    }),
  );
let heard = "";
let meter = 0;
(window as unknown as { NishNative: object }).NishNative = {
  micStart: () => begin(""),
  micStartSession: begin,
  micFinish: () => {
    const key = session;
    const final = heard;
    window.clearInterval(meter);
    window.setTimeout(() => emit("final", final, undefined, key), 200);
  },
  micCancel: () => window.clearInterval(meter),
};
function begin(key: string) {
  session = key;
  heard = "";
  meter = window.setInterval(() => emit("level", String(Math.random())), 120);
}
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
  const field = useRef<HTMLTextAreaElement>(null);
  const ar = document.documentElement.dir === "rtl";
  return (
    <div
      dir={document.documentElement.dir}
      className="mx-auto flex min-h-dvh max-w-md flex-col justify-end bg-background px-3 pb-4 text-foreground"
    >
      <p className="mb-auto pt-6 text-xs text-muted-foreground">
        {ar ? "مختبر الإملاء · صوت محاكى" : "Dictation lab · simulated voice"}
      </p>
      <div data-slot="composer-shell">
        <form data-nish-phone="" onSubmit={(e) => e.preventDefault()}>
          <div data-chat-composer-main-surface="">
            <div data-nish-composer-plus="">
              <button type="button" disabled aria-label="Attach">
                <Plus />
              </button>
            </div>
            <div data-chat-composer-surface="">
              <div data-chat-composer-body="">
                <textarea
                  ref={field}
                  rows={1}
                  value={draft}
                  onChange={(event) => setDraft(event.target.value)}
                  placeholder={ar ? "اكتب رسالتك…" : "Write a message…"}
                  className="composer-tiptap block w-full resize-none bg-transparent text-base outline-none [field-sizing:content]"
                />
              </div>
              <div data-chat-composer-footer="" className="flex">
                <div data-chat-composer-actions="" className="flex items-center">
                  <NishMicButton
                    disabled={false}
                    readDraft={() => field.current?.value ?? draft}
                    writeDraft={(text) => {
                      if (field.current) field.current.value = text;
                      setDraft(text);
                    }}
                    cleanup={{
                      available: true,
                      on,
                      toggle: () => setOn((value) => !value),
                      clean: (text) =>
                        new Promise((resolve) =>
                          window.setTimeout(
                            () => resolve(text.replace("بيت", "باهت") + "."),
                            Number(params.get("polish") ?? 1500),
                          ),
                        ),
                    }}
                  />
                  {draft ? (
                    <div key="send">
                      <button
                        type="submit"
                        data-nish-send=""
                        className="grid place-items-center"
                        aria-label="Send"
                      >
                        <ArrowUp size={18} />
                      </button>
                    </div>
                  ) : (
                    <button
                      type="submit"
                      className="grid place-items-center"
                      data-nish-send=""
                      disabled
                      aria-label="Send"
                    >
                      <ArrowUp size={18} />
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
createRoot(document.getElementById("root")!).render(<Lab />);
