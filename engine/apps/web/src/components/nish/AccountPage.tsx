import { useNavigate } from "@tanstack/react-router";
import { useAtomValue } from "@effect/atom-react";

import { primaryServerProvidersAtom } from "../../state/server";
import { ProviderInstanceIcon } from "../chat/ProviderInstanceIcon";
import { redactedPlaceholder } from "../settings/RedactedSensitiveText";
import { useCurrentProvider } from "./data";
import { NishIcon } from "./icons";
import { NishHead, NishPage, NishRow, NishTitle, press } from "./Page";
import { NishPhoneSettings } from "./PhoneSettings";
import { collectWebSettings } from "./webSettings";
import { isArabic } from "./text";
import { shellText as t } from "./textShell";

const native = () =>
  (window as unknown as { NishNative?: { openBackup?(settings: string): void } }).NishNative;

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
      {/* The identity leads to the existing authentication and account manager. */}
      <button
        type="button"
        onClick={go("/welcome")}
        className={`flex min-h-20 w-full items-center gap-3.5 rounded-2xl bg-[var(--nish-surface)] px-4 py-3 text-start ${press}`}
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
            {provider
              ? (provider.displayName ?? provider.driver)
              : isArabic
                ? "ربط حساب"
                : "Connect account"}
          </span>
          {/* The address stays out of the page, so a screenshot or a shared screen never carries it. */}
          {provider?.auth.email?.trim() ? (
            <span
              aria-label={isArabic ? "البريد مخفي" : "Email hidden"}
              className="block truncate text-xs text-muted-foreground blur-xs select-none"
            >
              {redactedPlaceholder(provider.auth.email.trim())}
            </span>
          ) : (
            <span className="block truncate text-xs text-muted-foreground">
              {provider ? t.currentAccount : t.noAccount}
            </span>
          )}
        </span>
        <NishIcon name="fwd" className="size-4 shrink-0 text-muted-foreground" />
      </button>

      <NishHead>{t.agents}</NishHead>
      <NishRow
        icon="server"
        label={t.accountsAndModels}
        value={signedIn || undefined}
        onClick={go("/welcome")}
      />
      <NishRow icon="usage" label={t.usage} onClick={go("/usage")} />

      {/* Inside the Android app: the phone, what agents ask about first, and the engine. */}
      <NishPhoneSettings
        {...(native()?.openBackup
          ? { backup: () => native()?.openBackup?.(collectWebSettings()) }
          : {})}
      />

      <NishHead>{isArabic ? "الاتصال والأمان" : "Connections and safety"}</NishHead>
      <NishRow
        icon="link"
        label={isArabic ? "أجهزتي" : "My devices"}
        onClick={go("/nish/devices")}
      />
      <NishRow
        icon="code"
        label={isArabic ? "الحرية: عدّل NISH نفسه" : "Freedom: change NISH itself"}
        onClick={go("/nish/freedom")}
      />
      <NishRow icon="shield" label={t.security} onClick={go("/settings/access")} />
      <NishRow icon="plugins" label={t.extensions} onClick={go("/settings/tools")} />

      <NishHead>{t.app}</NishHead>
      <NishRow icon="paint" label={t.appearance} onClick={go("/settings/appearance")} />
      <NishRow
        icon="lang"
        label={t.language}
        value={t.languageName}
        onClick={go("/settings/general")}
      />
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
