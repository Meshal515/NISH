/* oxlint-disable t3code/no-untranslated-copy */
import { errorDisplayMessage, thrownErrorMessage } from "@t3tools/client-runtime/errors";
import {
  isAtomCommandInterrupted,
  squashAtomCommandFailure,
} from "@t3tools/client-runtime/state/runtime";
import { AuthStandardClientScopes, type AuthPairingCredentialResult } from "@t3tools/contracts";
import { useNavigate } from "@tanstack/react-router";
import * as DateTime from "effect/DateTime";
import { useMessages } from "gt-react";
import { useEffect, useId, useState, type ReactNode } from "react";

import { environmentCatalog } from "../../connection/catalog";
import { connectPairing } from "../../connection/onboarding";
import { useCopyToClipboard } from "../../hooks/useCopyToClipboard";
import { m } from "../../i18n/messages";
import { authEnvironment } from "../../state/auth";
import { readEnvironmentScope } from "../../state/session";
import {
  desktopNetworkAccessStateAtom,
  refreshDesktopNetworkAccessState,
} from "../../state/desktopNetworkAccess";
import {
  useEnvironments,
  usePrimaryEnvironment,
  type EnvironmentPresentation,
} from "../../state/environments";
import { useEnvironmentQuery } from "../../state/query";
import { useAtomCommand } from "../../state/use-atom-command";
import { Spinner } from "../ui/spinner";
import { Switch } from "../ui/switch";
import { NishIcon } from "./icons";
import {
  desktopAddresses,
  isWholeLink,
  linkFailure,
  pairingLink,
  parsePhoneShare,
  readPairing,
  timeLeft,
  type ReachableAddress,
} from "./linkDevices.logic";
import { NishHead, NishPage, NishRow, NishTitle, press } from "./Page";
import { isArabic } from "./text";
import { NishUnfold } from "./Unfold";

const t = (ar: string, en: string) => (isArabic ? ar : en);

interface ShareBridge {
  shareState(): string;
  shareSet(on: boolean): void;
}

const phone = (): ShareBridge | null => {
  if (typeof window === "undefined") return null;
  const native = (window as unknown as { NishNative?: Partial<ShareBridge> }).NishNative;
  return native?.shareState ? (native as ShareBridge) : null;
};

const filled =
  "inline-flex h-11 items-center justify-center gap-2 rounded-full bg-foreground px-6 text-sm font-medium text-background outline-none transition-[scale,opacity] active:scale-[0.98] disabled:opacity-40 focus-visible:ring-2 focus-visible:ring-foreground/40 motion-reduce:transition-none";
const quiet = `inline-flex h-11 items-center justify-center gap-2 rounded-full bg-[var(--nish-raised)] px-5 text-sm ${press}`;
const field =
  "h-12 w-full rounded-2xl bg-[var(--nish-raised)] px-4 text-start text-[15px] outline-none placeholder:text-muted-foreground/60 focus-visible:ring-2 focus-visible:ring-foreground/30";

const failure = (error: unknown) =>
  error instanceof Error
    ? (thrownErrorMessage(error, m) ?? errorDisplayMessage(error, m) ?? error.message)
    : t("تعذّر الاتصال. حاول مرة أخرى.", "Could not connect. Try again.");

const STATE: Record<
  EnvironmentPresentation["connection"]["phase"],
  readonly [string, string, string]
> = {
  connected: ["متصل الآن", "Connected", "bg-success"],
  connecting: ["جارٍ الاتصال", "Connecting", "bg-warning"],
  reconnecting: ["يعيد الاتصال", "Reconnecting", "bg-warning"],
  available: ["غير متصل", "Not connected", "bg-muted-foreground/50"],
  offline: ["لا توجد شبكة", "No network", "bg-muted-foreground/50"],
  error: ["تعذّر الوصول إليه", "Can't be reached", "bg-destructive"],
  unsupported: ["يحتاج إلى تحديث", "Needs an update", "bg-destructive"],
};

