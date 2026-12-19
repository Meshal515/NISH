/* oxlint-disable t3code/no-untranslated-copy */
import { useAtomValue } from "@effect/atom-react";
import type { EnvironmentId, McpGatewayServer, McpServerConfig } from "@t3tools/contracts";
import type * as Cause from "effect/Cause";
import { useMessages } from "gt-react";
import { ChevronDownIcon, SlidersHorizontalIcon } from "lucide-react";
import { useCallback, useEffect, useState } from "react";

import { formatEnvironmentQueryError, useEnvironmentQuery } from "../../state/query";
import { serverEnvironment } from "../../state/server";
import { useAtomCommand } from "../../state/use-atom-command";
import { useMcpSignInDialog } from "../chat/McpSignInDialog";
import { configOf } from "../settings/toolsSettings.logic";
import { Spinner } from "../ui/spinner";
import { toastManager } from "../ui/toast";
import { CONNECTORS } from "./connectorCatalog";
import { ServiceLogo } from "./ServiceLogo";
import { isArabic } from "./text";

const L = isArabic
  ? {
      empty: "لم تربط أي خدمة بعد.",
      explore: "استكشف الخدمات",
      gatewayOff: "الموصلات متوقفة، فلا يصل إليها الوكلاء.",
      turnOn: "شغّلها",
      checking: "أتحقق من خدماتك…",
      failed: "تعذّر التحقق من خدماتك.",
      retry: "أعد المحاولة",
      state: {
        signedIn: "تم تسجيل الدخول، الأدوات غير متحققة",
        configured: "مُعدّة، ما تأكدنا من أدواتها",
        signIn: "الإضافة تحتاج تسجيل الدخول",
        unreachable: "تعذّر الوصول إلى الإضافة",
        off: "متوقف",
        local: "يعمل على هذا الجهاز",
        insecure: "عنوان غير آمن",
      },
      signIn: "سجّل الدخول",
      signOut: "سجّل الخروج",
      recheck: "أعد الفحص",
      checkingAgain: "جارٍ الفحص…",
      stop: "أوقفه",
      start: "شغّله",
      remove: "أزِله",
      removeAsk: "أتزيله؟",
      yes: "نعم، أزِله",
      cancel: "إلغاء",
      removed: (name: string) => `أُزيل ${name}`,
      advanced: "إعدادات متقدمة",
    }
  : {
      empty: "Nothing connected yet.",
      explore: "Explore services",
      gatewayOff: "Connectors are off, so agents can't reach them.",
      turnOn: "Turn on",
      checking: "Checking your services…",
      failed: "Couldn't check your services.",
      retry: "Try again",
      state: {
        signedIn: "Signed in, tools not verified",
        configured: "Configured, tools not verified",
        signIn: "Connector needs sign-in",
        unreachable: "Could not reach the connector",
        off: "Off",
        local: "Runs on this device",
        insecure: "Insecure address",
      },
      signIn: "Sign in",
      signOut: "Sign out",
      recheck: "Check again",
      checkingAgain: "Checking…",
      stop: "Turn off",
      start: "Turn on",
      remove: "Remove",
      removeAsk: "Remove it?",
      yes: "Yes, remove",
      cancel: "Cancel",
      removed: (name: string) => `Removed ${name}`,
      advanced: "Advanced settings",
    };

type State = keyof typeof L.state;

/** One word for where a service stands; the gateway being off is said once, above the list. */
function stateOf(server: McpGatewayServer): State {
  if (server.unavailable === "turned-off") return "off";
  if (server.unavailable === "runs-locally") return "local";
  if (server.unavailable === "insecure-address") return "insecure";
  if (server.unavailable === "labs-off") return "configured";
  // This status reports sign-in, not a verified tool invocation.
  if (server.signIn === "signed-out") return "signIn";
  if (server.signIn === "signed-in") return "signedIn";
  if (server.signIn === "unreachable") return "unreachable";
  return "configured";
}

const TONE: Record<State, string> = {
  signedIn: "bg-muted-foreground/50",
  configured: "bg-muted-foreground/50",
  local: "bg-muted-foreground/50",
  signIn: "bg-[#D9A45B]",
  insecure: "bg-[#D9A45B]",
  unreachable: "bg-[#D97757]",
  off: "bg-muted-foreground/50",
};

