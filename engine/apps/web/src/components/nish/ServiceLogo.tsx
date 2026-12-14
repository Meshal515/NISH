import { useState } from "react";

import { CONNECTOR_LOGOS } from "./connectorLogos";

const TINTS = ["#8FB89A", "#D9A45B", "#D97757", "#8FA6C9", "#B79AC9", "#C9B78F"];

/**
 * A service's own icon, from its own site (no third-party icon service learns what is installed).
 * Until it loads, and if it can't, its first letter in a colour that stays the same for it.
 */
const dark = (hex: string) => {
  const n = Number.parseInt(hex, 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b < 70;
};

export function ServiceLogo(props: { readonly name: string; readonly site?: string; readonly id?: string }) {
  const [state, setState] = useState<"loading" | "shown" | "failed">("loading");
  const mark = props.id ? CONNECTOR_LOGOS[props.id] : undefined;
  if (mark) {
    // The brand's own mark in its own colour; near-black marks take the text colour so they show in dark mode.
    const color = dark(mark.hex) ? "var(--foreground)" : `#${mark.hex}`;
    return (
      <span
        aria-hidden
        data-nish-logo
        className="relative grid size-10 shrink-0 place-items-center rounded-xl"
        style={{ background: `color-mix(in srgb, ${color} 13%, transparent)` }}
      >
        <svg viewBox="0 0 24 24" className="size-[22px]" fill={color}>
          <path d={mark.d} />
        </svg>
      </span>
    );
  }
  const tint = TINTS[[...props.name].reduce((sum, c) => sum + c.charCodeAt(0), 0) % TINTS.length];
  return (
    <span
      aria-hidden
      className="relative grid size-10 shrink-0 place-items-center overflow-hidden rounded-xl bg-[var(--nish-raised)] text-base font-semibold"
      style={{ color: tint }}
    >
      {state === "shown" ? null : props.name.slice(0, 1).toUpperCase()}
      {props.site && state !== "failed" ? (
        <img
          src={`https://${props.site}/favicon.ico`}
          alt=""
          referrerPolicy="no-referrer"
          onLoad={() => setState("shown")}
          onError={() => setState("failed")}
          className={`absolute inset-0 m-auto size-6 rounded-md transition-opacity duration-300 ${
            state === "shown" ? "bg-white p-0.5 opacity-100" : "opacity-0"
          }`}
        />
      ) : null}
    </span>
  );
}