/** A linked device: its state on one line, and unlinking under it. */
function LinkedDevice({ device }: { readonly device: EnvironmentPresentation }) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [asking, setAsking] = useState(false);
  const remove = useAtomCommand(environmentCatalog.remove);
  const retry = useAtomCommand(environmentCatalog.retryNow);
  const [ar, en, dot] = STATE[device.connection.phase];
  return (
    <section className="border-b border-border/60 last:border-b-0">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen(!open)}
        className={`flex min-h-16 w-full items-center gap-3.5 text-start ${press}`}
      >
        <NishIcon name="link" className="size-5 shrink-0" />
        <span className="min-w-0 flex-1">
          <bdi className="block truncate text-[15px]">{device.label}</bdi>
          <span className="flex items-center gap-1.5 text-[13px] text-muted-foreground">
            <span aria-hidden className={`size-1.5 shrink-0 rounded-full ${dot}`} />
            {t(ar, en)}
          </span>
        </span>
        <NishIcon
          name="chev"
          className={`size-4 shrink-0 text-muted-foreground transition-transform duration-200 motion-reduce:transition-none ${open ? "rotate-180" : ""}`}
        />
      </button>
      <NishUnfold id={id} open={open}>
        <div className="space-y-3 pb-4 ps-[34px]">
          {device.displayUrl ? (
            <p
              dir="ltr"
              className="truncate text-start font-mono text-xs text-muted-foreground rtl:text-end"
            >
              {device.displayUrl}
            </p>
          ) : null}
          {asking ? (
            <div className="space-y-3">
              <p className="text-[13px] leading-5 text-muted-foreground">
                {t(
                  "تختفي محادثاته وملفاته من هذا الجهاز، وتبقى كما هي على جهازها.",
                  "Its chats and files leave this device and stay as they are on their own.",
                )}
              </p>
              <div className="flex gap-2">
                <button
                  type="button"
                  className={filled}
                  onClick={() => void remove(device.environmentId)}
                >
                  {t("إلغاء الربط", "Unlink")}
                </button>
                <button type="button" className={quiet} onClick={() => setAsking(false)}>
                  {t("رجوع", "Back")}
                </button>
              </div>
            </div>
          ) : (
            <div className="flex gap-2">
              {device.connection.phase === "connected" ? null : (
                <button
                  type="button"
                  className={quiet}
                  onClick={() => void retry(device.environmentId)}
                >
                  {t("إعادة الاتصال", "Reconnect")}
                </button>
              )}
              <button type="button" className={quiet} onClick={() => setAsking(true)}>
                {t("إلغاء الربط", "Unlink")}
              </button>
            </div>
          )}
        </div>
      </NishUnfold>
    </section>
  );
}

/** Address and code as the other device shows them, or its whole link pasted into the first field. */
function LinkForm(props: {
  readonly onDone: () => void;
  readonly cancel?: (() => void) | undefined;
}) {
  const connect = useAtomCommand(connectPairing, { reportFailure: false });
  const [where, setWhere] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const whole = isWholeLink(where);
  const ready = readPairing(where, code);

  const link = async () => {
    if (!ready || busy) return;
    setBusy(true);
    setError(null);
    const result = await connect(ready);
    setBusy(false);
    if (result._tag === "Success") props.onDone();
    else if (!isAtomCommandInterrupted(result)) {
      const error = squashAtomCommandFailure(result);
      const why = linkFailure(String(error instanceof Error ? error.message : error));
      setError(
        why === "unreachable"
          ? t(
              "لم يُعثر على الجهاز. تأكد أن NISH مفتوح عليه، وأن الجهازين على الشبكة نفسها أو على Tailscale.",
              "The device did not answer. Check that NISH is open on it and that both are on the same network or on Tailscale.",
            )
          : why === "code"
            ? t(
                "الرمز غير صحيح أو انتهى. أنشئ رمزًا جديدًا.",
                "The code is wrong or has ended. Make a new one.",
              )
            : failure(error),
      );
    }
  };

  return (
    <form
      className="space-y-3 rounded-3xl bg-[var(--nish-surface)] p-4"
      onSubmit={(event) => {
        event.preventDefault();
        void link();
      }}
    >
      <p className="text-[13px] leading-5 text-muted-foreground">
        {t(
          "على الجهاز الآخر: افتح «أجهزتي»، واسمح بالاتصال، ثم أنشئ رمزًا. اكتب ما يظهر هناك هنا.",
          "On the other device: open “My devices”, allow connections, then make a code. Enter what it shows here.",
        )}
      </p>
      <label className="block space-y-1.5">
        <span className="text-[13px] text-muted-foreground">
          {t("العنوان أو الرابط", "Address or link")}
        </span>
        <input
          dir="ltr"
          value={where}
          onChange={(event) => setWhere(event.target.value)}
          placeholder="192.168.1.20:3773"
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          inputMode="url"
          className={`${field} text-left font-mono`}
        />
      </label>
      {whole ? null : (
        <label className="block space-y-1.5">
          <span className="text-[13px] text-muted-foreground">{t("الرمز", "Code")}</span>
          <input
            dir="ltr"
            value={code}
            onChange={(event) => setCode(event.target.value)}
            placeholder="XXXX XXXX XXXX"
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            className={`${field} text-left font-mono uppercase tracking-[0.12em]`}
          />
        </label>
      )}
      {error ? (
        <p role="alert" dir="auto" className="text-[13px] leading-5 text-destructive">
          {error}
        </p>
      ) : null}
      <div className="flex gap-2 pt-1">
        <button type="submit" disabled={!ready || busy} className={`${filled} flex-1 sm:flex-none`}>
          {busy ? <Spinner className="size-4" /> : null}
          {busy ? t("جارٍ الربط", "Linking") : t("ربط", "Link")}
        </button>
        {props.cancel ? (
          <button type="button" className={quiet} onClick={props.cancel}>
            {t("إلغاء", "Cancel")}
          </button>
        ) : null}
      </div>
    </form>
  );
}

