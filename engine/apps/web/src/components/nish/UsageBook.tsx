import { useAtomValue } from "@effect/atom-react";
import { scopedThreadKey, scopeThreadRef } from "@t3tools/client-runtime/environment";
import { refreshUsageLimits } from "@t3tools/client-runtime/state/usage";
import type { ServerProviderUsageWindow } from "@t3tools/contracts";
import { formatTokens, formatUsd } from "@t3tools/shared/usageFormat";
import { useNavigate } from "@tanstack/react-router";
import { type ReactNode, useEffect, useEffectEvent, useId, useState } from "react";

import { AppRouteModal } from "../AppRouteModal";
import { useCloseAppModal } from "../sidebar/mainAppLocation";
import { cn } from "../../lib/utils";
import { deriveProviderInstanceEntries, type ProviderInstanceEntry } from "../../providerInstances";
import { useProjects, useThreadShells } from "../../state/entities";
import { useEnvironments, usePrimaryEnvironmentId } from "../../state/environments";
import { primaryServerProvidersAtom, serverEnvironment } from "../../state/server";
import { useAtomCommand } from "../../state/use-atom-command";
import { buildThreadRouteParams } from "../../threadRoutes";
import { ProviderInstanceIcon } from "../chat/ProviderInstanceIcon";
import { RefreshIcon } from "../ui/refresh-icon";
import { accountColour } from "./family";
import { clock, dayLabel } from "./fileLibrary.logic";
import { NishIcon } from "./icons";
import { type ModelRate, type PlacedTurn, useLedgerTurns, useModelRates } from "./ledger";
import { arabicCount, isArabic, nishDir } from "./text";
import { grouped, paceOf, slots, span, type Tally, tally, tokensOf } from "./usageBook.logic";
import { NishMarkLoader, NishUnfold } from "./Unfold";

const t = (ar: string, en: string) => (isArabic ? ar : en);
const DAY = 86_400_000;

const PERIODS = [
  { id: "day", label: t("آخر 24 ساعة", "24 hours"), days: 1 },
  { id: "week", label: t("7 أيام", "7 days"), days: 7 },
  { id: "month", label: t("30 يومًا", "30 days"), days: 30 },
] as const;

const PARTS = [
  {
    id: "cached",
    label: t("قراءة من الذاكرة", "Read from cache"),
    tone: "bg-[#6f8fb8] dark:bg-[#7fa9dc]",
  },
  { id: "input", label: t("قراءة جديدة", "Read fresh"), tone: "bg-[#b9912f] dark:bg-[#d9b968]" },
  {
    id: "written",
    label: t("حفظ في الذاكرة", "Saved to cache"),
    tone: "bg-[#8579bd] dark:bg-[#a99cd8]",
  },
  {
    id: "output",
    label: t("كتابة الوكيل", "Written by the agent"),
    tone: "bg-[#c8674f] dark:bg-[#e8927c]",
  },
  {
    id: "helpers",
    label: t("وكلاء مساعدين", "Helper agents"),
    tone: "bg-[#5d9a6c] dark:bg-[#8dc09a]",
  },
] as const;

type Split = "account" | "project" | "chat" | "model" | "device";

const round = (ms: number) => new Date(Math.ceil(ms / 600_000) * 600_000).toISOString();