/** The catalog entry a configured server came from, by its name or its address. */
function serviceOf(server: McpGatewayServer, config: McpServerConfig | undefined) {
  const url = config?.transport.type === "http" ? config.transport.url : server.summary;
  return CONNECTORS.find((service) => service.id === server.name || service.url === url);
}

/**
 * What is connected, as a person reads it: each service's mark, its name, one word for its state
 * and the one action it needs. T3's own sign-in, sign-out and settings do the work; its full panel
 * stays one tap away under Advanced settings.
 */
export function NishConnectedServices(props: {
  readonly environmentId: EnvironmentId;
  readonly signInFirst: string | null;
  /** GitHub takes no client it does not know, so its sign-in is the app's own, not MCP's. */
  readonly onGitHub: () => void;
  readonly onSignInFirstHandled: () => void;
  readonly onExplore: () => void;
  readonly onAdvanced: () => void;
}) {
  const m = useMessages();
  const settings = useAtomValue(serverEnvironment.settingsValueAtom(props.environmentId));
  const canManage = useAtomValue(
    serverEnvironment.mcpGatewaySignInStart.permissionAtom(props.environmentId),
  );
  const save = useAtomCommand(serverEnvironment.updateSettings, { reportFailure: false });
  const query = useEnvironmentQuery(
    serverEnvironment.mcpGatewayServers({ environmentId: props.environmentId, input: {} }),
    m,
  );
  const [turningOn, setTurningOn] = useState(false);
  const [retryingServer, setRetryingServer] = useState<string | null>(null);
  const configs = settings?.mcpServers ?? {};

  const advanced = (
    <button
      type="button"
      onClick={props.onAdvanced}
      className="mx-auto mt-6 flex h-10 items-center gap-2 rounded-full px-4 text-[13px] text-muted-foreground outline-none active:bg-[var(--nish-raised)] focus-visible:ring-2 focus-visible:ring-foreground/30"
    >
      <SlidersHorizontalIcon aria-hidden className="size-4" />
      {L.advanced}
    </button>
  );

  if (query.data === null) {
    return (
      <div className="flex flex-col items-center gap-3 px-6 py-16 text-center text-sm text-muted-foreground">
        {query.error === null ? (
          <p role="status" className="flex items-center gap-2">
            <Spinner className="size-4" />
            {L.checking}
          </p>
        ) : (
          <>
            <p role="alert">{L.failed}</p>
            <button
              type="button"
              onClick={() => query.refresh()}
              className="h-9 rounded-full bg-[var(--nish-raised)] px-4 text-[13px] font-medium text-foreground"
            >
              {L.retry}
            </button>
          </>
        )}
        {advanced}
      </div>
    );
  }

  const servers = query.data.servers;
  if (servers.length === 0) {
    return (
      <div className="flex flex-col items-center gap-4 px-6 py-16 text-center">
        <p className="text-[15px] text-muted-foreground">{L.empty}</p>
        <button
          type="button"
          onClick={props.onExplore}
          className="nish-store-connect h-11 rounded-full px-5 text-[14px] font-medium outline-none transition-[scale] duration-150 active:scale-95"
        >
          {L.explore}
        </button>
        {advanced}
      </div>
    );
  }

  const turnOnGateway = async () => {
    setTurningOn(true);
    const result = await save({
      environmentId: props.environmentId,
      input: { patch: { mcpGatewayEnabled: true } },
    });
    setTurningOn(false);
    if (result._tag === "Failure") {
      toastManager.add({
        type: "error",
        title: L.gatewayOff,
        description: formatEnvironmentQueryError(result.cause, m),
      });
    } else query.refresh();
  };

  const order: Record<State, number> = {
    signIn: 0,
    unreachable: 1,
    insecure: 2,
    signedIn: 3,
    configured: 3,
    local: 3,
    off: 4,
  };
  const sorted = [...servers].sort((a, b) => order[stateOf(a)] - order[stateOf(b)]);

  return (
    <div className="flex flex-col pt-1">
      {query.data.enabled ? null : (
        <div className="mx-4 mb-2 flex items-center gap-3 rounded-[18px] bg-[var(--nish-surface)] p-3">
          <p className="min-w-0 flex-1 text-[13px] leading-5 text-muted-foreground">
            {L.gatewayOff}
          </p>
          <button
            type="button"
            disabled={!canManage || turningOn}
            onClick={() => void turnOnGateway()}
            className="nish-store-connect grid h-9 shrink-0 place-items-center rounded-full px-4 text-[13px] font-medium disabled:opacity-50"
          >
            {turningOn ? <Spinner className="size-4" /> : L.turnOn}
          </button>
        </div>
      )}
      <ul className="flex flex-col">
        {sorted.map((server) => (
          <ServiceRow
            key={server.name}
            environmentId={props.environmentId}
            server={server}
            config={configOf(configs, server.name)}
            canManage={canManage}
            gatewayOn={query.data?.enabled ?? false}
            signInNow={props.signInFirst === server.name}
            onGitHub={props.onGitHub}
            onSignInHandled={props.onSignInFirstHandled}
            onRecheck={() => {
              setRetryingServer(server.name);
              query.refresh();
            }}
            refreshPending={query.isPending}
            refreshing={query.isPending && retryingServer === server.name}
          />
        ))}
      </ul>
      {advanced}
    </div>
  );
}

