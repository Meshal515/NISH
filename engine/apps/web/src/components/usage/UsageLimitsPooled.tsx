import { useLocalStorage } from "../../hooks/useLocalStorage";
import { AccountView, grouped, toggleProvider } from "./accountView";
import { usageText } from "./usageText";
import { AccountQuota } from "./AccountQuota";
import { FullUsage, quotaDuration, quotaTitle } from "./FullUsage";
import { nishDir, isArabic } from "../nish/text";
import { NishIcon } from "../nish/icons";
import {
  CHATGPT_USAGE_URL,
  collectHttpQuotaSources,
  collectLimitAccounts,
  collectLimitPools,
  displayLimitWindows,
  type LimitAccount,
  type LimitPool,
  type LimitPoolMember,
  type LimitPoolWindow,
  paceRemainingPercent,
  remainingPercent,
  resetCountdown,
  usageLimitDisplayPercent,
  type ResetCreditChoice,
} from "@t3tools/shared/usageLimits";
import { T, useGT, useMessages, plural, part } from "gt-react";
import type { Popover as PopoverPrimitive } from "@base-ui/react/popover";
import { normalizeProviderAccentColor } from "@t3tools/client-runtime/state/provider-instance-display";
import { AlertTriangleIcon, ExternalLinkIcon, InfoIcon, TicketIcon } from "lucide-react";
import {
  createContext,
  Fragment,
  type ReactNode,
  type RefObject,
  use,
  useLayoutEffect,
  useRef,
  useState,
} from "react";

import { ensureLocalApi } from "../../localApi";
import { useClientSettings, usePrimarySettings } from "../../hooks/useSettings";
import { cn } from "../../lib/utils";
import { formatUpcomingTimestamp } from "../../timestampFormat";
import { ProviderInstanceIcon } from "../chat/ProviderInstanceIcon";
import { providerClients } from "../settings/providerDriverMeta";
import { RedactedSensitiveText } from "../settings/RedactedSensitiveText";
import { Button } from "../ui/button";
import { OpenAI } from "../Icons";
import { Alert, AlertTitle } from "../ui/alert";
import { Popover, PopoverCreateHandle, PopoverPopup, PopoverTrigger } from "../ui/popover";
import { PaceIcon, ResetCreditDialog, barColor, useResetCredit } from "./UsageLimits";
import {
  collectExternalUsageLinks,
  collectLimitNotices,
  cursorUsageWindowDetails,
  formatResetsIn,
  resetCreditChoices,
} from "@t3tools/shared/usageLimitsCopy";

function accountInitials(email: string): string {
  const [local = "", domain = ""] = email.split("@");
  return `${local[0] ?? ""}${domain[0] ?? ""}`.toUpperCase() || "?";
}

function accountHue(email: string): number {
  let hash = 0;
  for (let index = 0; index < email.length; index += 1) {
    hash = (hash * 31 + email.charCodeAt(index)) | 0;
  }
  return Math.abs(hash) % 360;
}

function AccountChip({ email }: { readonly email: string }) {
  const hue = accountHue(email);
  const gt = useGT();
  return (
    <span
      role="img"
      aria-label={gt`Account ${{ initials: accountInitials(email) }}`}
      className="inline-flex size-4 shrink-0 items-center justify-center rounded-full text-3xs leading-none font-semibold"
      style={{ backgroundColor: `oklch(0.85 0.08 ${hue})`, color: `oklch(0.35 0.1 ${hue})` }}
    >
      {accountInitials(email)}
    </span>
  );
}

function AccountAvatar({
  account,
  className,
}: {
  readonly account: LimitAccount;
  readonly className?: string;
}) {
  if (account.redeem) {
    return (
      <ProviderInstanceIcon
        driverKind={account.driver}
        displayName={
          account.displayName ??
          providerClients.get(account.driver)?.label ??
          String(account.driver)
        }
        accentColor={account.accentColor}
        showBadge={Boolean(account.displayName)}
        indicatorBackground="var(--popover)"
        className={cn("size-5", className)}
        iconClassName="size-4 text-foreground/80"
      />
    );
  }
  return account.email ? <AccountChip email={account.email} /> : null;
}

