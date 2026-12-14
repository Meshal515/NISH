import { useAtomValue } from "@effect/atom-react";
import { useNavigate } from "@tanstack/react-router";
import {
  isManagedDriverAllowed,
  type EnvironmentId,
  type ProviderInstanceId,
  type ServerProvider,
} from "@t3tools/contracts";
import { resolveProviderInstanceDisplayName as agentName } from "@t3tools/client-runtime/state/provider-instance-display";
import { useEffect, useState } from "react";

import { completeOnboarding } from "../../onboarding/firstRun";
import {
  groupWelcomeAgents,
  turnedOnInstance,
  welcomeAgentState,
} from "../../onboarding/welcomePage.logic";
import { usePersistEnvironmentProviderInstanceMutation } from "../../hooks/useSettings";
import { serverEnvironment } from "../../state/server";
import { useAtomCommand } from "../../state/use-atom-command";
import { ProviderInstanceIcon } from "../chat/ProviderInstanceIcon";
import { ProviderAuthenticationSection } from "../settings/ProviderAuthenticationSection";
import { NishGitHubRow } from "./GitHubRow";
import { NishIcon } from "./icons";
import { NishFold, NishPage, NishRow } from "./Page";
import { isArabic } from "./text";

const t = (ar: string, en: string) => (isArabic ? ar : en);

/** First run and "accounts": every connection on one screen, one line each. */
export function NishSetupPage(props: {
  environmentId: EnvironmentId;
  openInstanceId?: ProviderInstanceId | undefined;
  onDone: () => void | Promise<void>;
}) {
  const { environmentId } = props;
  const navigate = useNavigate();
  const providers = useAtomValue(serverEnvironment.providersValueAtom(environmentId));
  const config = useAtomValue(serverEnvironment.configValueAtom(environmentId));
  const refresh = useAtomCommand(serverEnvironment.refreshProviders, { reportFailure: false });
  const [open, setOpen] = useState<ProviderInstanceId | null>(props.openInstanceId ?? null);
  const [leaving, setLeaving] = useState(false);
  const persist = usePersistEnvironmentProviderInstanceMutation(environmentId);
  const turnOn = async (provider: ServerProvider) => {
    if (!config) return;
    const instance = config.settings.providerInstances[provider.instanceId] ?? {
      driver: provider.driver,
    };
    const result = await persist({
      operation: "upsert",
      instanceId: provider.instanceId,
      instance: turnedOnInstance(instance),
    });
    if (result._tag === "Success") {
      void refresh({ environmentId, input: { instanceId: provider.instanceId } });
    }
  };

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- asks the environment for fresh sign-in states on arrival
  useEffect(() => {
    void refresh({ environmentId, input: {} });
  }, [environmentId, refresh]);

  const { firstClass, found, readyCount, checking } = groupWelcomeAgents(
    providers,
    config?.settings,
    agentName,
    (provider) => isManagedDriverAllowed(config?.managedPolicy, provider.driver),
  );

  const finish = () => {
    if (leaving) return;
    setLeaving(true);
    void completeOnboarding()
      .then(() => props.onDone())
      .finally(() => setLeaving(false));
  };

  return (
    <NishPage
      footer={
        <button
          type="button"
          disabled={leaving}
          onClick={finish}
          className={`h-12 w-full rounded-full text-[15px] font-medium outline-none transition-[scale] active:scale-[0.98] focus-visible:ring-2 focus-visible:ring-foreground/30 ${
            readyCount > 0 ? "bg-foreground text-background" : "bg-[var(--nish-surface)] text-foreground"
          }`}
        >
          {readyCount > 0 ? t("ابدأ", "Start") : t("أربط لاحقًا", "Connect later")}
        </button>
      }
    >
      <header className="mb-5 pt-4">
        <h1 className="text-[28px] font-semibold">{t("اربط حساباتك", "Connect your accounts")}</h1>
        <p role="status" className="mt-1 text-[15px] text-muted-foreground">
          {checking
            ? t("أتحقق من الوكلاء…", "Checking agents…")
            : readyCount > 0
              ? t(`${readyCount} جاهز`, `${readyCount} ready`)
              : t("يكفي وكيل واحد عشان تبدأ", "One agent is enough to start")}
        </p>
      </header>
      <NishGitHubRow />
      {[...firstClass, ...found].map((provider) => {
        const state = welcomeAgentState(provider, config?.settings);
        const name = agentName(provider);
        const ready = state === "ready";
        const canSignIn = Boolean(
          provider.setup?.canAuthenticate ||
            (provider.driver === "acpRegistry" && provider.installed),
        );
        const isOpen = open === provider.instanceId;
        return (
          <NishFold
            key={provider.instanceId}
            icon={
              <ProviderInstanceIcon
                driverKind={provider.driver}
                displayName={name}
                accentColor={provider.accentColor}
                showBadge={false}
              />
            }
            title={name}
            status={
              ready
                ? t("جاهز", "Ready")
                : state === "checking"
                  ? t("أتحقق…", "Checking…")
                  : state === "disabled"
                    ? t("متوقف", "Off")
                    : state === "install"
                      ? t("غير مثبّت", "Not installed")
                      : t("غير مربوط", "Not connected")
            }
            done={ready}
            open={isOpen}
            onToggle={(next) => setOpen(next ? provider.instanceId : null)}
            action={
              state === "disabled"
                ? t("شغّل", "Turn on")
                : !ready && state !== "checking" && canSignIn && !isOpen
                  ? t("اربط", "Connect")
                  : undefined
            }
            onAction={state === "disabled" ? () => void turnOn(provider) : undefined}
          >
            {isOpen ? (
              canSignIn ? (
                <ProviderAuthenticationSection
                  environmentId={environmentId}
                  environmentLabel={t("هذا الجوال", "this phone")}
                  instanceId={provider.instanceId}
                  provider={provider}
                  readOnly={false}
                />
              ) : (
                <NishRow
                  icon="gear"
                  label={t("إعدادات هذا الوكيل", "This agent's settings")}
                  onClick={() =>
                    void navigate({
                      to: "/settings/providers",
                      search: { environmentId, instanceId: provider.instanceId },
                    })
                  }
                />
              )
            ) : null}
          </NishFold>
        );
      })}
      <div className="mt-4">
        <NishRow
          icon="plugins"
          label={t("وكلاء أكثر وإعدادات متقدمة", "More agents and advanced settings")}
          onClick={() => void navigate({ to: "/settings/providers" })}
        />
      </div>
    </NishPage>
  );
}
