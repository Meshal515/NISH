import { useState } from "react";

const TINTS = ["#8FB89A", "#D9A45B", "#D97757", "#8FA6C9", "#B79AC9", "#C9B78F"];

/**
 * A service's own icon, from its own site (no third-party icon service learns what is installed).
 * Until it loads, and if it can't, its first letter in a colour that stays the same for it.
 */
export function ServiceLogo(props: { readonly name: string; readonly site?: string }) {
  const [state, setState] = useState<"loading" | "shown" | "failed">("loading");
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