function AccountName({
  account,
  className,
}: {
  readonly account: LimitAccount;
  readonly className?: string;
}) {
  if (account.displayName) return <span className={className}>{account.displayName}</span>;
  if (account.email) {
    return (
      <span className={cn("inline-flex min-w-0 items-center", className)}>
        <AccountChip email={account.email} />
      </span>
    );
  }
  return (
    <span className={className}>
      {providerClients.get(account.driver)?.label ?? String(account.driver)}
    </span>
  );
}

function Row({ label, children }: { readonly label: string; readonly children: ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-4 py-0.5">
      <span className="shrink-0 text-muted-foreground">{label}</span>
      <span className="min-w-0 text-end font-medium text-foreground tabular-nums">{children}</span>
    </div>
  );
}

function SegmentPopover({
  account,
  window,
  reset,
  now,
  redeem,
  onRedeem,
}: {
  readonly account: LimitAccount;
  readonly window: LimitPoolMember["window"];
  readonly reset: LimitPoolWindow["resets"][number] | undefined;
  readonly now: number;
  readonly redeem: ReturnType<typeof useResetCredit> | null;
  readonly onRedeem: (choice: ResetCreditChoice) => void;
}) {
  const showUsed = useClientSettings((settings) => settings.usageLimitsShowUsed);
  const timestampFormat = usePrimarySettings((settings) => settings.timestampFormat);
  const gt = useGT();
  const m = useMessages();
  const remaining = remainingPercent(window);
  const displayed = usageLimitDisplayPercent(remaining, showUsed);
  const timeLeft = paceRemainingPercent(window, now);
  const resetsIn = formatResetsIn(window, now, m, "in");
  const where =
    account.environments.length > 0
      ? account.environments.map((environment) => environment.label).join(", ")
      : account.sourceLabel;
  const choices =
    redeem && account.redeem && account.limits.resetCredits?.availableCount
      ? resetCreditChoices(account.limits.resetCredits, account.redeem.input, now, true, m)
      : [];
  return (
    <div
      dir={nishDir}
      className="flex w-full flex-col gap-3 text-[13px] sm:w-76 sm:max-w-[calc(100vw-3rem)] sm:gap-2.5 sm:text-xs"
    >
      <div className="flex min-w-0 flex-col gap-1">
        <span className="flex items-center gap-2 text-[15px] font-semibold text-foreground sm:text-sm">
          <AccountAvatar account={account} />
          <span className="truncate">
            {account.displayName ?? providerClients.get(account.driver)?.label ?? account.driver}
          </span>
        </span>
        {account.email ? (
          <RedactedSensitiveText
            value={account.email}
            ariaLabel={gt`Toggle account email visibility`}
            revealTooltip={gt`Click to reveal email`}
            hideTooltip={gt`Click to hide email`}
            className="w-fit"
          />
        ) : null}
      </div>
      <div className="flex flex-col gap-1.5 border-t border-border/60 pt-2.5">
        {account.plan ? (
          <Row label={gt({ context: "subscription plan" })`Plan`}>
            <bdi dir="auto">{account.plan}</bdi>
          </Row>
        ) : null}
        {where ? (
          <Row
            label={
              account.environments.length > 0
                ? gt`Signed in`
                : gt({ context: "signed in through a source" })`Via`
            }
          >
            <bdi dir="auto">{where}</bdi>
          </Row>
        ) : null}
      </div>
      <div className="flex flex-col gap-1.5 border-t border-border/60 pt-2.5">
        <Row
          label={
            showUsed
              ? gt({ context: "consumed usage" })`Used`
              : gt({ context: "remaining usage" })`Left`
          }
        >
          <bdi dir="ltr">{displayed}%</bdi>
        </Row>
        {window.resetsAt ? (
          <Row label={gt({ context: "when the usage window resets" })`Resets`}>
            <bdi dir="auto">
              {formatUpcomingTimestamp(window.resetsAt, timestampFormat, now, undefined, m)}
              {resetsIn ? ` · ${resetsIn}` : ""}
            </bdi>
          </Row>
        ) : null}
        {timeLeft !== null ? (
          <Row label={gt`Even pace`}>
            {isArabic ? (
              showUsed ? (
                <>
                  <bdi dir="ltr">{usageLimitDisplayPercent(timeLeft, true)}%</bdi> مستهلك حتى الآن
                </>
              ) : (
                <>
                  <bdi dir="ltr">{timeLeft}%</bdi> متبقّي حتى الآن
                </>
              )
            ) : showUsed ? (
              gt`${{ elapsed: usageLimitDisplayPercent(timeLeft, true) }}% used by now`
            ) : (
              gt`${{ timeLeft }}% left by now`
            )}
          </Row>
        ) : null}
        {reset && reset.restoresPercent > 0 ? (
          <Row label={gt({ context: "a reset credit restores part of the pool" })`Restores`}>
            {isArabic ? (
              <>
                <bdi dir="ltr">+{reset.restoresPercent}%</bdi> من الحصة
              </>
            ) : (
              gt`+${{ percent: reset.restoresPercent }}% of pool`
            )}
          </Row>
        ) : null}
      </div>
      {choices.length > 0 && redeem ? (
        <div className="flex flex-col gap-1.5 border-t border-border/60 pt-2.5 text-muted-foreground">
          {choices.map((choice) => (
            <span key={choice.key} className="flex items-center gap-3">
              <span className="tabular-nums">{choice.summary}</span>
              {choice.availableCount > 0 ? (
                <Button
                  size="xs"
                  variant="outline"
                  disabled={redeem.busy || !redeem.canManageProviders}
                  className="ms-auto"
                  onClick={() => onRedeem(choice)}
                >
                  {redeem.busy ? gt`Using…` : choice.actionLabel}
                </Button>
              ) : null}
            </span>
          ))}
        </div>
      ) : null}
    </div>
  );
}

