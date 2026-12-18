import { NishIcon } from "./icons";
import { press } from "./Page";
import { nishDir } from "./text";
import { shellText as t } from "./textShell";

/** On a phone the command palette is a page of its own: this is its head, with the way back. Hidden on wider screens. */
export function PaletteHead(props: { readonly onClose: () => void }) {
  return (
    <header
      dir={nishDir}
      data-nish-palette-head=""
      className="hidden shrink-0 items-center gap-1 px-2.5 pt-[max(env(safe-area-inset-top),0.5rem)] pb-1"
    >
      <button
        type="button"
        aria-label={t.back}
        onClick={props.onClose}
        className={`grid size-11 shrink-0 place-items-center rounded-full ${press}`}
      >
        <NishIcon name="back" className="size-6" />
      </button>
      <span className="min-w-0 flex-1 truncate text-xl leading-normal font-semibold">
        {t.search}
      </span>
    </header>
  );
}
