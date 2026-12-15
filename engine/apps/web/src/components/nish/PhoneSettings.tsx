/* oxlint-disable t3code/no-untranslated-copy */
import { useEffect, useState } from "react";

import { Switch } from "../ui/switch";
import { NishIcon, type NishIconName } from "./icons";
import { NishHead, NishRow, press } from "./Page";
import { isArabic } from "./text";

/**
 * What the agents may do with the phone, and the engine: kept by the Android app around this screen and read
 * through NishNative. This is the one place for them while the engine runs (the native screen behind them is
 * only for when it is down).
 */
interface PhoneBridge {
  phoneState(): string;
  phoneSet(key: PhoneSwitch, on: boolean): void;
  phoneOpen(what: "appRules" | "buttonRules" | "notificationRules" | "health" | "terminal"): void;
  engineRestart(): void;
  screenReconnect(): void;
}

type PhoneSwitch = "control" | "installs" | "hidden" | "shell" | "battery";
type Load = "NORMAL" | "ELEVATED" | "WARNING" | "CRITICAL" | "EMERGENCY";

interface PhoneState {
  control: boolean;
  installs: boolean;
  hidden: boolean;
  shell: boolean;
  battery: boolean;
  engine: boolean;
  load: Load;
  version: string;
}

const t = (ar: string, en: string) => (isArabic ? ar : en);

const bridge = (): PhoneBridge | null => {
  if (typeof window === "undefined") return null;
  const native = (window as unknown as { NishNative?: Partial<PhoneBridge> }).NishNative;
  return native?.phoneState ? (native as PhoneBridge) : null;
};

const read = (native: PhoneBridge | null): PhoneState | null => {
  try {
    return native ? (JSON.parse(native.phoneState()) as PhoneState) : null;
  } catch {
    return null;
  }
};

const SWITCHES: ReadonlyArray<readonly [PhoneSwitch, NishIconName, string, string, string, string]> = [
  ["control", "phone", "التحكم بالهاتف", "Screen control", "يضغط ويكتب ويصوّر الشاشة ليجرّب عمله", "Taps, types and takes screenshots to test its work"],
  ["installs", "install", "تثبيت التطبيقات", "Install apps", "يطلب تثبيت ملف APK الذي يبنيه", "Asks to install the APKs it builds"],
  ["hidden", "hidden", "العمل على شاشة مخفية", "Work on a hidden screen", "يعمل في الخلفية وأنت تستخدم هاتفك", "Works in the background while you use the phone"],
  ["shell", "term", "أوامر النظام", "System commands", "توافق على كل أمر قبل تنفيذه", "You approve each command (adb shell)"],
  ["battery", "battery", "يكمل وأنت خارج التطبيق", "Keep running when away", "لا يوقفه أندرويد لتوفير البطارية", "Android doesn't pause it to save battery"],
];

const LOAD: Record<Load, readonly [string, string]> = {
  NORMAL: ["مستقر", "Steady"],
  ELEVATED: ["حمل مرتفع", "Busy"],
  WARNING: ["تحت ضغط", "Under strain"],
  CRITICAL: ["حرج", "Critical"],
  EMERGENCY: ["متوقف للحماية", "Stopped to protect the phone"],
};

/** One setting, its effect in a few words, and its switch. The whole line toggles it. */
function SwitchLine(props: {
  icon: NishIconName;
  label: string;
  hint: string;
  checked: boolean;
  onChange: (on: boolean) => void;
}) {
  return (
    <label className={`flex min-h-16 w-full cursor-pointer items-center gap-3.5 rounded-xl py-2 ${press}`}>
      <NishIcon name={props.icon} className="size-5 shrink-0" />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[15px]">{props.label}</span>
        <span dir="auto" className="line-clamp-2 block text-[13px] leading-5 text-muted-foreground">
          {props.hint}
        </span>
      </span>
      <Switch checked={props.checked} onCheckedChange={(on) => props.onChange(on)} aria-label={props.label} />
    </label>
  );
}