/**
 * Every segment on the page shares one popover, so hovering or clicking another
 * segment moves it instead of opening a second one. The payload is the segment
 * it currently describes.
 */
type SegmentPayload = Omit<Parameters<typeof SegmentPopover>[0], "now" | "onRedeem">;
const SegmentPopoverContext = createContext<ReturnType<
  typeof PopoverCreateHandle<SegmentPayload>
> | null>(null);

function ActiveSegmentPopover({
  handle,
  actions,
  payload,
  pools,
  now,
}: {
  readonly handle: ReturnType<typeof PopoverCreateHandle<SegmentPayload>>;
  readonly actions: RefObject<PopoverPrimitive.Root.Actions | null>;
  readonly payload: SegmentPayload;
  readonly pools: readonly LimitPool[];
  readonly now: number;
}) {
  const available = pools.some((pool) =>
    displayLimitWindows(pool).some((window) =>
      window.members.some(
        (member) =>
          member.account.key === payload.account.key &&
          member.window.id === payload.window.id &&
          member.window.kind === payload.window.kind &&
          Boolean(member.account.redeem) === Boolean(payload.redeem),
      ),
    ),
  );
  // The trigger is gone, so the popup has nothing to anchor to: an exit transition would
  // slide it to the viewport origin. Unmount it outright, which also clears Base UI's
  // active-trigger bookkeeping so the segment can open again when it comes back.
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- closes the popover handle and unmounts the Base UI popup before paint when its trigger is gone
  useLayoutEffect(() => {
    if (available) return;
    handle.close();
    actions.current?.unmount();
  }, [available, handle, actions]);
  return (
    <PopoverPopup side="top" sideOffset={6}>
      <SegmentPopover
        {...payload}
        now={now}
        onRedeem={(choice) => {
          handle.close();
          payload.redeem?.confirm(choice);
        }}
      />
    </PopoverPopup>
  );
}

