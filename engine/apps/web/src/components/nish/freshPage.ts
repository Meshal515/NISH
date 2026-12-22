import { isElectron } from "../../env";
import { appAtomRegistry } from "../../rpc/atomRegistry";
import { environmentSummaries } from "../../state/environments";
import { primaryEnvironmentIdAtom } from "../../state/primaryEnvironment";

const ENTRY = /\/assets\/index-[\w-]+\.js/;
const TRIED = "nish:fresh-page";

/** The page's own script, by the name its build gave it. Null for a page without one, such as in development. */
export const entryOf = (html: string): string | null => ENTRY.exec(html)?.[0] ?? null;

/** The engine now serves another build than this page is. */
export const isStale = (own: string | null, served: string | null, tried: string | null) =>
  own !== null && served !== null && own !== served && tried !== served;

async function renew(): Promise<void> {
  const own = entryOf(
    [...document.querySelectorAll<HTMLScriptElement>("script[src]")].map((s) => s.src).join("\n"),
  );
  if (own === null) return;
  const answer = await fetch("/", { cache: "no-store" });
  if (!answer.ok) return;
  const served = entryOf(await answer.text());
  if (!isStale(own, served, sessionStorage.getItem(TRIED))) return;
  sessionStorage.setItem(TRIED, served!); // once for each build, whatever the browser gives back
  window.location.reload(); // what is being written is kept: the draft store saves on the way out
}

/**
 * An engine that was updated and started again comes back under a page that was made by the one before it. That page
 * goes on working, with none of what is new, until somebody closes the app: so it loads itself again.
 */
export function startFreshPage(): () => void {
  if (isElectron) return () => {};
  let connected = false;
  let before = false;
  return appAtomRegistry.subscribe(
    environmentSummaries.connectedEnvironmentIdsAtom,
    (ids) => {
      const primary = appAtomRegistry.get(primaryEnvironmentIdAtom);
      const now = primary !== null && ids.includes(primary);
      if (now && !connected && before) void renew().catch(() => undefined);
      if (now) before = true;
      connected = now;
    },
    { immediate: true },
  );
}