function CopyLine(props: {
  readonly label: string;
  readonly value: string;
  readonly children: ReactNode;
}) {
  const { copyToClipboard, isCopied } = useCopyToClipboard({ timeout: 1400 });
  return (
    <button
      type="button"
      onClick={() => copyToClipboard(props.value)}
      aria-label={`${t("نسخ", "Copy")} ${props.label}`}
      className={`flex min-h-14 w-full items-center gap-3 rounded-2xl px-1 text-start ${press}`}
    >
      <span className="min-w-0 flex-1">
        <span className="block text-[13px] text-muted-foreground">{props.label}</span>
        <span dir="ltr" className="block truncate font-mono text-[17px] rtl:text-right">
          {props.children}
        </span>
      </span>
      <NishIcon
        name={isCopied ? "check" : "copy"}
        className="size-5 shrink-0 text-muted-foreground"
      />
    </button>
  );
}

const KIND: Record<ReachableAddress["kind"], readonly [string, string]> = {
  lan: ["العنوان على شبكتك", "Address on your network"],
  tailnet: ["العنوان على Tailscale", "Address on Tailscale"],
  vpn: ["العنوان على الشبكة الخاصة", "Address on your VPN"],
};

/** A one-time code for one device, with the address it goes with. */
function PairingCode({ addresses }: { readonly addresses: ReadonlyArray<ReachableAddress> }) {
  const primary = usePrimaryEnvironment();
  const create = useAtomCommand(authEnvironment.createPairingCredential, { reportFailure: false });
  const [made, setMade] = useState<AuthPairingCredentialResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const { copyToClipboard, isCopied } = useCopyToClipboard({ timeout: 1400 });

  useEffect(() => {
    if (!made) return;
    const tick = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(tick);
  }, [made]);

  const first = addresses[0];
  if (!primary || !first) {
    return (
      <p className="text-[13px] leading-5 text-muted-foreground">
        {t(
          "صِل هذا الجهاز بشبكة Wi-Fi أو بـ Tailscale ليظهر عنوانه هنا.",
          "Connect this device to Wi-Fi or Tailscale and its address appears here.",
        )}
      </p>
    );
  }

  const make = async () => {
    setBusy(true);
    setError(null);
    const result = await create({
      environmentId: primary.environmentId,
      input: {
        label: t("جهاز مرتبط", "Linked device"),
        scopes: AuthStandardClientScopes.filter((scope) =>
          readEnvironmentScope(primary.environmentId, scope),
        ),
      },
    });
    setBusy(false);
    setNow(Date.now());
    if (result._tag === "Success") setMade(result.value);
    else if (!isAtomCommandInterrupted(result)) setError(failure(squashAtomCommandFailure(result)));
  };

  const left = made ? timeLeft(DateTime.toEpochMillis(made.expiresAt), now) : null;
  return (
    <div className="space-y-2">
      {made && left ? (
        <>
          {addresses.map((entry) => (
            <CopyLine key={entry.address} label={t(...KIND[entry.kind])} value={entry.address}>
              {entry.address}
            </CopyLine>
          ))}
          <CopyLine label={t("الرمز", "Code")} value={made.credential}>
            <span className="tracking-[0.06em]">{made.credential.match(/.{1,4}/g)?.join(" ")}</span>
          </CopyLine>
          <p className="px-1 text-[13px] text-muted-foreground">
            {t("يصلح لجهاز واحد، وينتهي بعد", "Works for one device, ends in")}{" "}
            <bdi className="tabular-nums">{left}</bdi>
          </p>
          <div className="flex gap-2 pt-1">
            <button
              type="button"
              className={`${filled} flex-1 sm:flex-none`}
              onClick={() => copyToClipboard(pairingLink(first.address, made.credential))}
            >
              {isCopied ? t("نُسخ", "Copied") : t("نسخ الرابط كاملًا", "Copy whole link")}
            </button>
            <button type="button" className={quiet} disabled={busy} onClick={() => void make()}>
              {t("رمز جديد", "New code")}
            </button>
          </div>
        </>
      ) : (
        <>
          <p className="text-[13px] leading-5 text-muted-foreground">
            {made
              ? t("انتهى الرمز السابق.", "The last code has ended.")
              : t(
                  "أنشئ رمزًا، ثم اكتبه في «أجهزتي» على الجهاز الآخر.",
                  "Make a code, then enter it in “My devices” on the other device.",
                )}
          </p>
          <button type="button" className={filled} disabled={busy} onClick={() => void make()}>
            {busy ? <Spinner className="size-4" /> : null}
            {t("إنشاء رمز", "Make a code")}
          </button>
        </>
      )}
      {error ? (
        <p role="alert" dir="auto" className="text-[13px] leading-5 text-destructive">
          {error}
        </p>
      ) : null}
    </div>
  );
}

