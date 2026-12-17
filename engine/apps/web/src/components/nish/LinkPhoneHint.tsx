import { useNavigate } from "@tanstack/react-router";

import { useEnvironments, usePrimaryEnvironmentId } from "../../state/environments";
import { NishIcon } from "./icons";
import { press } from "./Page";
import { isArabic } from "./text";

/** On the computer, until a phone is linked: the way to bring its chats here. */
export function LinkPhoneHint() {
  const navigate = useNavigate();
  const { environments, isReady } = useEnvironments();
  const primaryId = usePrimaryEnvironmentId();
  if (typeof window === "undefined" || !window.desktopBridge || !isReady) return null;
  if (environments.some((environment) => environment.environmentId !== primaryId)) return null;
  return (
    <button
      type="button"
      onClick={() => void navigate({ to: "/nish/devices" })}
      className={`pointer-events-auto mx-auto mt-4 flex min-h-11 w-fit items-center gap-2 rounded-full bg-[var(--nish-surface)] px-5 text-sm ${press}`}
    >
      <NishIcon name="phone" className="size-4 text-muted-foreground" />
      {isArabic ? "اربط هاتفك لترى محادثاته هنا" : "Link your phone to see its chats here"}
    </button>
  );
}