/** What is left, what was used, and exactly where it went: by account, project, chat and model. */
export function UsageBook({ onFullReport }: { readonly onFullReport: () => void }) {
  const primary = usePrimaryEnvironmentId();
  const { environments } = useEnvironments();
  const connected = environments.filter(
    (environment) => environment.connection.phase === "connected",
  );
  const entries = deriveProviderInstanceEntries(useAtomValue(primaryServerProvidersAtom));
  const threads = useThreadShells();
  const projects = useProjects();
  const navigate = useNavigate();
  const close = useCloseAppModal();
  const [now, setNow] = useState(() => Date.now());
  const [period, setPeriod] = useState<(typeof PERIODS)[number]["id"]>("week");
  const [split, setSplit] = useState<Split>("account");
  const [opened, setOpened] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const days = PERIODS.find((item) => item.id === period)!.days;
  const until = round(now);
  const since = new Date(
    days === 1 ? Date.parse(until) - DAY : new Date(now - (days - 1) * DAY).setHours(0, 0, 0, 0),
  ).toISOString();
  const latest = useLedgerTurns(
    connected.map((environment) => environment.environmentId),
    { since, until },
  );
  // Another period's numbers take a moment: the ones on the screen stay, dimmed, until they are here.
  const [kept, setKept] = useState<{
    turns: typeof latest.turns;
    days: number;
    since: string;
    until: string;
  } | null>(null);
  if (latest.ready && kept?.turns !== latest.turns)
    setKept({ turns: latest.turns, days, since, until });
  const waiting = !latest.ready && !latest.failed && kept !== null;
  const ledger = waiting ? { ...latest, ready: true, turns: kept.turns } : latest;
  const shown = waiting ? kept : { days, since, until };
  const rates = useModelRates(primary, [
    ...new Set(ledger.turns.flatMap((turn) => (turn.model === null ? [] : [turn.model]))),
  ]);
  const refreshProviders = useAtomCommand(serverEnvironment.refreshProviders, {
    reportFailure: false,
  });
  const readLimits = useEffectEvent(async (automatic: boolean) => {
    await Promise.allSettled(
      connected.map(({ environmentId }) =>
        refreshUsageLimits(
          environmentId,
          () => refreshProviders({ environmentId, input: { limitsOnly: true, fresh: !automatic } }),
          automatic,
        ),
      ),
    );
    setNow(Date.now());
  });
  const devices = connected.map((environment) => environment.environmentId).join(" ");
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- asks the providers for today's limits once the devices are connected
  useEffect(() => {
    if (devices) void readLimits(true);
  }, [devices]);

  const sum = tally(ledger.turns, rates);
  const chat = (turn: PlacedTurn) =>
    scopedThreadKey(scopeThreadRef(turn.environmentId, turn.threadId));
  const chats = new Map(
    threads.map((thread) => [
      scopedThreadKey(scopeThreadRef(thread.environmentId, thread.id)),
      thread,
    ]),
  );
  const projectNames = new Map(
    projects.map((project) => [`${project.environmentId}:${project.id}`, project.title]),
  );
  const account = (id: string) => entries.find((entry) => entry.instanceId === id);
  const splits: ReadonlyArray<{ readonly id: Split; readonly label: string }> = [
    { id: "account", label: t("الحساب", "Account") },
    { id: "project", label: t("المشروع", "Project") },
    { id: "chat", label: t("المحادثة", "Chat") },
    { id: "model", label: t("النموذج", "Model") },
    ...(connected.length > 1 ? [{ id: "device" as const, label: t("الجهاز", "Device") }] : []),
  ];
  const keyOf: Record<Split, (turn: PlacedTurn) => string> = {
    account: (turn) => turn.providerInstanceId ?? "",
    project: (turn) => `${turn.environmentId}:${turn.projectId ?? ""}`,
    chat,
    model: (turn) => turn.model ?? "",
    device: (turn) => turn.environmentId,
  };
  const nameOf: Record<Split, (key: string) => string> = {
    account: (key) => account(key)?.displayName ?? (key || t("غير معروف", "Unknown")),
    project: (key) => projectNames.get(key) ?? t("دون مشروع", "No project"),
    chat: (key) => chats.get(key)?.title ?? t("محادثة محذوفة", "Deleted chat"),
    model: (key) => key || t("غير معروف", "Unknown"),
    device: (key) =>
      environments.find((environment) => environment.environmentId === key)?.label ?? key,
  };
  const groups = grouped(ledger.turns, keyOf[split], rates);
  const heaviest = [...ledger.turns].toSorted((a, b) => tokensOf(b) - tokensOf(a)).slice(0, 5);
  const openChat = (turn: PlacedTurn) =>
    void navigate({
      to: "/$environmentId/$threadId",
      params: buildThreadRouteParams(scopeThreadRef(turn.environmentId, turn.threadId)),
    });

  return (
    <AppRouteModal label={t("الاستهلاك", "Usage")}>
      <div
        dir={nishDir}
        data-nish-usage-book=""
        className="flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain px-5 pt-[max(env(safe-area-inset-top),0.5rem)] pb-28 [scrollbar-width:none] md:px-8 md:pb-12 [&::-webkit-scrollbar]:hidden"
      >
        <div className="mx-auto w-full max-w-5xl">
          <header data-nish-head="" className="mb-4 flex min-h-11 items-center gap-1 md:mt-2">
            <button
              type="button"
              aria-label={t("رجوع", "Back")}
              onClick={() => close()}
              className="-ms-2.5 grid size-11 shrink-0 place-items-center rounded-full outline-none transition-colors hover:bg-[var(--nish-surface)] focus-visible:ring-2 focus-visible:ring-foreground/30"
            >
              <NishIcon name="back" className="size-6" />
            </button>
            <h1 className="min-w-0 flex-1 truncate text-[19px] font-semibold">
              {t("الاستهلاك", "Usage")}
            </h1>
            <button
              type="button"
              disabled={busy}
              aria-busy={busy}
              aria-label={t("تحديث الأرقام", "Refresh the numbers")}
              onClick={() => {
                setBusy(true);
                ledger.refresh();
                void readLimits(false).finally(() => setBusy(false));
              }}
              className="grid size-11 place-items-center rounded-full text-muted-foreground outline-none transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-foreground/30"
            >
              <RefreshIcon size="md" refreshing={busy} />
            </button>
          </header>
          <div className="grid items-start gap-x-8 gap-y-8 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
            <div className="grid grid-cols-1 gap-8">
              <Limits entries={entries} now={now} />
            </div>
            <div className="grid grid-cols-1 gap-8" data-nish-waiting={waiting || undefined}>
              <section>
                <div
                  role="radiogroup"
                  aria-label={t("المدة", "Period")}
                  className="mb-4 grid grid-cols-3 gap-1 rounded-2xl bg-[var(--nish-surface)] p-1"
                >
                  {PERIODS.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      role="radio"
                      aria-checked={period === item.id}
                      onClick={() => setPeriod(item.id)}
                      className={SEGMENT}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
                {!ledger.ready ? (
                  <NishMarkLoader className="h-80" />
                ) : ledger.turns.length === 0 ? (
                  <p className="py-12 text-center text-[15px] leading-7 text-muted-foreground">
                    {ledger.failed
                      ? t(
                          "تعذّرت قراءة الاستهلاك. اضغط زر التحديث في الأعلى.",
                          "The usage could not be read. Refresh to try again.",
                        )
                      : t("لم يعمل أي وكيل في هذه المدة.", "No agent worked in this period.")}
                  </p>
                ) : (
                  <Total
                    sum={sum}
                    bars={slots(ledger.turns, {
                      since: Date.parse(shown.since),
                      until: Date.parse(shown.until),
                      by: shown.days === 1 ? "hour" : "day",
                    })}
                    hourly={shown.days === 1}
                  />
                )}
              </section>
              {ledger.turns.length > 0 ? (
                <section>
                  <h2 className="mb-3 px-1 text-[16px] font-semibold">
                    {t("توزيع الاستهلاك", "Where it went")}
                  </h2>
                  <div
                    role="tablist"
                    aria-label={t("قسّمه حسب", "Split by")}
                    className="-mx-5 mb-3 flex gap-1.5 overflow-x-auto px-5 [scrollbar-width:none] md:mx-0 md:px-0 [&::-webkit-scrollbar]:hidden"
                  >
                    {splits.map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        role="tab"
                        aria-selected={split === item.id}
                        onClick={() => {
                          setSplit(item.id);
                          setOpened(null);
                        }}
                        className="h-9 shrink-0 touch-manipulation rounded-full border border-border px-4 text-[13.5px] text-muted-foreground outline-none transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-foreground/30 aria-selected:border-foreground aria-selected:bg-foreground aria-selected:text-background"
                      >
                        {item.label}
                      </button>
                    ))}
                  </div>
                  <ul className="nish-card divide-y divide-border">
                    {groups.map((group) => {
                      const entry = split === "account" ? account(group.key) : undefined;
                      return (
                        <Share
                          key={group.key}
                          name={nameOf[split](group.key)}
                          colour={entry ? accountColour(entries, entry) : undefined}
                          share={sum.total > 0 ? group.sum.total / sum.total : 0}
                          sum={group.sum}
                          open={opened === group.key}
                          onToggle={() => setOpened(opened === group.key ? null : group.key)}
                        >
                          {split === "chat" ? (
                            <button
                              type="button"
                              onClick={() => openChat(group.turns[0]!)}
                              className={LINK}
                            >
                              {t("افتح المحادثة", "Open the chat")}
                            </button>
                          ) : (
                            <Inside
                              turns={group.turns}
                              by={split === "model" ? keyOf.project : keyOf.chat}
                              name={split === "model" ? nameOf.project : nameOf.chat}
                              rates={rates}
                            />
                          )}
                        </Share>
                      );
                    })}
                  </ul>
                </section>
              ) : null}
              {heaviest.length > 0 && sum.total > 0 ? (
                <section>
                  <h2 className="mb-3 px-1 text-[16px] font-semibold">
                    {t("أكثر الردود استهلاكًا", "Heaviest replies")}
                  </h2>
                  <ul className="nish-card divide-y divide-border">
                    {heaviest.map((turn) => (
                      <li key={`${turn.runId}${turn.at}`}>
                        <button
                          type="button"
                          onClick={() => openChat(turn)}
                          className="flex min-h-16 w-full touch-manipulation items-center gap-3 px-4 py-2.5 text-start outline-none transition-colors hover:bg-[var(--nish-surface)] focus-visible:bg-[var(--nish-surface)]"
                        >
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-[15px] leading-6 font-medium">
                              <bdi>{nameOf.chat(chat(turn))}</bdi>
                            </span>
                            <span className="block truncate text-[12.5px] leading-5 text-muted-foreground">
                              {dayLabel(turn.at, isArabic)} {clock(turn.at, isArabic)} ·{" "}
                              {span(turn.durationMs, isArabic)} · <bdi>{turn.model}</bdi>
                            </span>
                          </span>
                          <Tokens value={tokensOf(turn)} />
                        </button>
                      </li>
                    ))}
                  </ul>
                </section>
              ) : null}
              <button
                type="button"
                onClick={onFullReport}
                className={cn(LINK, "min-h-12 border-t border-border pt-2")}
              >
                <NishIcon name="more" className="size-5 text-muted-foreground" />
                <span className="flex-1 text-start">
                  {t("المزيد: التقرير الكامل والأسعار", "More: full report and prices")}
                </span>
                <NishIcon name="fwd" className="size-4 text-[var(--nish-faint)]" />
              </button>
            </div>
          </div>
        </div>
      </div>
    </AppRouteModal>
  );
}

