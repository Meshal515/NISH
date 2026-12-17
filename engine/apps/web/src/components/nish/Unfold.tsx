import { useState, type ReactNode } from "react";

import { isArabic } from "./text";

/** Details that open and close in place: the rows below move with them instead of jumping (kit.css). */
export function NishUnfold(props: {
  readonly open: boolean;
  readonly id?: string | undefined;
  readonly children: ReactNode;
}) {
  // Drawn at the first opening, then kept so closing has something to fold.
  const [drawn, setDrawn] = useState(props.open);
  if (props.open && !drawn) setDrawn(true);
  return (
    <div id={props.id} data-nish-unfold={props.open ? "open" : "closed"} inert={!props.open}>
      <div>{drawn || props.open ? props.children : null}</div>
    </div>
  );
}

/** The mark, filling stroke by stroke, where something large is on its way. */
export function NishMarkLoader({ className }: { readonly className?: string }) {
  return (
    <div
      role="status"
      aria-label={isArabic ? "جارٍ التحميل" : "Loading"}
      className={`grid place-items-center ${className ?? ""}`}
    >
      <svg
        aria-hidden
        viewBox="362 327 530 618"
        className="nish-mark-loader h-12 w-auto"
        fill="currentColor"
      >
        <path d="M362 401L486 327L765 508V602L486 411L435 443V812L549 885L484 928L362 852Z" />
        <path d="M490 571L537 540L765 695V744L730 766L490 609Z" />
        <path d="M704 371L771 327L892 401V851L739 945L490 784V700L739 862L817 812V443Z" />
      </svg>
    </div>
  );
}