/**
 * The confirm is a sibling of the popover, not a child: dialogs stack under
 * popovers, and the popover closes as the confirm opens.
 */
function PoolSegment({
  account,
  ...props
}: {
  readonly account: LimitAccount;
  readonly window: LimitPoolMember["window"];
  readonly reset: LimitPoolWindow["resets"][number] | undefined;
  readonly color: string;
  readonly now: number;
  readonly index: number;
}) {
  return account.redeem ? (
    <RedeemableSegment account={account} redeemAt={account.redeem} {...props} />
  ) : (
    <SegmentTriggers account={account} redeem={null} {...props} />
  );
}

function RedeemableSegment({
  redeemAt,
  ...props
}: Omit<Parameters<typeof SegmentTriggers>[0], "redeem"> & {
  readonly redeemAt: NonNullable<LimitAccount["redeem"]>;
}) {
  const redeem = useResetCredit(redeemAt.environmentId);
  const gt = useGT();
  return (
    <>
      <SegmentTriggers redeem={redeem} {...props} />
      <ResetCreditDialog
        open={redeem.confirming}
        onOpenChange={redeem.setConfirming}
        choice={redeem.choice}
        onConfirm={() => void redeem.redeem()}
        disabled={!redeem.canManageProviders}
      />
      {/* The popover closed before the confirm, so progress and the outcome need a home outside it. */}
      {redeem.busy || redeem.status ? (
        <span role="status" className="col-span-full text-xs text-muted-foreground">
          <AccountName account={props.account} className="font-medium text-foreground" />{" "}
          {redeem.busy ? gt`Using reset credit…` : redeem.status}
        </span>
      ) : null}
    </>
  );
}

function SegmentTriggers({
  color,
  now,
  index,
  ...payload
}: SegmentPayload & { readonly color: string; readonly now: number; readonly index: number }) {
  const showUsed = useClientSettings((settings) => settings.usageLimitsShowUsed);
  const popover = use(SegmentPopoverContext) ?? undefined;
  const { account, window } = payload;
  const remaining = remainingPercent(window);
  const m = useMessages();
  const countdown = resetCountdown(window, now);
  const resetsIn = isArabic
    ? countdown?.kind === "in"
      ? "↻ " + quotaDuration(countdown.ms)
      : countdown
        ? usageText.soon
        : null
    : formatResetsIn(window, now, m, "refill");
  const credits = account.limits.resetCredits?.availableCount ?? 0;
  const gt = useGT();
  return (
    <PopoverTrigger
      handle={popover}
      payload={payload}
      render={<Button variant="ghost" size="multiline" />}
      dir={nishDir}
      className="min-w-0 justify-start"
    >
      <span className="relative grid size-12 shrink-0 place-items-center text-xs font-semibold tabular-nums">
        <svg
          aria-hidden="true"
          viewBox="0 0 48 48"
          className="absolute inset-0 size-full -rotate-90"
          fill="none"
          strokeWidth="4"
        >
          <circle cx="24" cy="24" r="21" stroke="currentColor" opacity=".1" />
          <circle
            cx="24"
            cy="24"
            r="21"
            stroke={color}
            pathLength="100"
            strokeDasharray={usageLimitDisplayPercent(remaining, showUsed) + " 100"}
          />
        </svg>
        {index}
      </span>
      <span className="flex min-w-0 flex-1 flex-col items-start gap-1 text-start">
        <span className="flex w-full min-w-0 items-center gap-1">
          {account.email && !account.displayName ? <AccountChip email={account.email} /> : null}
          <bdi className="truncate font-medium">
            {account.displayName || usageText.account + " " + index}
          </bdi>
        </span>
        <span className="flex max-w-full items-center gap-1.5 truncate text-2xs text-muted-foreground tabular-nums">
          {resetsIn ?? ""}
          {credits ? (
            <>
              {resetsIn ? <span aria-hidden>·</span> : null}
              <span
                aria-hidden
                className="inline-flex items-center gap-0.5 font-semibold text-foreground"
              >
                <TicketIcon className="size-3" aria-hidden />
                {credits}
              </span>
              <span className="sr-only">
                {gt`${plural(
                  { count: credits },
                  {
                    one: part`${{ count: credits }} reset credit banked`,
                    other: part`${{ count: credits }} reset credits banked`,
                  },
                )}`}
              </span>
            </>
          ) : null}
        </span>
      </span>
      <AccountQuota remaining={remaining} showUsed={showUsed} />
    </PopoverTrigger>
  );
}

