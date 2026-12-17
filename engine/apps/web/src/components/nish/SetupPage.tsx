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
import { accountFamily, addAccountNatively, FAMILY, type AccountKind } from "./family";
import { NishGitHubRow } from "./GitHubRow";
import { NishIcon } from "./icons";
import { NishFold, NishPage, NishRow } from "./Page";
import { isArabic, nishDir } from "./text";

const t = (ar: string, en: string) => (isArabic ? ar : en);

/** First run and "accounts": every connection on one screen, one line each. */
export function NishSetupPage(props: {
  environmentId: EnvironmentId;
  openInstanceId?: ProviderInstanceId | undefined;
  onDone: () => void | Promise<void>;
  /** Only the accounts, for the top of the Providers page. */
  embedded?: boolean;
  /** Where an account is added by hand when the phone cannot do it itself. */
  onAddByHand?: () => void;
}) {
  const { environmentId } = props;
  const navigate = useNavigate();
  const providers = useAtomValue(serverEnvironment.providersValueAtom(environmentId));
  const config = useAtomValue(serverEnvironment.configValueAtom(environmentId));
  const refresh = useAtomCommand(serverEnvironment.refreshProviders, { reportFailure: false });
  const [open, setOpen] = useState<ProviderInstanceId | null>(props.openInstanceId ?? null);
  const [openKind, setOpenKind] = useState<AccountKind | null | undefined>(undefined);
  const [leaving, setLeaving] = useState(false);
  /** The account whose Connect was tapped: its sign-in starts by itself. */
  const [connecting, setConnecting] = useState<ProviderInstanceId | null>(null);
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

  useEffect(() => {
    const back = () => {
      if (document.visibilityState === "visible") void refresh({ environmentId, input: {} });
    };
    document.addEventListener("visibilitychange", back);
    return () => document.removeEventListener("visibilitychange", back);
  }, [environmentId, refresh]);

  const { firstClass, found, readyCount, checking } = groupWelcomeAgents(
    providers,
    config?.settings,
    agentName,
    (provider) => isManagedDriverAllowed(config?.managedPolicy, provider.driver),
  );

  const shown = [...firstClass, ...found];

  /** The entry the engine ships with, as opposed to an account someone added. */
  const isBuiltIn = (provider: ServerProvider, kind: AccountKind) =>
    String(provider.instanceId) === String(FAMILY[kind].driver);
  const addAccount = (kind: AccountKind) => {
    if (addAccountNatively(kind)) return;
    if (props.onAddByHand) props.onAddByHand();
    else void navigate({ to: "/settings/providers" });
  };

  const row = (provider: ServerProvider, kind: AccountKind | null) => {
    const state = welcomeAgentState(provider, config?.settings);
    const name = agentName(provider);
    const family = accountFamily(provider);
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
            driverKind={family ? FAMILY[family].driver : provider.driver}
            displayName={name}
            accentColor={provider.accentColor}
            showBadge={false}
          />
        }
        title={
          kind && (isBuiltIn(provider, kind) || name === FAMILY[kind].name)
            ? t("الحساب الأساسي", "Main account")
            : name
        }
        status={
          (provider.driver === "acpRegistry" && family ? "ACP · " : "") +
          (ready
            ? t("جاهز", "Ready")
            : state === "checking"
              ? t("جارٍ التحقق…", "Checking…")
              : state === "disabled"
                ? t("متوقف", "Off")
                : state === "install"
                  ? t("غير مثبّت", "Not installed")
                  : t("غير مربوط", "Not connected"))
        }
        done={ready}
        open={isOpen}
        onToggle={(next) => setOpen(next ? provider.instanceId : null)}
        action={
          state === "disabled"
            ? t("تشغيل", "Turn on")
            : !ready && state !== "checking" && canSignIn && !isOpen
              ? t("ربط", "Connect")
              : undefined
        }
        onAction={() => {
          setConnecting(provider.instanceId);
          if (state === "disabled") void turnOn(provider);
        }}
      >
        {isOpen ? (
          canSignIn ? (
            <ProviderAuthenticationSection
              environmentId={environmentId}
              environmentLabel={t("هذا الجوال", "this phone")}
              instanceId={provider.instanceId}
              provider={provider}
              readOnly={false}
              autoStart={connecting === provider.instanceId}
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
  };

  // the families with a working account, by name, for the line under the title
  const readyNames = (["claude", "codex", "antigravity"] as const)
    .filter((kind) =>
      shown.some(
        (provider) => accountFamily(provider) === kind && welcomeAgentState(provider, config?.settings) === "ready",
      ),
    )
    .map((kind) => FAMILY[kind].name);

  const finish = () => {
    if (leaving) return;
    setLeaving(true);
    void completeOnboarding()
      .then(() => props.onDone())
      .finally(() => setLeaving(false));
  };

  const agents = (
    <>
      <h2 className="mb-1 text-[13px] font-medium text-muted-foreground">{t("الوكلاء", "Agents")}</h2>
      {(["claude", "codex", "antigravity"] as const).map((kind) => {
        const all = shown.filter((provider) => accountFamily(provider) === kind);
        const stateOf = (provider: ServerProvider) => welcomeAgentState(provider, config?.settings);
        const ready = all.filter((provider) => stateOf(provider) === "ready").length;
        // a switched-off built-in entry is noise once another account of the family works
        const accounts = all.filter(
          (provider) =>
            !(ready > 0 && stateOf(provider) === "disabled" && isBuiltIn(provider, kind)),
        );
        const isOpen =
          openKind === undefined
            ? accounts.some((provider) => provider.instanceId === props.openInstanceId)
            : openKind === kind;
        const first = accounts[0];
        return (
          <NishFold
            key={kind}
            icon={
              <ProviderInstanceIcon
                driverKind={FAMILY[kind].driver}
                displayName={FAMILY[kind].name}
                showBadge={false}
              />
            }
            title={FAMILY[kind].name}
            status={
              ready === 0
                ? t("غير مربوط", "Not connected")
                : ready === 1
                  ? t("حساب واحد جاهز", "1 account ready")
                  : ready === 2
                    ? t("حسابان جاهزان", "2 accounts ready")
                    : t(`${ready} حسابات جاهزة`, `${ready} accounts ready`)
            }
            done={ready > 0}
            open={isOpen}
            onToggle={(next) => setOpenKind(next ? kind : null)}
            action={ready === 0 && !isOpen ? t("ربط", "Connect") : undefined}
            onAction={() => {
              if (!first) {
                addAccount(kind);
                return;
              }
              setOpen(first.instanceId);
              setConnecting(first.instanceId);
              if (stateOf(first) === "disabled") void turnOn(first);
            }}
          >
            <div className="ps-4">
              {accounts.map((provider) => row(provider, kind))}
              <button
                type="button"
                onClick={() => addAccount(kind)}
                className="my-2 flex h-12 w-full items-center justify-center gap-2 rounded-2xl border border-dashed border-[var(--nish-edge)] text-[14px] font-medium outline-none transition-[scale] active:scale-[0.98] active:bg-[var(--nish-surface)] focus-visible:ring-2 focus-visible:ring-foreground/30"
              >
                <NishIcon name="plus" className="size-4" />
                {t("إضافة حساب", "Add account")}
              </button>
            </div>
          </NishFold>
        );
      })}
      {shown.some((provider) => accountFamily(provider) === null) ? (
        <section className="mt-5">
          <h2 className="mb-1 text-[13px] font-medium text-muted-foreground">
            {t("وكلاء آخرون", "Other agents")}
          </h2>
          {shown.filter((provider) => accountFamily(provider) === null).map((provider) => row(provider, null))}
        </section>
      ) : null}
      {/* GitHub is not an agent: what the agents push with, so it sits apart, after them */}
      <h2 className="mt-6 mb-1 text-[13px] font-medium text-muted-foreground">
        {t("لرفع الكود (اختياري)", "To push code (optional)")}
      </h2>
      <NishGitHubRow />
    </>
  );
  if (props.embedded) return <div dir={nishDir}>{agents}</div>;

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
          {readyCount > 0 ? t("ابدأ", "Start") : t("الربط لاحقاً", "Connect later")}
        </button>
      }
    >
      <header className="mb-6 pt-4">
        <h1 className="text-[28px] font-semibold">{t("حساباتك", "Your accounts")}</h1>
        <p role="status" className="mt-1 text-[15px] text-muted-foreground">
          {checking
            ? t("جارٍ التحقق من الوكلاء…", "Checking agents…")
            : readyNames.length > 0
              ? t(`\u200f${readyNames.join(" و")} ${readyNames.length > 1 ? "جاهزة" : "جاهز"}. أضف غيره متى شئت.`, `${readyNames.join(" and ")} ready. Add more any time.`)
              : t("اربط وكيلًا واحدًا لتبدأ.", "Connect one agent to start.")}
        </p>
      </header>
      {agents}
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
