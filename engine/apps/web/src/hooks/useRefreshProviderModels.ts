import type { EnvironmentId, ProviderInstanceId } from "@t3tools/contracts";
import { useRef, useState } from "react";

import { serverEnvironment } from "../state/server";
import { useAtomCommand } from "../state/use-atom-command";

/**
 * Asks providers for their model lists now, the same as Settings' refresh, so a model a provider just added
 * shows without waiting for the engine's six-hourly refresh. One call at a time per hook; `refreshing` drives a
 * spinner. Omit the instance to refresh every provider.
 */
export function useRefreshProviderModels(environmentId: EnvironmentId | null | undefined) {
  const refreshProviders = useAtomCommand(serverEnvironment.refreshProviders, {
    label: "Refresh provider models",
  });
  const running = useRef(false);
  const [refreshing, setRefreshing] = useState(false);
  const refresh = async (instanceId?: ProviderInstanceId) => {
    if (!environmentId || running.current) return;
    running.current = true;
    setRefreshing(true);
    // The command settles to a result rather than throwing; a thrown failure still ends the spinner.
    await refreshProviders({
      environmentId,
      input: { ...(instanceId ? { instanceId } : {}), refreshModels: true },
    }).catch(() => undefined);
    running.current = false;
    setRefreshing(false);
  };
  return { refresh, refreshing };
}
