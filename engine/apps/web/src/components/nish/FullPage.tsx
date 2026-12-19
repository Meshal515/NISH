import type { ReactNode } from "react";

import { isElectron } from "../../env";
import { Sheet, SheetPopup, SheetTitle } from "../ui/sheet";
import { NishIcon } from "./icons";
import { press } from "./Page";
import { nishDir } from "./text";
import { shellText as t } from "./textShell";

/** Details that take a while to read: their own page on a phone, a side page on a wide screen. Back leads out. */
export function NishFullPage(props: {
  readonly open?: boolean;
  readonly title: string;
  readonly onClose: () => void;
  readonly end?: ReactNode;
  readonly children: ReactNode;
}) {
  return (
    <Sheet open={props.open ?? true} onOpenChange={(open) => (open ? undefined : props.onClose())}>
      <SheetPopup
        side={isElectron && nishDir === "rtl" ? "left" : "right"}
        dir={nishDir}
        showCloseButton={false}
        data-nish-full=""
        className="w-full max-w-none border-0 bg-background text-foreground sm:max-w-md sm:border-s"
      >
        <header data-nish-head="" className="flex shrink-0 items-center gap-1 px-2.5 pt-[max(env(safe-area-inset-top),0.5rem)] pb-1.5">
          <button
            type="button"
            aria-label={t.back}
            onClick={props.onClose}
            className={`grid size-11 shrink-0 place-items-center rounded-full ${press}`}
          >
            <NishIcon name="back" className="size-6" />
          </button>
          <SheetTitle className="min-w-0 flex-1 truncate text-[1.1875rem] leading-normal font-semibold">
            {props.title}
          </SheetTitle>
          {props.end}
        </header>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pt-1 pb-[max(env(safe-area-inset-bottom),1.25rem)]">
          {props.children}
        </div>
      </SheetPopup>
    </Sheet>
  );
}
