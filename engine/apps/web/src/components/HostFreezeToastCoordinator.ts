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
          const busy = stall.loadAverage !== undefined && stall.loadAverage > stall.cpuCount;
          toastManager.add({
            type: "warning",
            title: isArabic ? `تأخّر ردّ \u2068${label}\u2069 لمدة ${seconds} ث` : notice.title,
            description: isArabic
              ? busy
                ? `ضغط مرتفع على المعالج (الحمل ${Math.round(stall.loadAverage!)}، الأنوية ${stall.cpuCount}).`
                : "كان الخادم مشغولًا ولم يستطع الرد في الوقت المحدد."
              : busy ? notice.description : `NISH on ${label} was too busy to respond.`,
          });
        }
      }
    },
    { immediate: true },
  );
}
