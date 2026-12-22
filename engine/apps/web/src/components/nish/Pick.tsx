/* oxlint-disable t3code/no-untranslated-copy -- NISH ships Arabic alongside English. */
/* oxlint-disable shadcn/no-unknown-classes -- The sheet's scoped styles live in canvas.css. */
import { Check, ChevronDown, Search } from "lucide-react";
import { Children, Fragment, isValidElement, useState, type ReactNode } from "react";

import { Sheet } from "./canvas/Pages";
import { tr } from "./canvas/client";
import "./canvas/canvas.css";

type Option = { value: string; label: string; disabled: boolean };
type Change = { target: { value: string }; currentTarget: { value: string } };

const wordsOf = (node: ReactNode): string =>
  typeof node === "string" || typeof node === "number"
    ? String(node)
    : Array.isArray(node)
      ? node.map(wordsOf).join("")
      : "";

/** The `<option>`s, also inside fragments and conditions, as a `<select>` would read them. */
export function optionsOf(children: ReactNode): Option[] {
  return Children.toArray(children).flatMap((child) => {
    if (
      !isValidElement<{ value?: string | number; disabled?: boolean; children?: ReactNode }>(child)
    )
      return [];
    if (child.type === Fragment) return optionsOf(child.props.children);
    const label = wordsOf(child.props.children);
    return [
      { value: String(child.props.value ?? label), label, disabled: child.props.disabled === true },
    ];
  });
}

/** A list this long is searched, not scrolled. */
const MANY = 9;

/**
 * A `<select>` that opens NISH's own sheet instead of the phone's grey list. It takes the same options and gives
 * the same change, so one stands in for the other.
 */
export function Pick(props: {
  readonly children: ReactNode;
  readonly value?: string | undefined;
  readonly defaultValue?: string | undefined;
  readonly onChange?: (event: Change) => void;
  readonly name?: string;
  readonly disabled?: boolean;
  readonly className?: string;
  readonly "aria-label"?: string;
}) {
  const [open, setOpen] = useState(false);
  const [own, setOwn] = useState(props.defaultValue);
  const [query, setQuery] = useState("");
  const options = optionsOf(props.children);
  const value = props.value ?? own ?? options.find((option) => !option.disabled)?.value ?? "";
  const label = options.find((option) => option.value === value)?.label ?? "";
  const title = props["aria-label"] ?? tr("اختر", "Choose");
  const term = query.trim().toLocaleLowerCase();
  return (
    <>
      <button
        type="button"
        disabled={props.disabled}
        aria-haspopup="dialog"
        aria-label={title + ": " + label}
        className={
          "inline-flex min-w-0 items-center justify-between gap-2 text-start disabled:opacity-60 " +
          (props.className ?? "")
        }
        onClick={() => {
          setQuery("");
          setOpen(true);
        }}
      >
        <bdi className="min-w-0 truncate">{label}</bdi>
        <ChevronDown size={15} className="shrink-0 opacity-70" />
      </button>
      {props.name && <input type="hidden" name={props.name} value={value} />}
      {open && (
        <Sheet title={title} close={() => setOpen(false)}>
          {options.length > MANY && (
            <label className="mb-2 flex h-11 items-center gap-2 rounded-xl bg-muted/60 px-3 text-muted-foreground">
              <Search size={16} />
              <input
                type="search"
                dir="auto"
                className="min-w-0 flex-1 text-base text-foreground outline-none"
                placeholder={tr("ابحث", "Search")}
                aria-label={tr("ابحث", "Search")}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
            </label>
          )}
          {options
            .filter((option) => !option.disabled && option.label.toLocaleLowerCase().includes(term))
            .map((option) => (
              <button
                key={option.value}
                type="button"
                aria-pressed={option.value === value}
                className="flex min-h-13 w-full items-center justify-between gap-3 rounded-xl px-4 py-2 text-start text-base transition-colors hover:bg-muted/50"
                onClick={() => {
                  setOwn(option.value);
                  setOpen(false);
                  const target = { value: option.value };
                  if (option.value !== value) props.onChange?.({ target, currentTarget: target });
                }}
              >
                <bdi className="min-w-0 break-words">{option.label}</bdi>
                {option.value === value && <Check size={18} className="shrink-0" />}
              </button>
            ))}
        </Sheet>
      )}
    </>
  );
}