function PoolWindowCard({
  pool,
  color,
  now,
  label,
  description,
}: {
  readonly pool: LimitPoolWindow;
  readonly color: string;
  readonly now: number;
  readonly label?: string | null | undefined;
  readonly description?: string | undefined;
}) {
  const restores = new Map(pool.resets.map((r) => [r.member.account.key, r]));
  const gt = useGT();
  const columns = [...pool.columns].sort((a, b) => a.account.key.localeCompare(b.account.key));
  return (
    <div className="min-w-0 rounded-3xl border border-border/60 p-2">
      <div className="flex items-center gap-2 px-3 py-2 text-sm font-semibold">
        {quotaTitle(pool, label ?? pool.label)}
        {pool.pace ? <PaceIcon pace={pool.pace} /> : null}
      </div>
      <div className="grid min-w-0 gap-1 md:grid-cols-2">
        {columns.map(({ account, window }, position) =>
          window ? (
            <PoolSegment
              key={account.key}
              account={account}
              window={window}
              reset={restores.get(account.key)}
              color={normalizeProviderAccentColor(account.accentColor) ?? color}
              now={now}
              index={position + 1}
            />
          ) : (
            <div
              key={account.key}
              className="flex min-w-0 items-center justify-between gap-2 px-3 text-xs text-muted-foreground"
            >
              <bdi className="truncate">
                {account.displayName || usageText.account + " " + (position + 1)}
              </bdi>
              {pool.kind === "monthly" && account.limits.zeroSpendCap
                ? gt`$0 cap`
                : usageText.noData}
            </div>
          ),
        )}
      </div>
      {description ? (
        <p className="px-3 py-2 text-xs text-muted-foreground">{description}</p>
      ) : null}
    </div>
  );
}

type ExternalUsageLink = ReturnType<typeof collectExternalUsageLinks>[number];

function ExternalUsageMessage({ link }: { readonly link: ExternalUsageLink }) {
  if (link.url === CHATGPT_USAGE_URL) {
    return isArabic ? (
      <>
        لا يستطيع NISH عرض حدود اشتراكات ChatGPT مباشرة. يمكنك مراجعة الاستهلاك في ChatGPT، أو
        تسجيل الدخول عبر اشتراك Codex CLI لعرض الحدود هنا.
      </>
    ) : (
      <T>
        NISH cannot show limits for ChatGPT connections. View your usage in ChatGPT, or use a Codex
        CLI subscription login to see limits here.
      </T>
    );
  }
  return link.message ?? null;
}

function ManageUsageButton({ link }: { readonly link: ExternalUsageLink }) {
  const gt = useGT();
  return (
    <Button
      variant="ghost-muted"
      size="xs"
      onClick={() => void ensureLocalApi().shell.openExternal(link.url)}
    >
      {gt`Manage usage`}
      <ExternalLinkIcon className="size-3.5" aria-hidden="true" />
    </Button>
  );
}

/** A provider that already has limit bars keeps its external usage note behind an info button. */
function ExternalUsageInfo({ link }: { readonly link: ExternalUsageLink }) {
  return (
    <Popover>
      <PopoverTrigger
        openOnHover
        render={<Button size="icon-micro" variant="ghost-muted" aria-label={link.label} />}
      >
        <InfoIcon className="size-3.5" />
      </PopoverTrigger>
      <PopoverPopup
        side="bottom"
        align="start"
        width="md"
        padding="compact"
        aria-label={link.label}
      >
        <div className="flex flex-col items-start gap-1.5 text-xs">
          <p className="text-foreground">
            <ExternalUsageMessage link={link} />
          </p>
          <p className="break-words text-muted-foreground">{link.accounts.join(", ")}</p>
          <span className="-ms-2">
            <ManageUsageButton link={link} />
          </span>
        </div>
      </PopoverPopup>
    </Popover>
  );
}

