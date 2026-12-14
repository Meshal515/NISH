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
 * The phone's top bar (Figma): menu, the model or the chat's title, usage. The desktop panels of a
 * chat keep their place behind the dots.
 */
export function NishTopBar(props: {
  readonly children: ReactNode;
  readonly panels?: ReadonlyArray<{ readonly label: string; readonly run: () => void }>;
}) {
  const navigate = useNavigate();
  return (
    <div data-nish-topbar dir={nishDir} className="flex w-full min-w-0 items-center gap-1 px-2">
      <SidebarTrigger className={BUTTON} />
      <div className="flex min-w-0 flex-1 items-center justify-center">{props.children}</div>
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

/** The model in use; tapping it opens the model picker. */
export function NishModelTitle(props: {
  readonly name: string;
  readonly mark: ReactNode;
  readonly onOpen: () => void;
}) {
  return (
    <button
      type="button"
      data-nish-model-title
      onClick={props.onOpen}
      className="flex min-h-11 min-w-0 items-center gap-2 rounded-full px-3 text-base font-medium outline-none active:bg-[var(--nish-raised)] focus-visible:ring-2 focus-visible:ring-foreground/30"
    >
      {props.mark}
      <span dir="auto" className="min-w-0 truncate">
        {props.name}
      </span>
      <NishIcon name="fwd" className="size-3.5 rotate-90 text-muted-foreground rtl:rotate-90" />
    </button>
  );
}
