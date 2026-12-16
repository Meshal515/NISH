import { useNavigate } from "@tanstack/react-router";
import type { ReactNode } from "react";

import { Menu, MenuItem, MenuPopup, MenuTrigger } from "../ui/menu";
import { SidebarTrigger } from "../ui/sidebar";
import { NishIcon } from "./icons";
import { nishDir } from "./text";
import { shellText as t } from "./textShell";

const BUTTON =
  "grid size-11 shrink-0 place-items-center rounded-full outline-none transition-[background-color,scale] duration-200 active:scale-95 active:bg-[var(--nish-raised)] focus-visible:ring-2 focus-visible:ring-foreground/30 motion-reduce:transition-none";

/**
 * The phone's top bar (Figma): menu, the chat's title, usage. The model lives in the composer. The desktop panels of a
 * chat keep their place behind the dots.
 */
export function NishTopBar(props: {
  readonly children: ReactNode;
  readonly panels?: ReadonlyArray<{ readonly label: string; readonly run: () => void }>;
}) {
  const navigate = useNavigate();
  return (
    <div data-nish-topbar dir={nishDir} className="flex w-full min-w-0 items-center gap-1.5 px-2.5">
      <SidebarTrigger className={BUTTON} />
      <div className="flex min-w-0 flex-1 items-center justify-center px-1">{props.children}</div>
      {props.panels && props.panels.length > 0 ? (
        <Menu>
          <MenuTrigger className={BUTTON} aria-label={t.more}>
            <NishIcon name="more" className="size-5" />
          </MenuTrigger>
          <MenuPopup align="end">
            {props.panels.map((panel) => (
              <MenuItem key={panel.label} onClick={panel.run}>
                {panel.label}
              </MenuItem>
            ))}
          </MenuPopup>
        </Menu>
      ) : null}
      <button
        type="button"
        aria-label={t.usage}
        className={BUTTON}
        onClick={() => void navigate({ to: "/usage" })}
      >
        <NishIcon name="usage" className="size-[22px]" />
      </button>
    </div>
  );
}