function PoolSection({
  toggle,
  pool,
  now,
  links,
  full,
  showUsed,
}: {
  readonly pool: LimitPool;
  readonly now: number;
  readonly toggle: () => void;
  readonly full: boolean;
  readonly showUsed: boolean;
  readonly links: readonly ExternalUsageLink[];
}) {
  const color = barColor(pool.driver);
  const label = providerClients.get(pool.driver)?.label ?? String(pool.driver);
  const windows = displayLimitWindows(pool);
  const m = useMessages();
  return (
    <section dir={nishDir} className="flex min-w-0 flex-col gap-3">
      <div className="flex items-center gap-1">
        <h2 className="flex items-center gap-2 text-base font-semibold text-foreground">
          <ProviderInstanceIcon
            driverKind={pool.driver}
            displayName={label}
            indicatorBackground="var(--background)"
            className="size-5"
            iconClassName="size-4 text-foreground/80"
          />
          {label}
        </h2>
        {links.map((link) => (
          <ExternalUsageInfo key={`${link.driver}:${link.url}`} link={link} />
        ))}
        {pool.accounts.length > 1 && (
          <button
            type="button"
            onClick={toggle}
            aria-label={label + " · " + (full ? usageText.details : usageText.combine)}
            className="ms-auto min-h-10 rounded-full bg-muted px-3 text-xs font-medium"
          >
            {full ? usageText.details : usageText.combine}
          </button>
        )}
      </div>
      <div className={full ? "grid gap-3 md:grid-cols-2" : "grid gap-3"}>
        {windows.map((window) => {
          const details =
            pool.driver === "cursor" ? cursorUsageWindowDetails(window.id, pool, m) : undefined;
          if (full)
            return (
              <FullUsage
                key={window.kind + ":" + window.id}
                window={window}
                label={details?.label ?? window.label}
                description={details?.description}
                color={color}
                now={now}
                showUsed={showUsed}
              />
            );
          return (
            <PoolWindowCard
              key={`${window.kind}:${window.id}`}
              pool={window}
              color={color}
              now={now}
              label={details?.label}
              description={details?.description}
            />
          );
        })}
      </div>
    </section>
  );
}