/** Whether the user's other devices may open this one. Changing it starts the engine again, so it asks first. */
function ThisDevice(props: {
  readonly on: boolean;
  readonly busy?: boolean;
  readonly addresses: ReadonlyArray<ReachableAddress>;
  readonly change: (on: boolean) => void;
  readonly note: string;
}) {
  const [asking, setAsking] = useState(false);
  return (
    <div className="space-y-4 rounded-3xl bg-[var(--nish-surface)] p-4">
      <label className="flex cursor-pointer items-center gap-3.5">
        <span className="min-w-0 flex-1">
          <span className="block text-[15px]">
            {t("السماح لأجهزتي بالاتصال", "Let my devices connect")}
          </span>
          <span className="block text-[13px] leading-5 text-muted-foreground">{props.note}</span>
        </span>
        <Switch
          checked={props.on}
          disabled={props.busy === true || asking}
          onCheckedChange={() => setAsking(true)}
          aria-label={t("السماح لأجهزتي بالاتصال", "Let my devices connect")}
        />
      </label>
      {asking ? (
        <div className="space-y-3">
          <p className="text-[13px] leading-5 text-muted-foreground">
            {t(
              "يُعاد تشغيل NISH الآن، فيتوقف أي عمل جارٍ على هذا الجهاز.",
              "NISH restarts now, which stops any work running on this device.",
            )}
          </p>
          <div className="flex gap-2">
            <button
              type="button"
              className={filled}
              onClick={() => {
                setAsking(false);
                props.change(!props.on);
              }}
            >
              {props.on ? t("إيقاف", "Turn off") : t("تشغيل", "Turn on")}
            </button>
            <button type="button" className={quiet} onClick={() => setAsking(false)}>
              {t("إلغاء", "Cancel")}
            </button>
          </div>
        </div>
      ) : props.busy ? (
        <p className="flex items-center gap-2 text-[13px] text-muted-foreground">
          <Spinner className="size-4" /> {t("يُعاد التشغيل", "Restarting")}
        </p>
      ) : props.on ? (
        <PairingCode addresses={props.addresses} />
      ) : null}
    </div>
  );
}

function ThisPhone({ native }: { readonly native: ShareBridge }) {
  const [state, setState] = useState(() => parsePhoneShare(native.shareState()));
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const poll = window.setInterval(() => setState(parsePhoneShare(native.shareState())), 3000);
    return () => window.clearInterval(poll);
  }, [native]);
  if (!state) return null;
  return (
    <ThisDevice
      on={state.on}
      busy={busy}
      addresses={state.addresses}
      change={(on) => {
        setBusy(true);
        native.shareSet(on);
      }}
      note={t(
        "على شبكتك أو Tailscale فقط، وبرمز منك. لا يُفتح على بيانات الجوال.",
        "Only on your own network or Tailscale, with a code from you. Never over mobile data.",
      )}
    />
  );
}