/** The phone's settings and the engine, or nothing when this screen is not inside the Android app. */
export function NishPhoneSettings(props: { backup?: () => void }) {
  const [state, setState] = useState(() => read(bridge()));
  const [restarting, setRestarting] = useState<"ask" | "going" | null>(null);

  // Android's own settings pages change some of these: the app says when it is back, and the page reads again.
  useEffect(() => {
    const native = bridge();
    if (!native) return;
    const refresh = () => setState(read(native));
    window.addEventListener("nish-phone", refresh);
    document.addEventListener("visibilitychange", refresh);
    const poll = window.setInterval(refresh, 4000);
    return () => {
      window.removeEventListener("nish-phone", refresh);
      document.removeEventListener("visibilitychange", refresh);
      window.clearInterval(poll);
    };
  }, []);

  const native = bridge();
  if (!native || !state) return null;

  const set = (key: PhoneSwitch, on: boolean) => {
    // The two that Android decides open its settings; the others change at once.
    if (key !== "control" && key !== "battery") setState({ ...state, [key]: on });
    native.phoneSet(key, on);
  };
  const [loadAr, loadEn] = LOAD[state.load] ?? LOAD.NORMAL;

  return (
    <>
      <NishHead>{t("الهاتف", "Phone")}</NishHead>
      {SWITCHES.map(([key, icon, ar, en, hintAr, hintEn]) => (
        <SwitchLine
          key={key}
          icon={icon}
          label={t(ar, en)}
          hint={t(hintAr, hintEn)}
          checked={state[key]}
          onChange={(on) => set(key, on)}
        />
      ))}

      <NishHead>{t("ما يستأذن فيه الوكيل", "Ask first")}</NishHead>
      <NishRow icon="shield" label={t("ما يُسمح له في كل تطبيق", "What it may do in each app")} onClick={() => native.phoneOpen("appRules")} />
      <NishRow icon="ask" label={t("أزرار يسأل قبل ضغطها", "Buttons it always asks about")} onClick={() => native.phoneOpen("buttonRules")} />
      <NishRow icon="bell" label={t("قواعد الإشعارات", "Notification rules")} onClick={() => native.phoneOpen("notificationRules")} />

      <NishHead>{t("المحرك", "Engine")}</NishHead>
      <NishRow
        icon="pulse"
        label={t("صحة NISH", "NISH health")}
        value={
          <span className="inline-flex items-center gap-1.5">
            <span
              aria-hidden
              className={`size-1.5 rounded-full ${
                !state.engine || state.load === "CRITICAL" || state.load === "EMERGENCY"
                  ? "bg-destructive"
                  : state.load === "NORMAL"
                    ? "bg-success"
                    : "bg-warning"
              }`}
            />
            {state.engine ? t(loadAr, loadEn) : t("متوقف", "Stopped")}
          </span>
        }
        onClick={() => native.phoneOpen("health")}
      />
      {restarting === null ? (
        <NishRow icon="restart" label={t("إعادة تشغيل المحرك", "Restart the engine")} onClick={() => setRestarting("ask")} />
      ) : (
        <div role="alert" className="my-1 rounded-2xl bg-[var(--nish-surface)] p-3.5 text-[13px] leading-6 duration-200 animate-in fade-in motion-reduce:animate-none">
          <p>
            {restarting === "going"
              ? t("يُعاد التشغيل… ستعود الشاشة وحدها خلال ثوانٍ.", "Restarting… this screen comes back by itself in a few seconds.")
              : t("تتوقف المحادثات الجارية وتعود الشاشة بعد ثوانٍ.", "Running chats stop, and this screen comes back in a few seconds.")}
          </p>
          {restarting === "ask" ? (
            <div className="mt-3 flex gap-2">
              <button
                type="button"
                onClick={() => {
                  setRestarting("going");
                  native.engineRestart();
                }}
                className="h-9 rounded-full bg-foreground px-4 text-sm font-medium text-background outline-none transition-[scale] active:scale-[0.97] focus-visible:ring-2 focus-visible:ring-foreground/30"
              >
                {t("أعد التشغيل", "Restart")}
              </button>
              <button
                type="button"
                onClick={() => setRestarting(null)}
                className={`h-9 rounded-full px-4 text-sm ${press}`}
              >
                {t("إلغاء", "Cancel")}
              </button>
            </div>
          ) : null}
        </div>
      )}
      <NishRow icon="link" label={t("إعادة ربط الشاشة", "Reconnect this screen")} onClick={() => native.screenReconnect()} />
      <NishRow icon="term" label={t("طرفية لينكس", "Linux terminal")} onClick={() => native.phoneOpen("terminal")} />
      {props.backup ? (
        <NishRow icon="archive" label={t("النسخ الاحتياطي والاستعادة", "Backup and restore")} onClick={props.backup} />
      ) : null}
    </>
  );
}
