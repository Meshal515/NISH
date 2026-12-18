import type { ReactNode, RefObject } from "react";
import { PlusIcon, Trash2Icon, XIcon } from "lucide-react";

import { cn } from "../../lib/utils";
import { NishIcon } from "./icons";
import { isArabic, nishDir } from "./text";

const ROUND =
  "grid size-11 shrink-0 place-items-center rounded-full outline-none active:bg-[var(--nish-raised)] focus-visible:ring-2 focus-visible:ring-foreground/30 disabled:opacity-40";

/** The engine numbers its terminals in English; a name the user gave stays as it is. */
const terminalName = (label: string) =>
  isArabic ? label.replace(/^Terminal(?= \d+$|$)/, "الطرفية") : label;

/** The terminal's own bar on a phone: the way back, each open terminal by name, a new one, and closing this one. */
export function PhoneTerminalBar(props: {
  readonly terminals: ReadonlyArray<{ readonly id: string; readonly label: string }>;
  readonly activeId: string;
  readonly canOperate: boolean;
  readonly onBack: () => void;
  readonly onPick: (id: string) => void;
  readonly onNew: () => void;
  readonly onClose: (id: string) => void;
}) {
  return (
    <header
      dir={nishDir}
      data-nish-terminal-bar
      className="flex h-14 shrink-0 items-center gap-1 border-b border-border/60 bg-background px-1"
    >
      <button
        type="button"
        data-nish-back
        className={ROUND}
        onClick={props.onBack}
        aria-label={isArabic ? "رجوع للمحادثة" : "Back to the chat"}
      >
        <NishIcon name="back" className="size-6" />
      </button>
      {props.terminals.length > 1 ? (
        <div className="flex min-w-0 flex-1 gap-1.5 overflow-x-auto [scrollbar-width:none]">
          {props.terminals.map((terminal) => (
            <button
              key={terminal.id}
              type="button"
              aria-pressed={terminal.id === props.activeId}
              onClick={() => props.onPick(terminal.id)}
              className={cn(
                "h-9 max-w-40 shrink-0 truncate rounded-full px-3.5 text-sm",
                terminal.id === props.activeId
                  ? "bg-foreground text-background"
                  : "bg-[var(--nish-raised)] text-muted-foreground",
              )}
            >
              <bdi>{terminalName(terminal.label)}</bdi>
            </button>
          ))}
        </div>
      ) : (
        <div className="min-w-0 flex-1 truncate px-1 text-base font-medium">
          <bdi>{terminalName(props.terminals[0]?.label ?? "Terminal")}</bdi>
        </div>
      )}
      <button
        type="button"
        className={ROUND}
        disabled={!props.canOperate}
        onClick={props.onNew}
        aria-label={isArabic ? "طرفية جديدة" : "New terminal"}
      >
        <PlusIcon className="size-5" />
      </button>
      {props.terminals.length > 0 ? (
        <button
          type="button"
          className={ROUND}
          disabled={!props.canOperate}
          onClick={() => props.onClose(props.activeId)}
          aria-label={isArabic ? "إنهاء هذه الطرفية" : "End this terminal"}
        >
          {props.terminals.length > 1 ? (
            <XIcon className="size-5" />
          ) : (
            <Trash2Icon className="size-5" />
          )}
        </button>
      ) : null}
    </header>
  );
}

/**
 * The terminal's bar on a wide screen: what runs in it on the reading side, its actions on the other. It sits above
 * the output, never over it: upstream floated these buttons on the first rows, over an agent's title.
 */
export function TerminalBar(props: { readonly label: string; readonly children: ReactNode }) {
  return (
    <header
      dir={nishDir}
      data-nish-terminal-desk
      className="flex h-9 shrink-0 items-center gap-2 border-b border-border/60 bg-(--terminal-background) ps-3 pe-1.5"
    >
      <NishIcon name="term" className="size-4 shrink-0 text-muted-foreground" />
      <span className="min-w-0 flex-1 truncate text-sm font-medium">
        <bdi>{terminalName(props.label)}</bdi>
      </span>
      <div className="flex shrink-0 items-center gap-0.5">{props.children}</div>
    </header>
  );
}

interface Key {
  readonly show: string;
  readonly say: string;
  readonly key: string;
  readonly code: string;
  readonly keyCode: number;
  readonly ctrlKey?: boolean;
}

const KEYS: ReadonlyArray<Key> = [
  { show: "esc", say: "Escape", key: "Escape", code: "Escape", keyCode: 27 },
  { show: "tab", say: "Tab", key: "Tab", code: "Tab", keyCode: 9 },
  { show: "^C", say: "Ctrl C", key: "c", code: "KeyC", keyCode: 67, ctrlKey: true },
  { show: "^D", say: "Ctrl D", key: "d", code: "KeyD", keyCode: 68, ctrlKey: true },
  { show: "←", say: "Left", key: "ArrowLeft", code: "ArrowLeft", keyCode: 37 },
  { show: "↑", say: "Up", key: "ArrowUp", code: "ArrowUp", keyCode: 38 },
  { show: "↓", say: "Down", key: "ArrowDown", code: "ArrowDown", keyCode: 40 },
  { show: "→", say: "Right", key: "ArrowRight", code: "ArrowRight", keyCode: 39 },
];

/** Keys a phone's keyboard lacks. Each goes to the active terminal as a real key press, so it is encoded the same way. */
export function PhoneTerminalKeys(props: {
  readonly drawer: RefObject<HTMLElement | null>;
  readonly activeId: string;
  readonly disabled: boolean;
}) {
  const press = (key: Key) => {
    const input = props.drawer.current?.querySelector<HTMLTextAreaElement>(
      `[data-nish-terminal="${CSS.escape(props.activeId)}"] textarea`,
    );
    if (!input) return;
    const init = {
      key: key.key,
      code: key.code,
      keyCode: key.keyCode,
      ctrlKey: key.ctrlKey === true,
      bubbles: true,
      cancelable: true,
    };
    input.dispatchEvent(new KeyboardEvent("keydown", init));
    input.dispatchEvent(new KeyboardEvent("keyup", init));
  };
  return (
    <div
      dir="ltr"
      data-nish-terminal-keys
      className="flex shrink-0 gap-1 border-t border-border/60 bg-background px-1.5 py-1.5"
    >
      {KEYS.map((key) => (
        <button
          key={key.code}
          type="button"
          disabled={props.disabled}
          aria-label={key.say}
          // The terminal keeps the keyboard.
          onPointerDown={(event) => event.preventDefault()}
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => press(key)}
          className="h-10 min-w-0 flex-1 rounded-lg bg-[var(--nish-raised)] font-mono text-sm text-foreground active:opacity-60 disabled:opacity-40"
        >
          {key.show}
        </button>
      ))}
    </div>
  );
}