function ThisComputer({ desktop }: { readonly desktop: NonNullable<typeof window.desktopBridge> }) {
  const access = useEnvironmentQuery(desktopNetworkAccessStateAtom, useMessages());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!access.data) return null;
  return (
    <>
      <ThisDevice
        on={access.data.serverExposureState.mode === "network-accessible"}
        busy={busy}
        addresses={desktopAddresses(access.data.advertisedEndpoints)}
        change={(on) => {
          setBusy(true);
          setError(null);
          desktop
            .setServerExposureMode(on ? "network-accessible" : "local-only")
            .then(refreshDesktopNetworkAccessState)
            .catch((cause: unknown) => setError(failure(cause)))
            .finally(() => setBusy(false));
        }}
        note={t(
          "ليظهر عمل هذا الكمبيوتر على هاتفك. على شبكتك أو Tailscale، وبرمز منك.",
          "Shows this computer's work on your phone. On your network or Tailscale, with a code from you.",
        )}
      />
      {error ? (
        <p role="alert" dir="auto" className="px-1 pt-2 text-[13px] text-destructive">
          {error}
        </p>
      ) : null}
    </>
  );
}

/** The user's phone and computers on each other's screens: the same chats, files and usage, live. */
export function LinkDevices() {
  const navigate = useNavigate();
  const { environments, isReady } = useEnvironments();
  const primary = usePrimaryEnvironment();
  const [adding, setAdding] = useState(false);
  const linked = environments.filter(
    (environment) => environment.environmentId !== primary?.environmentId,
  );
  const native = phone();
  const desktop = typeof window === "undefined" ? undefined : window.desktopBridge;
  const linkedDevices = (
    <>
      {linked.map((device) => (
        <LinkedDevice key={device.environmentId} device={device} />
      ))}
      {isReady && linked.length === 0 && !adding ? (
        <p className="pb-4 text-[15px] leading-7 text-muted-foreground">
          {native
            ? t(
                "محادثات الكمبيوتر وملفاته ووكلاؤه، كما تحدث.",
                "Its chats, files and agents, as they happen.",
              )
            : t(
                "اربط هاتفك لترى محادثاته وملفاته وحساباته هنا مباشرة.",
                "Link your phone to see its chats, files and accounts here as they happen.",
              )}
        </p>
      ) : null}
      <div className={linked.length > 0 ? "pt-4" : ""}>
        {adding ? (
          <LinkForm onDone={() => setAdding(false)} cancel={() => setAdding(false)} />
        ) : (
          <button
            type="button"
            className={linked.length > 0 || native ? quiet : filled}
            onClick={() => setAdding(true)}
          >
            <NishIcon name="plus" className="size-4" />
            {native ? t("ربط كمبيوتر", "Link a computer") : t("ربط جهاز", "Link a device")}
          </button>
        )}
      </div>
    </>
  );
  const more = (
    <div className="pt-3">
      <NishRow
        icon="shield"
        label={t("الأجهزة المسموح لها", "Devices allowed here")}
        onClick={() => void navigate({ to: "/settings/access" })}
      />
      <NishRow
        icon="gear"
        label={t("إعدادات الاتصال المتقدمة", "Advanced connection settings")}
        onClick={() => void navigate({ to: "/settings/connections" })}
      />
    </div>
  );
  return (
    <NishPage>
      <NishTitle back title={t("أجهزتي", "My devices")} />
      <div className="space-y-2 md:grid md:grid-cols-2 md:items-start md:gap-8 md:space-y-0">
        {native ? (
          <>
            <div>
              <NishHead>{t("افتح NISH على الكمبيوتر", "Open NISH on your computer")}</NishHead>
              <ThisPhone native={native} />
            </div>
            <div>
              <NishHead>{t("شاهد عمل الكمبيوتر هنا", "See your computer's work here")}</NishHead>
              {linkedDevices}
              {more}
            </div>
          </>
        ) : (
          <>
            <div>{linkedDevices}</div>
            <div>
              {desktop ? <ThisComputer desktop={desktop} /> : null}
              {more}
            </div>
          </>
        )}
      </div>
    </NishPage>
  );
}
