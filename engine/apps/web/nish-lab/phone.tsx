import { createRoot } from "react-dom/client";
import "./phone.css";

// A stand-in for the Android app: the real one keeps these settings (NishPhone.java).
const params = new URLSearchParams(location.search);
const state = {
  control: true,
  installs: true,
  hidden: false,
  shell: false,
  battery: params.get("load") !== "WARNING",
  engine: params.get("engine") !== "off",
  load: params.get("load") ?? "NORMAL",
  version: "app-14",
};
(window as unknown as { NishNative: object }).NishNative = {
  phoneState: () => JSON.stringify(state),
  phoneSet: (key: keyof typeof state, on: boolean) => Object.assign(state, { [key]: on }),
  phoneOpen: (what: string) => console.log("open", what),
  engineRestart: () => console.log("restart"),
  screenReconnect: () => console.log("reconnect"),
  openBackup: () => console.log("backup"),
};
document.documentElement.lang = navigator.language;
document.documentElement.dir = navigator.language.startsWith("ar") ? "rtl" : "ltr";
if (params.get("theme") === "light") document.documentElement.classList.remove("dark");

const { NishPhoneSettings } = await import("../src/components/nish/PhoneSettings");
createRoot(document.getElementById("root")!).render(
  <div dir={document.documentElement.dir} className="mx-auto min-h-dvh max-w-md bg-background px-5 pb-10 pt-4 text-foreground">
    <NishPhoneSettings backup={() => console.log("backup")} />
  </div>,
);