const replies = (count: number) =>
  t(
    arabicCount(count, ["رد واحد", "ردّان", "ردود", "ردًّا"]),
    count === 1 ? "1 reply" : `${count} replies`,
  );

const SEGMENT =
  "min-h-10 touch-manipulation rounded-xl px-1 text-[13.5px] font-medium text-muted-foreground outline-none transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-foreground/30 aria-checked:bg-background aria-checked:text-foreground";
const LINK =
  "flex min-h-11 w-full touch-manipulation items-center gap-3 rounded-xl px-1 text-[14.5px] outline-none transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-foreground/30";

function Tokens({ value, className }: { readonly value: number; readonly className?: string }) {
  return (
    <span dir="ltr" className={cn("shrink-0 text-[15px] font-medium tabular-nums", className)}>
      {formatTokens(value, "en")}
    </span>
  );
}

/** Each account's own limits: what is left, when it renews, and whether it lasts until then. */
function Limits({
  entries,
  now,
}: {
  readonly entries: ReadonlyArray<ProviderInstanceEntry>;
  readonly now: number;
}) {
  const reporting = entries.filter(
    (entry) => (entry.snapshot.usageLimits?.windows.length ?? 0) > 0,
  );
  const silent = entries.filter(
    (entry) => entry.snapshot.auth.status === "authenticated" && !reporting.includes(entry),
  );
  return (
    <section>
      <h2 className="mb-3 px-1 text-[16px] font-semibold">
        {t("المتبقي من حساباتك", "Left on your accounts")}
      </h2>
      {reporting.length + silent.length === 0 ? (
        <p className="nish-card px-4 py-5 text-[14.5px] leading-7 text-muted-foreground">
          {t(
            "اربط حسابًا لترى هنا ما تبقّى منه وموعد تجدّده.",
            "Connect an account to see what is left on it and when it renews.",
          )}
        </p>
      ) : null}
      <div className="grid gap-3">
        {reporting.map((entry) => {
          const colour = accountColour(entries, entry);
          const limits = entry.snapshot.usageLimits!;
          return (
            <article
              key={entry.instanceId}
              className="nish-card px-4 py-4"
              data-nish-account-limits={entry.instanceId}
            >
              <header className="mb-4 flex items-center gap-3">
                <ProviderInstanceIcon
                  driverKind={entry.driverKind}
                  displayName={entry.displayName}
                  iconClassName="size-5"
                />
                <h3
                  className="me-auto min-w-0 truncate text-[15px] font-semibold"
                  style={{ color: colour }}
                >
                  <bdi>{entry.displayName}</bdi>
                </h3>
                <span className="shrink-0 text-[12px] text-[var(--nish-faint)] tabular-nums">
                  {t("قُرئ", "Read")} {clock(limits.checkedAt, isArabic)}
                </span>
              </header>
              <div className="grid gap-4">
                {limits.windows.map((window) => (
                  <Limit key={window.id} window={window} colour={colour} now={now} />
                ))}
              </div>
            </article>
          );
        })}
        {silent.map((entry) => (
          <p
            key={entry.instanceId}
            className="nish-card px-4 py-4 text-[14px] text-muted-foreground"
          >
            <bdi className="text-foreground">{entry.displayName}</bdi>{" "}
            {t(
              "لا يرسل حدوده. استهلاكه محسوب في الأقسام الأخرى.",
              "does not report limits. What it used is counted in the other sections.",
            )}
          </p>
        ))}
      </div>
    </section>
  );
}

