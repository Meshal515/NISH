import { useNavigate } from "@tanstack/react-router";
import { useAtomValue } from "@effect/atom-react";

import { primaryServerProvidersAtom } from "../../state/server";
import { ProviderInstanceIcon } from "../chat/ProviderInstanceIcon";
import { useCurrentProvider } from "./data";
import { NishIcon } from "./icons";
import { NishHead, NishPage, NishRow, NishTitle, press } from "./Page";
import { collectWebSettings } from "./webSettings";
import { shellText as t } from "./textShell";

const native = () => (window as unknown as { NishNative?: { openHub(): void; openBackup?(settings: string): void } }).NishNative;

export function NishAccountPage() {
  const navigate = useNavigate();
  const provider = useCurrentProvider();
  const signedIn = useAtomValue(primaryServerProvidersAtom).filter(
    (entry) => entry.auth.status === "authenticated",
  ).length;
  const go = (to: string) => () => void navigate({ to } as never);
  return (
    <NishPage>
      <NishTitle title={t.account} />
      <button
        type="button"
        onClick={go("/settings/providers")}
        className={`flex w-full items-center gap-3.5 rounded-xl border-b border-[var(--nish-line)] pb-4 text-start ${press}`}
      >
        <span className="grid size-12 shrink-0 place-items-center rounded-full bg-[var(--nish-raised)]">
          {provider ? (
            <ProviderInstanceIcon
              driverKind={provider.driver}
              displayName={provider.displayName ?? provider.driver}
              showBadge={false}
            />
          ) : (
            <NishIcon name="user" className="size-6" />
          )}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-base font-medium">
            {provider ? (provider.displayName ?? provider.driver) : t.account}
          </span>
          <span className="block truncate text-xs text-muted-foreground">
            {provider ? (provider.auth.email ?? t.currentAccount) : t.noAccount}
          </span>
        </span>
        <NishIcon name="fwd" className="size-4 text-[var(--nish-faint)]" />
      </button>

      <NishHead>{t.agents}</NishHead>
      <NishRow icon="user" label={t.accounts} value={signedIn || undefined} onClick={go("/settings/providers")} />
      <NishRow icon="server" label={t.models} onClick={go("/settings/providers")} />
      <NishRow icon="usage" label={t.usage} onClick={go("/usage")} />

      <NishHead>{t.phone}</NishHead>
      {native() ? (
        <NishRow icon="shield" label={t.phoneControl} onClick={() => native()?.openHub()} />
      ) : null}
      {native()?.openBackup ? (
        <NishRow
          icon="shield"
          label={t.backup}
          onClick={() => native()?.openBackup?.(collectWebSettings())}
        />
      ) : null}
      <NishRow icon="server" label={t.devices} onClick={go("/settings/connections")} />
      <NishRow icon="shield" label={t.security} onClick={go("/settings/access")} />
      <NishRow icon="plugins" label={t.extensions} onClick={go("/settings/tools")} />

      <NishHead>{t.app}</NishHead>
      <NishRow icon="paint" label={t.appearance} onClick={go("/settings/appearance")} />
      <NishRow icon="lang" label={t.language} value={t.languageName} onClick={go("/settings/general")} />
      <NishRow icon="gear" label={t.settings} onClick={go("/settings")} />
      <NishRow icon="info" label={t.about} onClick={go("/settings/about")} />
      <NishRow
        icon="code"
        label="GitHub"
        value="Meshal515/NISH"
        onClick={() => window.open("https://github.com/Meshal515/NISH", "_blank", "noopener")}
      />
    </NishPage>
  );
}