function ServiceRow(props: {
  readonly environmentId: EnvironmentId;
  readonly server: McpGatewayServer;
  readonly config: McpServerConfig | undefined;
  readonly canManage: boolean;
  readonly gatewayOn: boolean;
  readonly signInNow: boolean;
  readonly onGitHub: () => void;
  readonly onSignInHandled: () => void;
  readonly onRecheck: () => void;
  readonly refreshPending: boolean;
  readonly refreshing: boolean;
}) {
  const m = useMessages();
  const { server, config, environmentId } = props;
  const start = useAtomCommand(serverEnvironment.mcpGatewaySignInStart, { reportFailure: false });
  const complete = useAtomCommand(serverEnvironment.mcpGatewaySignInComplete, {
    reportFailure: false,
  });
  const signOut = useAtomCommand(serverEnvironment.mcpGatewaySignOut, { reportFailure: false });
  const save = useAtomCommand(serverEnvironment.updateSettings, { reportFailure: false });
  const [open, setOpen] = useState(false);
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const input = { server: server.name };
  const { begin: beginMcp, dialog } = useMcpSignInDialog({
    server: server.name,
    start: async () => {
      const result = await start({ environmentId, input });
      return result._tag === "Failure"
        ? { ok: false, message: formatEnvironmentQueryError(result.cause, m) }
        : { ok: true, value: result.value.authorizationUrl };
    },
    complete: async (callbackUrl) => {
      const result = await complete({ environmentId, input: { ...input, callbackUrl } });
      return result._tag === "Failure"
        ? { ok: false, message: formatEnvironmentQueryError(result.cause, m) }
        : { ok: true, value: result.value };
    },
  });
  const state = stateOf(server);
  const isGitHub =
    config?.transport.type === "http" &&
    /^https:\/\/api\.githubcopilot\.com\//.test(config.transport.url);
  const onGitHub = props.onGitHub;
  const begin = useCallback(
    () => (isGitHub ? onGitHub() : void beginMcp()),
    [beginMcp, isGitHub, onGitHub],
  );
  const canSignIn = state === "signIn" && props.gatewayOn && props.canManage;

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- a service just added from the store starts its sign-in once the environment reports it
  useEffect(() => {
    if (!props.signInNow) return;
    props.onSignInHandled();
    if (canSignIn) begin();
  }, [props.signInNow, canSignIn, begin, props]);

  const service = serviceOf(server, config);
  const name = service?.label ?? server.name;

  type Outcome =
    | { readonly _tag: "Success" }
    | { readonly _tag: "Failure"; readonly cause: Cause.Cause<unknown> };
  const run = async (work: () => Promise<Outcome>, done?: string) => {
    setBusy(true);
    const result = await work();
    setBusy(false);
    if (result._tag === "Failure") {
      toastManager.add({
        type: "error",
        title: name,
        description: formatEnvironmentQueryError(result.cause, m),
      });
      return;
    }
    if (done) toastManager.add({ type: "success", title: done });
    setAsking(false);
    setOpen(false);
  };
  const leave = () => run(() => signOut({ environmentId, input }));
  const toggle = () =>
    config
      ? run(() =>
          save({
            environmentId,
            input: {
              patch: { mcpServers: { [server.name]: { ...config, enabled: !config.enabled } } },
            },
          }),
        )
      : Promise.resolve();
  const remove = () =>
    run(async () => {
      if (config?.transport.type === "http") {
        const out = await signOut({
          environmentId,
          input: { server: server.name, removingFrom: null },
        });
        if (out._tag === "Failure") return out;
      }
      return save({ environmentId, input: { patch: { mcpServers: { [server.name]: null } } } });
    }, L.removed(name));

  const primary = canSignIn ? (
    <button
      type="button"
      onClick={() => begin()}
      className="nish-store-connect grid h-9 shrink-0 place-items-center rounded-full px-4 text-[13px] font-medium outline-none transition-[scale] duration-150 active:scale-95 focus-visible:ring-2 focus-visible:ring-foreground/30"
    >
      {L.signIn}
    </button>
  ) : state === "unreachable" ? (
    <button
      type="button"
      disabled={props.refreshPending}
      aria-busy={props.refreshing}
      onClick={props.onRecheck}
      className="grid h-9 shrink-0 place-items-center rounded-full bg-[var(--nish-raised)] px-4 text-[13px] font-medium outline-none disabled:opacity-50"
    >
      {props.refreshing ? L.checkingAgain : L.recheck}
    </button>
  ) : null;

  const quiet =
    "h-9 rounded-full bg-[var(--nish-raised)] px-4 text-[13px] font-medium outline-none transition-[scale,opacity] duration-150 active:scale-95 disabled:opacity-50 focus-visible:ring-2 focus-visible:ring-foreground/30";

  return (
    <li className={`px-4 ${state === "off" ? "opacity-60" : ""}`}>
      <div className="flex min-h-16 items-center gap-3 py-2">
        <button
          type="button"
          aria-expanded={open}
          onClick={() => setOpen((value) => !value)}
          className="flex min-w-0 flex-1 items-center gap-3 text-start outline-none"
        >
          {server.icon && !service ? (
            <span
              aria-hidden
              className="grid size-10 shrink-0 place-items-center rounded-xl bg-[var(--nish-raised)]"
            >
              <img src={server.icon} alt="" className="size-6 rounded-md" />
            </span>
          ) : (
            <ServiceLogo name={name} {...(service ? { id: service.id, site: service.site } : {})} />
          )}
          <span className="min-w-0 flex-1">
            <span className="block truncate text-start text-[15px] font-medium text-foreground">
              <bdi>{name}</bdi>
            </span>
            <span className="flex items-center gap-1.5 text-[13px] text-muted-foreground">
              <span aria-hidden className={`size-1.5 shrink-0 rounded-full ${TONE[state]}`} />
              {L.state[state]}
            </span>
          </span>
          <ChevronDownIcon
            aria-hidden
            className={`size-4 shrink-0 text-muted-foreground transition-transform duration-200 ${open ? "rotate-180" : ""}`}
          />
        </button>
        {primary}
      </div>
      {open && props.canManage ? (
        <div data-nish-enter className="flex flex-wrap gap-2 pb-3 ps-[3.25rem]">
          {asking ? (
            <>
              <span className="flex h-9 items-center text-[13px] text-muted-foreground">
                {L.removeAsk}
              </span>
              <button
                type="button"
                disabled={busy}
                onClick={() => void remove()}
                className={`${quiet} text-destructive`}
              >
                {busy ? <Spinner className="size-4" /> : L.yes}
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => setAsking(false)}
                className={quiet}
              >
                {L.cancel}
              </button>
            </>
          ) : (
            <>
              {server.signIn === "signed-in" ? (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void leave()}
                  className={quiet}
                >
                  {L.signOut}
                </button>
              ) : null}
              {config ? (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void toggle()}
                  className={quiet}
                >
                  {config.enabled ? L.stop : L.start}
                </button>
              ) : null}
              {config ? (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setAsking(true)}
                  className={`${quiet} text-destructive`}
                >
                  {L.remove}
                </button>
              ) : null}
            </>
          )}
        </div>
      ) : null}
      {dialog}
    </li>
  );
}