function limitName(window: ServerProviderUsageWindow): string {
  const family = window.label
    .replace(/(?:\s*·)?\s*\b(session|weekly|monthly|5-hour|5 hours|5h)$/i, "")
    .trim();
  const period =
    window.windowDurationMins === 300
      ? t("كل 5 ساعات", "Every 5 hours")
      : window.kind === "weekly"
        ? t("كل أسبوع", "Every week")
        : window.kind === "monthly"
          ? t("كل شهر", "Every month")
          : "";
  return [family, period].filter(Boolean).join(" · ") || window.label;
}

function Limit({
  window,
  colour,
  now,
}: {
  readonly window: ServerProviderUsageWindow;
  readonly colour: string;
  readonly now: number;
}) {
  const pace = paceOf(window, now);
  const low = pace.left < 10;
  return (
    <div>
      <div className="flex items-baseline justify-between gap-3">
        <span className="min-w-0 truncate text-[14px]">{limitName(window)}</span>
        <span className="shrink-0 text-[14px] font-medium tabular-nums">
          {t("المتبقي", "Left")} <bdi dir="ltr">{pace.left}%</bdi>
        </span>
      </div>
      <div aria-hidden className="my-2 h-2 overflow-hidden rounded-full bg-[var(--nish-raised)]">
        <div
          className="h-full rounded-full"
          style={{ width: `${pace.left}%`, background: low ? "#E5604D" : colour }}
        />
      </div>
      <p className="text-[12.5px] leading-5 text-muted-foreground">
        {pace.resetsIn === null
          ? t("لم يُرسل موعد التجدّد", "No renewal time reported")
          : `${t("يتجدّد بعد", "Renews in")} ${span(pace.resetsIn, isArabic)} · ${dayLabel(window.resetsAt!, isArabic, now) === t("اليوم", "Today") ? "" : `${weekday(window.resetsAt!)} `}${clock(window.resetsAt!, isArabic)}`}
      </p>
      {pace.emptyIn !== null ? (
        <p className="mt-0.5 text-[12.5px] leading-5 text-[#B45309] dark:text-[#F5B759]">
          {t(
            `بهذه الوتيرة ينفد بعد ${span(pace.emptyIn, true)}، قبل موعد تجدّده`,
            `At this pace it runs out in ${span(pace.emptyIn, false)}, before it renews`,
          )}
        </p>
      ) : null}
    </div>
  );
}

