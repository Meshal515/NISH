import { useEffect, useState } from "react";

import { GitHubIcon } from "../Icons";
import { Spinner } from "../ui/spinner";
import { NishFold, press } from "./Page";
import { isArabic } from "./text";

/** The app around this screen signs GitHub's own tool in, which is what agents push with. */
interface GitHubBridge {
  githubState(): string;
  githubRefresh(): void;
  githubSignIn(): void;
  githubCancel(): void;
  githubSignOut(): void;
  githubOpen(): void;
}

interface GitHubState {
  login: string | null;
  step: "IDLE" | "INSTALLING" | "WAITING" | "FINISHING" | "ERROR";
  code: string;
  error: string;
}

const bridge = (): GitHubBridge | null => {
  if (typeof window === "undefined") return null;
  const native = (window as unknown as { NishNative?: Partial<GitHubBridge> }).NishNative;
  return native?.githubState ? (native as GitHubBridge) : null;
};

const read = (native: GitHubBridge | null): GitHubState | null => {
  try {
    return native ? (JSON.parse(native.githubState()) as GitHubState) : null;
  } catch {
    return null;
  }
};

const t = (ar: string, en: string) => (isArabic ? ar : en);

/** Whether this phone can show the GitHub row (it needs the app around the screen). */
export const hasGitHubRow = () => bridge() !== null;

export function NishGitHubRow() {
  const [state, setState] = useState(() => read(bridge()));
  const [open, setOpen] = useState(false);

  // The sign-in runs in the app, so the page asks it how far it got.
  useEffect(() => {
    const native = bridge();
    if (!native) return;
    native.githubRefresh();
    const poll = window.setInterval(() => setState(read(native)), 1000);
    return () => window.clearInterval(poll);
  }, []);

  const native = bridge();
  if (!native || !state) return null;

  const busy = state.step === "INSTALLING" || state.step === "FINISHING";
  const linked = Boolean(state.login) && state.step === "IDLE";
  const status =
    state.step === "INSTALLING"
      ? t("جارٍ تجهيز أداة GitHub…", "Getting GitHub ready…")
      : state.step === "WAITING"
        ? t("أدخل الرمز في GitHub", "Enter the code on GitHub")
        : state.step === "FINISHING"
          ? t("جارٍ إكمال الربط…", "Finishing…")
          : state.step === "ERROR"
            ? t("لم يتم الربط", "Sign-in failed")
            : state.login === null
              ? t("جارٍ التحقق…", "Checking…")
              : state.login
                ? `@${state.login}`
                : t("ليرفع الوكلاء الكود", "So agents can push your code");

  return (
    <NishFold
      icon={busy ? <Spinner /> : <GitHubIcon className="size-5" />}
      title="GitHub"
      status={status}
      done={linked}
      open={open}
      onToggle={setOpen}
      action={state.step === "IDLE" && state.login === "" ? t("ربط", "Connect") : undefined}
      onAction={() => native.githubSignIn()}
    >
      {state.step === "WAITING" ? (
        <div className="flex flex-col items-stretch gap-3">
          <output dir="ltr" className="block text-center font-mono text-3xl tracking-[0.2em] select-all">
            {state.code}
          </output>
          <button
            type="button"
            onClick={() => native.githubOpen()}
            className="h-11 rounded-full bg-foreground text-sm font-medium text-background outline-none transition-[scale] active:scale-[0.98] focus-visible:ring-2 focus-visible:ring-foreground/30"
          >
            {t("انسخ الرمز وافتح GitHub", "Copy code and open GitHub")}
          </button>
        </div>
      ) : null}
      {state.step === "ERROR" ? (
        <>
          <p dir="ltr" className="mb-2 line-clamp-4 text-start text-xs text-muted-foreground">
            {state.error}
          </p>
          <button type="button" onClick={() => native.githubSignIn()} className={`h-11 rounded-xl px-1 text-sm ${press}`}>
            {t("أعد المحاولة", "Try again")}
          </button>
        </>
      ) : null}
      {state.step !== "IDLE" && state.step !== "ERROR" ? (
        <button
          type="button"
          onClick={() => native.githubCancel()}
          className={`mt-2 h-11 w-full rounded-xl text-sm text-muted-foreground ${press}`}
        >
          {t("إلغاء", "Cancel")}
        </button>
      ) : null}
      {linked ? (
        <button
          type="button"
          onClick={() => native.githubSignOut()}
          className={`h-11 rounded-xl px-1 text-sm text-muted-foreground ${press}`}
        >
          {t("فصل الحساب", "Disconnect")}
        </button>
      ) : null}
    </NishFold>
  );
}
