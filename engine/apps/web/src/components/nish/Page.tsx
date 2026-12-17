import { useNavigate } from "@tanstack/react-router";
import { CheckIcon, ChevronDownIcon } from "lucide-react";
import { useId, useState, type ReactNode } from "react";

import { SidebarInset, SidebarTrigger } from "../ui/sidebar";
import { NishIcon, type NishIconName } from "./icons";
import { isArabic, nishDir } from "./text";
import { shellText as t } from "./textShell";

export const press =
  "outline-none transition-[background-color,scale] duration-150 active:scale-[0.99] active:bg-[var(--nish-surface)] motion-reduce:transition-none focus-visible:ring-2 focus-visible:ring-foreground/30";

const ar = (copy: string) => copy;

/** A NISH screen: one scrolling column that rises softly into place. */
export function NishPage(props: { children: ReactNode; footer?: ReactNode }) {
  return (
    <SidebarInset dir={nishDir} data-nish-page className="h-dvh min-h-0 overflow-hidden bg-background text-foreground">
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden px-5 pt-[max(env(safe-area-inset-top),0.5rem)] pb-6 duration-300 ease-out animate-in fade-in slide-in-from-bottom-2 motion-reduce:animate-none">
        <div className="mx-auto w-full max-w-md md:max-w-3xl md:pt-2">{props.children}</div>
      </div>
      {props.footer ? (
        <div className="shrink-0 px-5 pt-2 pb-3">
          <div className="mx-auto w-full max-w-md md:max-w-3xl">{props.footer}</div>
        </div>
      ) : null}
    </SidebarInset>
  );
}

export function NishTitle(props: {
  title: string;
  back?: boolean;
  showMenu?: boolean;
  end?: ReactNode;
}) {
  const navigate = useNavigate();
  const showMenu = props.showMenu ?? !props.back;
  return (
    <header data-nish-head="" className="mb-4 flex min-h-11 items-center gap-1">
      {props.back ? (
        <button
          type="button"
          aria-label={t.back}
          onClick={() => window.history.length > 1 ? window.history.back() : void navigate({ to: "/" })}
          className={`-ms-2.5 grid size-11 shrink-0 place-items-center rounded-full ${press}`}
        >
          <NishIcon name="back" className="size-6" />
        </button>
      ) : null}
      {showMenu ? (
        <SidebarTrigger
          {...(isArabic ? { "aria-label": ar("فتح القائمة") } : {})}
          className={`${props.back ? "" : "-ms-2.5"} grid size-11! min-h-11 min-w-11 shrink-0 place-items-center rounded-full before:rounded-full [--control-icon-color:currentColor] md:hidden ${press}`}
        />
      ) : null}
      <h1
        dir="auto"
        className="min-w-0 flex-1 truncate text-[19px] font-semibold"
      >
        {props.title}
      </h1>
      {props.end}
    </header>
  );
}

export function NishRow(props: {
  icon: NishIconName;
  label: string;
  value?: ReactNode;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={props.onClick}
      className={`flex h-12 w-full items-center gap-3.5 text-start text-[15px] ${press}`}
    >
      <NishIcon name={props.icon} className="size-5 shrink-0" />
      <span className="min-w-0 flex-1 truncate">{props.label}</span>
      {props.value ? <span className="text-[13px] text-muted-foreground">{props.value}</span> : null}
      <NishIcon name="fwd" className="size-4 shrink-0 text-[var(--nish-faint)]" />
    </button>
  );
}

export const NishHead = ({ children }: { children: ReactNode }) => (
  <h2 className="mt-5 mb-1 text-xs text-muted-foreground">{children}</h2>
);

/** What is needed now and then, one tap away. Opens by itself when a search leads to something inside. */
export function NishMore(props: {
  readonly label?: string;
  readonly defaultOpen?: boolean;
  readonly children: ReactNode;
}) {
  const id = useId();
  const [open, setOpen] = useState(
    () => props.defaultOpen ?? (typeof window !== "undefined" && window.location.hash !== ""),
  );
  return (
    <section data-nish-more="" data-open={open ? "" : undefined}>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen(!open)}
        className={`flex min-h-12 w-full items-center gap-3 rounded-xl px-3 text-start text-[15px] sm:px-4 ${press}`}
      >
        <NishIcon name="more" className="size-5 text-muted-foreground" />
        <span className="flex-1">{props.label ?? (isArabic ? "المزيد" : "More")}</span>
        <NishIcon
          name="chev"
          className={`size-4 text-muted-foreground transition-transform duration-200 motion-reduce:transition-none ${open ? "rotate-180" : ""}`}
        />
      </button>
      <div id={id} hidden={!open} className="space-y-8 pt-4">
        {open ? props.children : null}
      </div>
    </section>
  );
}

/** One thing and its state on one line; whatever takes more than a line waits under the arrow. */
export function NishFold(props: {
  icon: ReactNode;
  title: string;
  status: ReactNode;
  /** Offered while the thing still needs doing; done things show a tick instead. */
  action?: string | undefined;
  done?: boolean;
  open: boolean;
  onToggle: (open: boolean) => void;
  onAction?: (() => void) | undefined;
  children?: ReactNode;
}) {
  const id = useId();
  return (
    <section className="border-b border-border/60 last:border-b-0">
      <div className="flex min-h-16 items-center gap-3">
        <button
          type="button"
          aria-expanded={props.open}
          aria-controls={id}
          onClick={() => props.onToggle(!props.open)}
          className={`flex min-h-16 min-w-0 flex-1 items-center gap-3 rounded-xl text-start ${press}`}
        >
          <span className="grid size-6 shrink-0 place-items-center text-muted-foreground">
            {props.icon}
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[15px] font-medium">{props.title}</span>
            <span dir="auto" className="block truncate text-[13px] text-muted-foreground">
              {props.status}
            </span>
          </span>
          {props.action ? null : (
            <>
              {props.done ? <CheckIcon aria-hidden className="size-4 shrink-0" /> : null}
              <ChevronDownIcon
                aria-hidden
                className={`size-4 shrink-0 text-[var(--nish-faint)] transition-transform duration-200 motion-reduce:transition-none ${props.open ? "rotate-180" : ""}`}
              />
            </>
          )}
        </button>
        {props.action ? (
          <button
            type="button"
            onClick={() => {
              props.onToggle(true);
              props.onAction?.();
            }}
            className="h-9 shrink-0 rounded-full border border-foreground/20 bg-transparent px-4 text-sm font-medium text-foreground outline-none transition-[scale,background-color] active:scale-[0.97] active:bg-[var(--nish-surface)] focus-visible:ring-2 focus-visible:ring-foreground/30"
          >
            {props.action}
          </button>
        ) : null}
      </div>
      <div
        id={id}
        inert={!props.open}
        className={`grid transition-[grid-template-rows,opacity] duration-300 ease-out motion-reduce:transition-none ${props.open ? "grid-rows-[1fr]" : "grid-rows-[0fr] opacity-0"}`}
      >
        <div className="min-h-0 overflow-hidden">
          <div className="pb-4">{props.children}</div>
        </div>
      </div>
    </section>
  );
}