const weekday = (iso: string) =>
  new Intl.DateTimeFormat(isArabic ? "ar" : "en", { weekday: "long" }).format(Date.parse(iso));

function Total(props: {
  readonly sum: Tally;
  readonly bars: ReadonlyArray<{ readonly at: number; readonly tokens: number }>;
  readonly hourly: boolean;
}) {
  const { sum, bars } = props;
  const peak = Math.max(1, ...bars.map((bar) => bar.tokens));
  const [picked, pick] = useState<number | null>(null);
  const shown = bars.find((bar) => bar.at === picked);
  const at = (ms: number) =>
    new Intl.DateTimeFormat(
      isArabic ? "ar-u-ca-gregory-nu-latn" : "en",
      props.hourly ? { hour: "numeric" } : { weekday: "short", day: "numeric", month: "short" },
    ).format(ms);
  return (
    <div className="nish-card px-4 py-5">
      <p className="flex items-baseline gap-2">
        <span
          dir="ltr"
          className="text-[34px] leading-10 font-semibold tracking-tight tabular-nums"
        >
          {formatTokens(sum.total, "en")}
        </span>
        <span className="text-[14px] text-muted-foreground">{t("توكن", "tokens")}</span>
      </p>
      <p className="mt-1 text-[13.5px] leading-6 text-muted-foreground">
        {replies(sum.replies)} · {span(sum.workMs, isArabic)} {t("من العمل", "of work")}
        {sum.usd === null ? null : (
          <>
            {" · "}
            <bdi dir="ltr">{formatUsd(sum.usd, "en")}</bdi> {t("بأسعار API", "at API prices")}
          </>
        )}
      </p>
      <div className="mt-5 flex h-24 items-end gap-[3px]" dir="ltr">
        {bars.map((bar) => (
          <button
            key={bar.at}
            type="button"
            aria-label={`${at(bar.at)}: ${formatTokens(bar.tokens, "en")}`}
            aria-pressed={picked === bar.at}
            onClick={() => pick(picked === bar.at ? null : bar.at)}
            className="group flex h-full min-w-0 flex-1 touch-manipulation items-end outline-none"
          >
            <span
              className="block w-full rounded-[4px] bg-foreground/25 transition-colors group-hover:bg-foreground/50 group-focus-visible:ring-2 group-focus-visible:ring-foreground/40 group-aria-pressed:bg-foreground"
              style={{ height: bar.tokens > 0 ? `max(4px, ${(bar.tokens / peak) * 100}%)` : "2px" }}
            />
          </button>
        ))}
      </div>
      <div
        dir="ltr"
        className="mt-2 flex justify-between text-[12px] text-[var(--nish-faint)] tabular-nums"
      >
        {shown ? (
          <span className="mx-auto text-foreground">
            <bdi>{at(shown.at)}</bdi> · {formatTokens(shown.tokens, "en")}
          </span>
        ) : (
          <>
            <bdi>{at(bars[0]!.at)}</bdi>
            <bdi>{at(bars.at(-1)!.at)}</bdi>
          </>
        )}
      </div>
      <Parts sum={sum} className="mt-5" />
      {sum.silent > 0 ? (
        <p className="mt-3 text-[12.5px] leading-5 text-[var(--nish-faint)]">
          {t(
            `لم يُرسل المزوّد أرقام ${arabicCount(sum.silent, ["رد واحد", "ردّين", "ردود", "ردًّا"])}، فلم تُحسب هنا.`,
            `${sum.silent} replies came without numbers from their provider and are not counted.`,
          )}
        </p>
      ) : null}
    </div>
  );
}