export function UsageLimitsPooled({
  presentations,
  now,
}: {
  readonly presentations: Parameters<typeof collectLimitAccounts>[0];
  readonly now: number;
}) {
  const showUsed = useClientSettings((settings) => settings.usageLimitsShowUsed);
  const gt = useGT();
  const m = useMessages();
  const [segmentPopover] = useState(() => PopoverCreateHandle<SegmentPayload>());
  const segmentPopoverActions = useRef<PopoverPrimitive.Root.Actions | null>(null);
  const [view, setView] = useLocalStorage<AccountView, AccountView>(
    "nish:usage:account-view:v1",
    { full: false, exceptions: [] },
    AccountView,
  );
  const pools = collectLimitPools(collectLimitAccounts(presentations), now);
  const quotaSources = collectHttpQuotaSources(presentations);
  const notices = collectLimitNotices(presentations, m);
  const externalLinks = collectExternalUsageLinks(presentations, m);
  const unplacedLinks = externalLinks.filter(
    (link) => !pools.some((pool) => pool.driver === link.driver),
  );
  return (
    <div className="flex flex-col gap-8">
      {pools.length > 0 && (
        <div dir={nishDir} className="space-y-3">
          <div className="grid grid-cols-2 gap-1 rounded-2xl bg-muted p-1 sm:max-w-sm">
            {[false, true].map((summary) => (
              <button
                type="button"
                key={String(summary)}
                aria-pressed={pools.every((pool) => grouped(view, pool.driver) === summary)}
                onClick={() => setView({ full: summary, exceptions: [] })}
                className="min-h-10 rounded-xl px-2 text-sm font-medium text-muted-foreground transition-colors aria-pressed:bg-background aria-pressed:text-foreground aria-pressed:shadow-sm"
              >
                {summary ? usageText.full : usageText.details}
              </button>
            ))}
          </div>
          {pools.some((pool) => grouped(view, pool.driver)) && (
            <p className="text-xs leading-relaxed text-muted-foreground">{usageText.explanation}</p>
          )}
        </div>
      )}
      {pools.length === 0 &&
      notices.length === 0 &&
      externalLinks.length === 0 &&
      quotaSources.length === 0 ? (
        <section
          role="status"
          className="mx-auto flex max-w-sm flex-col items-center px-3 py-12 text-center"
        >
          <NishIcon name="usage" className="mb-4 size-9 text-muted-foreground" />
          <h2 className="text-base font-medium">{usageText.unavailable}</h2>
          <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{usageText.empty}</p>
        </section>
      ) : null}
      <SegmentPopoverContext value={segmentPopover}>
        {pools.map((pool) => (
          <Fragment key={pool.driver}>
            <PoolSection
              full={grouped(view, pool.driver)}
              toggle={() => setView((previous) => toggleProvider(previous, pool.driver))}
              showUsed={showUsed}
              pool={pool}
              now={now}
              links={externalLinks.filter((link) => link.driver === pool.driver)}
            />
          </Fragment>
        ))}
      </SegmentPopoverContext>
      <Popover handle={segmentPopover} actionsRef={segmentPopoverActions}>
        {({ payload }) =>
          payload ? (
            <ActiveSegmentPopover
              handle={segmentPopover}
              actions={segmentPopoverActions}
              payload={payload}
              pools={pools}
              now={now}
            />
          ) : null
        }
      </Popover>
      {quotaSources.map((source) => (
        <section key={source.key} className="space-y-3 rounded-xl border p-4">
          <h2 className="text-sm font-medium">{source.label}</h2>
          {source.quotaAccounts?.map((account) => (
            <div key={account.id} className="space-y-1">
              <h3 className="text-sm font-medium">{account.label}</h3>
              {account.windows.map((window) => {
                const remaining = remainingPercent(window);
                const reset = formatResetsIn(window, now, m);
                return (
                  <div
                    key={window.id}
                    className="flex justify-between gap-3 text-sm text-muted-foreground"
                  >
                    <span>{window.label}</span>
                    <span>
                      {showUsed
                        ? gt`${{ used: usageLimitDisplayPercent(remaining, true) }}% used`
                        : gt`${{ remaining }}% left`}
                      {reset ? ` · ${reset}` : ""}
                    </span>
                  </div>
                );
              })}
            </div>
          ))}
        </section>
      ))}
      {unplacedLinks.map((link) => (
        <section
          key={`${link.driver}:${link.url}`}
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border p-4"
        >
          <div className="flex min-w-0 flex-1 items-center gap-3">
            {link.url === CHATGPT_USAGE_URL ? (
              <OpenAI className="size-5 shrink-0" aria-hidden="true" />
            ) : null}
            <div className="min-w-0 space-y-1">
              <h2 className="text-sm font-medium">{link.label}</h2>
              <p className="text-xs break-words text-muted-foreground">
                {link.accounts.join(", ")}
              </p>
              <p className="max-w-xl text-xs text-muted-foreground empty:hidden">
                <ExternalUsageMessage link={link} />
              </p>
            </div>
          </div>
          <ManageUsageButton link={link} />
        </section>
      ))}
      <LimitNotices notices={notices} />
    </div>
  );
}

function LimitNotices({ notices }: { readonly notices: readonly string[] }) {
  if (notices.length === 0) return null;
  return (
    <Alert variant="warning" controlAlignment="first-line">
      <AlertTriangleIcon />
      {notices.map((notice) => (
        <AlertTitle key={notice} className="break-words">
          {notice}
        </AlertTitle>
      ))}
    </Alert>
  );
}
