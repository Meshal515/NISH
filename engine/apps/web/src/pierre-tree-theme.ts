import type { CSSProperties, PointerEvent } from "react";
import { isNishPhoneWindow } from "./components/nish/phoneEnv";

export const PIERRE_TREE_UNSAFE_CSS = `
  :host {
    --trees-bg-override: transparent;
    --trees-selected-bg-override: color-mix(in srgb, currentColor 10%, transparent);
    --trees-selected-focused-border-color-override: color-mix(in srgb, currentColor 20%, transparent);
    --trees-hover-bg-override: color-mix(in srgb, currentColor 6%, transparent);
    --trees-border-color-override: color-mix(in srgb, currentColor 12%, transparent);
    --trees-font-family-override: var(--font-sans);
    --trees-font-size-override: 0.75rem;
  }
  [data-truncate-content='visible'] { overflow: hidden; text-overflow: ellipsis; }
  [data-truncate-marker] { display: none; }
  button[data-type='item'], button[data-type='item']::before { border-radius: var(--radius-md); }
  svg[data-icon-name='t3-tree-icon-loading'] { opacity: 0.6; }
  /* Names keep their own order (index.html, never html.index) wherever the row starts. */
  [data-item-section='content'] { direction: ltr; }
  :host(:dir(rtl)) [data-item-section='content'] { text-align: right; }
  /* A closed folder points the way its children open. */
  :host(:dir(rtl)) [aria-expanded='false'][data-item-type='folder'] > [data-item-section='icon'] > [data-icon-name='file-tree-icon-chevron'] {
    transform: rotate(90deg);
  }
  @media (width < 40rem), ((pointer: coarse) and (max-height: 540px) and (max-width: 1024px)) {
    :host { --trees-font-size-override: 0.9375rem; --trees-icon-width-override: 18px; }
  }
  @media (forced-colors: active) {
    :host {
      --trees-selected-bg-override: Highlight;
      --trees-selected-fg-override: HighlightText;
      --trees-selected-focused-border-color-override: HighlightText;
    }
    button[data-item-selected='true'] { forced-color-adjust: none; }
    button[data-item-selected='true'] * { color: HighlightText; }
  }
  @media (prefers-reduced-motion: no-preference) {
    svg[data-icon-name='t3-tree-icon-loading'] { animation: t3-tree-spin 1s linear infinite; }
  }
  @keyframes t3-tree-spin { to { transform: rotate(360deg); } }
`;

export function pierreTreeStyle(colorScheme: "light" | "dark"): CSSProperties {
  return {
    colorScheme,
    ["--trees-fg-override" as string]: "var(--contrast-foreground)",
    ["--trees-fg-muted-override" as string]: "var(--contrast-muted-foreground)",
    ["--trees-status-ignored-override" as string]: "var(--contrast-muted-foreground)",
  };
}

// Clipped labels are unreadable and the tree cannot scroll sideways, so a clipped row gets its full name as a native tooltip.
export function titleClippedPierreTreeRow(event: PointerEvent<HTMLElement>) {
  const row = event.nativeEvent
    .composedPath()
    .find(
      (node): node is HTMLElement =>
        node instanceof HTMLElement && node.matches("button[data-type='item']"),
    );
  if (!row) return;
  const label = row.getAttribute("aria-label");
  const clipped = Array.from(
    row.querySelectorAll<HTMLElement>("[data-truncate-content='visible']"),
  ).some((element) => element.scrollWidth > element.clientWidth);
  if (label && clipped) row.title = label;
  else row.removeAttribute("title");
}

/** Rows a finger can hit on a phone (portrait or landscape), the dense list elsewhere. */
export const pierreTreeRows = () =>
  window.matchMedia("(width < 40rem)").matches || isNishPhoneWindow(window)
    ? ({ density: "relaxed", itemHeight: 44 } as const)
    : ({ density: "compact" } as const);
