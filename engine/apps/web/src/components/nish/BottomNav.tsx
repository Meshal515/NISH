import { useLocation, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";

import { useMediaQuery } from "../../hooks/useMediaQuery";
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
  const [writing, setWriting] = useState(false);
  useEffect(() => {
    // Focus stays after the keyboard is closed, so the page's height says whether it is really up.
    let width = window.innerWidth;
    let tallest = window.innerHeight;
    const update = () =>
      setTimeout(() => {
        if (window.innerWidth !== width) {
          width = window.innerWidth;
          tallest = window.innerHeight;
        }
        tallest = Math.max(tallest, window.innerHeight);
        setWriting(typing() && tallest - window.innerHeight > 150);
      }, 0);
    window.addEventListener("resize", update);
    document.addEventListener("focusin", update);
    document.addEventListener("focusout", update);
    return () => {
      window.removeEventListener("resize", update);
      document.removeEventListener("focusin", update);
      document.removeEventListener("focusout", update);
    };
  }, []);
  // Focus alone is not the keyboard: Android's back key closes it and leaves the box focused, and
  // the bar must come back then. So it steps aside only while the visible height is short.
  const [keyboard, setKeyboard] = useState(false);
  useEffect(() => {
    let tallest = 0;
    let width = window.innerWidth;
    const check = () => {
      if (window.innerWidth !== width) {
        width = window.innerWidth;
        tallest = 0;
      }
      const visible = window.visualViewport?.height ?? window.innerHeight;
      tallest = Math.max(tallest, window.innerHeight, visible);
      setKeyboard(visible < tallest - 140);
    };
    check();
    window.addEventListener("resize", check);
    window.visualViewport?.addEventListener("resize", check);
    return () => {
      window.removeEventListener("resize", check);
      window.visualViewport?.removeEventListener("resize", check);
    };
  }, []);
  if (!phone || (writing && keyboard)) return null;
  // Chats live under Home.
  const active = TABS.findIndex(
    // A project's own page ("/nish/project") belongs to the Projects tab.
    (tab) => tab.to !== "/" && pathname.startsWith(tab.to.replace(/s$/, "")),
  );
  return (
    <nav
      data-nish-bottom-nav
      dir={nishDir}
      className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-4 bg-background px-6 pt-1 pb-[max(env(safe-area-inset-bottom),0.75rem)]"
    >
      {TABS.map((tab, index) => {
        // chats live under Home; a page of no tab (Canvas, settings, usage) lights none rather than Home
        const elsewhere = /^\/(nish|settings|usage|workflows|pull-requests|issues)(\/|$)/.test(pathname);
        const on = index === (active >= 0 ? active : elsewhere ? -1 : 0);
        return (
          <button
            key={tab.to}
            type="button"
            aria-label={isArabic ? tab.ar : tab.en}
            aria-current={on ? "page" : undefined}
            className="group grid h-12 place-items-center outline-none"
            onClick={() => void navigate({ to: tab.to })}
          >
            <span
              className={cn(
                "grid h-[42px] w-16 place-items-center rounded-full border transition-[background-color,border-color,scale] duration-200 ease-out group-active:scale-95 motion-reduce:transition-none",
                on
                  ? "border-[var(--nish-edge)] bg-[var(--nish-raised)] text-foreground"
                  : "border-transparent text-[var(--nish-faint)]",
              )}
            >
              <NishIcon name={tab.icon} filled={on} className={on ? "size-[26px]" : "size-6"} />
            </span>
          </button>
        );
      })}
    </nav>
  );
}
