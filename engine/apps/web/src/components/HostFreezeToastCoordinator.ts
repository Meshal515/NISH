import { hostFreezeNotice } from "@t3tools/client-runtime/connection";
import { m } from "../i18n/messages";

import { appAtomRegistry } from "../rpc/atomRegistry";
import { environmentSummaries } from "../state/presentation";
import { environmentServerConfigsAtom } from "../state/server";
import { isArabic } from "./nish/text";
import { toastManager } from "./ui/toast";

/** Tells the user why a host dropped, once per stall, when it reports one on reconnect. */
export function startHostFreezeToasts(): () => void {
  const shown = new Set<string>();
  return appAtomRegistry.subscribe(
    environmentServerConfigsAtom,
    (configs) => {
      for (const [environmentId, config] of configs) {
        const stall = config.lastEventLoopStall;
        if (stall === undefined) continue;
        const key = `${environmentId}:${stall.detectedAt}`;
        if (shown.has(key)) continue;
        shown.add(key);
        const label =
          appAtomRegistry
            .get(environmentSummaries.identitiesAtom)
            .find((identity) => identity.environmentId === environmentId)?.label ??
          config.environment.label;
        const notice = hostFreezeNotice(label, stall, m);
        if (notice !== null) {
          const seconds = Math.round(stall.durationMs / 1000);
          // The engine inside this phone has no name a person knows.
          const here = /^(localhost|127\.|\[?::1)/.test(label);
          const name = here ? "NISH" : `\u2068${label}\u2069`;
          toastManager.add({
            type: "info",
            title: isArabic ? `تأخّر رد ${name} ${seconds} ث وعاد للعمل` : notice.title,
            timeout: 3500,
          });
        }
      }
    },
    { immediate: true },
  );
}