/** What the tokens were: one bar, then each part with its own number. */
function Parts({ sum, className }: { readonly sum: Tally; readonly className?: string }) {
  const parts = PARTS.filter((part) => sum[part.id] > 0);
  return (
    <div className={className}>
      <div aria-hidden className="flex h-2 gap-0.5 overflow-hidden rounded-full">
        {parts.map((part) => (
          <span
            key={part.id}
            className={part.tone}
            style={{ width: `max(3px, ${(sum[part.id] / sum.total) * 100}%)` }}
          />
        ))}
      </div>
      <dl className="mt-3 grid gap-2">
        {parts.map((part) => (
          <div key={part.id} className="flex items-center gap-2.5 text-[13.5px]">
            <span aria-hidden className={cn("size-2 shrink-0 rounded-full", part.tone)} />
            <dt className="min-w-0 flex-1 truncate text-muted-foreground">
              {part.label}
              {part.id === "output" && sum.reasoning > 0 ? (
                <span className="text-[var(--nish-faint)]">
                  {" "}
                  · {t("منها للتفكير", "thinking")}{" "}
                  <bdi dir="ltr">{formatTokens(sum.reasoning, "en")}</bdi>
                </span>
              ) : null}
            </dt>
            <dd dir="ltr" className="tabular-nums">
              {formatTokens(sum[part.id], "en")}
            </dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

function Share(props: {
  readonly name: string;
  readonly colour?: string | undefined;
  readonly share: number;
  readonly sum: Tally;
  readonly open: boolean;
  readonly onToggle: () => void;
  readonly children: ReactNode;
}) {
  const id = useId();
  const { sum } = props;
  // The provider sent no tokens for any of these replies; a zero would read as free.
  const counted = sum.total > 0;
  const work = [
    [sum.commands, t("الأوامر", "Commands")],
    [sum.edits, t("تعديلات الملفات", "File edits")],
    [sum.searches, t("عمليات البحث", "Searches")],
    [sum.tools, t("الأدوات", "Tools")],
  ] as const;
  return (
    <li>
      <button
        type="button"
        aria-expanded={props.open}
        aria-controls={id}
        onClick={props.onToggle}
        className="block w-full touch-manipulation px-4 py-3 text-start outline-none transition-colors hover:bg-[var(--nish-surface)] focus-visible:bg-[var(--nish-surface)]"
      >
        <span className="flex items-baseline gap-3">
          <span
            className="min-w-0 flex-1 truncate text-[15px] leading-6 font-medium"
            style={props.colour ? { color: props.colour } : undefined}
          >
            <bdi>{props.name}</bdi>
          </span>
          {counted ? (
            <Tokens value={sum.total} />
          ) : (
            <span className="shrink-0 text-[13px] text-[var(--nish-faint)]">
              {t("دون أرقام", "No numbers")}
            </span>
          )}
        </span>
        <span
          aria-hidden
          hidden={!counted}
          className="my-2 block h-1.5 overflow-hidden rounded-full bg-[var(--nish-raised)]"
        >
          <span
            className="block h-full rounded-full bg-foreground/55"
            style={{
              width: `max(4px, ${props.share * 100}%)`,
              ...(props.colour ? { background: props.colour } : {}),
            }}
          />
        </span>
        <span className="flex gap-3 text-[12.5px] leading-5 text-muted-foreground">
          <span className="min-w-0 flex-1 truncate">
            {counted ? (
              <>
                <bdi dir="ltr">{props.share < 0.01 ? "<1" : Math.round(props.share * 100)}%</bdi>{" "}
                ·{" "}
              </>
            ) : null}
            {replies(sum.replies)} · {span(sum.workMs, isArabic)}
          </span>
          {sum.usd === null ? null : <bdi dir="ltr">{formatUsd(sum.usd, "en")}</bdi>}
        </span>
      </button>
      <NishUnfold id={id} open={props.open}>
        <div className="px-4 pt-1 pb-4">
          {counted ? <Parts sum={sum} className="mb-3" /> : null}
          <p className="text-[13px] leading-6 text-muted-foreground">
            {[
              ...(counted
                ? [
                    `${t("متوسط الرد", "Average reply")} \u2066${formatTokens(sum.total / Math.max(1, sum.replies), "en")}\u2069`,
                  ]
                : []),
              ...work.filter(([count]) => count > 0).map(([count, label]) => `${label} ${count}`),
            ].join(" · ")}
          </p>
          <div className="mt-2 border-t border-border pt-2">{props.children}</div>
        </div>
      </NishUnfold>
    </li>
  );
}

/** One level deeper: the chats (or projects) that make up the opened row. */
function Inside(props: {
  readonly turns: ReadonlyArray<PlacedTurn>;
  readonly by: (turn: PlacedTurn) => string;
  readonly name: (key: string) => string;
  readonly rates: ReadonlyMap<string, ModelRate>;
}) {
  const groups = grouped(props.turns, props.by, props.rates);
  return (
    <ul className="grid gap-1.5">
      {groups.slice(0, 6).map((group) => (
        <li key={group.key} className="flex items-baseline gap-3 text-[13.5px] leading-6">
          <span className="min-w-0 flex-1 truncate text-muted-foreground">
            <bdi>{props.name(group.key)}</bdi>
          </span>
          <Tokens value={group.sum.total} className="text-[13.5px] font-normal" />
        </li>
      ))}
    </ul>
  );
}
