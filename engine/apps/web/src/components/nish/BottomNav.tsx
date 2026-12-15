import { useLocation, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";

import { useMediaQuery } from "../../hooks/useMediaQuery";
import { useSoftwareKeyboardOpen } from "../../hooks/useSoftwareKeyboardOpen";
import { isPhoneChat, phoneDestination } from "./navigation";
import { cn } from "../../lib/utils";
import { NishIcon, type NishIconName } from "./icons";
import { isArabic, nishDir } from "./text";
import { applyRestoredWebSettings } from "./webSettings";

const TABS: ReadonlyArray<{ to: string; icon: NishIconName; en: string; ar: string }> = [
  { to: "/", icon: "home", en: "Home", ar: "الرئيسية" },
  { to: "/nish/projects", icon: "folder", en: "Projects", ar: "المشاريع" },
  { to: "/nish/vault", icon: "vault", en: "Vault", ar: "الخزنة" },
  { to: "/nish/account", icon: "user", en: "Account", ar: "الحساب" },
];

const typing = () => {
  const el = document.activeElement;
  return el instanceof HTMLElement && (el.isContentEditable || el.matches("input, textarea"));
};

/** Icons only, no shared container. Gives its room to the keyboard while it is open. */
export function NishBottomNav() {
  useEffect(applyRestoredWebSettings, []);
  const phone = useMediaQuery("(width < 48rem)");
  const pathname = useLocation({ select: (location) => location.pathname });
  const navigate = useNavigate();
  const keyboardOpen = useSoftwareKeyboardOpen();
  const [resizedForInput, setResizedForInput] = useState(false);
  useEffect(() => {
    if (!phone) return;
    // Some WebViews shrink both viewports together. Remember the unobscured height at this
    // width while editing. A rotation, a split-window resize or leaving the input resets it.
    let width = window.innerWidth;
    let height = window.innerHeight;
    let frame = 0;
    const check = () => {
      frame = 0;
      if (width !== window.innerWidth || !typing()) {
        width = window.innerWidth;
        height = window.innerHeight;
      }
      height = Math.max(height, window.innerHeight);
      setResizedForInput(height - window.innerHeight > 150);
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(check);
    };
    window.addEventListener("resize", schedule);
    document.addEventListener("focusin", schedule);
    document.addEventListener("focusout", schedule);
    check();
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("resize", schedule);
      document.removeEventListener("focusin", schedule);
      document.removeEventListener("focusout", schedule);
    };
  }, [phone]);
  if (!phone) return null;
  const active = phoneDestination(pathname);
  const hidden = keyboardOpen || resizedForInput || isPhoneChat(pathname);
  return (
    <nav
      data-nish-bottom-nav
      data-nish-chat={isPhoneChat(pathname) || undefined}
      hidden={hidden}
      aria-label={isArabic ? "التنقّل الرئيسي" : "Main navigation"}
      dir={nishDir}
      className="fixed inset-x-0 bottom-0 z-30 bg-background px-6 pt-1 pb-[max(env(safe-area-inset-bottom),0.75rem)]"
    >
      <div className="relative grid grid-cols-4">
        <div
          aria-hidden
          className="nish-nav-selection pointer-events-none absolute inset-y-0 start-0 grid w-1/4 place-items-center"
          style={{
            transform: `translateX(${Math.max(0, active) * (isArabic ? -100 : 100)}%)`,
            opacity: active < 0 ? 0 : 1,
          }}
        >
          <span className="h-[42px] w-16 max-w-full rounded-full border border-[var(--nish-edge)] bg-[var(--nish-raised)]" />
        </div>
      {TABS.map((tab, index) => {
        const on = index === active;
        return (
          <button
            key={tab.to}
            type="button"
            aria-label={isArabic ? tab.ar : tab.en}
            aria-current={on ? "page" : undefined}
            className="group relative grid h-12 touch-manipulation place-items-center rounded-full outline-none focus-visible:ring-2 focus-visible:ring-foreground/40"
            onClick={() => void navigate({ to: tab.to })}
          >
            <span
              className={cn(
                "grid h-[42px] w-16 max-w-full place-items-center rounded-full transition-[color,scale] duration-150 ease-out group-active:scale-95 motion-reduce:transition-none",
                on
                  ? "text-foreground"
                  : "text-[var(--nish-faint)]",
              )}
            >
              <NishIcon name={tab.icon} filled={on} className={on ? "size-[26px]" : "size-6"} />
            </span>
          </button>
        );
      })}
      </div>
    </nav>
  );
}
