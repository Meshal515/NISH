import { useAtomValue } from "@effect/atom-react";
import { useNavigate } from "@tanstack/react-router";
import {
  selectableProviderOptionChoices,
  isReasoningSelect,
  serviceTierSpeed,
  selectedTierSpeed,
} from "@t3tools/client-runtime/model-traits";
import type {
  EnvironmentId,
  ProviderDriverKind,
  ProviderInstanceId,
  ServerProviderUsageLimits,
} from "@t3tools/contracts";
import { PROVIDER_DISPLAY_NAMES } from "@t3tools/contracts";
import { CheckIcon, ChevronUpIcon, PlusIcon, RefreshCwIcon, StarIcon, ZapIcon } from "lucide-react";
import {
  type ReactNode,
  type WheelEvent,
  useEffect,
  useEffectEvent,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";

import {
  useEnvironmentModelPreferences,
  usePersistEnvironmentProviderInstanceMutation,
  useToggleEnvironmentModelFavorite,
} from "../../hooks/useSettings";
import type { AppModelOption } from "../../modelSelection";
import type { ProviderInstanceEntry } from "../../providerInstances";
import { useRefreshProviderModels } from "../../hooks/useRefreshProviderModels";
import { serverEnvironment } from "../../state/server";
import { useAtomCommand } from "../../state/use-atom-command";
import { composerFloatingLayerProps } from "../chat/composerEventScope";
import { ProviderInstanceIcon } from "../chat/ProviderInstanceIcon";
import { useTraitsSelection, type TraitsSelectionInput } from "../chat/TraitsPicker";
import { normalizeProviderAccentColor } from "@t3tools/client-runtime/state/provider-instance-display";
import { effortName } from "./effortNames";
import { paintTrack, skyLevel, type TrackState } from "./spaceTrack";
import { useNishPreferences } from "./preferences";
import { ACCOUNT_COLOURS, accountColour, accountFamily, FAMILY } from "./family";
import { isArabic, nishDir } from "./text";
import { shellText as t } from "./textShell";

// One lightness and a soft chroma, so any two sit well together and read on the sheet's dark surface.
const COLORS = ACCOUNT_COLOURS;
const SHOWN = 5;

const buzz = (pattern: number | number[]) => {
  try {
    navigator.vibrate?.(pattern);
  } catch {
    // no haptics here
  }
};

function windowFamilyTag(
  window: ServerProviderUsageLimits["windows"][number],
): "gemini" | "third_party" | "sonnet" | "opus" | null {
  const hay = `${window.id} ${window.label}`.toLowerCase();
  if (/(^|[^a-z0-9])(3p|claude\s*(&|and)\s*gpt|third[-_ ]?party)([^a-z0-9]|$)/.test(hay))
    return "third_party";
  if (/\bgemini\b/.test(hay)) return "gemini";
  if (/\bsonnet\b/.test(hay)) return "sonnet";
  if (/\bopus\b/.test(hay)) return "opus";
  return null;
}

/**
 * Picks the usage windows that actually govern `model`, avoiding duplicate "Session / Week" rows
 * from unrelated model pools (e.g. Antigravity's separate Gemini vs Claude & GPT buckets).
 */
export function windowsForModel(
  limits: ServerProviderUsageLimits | undefined,
  model: string | null,
): ReadonlyArray<ServerProviderUsageLimits["windows"][number]> {
  const all = (limits?.windows ?? []).filter(
    (window) => !window.modelIds || (model !== null && window.modelIds.includes(model as never)),
  );
  if (all.length <= 1 || !model) return all;
  const lower = model.toLowerCase();
  const isGemini = /gemini|neon|carbon|hydrogen/.test(lower);
  const isThirdParty = /claude|sonnet|opus|haiku|gpt|codex|\bo[134]\b/.test(lower);
  const hasGeminiPool = all.some((w) => windowFamilyTag(w) === "gemini");
  const hasThirdPartyPool = all.some((w) => windowFamilyTag(w) === "third_party");
  if (hasGeminiPool && hasThirdPartyPool) {
    if (isGemini && !isThirdParty) {
      const scoped = all.filter((w) => windowFamilyTag(w) !== "third_party");
      if (scoped.length > 0) return scoped;
    } else if (isThirdParty && !isGemini) {
      const scoped = all.filter((w) => windowFamilyTag(w) !== "gemini");
      if (scoped.length > 0) return scoped;
    }
  }
  const hasSonnetPool = all.some((w) => windowFamilyTag(w) === "sonnet");
  const hasOpusPool = all.some((w) => windowFamilyTag(w) === "opus");
  if (hasSonnetPool || hasOpusPool) {
    const scoped = all.filter((w) => {
      const tag = windowFamilyTag(w);
      if (tag === "sonnet") return lower.includes("sonnet");
      if (tag === "opus") return lower.includes("opus");
      return true;
    });
    if (scoped.length > 0) return scoped;
  }
  return all;
}

/**
 * What is left before the account must wait: its tightest limit that applies to this model. Null when
 * the provider says nothing, or what it said is about a window that has since reset.
 */
export function remaining(
  limits: ServerProviderUsageLimits | undefined,
  model: string | null,
  now = Date.now(),
): number | null {
  const left = windowsForModel(limits, model)
    .filter((window) => !window.resetsAt || Date.parse(String(window.resetsAt)) > now)
    .map((window) => 100 - window.usedPercent);
  return left.length === 0 ? null : Math.max(0, Math.floor(Math.min(...left)));
}

interface Props {
  readonly onClose: () => void;
  readonly environmentId: EnvironmentId;
  readonly entries: ReadonlyArray<ProviderInstanceEntry>;
  readonly modelsByInstance: ReadonlyMap<ProviderInstanceId, ReadonlyArray<AppModelOption>>;
  readonly activeInstanceId: ProviderInstanceId;
  readonly model: string;
  readonly lockedProvider: ProviderDriverKind | null;
  readonly lockedContinuationGroupKey: string | null;
  readonly disabledReason?: (instanceId: ProviderInstanceId, model: string) => string | null;
  readonly onPick: (instanceId: ProviderInstanceId, model: string) => void;
  readonly traits: TraitsSelectionInput | null;
  /** Opened from the model's name, or from the effort beside it. Permissions have their own button. */
  readonly part: "model" | "effort";
}

/** The phone's model picker, rising from the composer: account, model, thinking, modes. */
/** The PC opens the same picker as the phone, as a panel above the composer (kit.css). */
export const nishModelSheetOnPc: boolean = true;

export function NishModelSheet(props: Props) {
  const navigate = useNavigate();
  const layer = composerFloatingLayerProps;
  const [all, setAll] = useState(false);
  const [editing, setEditing] = useState(false);
  const [onlyFavourites, setOnlyFavourites] = useState(false);
  const rail = useRef<HTMLDivElement>(null);

  const allAvailableAccounts = props.entries.filter(
    (entry) =>
      entry.instanceId === props.activeInstanceId ||
      (entry.enabled &&
        entry.isAvailable &&
        (props.modelsByInstance.get(entry.instanceId)?.length ?? 0) > 0),
  );
  const accounts = allAvailableAccounts.filter(
    (entry) =>
      entry.instanceId === props.activeInstanceId ||
      props.lockedProvider === null ||
      (entry.driverKind === props.lockedProvider &&
        (props.lockedContinuationGroupKey === null ||
          entry.continuationGroupKey === props.lockedContinuationGroupKey)),
  );
  const hiddenByLock =
    props.lockedProvider !== null && allAvailableAccounts.length > accounts.length;
  const active = accounts.find((entry) => entry.instanceId === props.activeInstanceId) ?? null;
  const colour = (entry: ProviderInstanceEntry) => accountColour(props.entries, entry);
  const preferences = useEnvironmentModelPreferences(props.environmentId);
  const toggleFavourite = useToggleEnvironmentModelFavorite(props.environmentId);
  const { refresh, refreshing } = useRefreshProviderModels(props.environmentId);
  const favourite = new Set(
    preferences.favorites
      .filter((item) => item.provider === props.activeInstanceId)
      .map((item) => item.model),
  );
  const starredEverywhere = preferences.favorites.flatMap((item) => {
    const entry = accounts.find((account) => account.instanceId === item.provider);
    const option = props.modelsByInstance.get(item.provider)?.find((m) => m.slug === item.model);
    return entry && option ? [{ entry, option }] : [];
  });
  const models = [...(props.modelsByInstance.get(props.activeInstanceId) ?? [])].sort(
    (a, b) => Number(favourite.has(b.slug)) - Number(favourite.has(a.slug)),
  );
  const chosen = models.findIndex((item) => item.slug === props.model);
  const listed =
    all || models.length <= SHOWN + 1
      ? models
      : chosen >= SHOWN
        ? [...models.slice(0, SHOWN - 1), models[chosen]!]
        : models.slice(0, SHOWN);

  // The numbers here decide which account to use, so they are asked for again each time this opens.
  const refreshProviders = useAtomCommand(serverEnvironment.refreshProviders, {
    reportFailure: false,
  });
  const refreshLimits = useEffectEvent(
    () =>
      void refreshProviders({
        environmentId: props.environmentId,
        input: { limitsOnly: true, fresh: true },
      }),
  );
  useEffect(() => refreshLimits(), []);

  const close = useEffectEvent(props.onClose);
  useEffect(() => {
    rail.current?.querySelector("[aria-pressed=true]")?.scrollIntoView({
      block: "nearest",
      inline: "center",
    });
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") close();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const pickAccount = (entry: ProviderInstanceEntry) => {
    const theirs = props.modelsByInstance.get(entry.instanceId) ?? [];
    const next = theirs.find((item) => item.slug === props.model) ?? theirs[0];
    if (!next || props.disabledReason?.(entry.instanceId, next.slug)) return;
    buzz(8);
    setEditing(false);
    setAll(false);
    props.onPick(entry.instanceId, next.slug);
  };

  const groups: Array<{ key: string; entries: ProviderInstanceEntry[] }> = [];
  for (const entry of accounts) {
    const key = providerKey(entry);
    const group = groups.find((item) => item.key === key);
    if (group) group.entries.push(entry);
    else groups.push({ key, entries: [entry] });
  }
  const activeKey = active ? providerKey(active) : null;
  const sameProvider = accounts.filter((entry) => providerKey(entry) === activeKey);

  return createPortal(
    <div {...layer} dir={nishDir} className="fixed inset-0 z-[80]">
      <button
        type="button"
        aria-label={t.back}
        onClick={props.onClose}
        className="absolute inset-0 bg-black/45 duration-200 animate-in fade-in motion-reduce:animate-none"
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label={props.part === "effort" ? t.thinking : t.modelTitle}
        data-part={props.part}
        className="nish-model-sheet absolute inset-x-0 bottom-0 max-h-[88dvh] overflow-y-auto overscroll-contain rounded-t-[28px] border-t border-border bg-background px-4 pt-2 pb-[max(env(safe-area-inset-bottom),1rem)] text-popover-foreground duration-300 ease-out animate-in slide-in-from-bottom [scrollbar-width:none] motion-reduce:animate-none"
      >
        <div
          aria-hidden
          data-nish-grip
          className="mx-auto mb-2 h-1 w-9 rounded-full bg-foreground/15"
        />

        {props.part === "effort" ? (
          props.traits ? (
            <Thinking traits={props.traits} />
          ) : null
        ) : (
          <div className="flex flex-col md:flex-row md:gap-5">
            {props.traits ? (
              <aside
                data-nish-effort-column
                className="hidden w-72 shrink-0 border-e border-foreground/[0.07] pe-5 md:block"
              >
                <Thinking traits={props.traits} vertical />
              </aside>
            ) : null}
            <div className="min-w-0 flex-1">
              <Section
                title={isArabic ? "المزوّد" : "Provider"}
                end={
                  <button
                    type="button"
                    disabled={refreshing}
                    aria-label={isArabic ? "حدّث قائمة النماذج" : "Refresh models"}
                    title={isArabic ? "حدّث قائمة النماذج" : "Refresh models"}
                    onClick={() =>
                      void refresh(onlyFavourites ? undefined : props.activeInstanceId)
                    }
                    className="grid size-8 place-items-center rounded-full text-muted-foreground outline-none transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-foreground/30 disabled:text-foreground"
                  >
                    <RefreshCwIcon
                      aria-hidden
                      className={refreshing ? "size-4 animate-spin" : "size-4"}
                    />
                  </button>
                }
                beside={
                  <button
                    type="button"
                    aria-pressed={onlyFavourites}
                    aria-label={isArabic ? "النماذج المفضلة" : "Favourite models"}
                    onClick={() => setOnlyFavourites(!onlyFavourites)}
                    className="nish-favourites flex h-7 items-center gap-1 rounded-full px-2.5 text-xs font-medium tracking-normal text-muted-foreground outline-none transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-foreground/30"
                  >
                    <StarIcon
                      aria-hidden
                      className={onlyFavourites ? "size-3.5 fill-current" : "size-3.5"}
                    />
                    <span>{isArabic ? "المفضلة" : "Favourites"}</span>
                    {starredEverywhere.length > 0 ? (
                      <span className="tabular-nums opacity-70">{starredEverywhere.length}</span>
                    ) : null}
                  </button>
                }
              >
                <div
                  ref={rail}
                  className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none] md:mx-0 md:flex-wrap md:px-0"
                >
                  {groups.map((group) => {
                    const on = !onlyFavourites && group.key === activeKey;
                    const lead =
                      group.entries.find((entry) => entry.instanceId === props.activeInstanceId) ??
                      group.entries[0]!;
                    return (
                      <button
                        key={group.key}
                        type="button"
                        aria-pressed={on}
                        onClick={() => {
                          setOnlyFavourites(false);
                          if (group.key !== activeKey) pickAccount(lead);
                        }}
                        className="nish-provider flex h-11 shrink-0 items-center gap-2 rounded-xl px-3.5 text-[14px] font-medium text-muted-foreground outline-none transition-colors duration-150 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-foreground/30 aria-pressed:text-foreground"
                      >
                        <ProviderInstanceIcon
                          driverKind={lead.driverKind}
                          displayName={lead.displayName}
                          acpRegistryAgentId={lead.acpRegistryAgentId}
                          acpRegistryIconUrl={lead.acpRegistryIconUrl}
                          showBadge={false}
                          iconClassName="size-4"
                        />
                        <span dir="auto">{providerName(lead)}</span>
                      </button>
                    );
                  })}
                  <button
                    type="button"
                    onClick={() => {
                      props.onClose();
                      void navigate({ to: "/welcome" });
                    }}
                    className="flex h-11 shrink-0 items-center gap-1.5 rounded-xl px-3 text-[13px] font-medium text-muted-foreground transition-colors hover:text-foreground"
                  >
                    <PlusIcon aria-hidden className="size-4 shrink-0" />
                    <span>{t.addAccount}</span>
                  </button>
                </div>
                {hiddenByLock ? (
                  <p className="px-1 pt-1.5 text-[11.5px] leading-4 text-muted-foreground">
                    {isArabic
                      ? "يمكن التبديل إلى الحسابات الأخرى فور انتهاء الرد الحالي."
                      : "Other connected accounts can be selected once the active reply finishes."}
                  </p>
                ) : null}
              </Section>

              {onlyFavourites ? (
                <Section title={isArabic ? "النماذج المفضلة" : "Favourite models"}>
                  {starredEverywhere.length === 0 ? (
                    <p className="rounded-2xl bg-foreground/[0.04] px-4 py-5 text-sm text-muted-foreground">
                      {isArabic
                        ? "اضغط النجمة بجانب أي نموذج ليظهر هنا."
                        : "Tap the star beside any model to keep it here."}
                    </p>
                  ) : (
                    <div className="nish-sheet-group overflow-hidden rounded-2xl">
                      {starredEverywhere.map(({ entry, option }) => {
                        const on =
                          entry.instanceId === props.activeInstanceId &&
                          option.slug === props.model;
                        return (
                          <div
                            key={`${entry.instanceId}:${option.slug}`}
                            className="flex items-center [&:not(:last-child)]:border-b [&:not(:last-child)]:border-foreground/[0.06]"
                          >
                            <button
                              type="button"
                              aria-pressed={on}
                              onClick={() => {
                                if (on) return;
                                buzz(8);
                                props.onPick(entry.instanceId, option.slug);
                              }}
                              className="flex h-12 min-w-0 flex-1 items-center gap-3 ps-4 text-start text-[15px] text-foreground/75 outline-none focus-visible:bg-foreground/5 aria-pressed:font-medium aria-pressed:text-foreground"
                            >
                              <ProviderInstanceIcon
                                driverKind={entry.driverKind}
                                displayName={entry.displayName}
                                acpRegistryAgentId={entry.acpRegistryAgentId}
                                acpRegistryIconUrl={entry.acpRegistryIconUrl}
                                showBadge={false}
                                iconClassName="size-4"
                              />
                              <span dir="ltr" className="truncate">
                                {option.name}
                              </span>
                              <span
                                dir="auto"
                                className="truncate text-xs"
                                style={{ color: colour(entry) }}
                              >
                                {entry.displayName}
                              </span>
                              {on ? (
                                <CheckIcon
                                  aria-hidden
                                  className="ms-auto size-4 shrink-0 text-foreground"
                                />
                              ) : null}
                            </button>
                            <button
                              type="button"
                              aria-pressed
                              aria-label={
                                isArabic
                                  ? `أزل ${option.name} من المفضلة`
                                  : `Remove ${option.name} from favourites`
                              }
                              onClick={() => void toggleFavourite(entry.instanceId, option.slug)}
                              className="grid size-12 shrink-0 place-items-center text-foreground outline-none"
                            >
                              <StarIcon aria-hidden className="size-4 fill-current" />
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </Section>
              ) : null}
              {!onlyFavourites && sameProvider.length > 1 ? (
                <Section title={isArabic ? "الحساب" : "Account"}>
                  <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none] md:mx-0 md:flex-wrap md:px-0">
                    {sameProvider.map((entry) => {
                      const left = remaining(
                        entry.snapshot.usageLimits,
                        entry.instanceId === props.activeInstanceId ? props.model : null,
                      );
                      const on = entry.instanceId === props.activeInstanceId;
                      return (
                        <button
                          key={entry.instanceId}
                          type="button"
                          aria-pressed={on}
                          onClick={() => pickAccount(entry)}
                          className="nish-account flex h-11 shrink-0 items-center gap-2 rounded-xl px-3 text-start outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-foreground/30"
                        >
                          <span
                            dir="auto"
                            className="truncate text-[14px] font-medium"
                            style={{ color: colour(entry) }}
                          >
                            {entry.displayName}
                          </span>
                          {left !== null ? (
                            <span className="text-[12px] text-muted-foreground tabular-nums">
                              {left}%
                            </span>
                          ) : null}
                        </button>
                      );
                    })}
                  </div>
                </Section>
              ) : null}
              {active && !onlyFavourites ? (
                <AccountLine
                  environmentId={props.environmentId}
                  entry={active}
                  model={props.model}
                  editing={editing}
                  onEditing={setEditing}
                  colour={colour(active)}
                />
              ) : null}

              {onlyFavourites ? null : (
                <Section title={t.modelTitle}>
                  <div className="nish-sheet-group overflow-hidden rounded-2xl">
                    {listed.map((item) => {
                      const on = item.slug === props.model;
                      const starred = favourite.has(item.slug);
                      const reason =
                        props.disabledReason?.(props.activeInstanceId, item.slug) ?? null;
                      return (
                        <div
                          key={item.slug}
                          className="flex items-center [&:not(:last-child)]:border-b [&:not(:last-child)]:border-foreground/[0.06]"
                        >
                          <button
                            type="button"
                            aria-pressed={on}
                            disabled={reason !== null}
                            title={reason ?? undefined}
                            onClick={() => {
                              if (on) return;
                              buzz(8);
                              props.onPick(props.activeInstanceId, item.slug);
                            }}
                            className="flex h-12 min-w-0 flex-1 items-center gap-3 ps-4 text-[15px] text-foreground/75 outline-none transition-colors duration-150 focus-visible:bg-foreground/5 disabled:opacity-40 aria-pressed:font-medium aria-pressed:text-foreground"
                          >
                            <span dir="ltr" className="truncate">
                              {item.name}
                            </span>
                            {on ? (
                              <CheckIcon aria-hidden className="size-4 shrink-0 text-foreground" />
                            ) : null}
                          </button>
                          <button
                            type="button"
                            aria-pressed={starred}
                            aria-label={
                              starred
                                ? isArabic
                                  ? `أزل ${item.name} من المفضلة`
                                  : `Remove ${item.name} from favourites`
                                : isArabic
                                  ? `أضف ${item.name} إلى المفضلة`
                                  : `Add ${item.name} to favourites`
                            }
                            onClick={() => {
                              buzz(6);
                              void toggleFavourite(props.activeInstanceId, item.slug);
                            }}
                            className="grid size-12 shrink-0 place-items-center text-muted-foreground/60 outline-none transition-colors hover:text-foreground focus-visible:text-foreground aria-pressed:text-foreground"
                          >
                            <StarIcon
                              aria-hidden
                              className={starred ? "size-4 fill-current" : "size-4"}
                            />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                  {models.length > listed.length || all ? (
                    <button
                      type="button"
                      onClick={() => setAll(!all)}
                      className="mt-1 h-9 px-1 text-[13px] text-muted-foreground"
                    >
                      {all ? t.fewerModels : `${t.allModels} (${models.length})`}
                    </button>
                  ) : null}
                </Section>
              )}
            </div>
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
}

function providerKey(entry: ProviderInstanceEntry): string {
  return `${entry.driverKind}:${entry.acpRegistryAgentId ?? ""}`;
}

function providerName(entry: ProviderInstanceEntry): string {
  const name = PROVIDER_DISPLAY_NAMES[entry.driverKind];
  return entry.acpRegistryAgentId || !name || name === "ACP Registry" ? entry.displayName : name;
}

function Section(props: {
  readonly title: string;
  readonly beside?: ReactNode;
  readonly end?: ReactNode;
  readonly children: ReactNode;
}) {
  return (
    <section className="pt-3">
      <h3 className="mb-2 flex items-center justify-between px-1 text-[12px] font-medium tracking-wide text-muted-foreground">
        <span className="flex items-center gap-2">
          <span>{props.title}</span>
          {props.beside}
        </span>
        {props.end}
      </h3>
      {props.children}
    </section>
  );
}

const WINDOW: Record<string, [string, string]> = {
  session: ["الجلسة", "Session"],
  weekly: ["الأسبوع", "Week"],
  monthly: ["الشهر", "Month"],
  other: ["حد آخر", "Other"],
};

/** Formats a concise, deduplicated limit label for one usage window. */
export function formatLimitWindowLabel(
  window: ServerProviderUsageLimits["windows"][number],
  hasDuplicateKind: boolean,
  arabic: boolean,
): string {
  const base = WINDOW[window.kind]?.[arabic ? 0 : 1] ?? window.label;
  if (!hasDuplicateKind) return base;
  const tag = windowFamilyTag(window);
  if (tag === "gemini") return `Gemini · ${base}`;
  if (tag === "third_party") return `Claude/GPT · ${base}`;
  if (tag === "sonnet") return `Sonnet · ${base}`;
  if (tag === "opus") return `Opus · ${base}`;
  const cleaned = window.label.trim();
  return cleaned && cleaned.toLowerCase() !== base.toLowerCase() ? cleaned : base;
}

/** Each limit by name, when it was read, and plainly when there is nothing to show. */
function LimitWords(props: {
  readonly limits: ServerProviderUsageLimits | undefined;
  readonly model: string;
}) {
  const now = Date.now();
  const limits = props.limits;
  const windows = windowsForModel(limits, props.model);
  const quiet = limits?.needsUsageAccess
    ? isArabic
      ? "اسمح بقراءة الاستهلاك من صفحة الاستهلاك"
      : "Allow usage reading on the Usage page"
    : isArabic
      ? "الحصة غير متاحة الآن"
      : "Limits unavailable right now";
  if (windows.length === 0) return <>{` · ${quiet}`}</>;
  const minutes = Math.max(0, Math.round((now - Date.parse(String(limits!.checkedAt))) / 60_000));
  const age = isArabic
    ? minutes < 1
      ? "حُدّث الآن"
      : minutes < 60
        ? `حُدّث قبل ${minutes} د`
        : `حُدّث قبل ${Math.round(minutes / 60)} س`
    : minutes < 1
      ? "updated now"
      : minutes < 60
        ? `updated ${minutes}m ago`
        : `updated ${Math.round(minutes / 60)}h ago`;
  const kindCounts = new Map<string, number>();
  for (const w of windows) kindCounts.set(w.kind, (kindCounts.get(w.kind) ?? 0) + 1);
  const seen = new Set<string>();
  const parts: string[] = [];
  for (const window of windows) {
    const reset = window.resetsAt !== undefined && Date.parse(String(window.resetsAt)) <= now;
    const name = formatLimitWindowLabel(window, (kindCounts.get(window.kind) ?? 0) > 1, isArabic);
    const value = reset
      ? isArabic
        ? "تجدّدت"
        : "reset"
      : `${Math.floor(100 - window.usedPercent)}%`;
    const entry = `${name} ${value}`;
    if (seen.has(entry)) continue;
    seen.add(entry);
    parts.push(` · ${entry}`);
  }
  return (
    <>
      {parts.join("")}
      {` · ${age}`}
    </>
  );
}

/** Which agent this account is, what it has left, and its name and colour. */
function AccountLine(props: {
  environmentId: EnvironmentId;
  entry: ProviderInstanceEntry;
  model: string;
  editing: boolean;
  onEditing: (editing: boolean) => void;
  colour: string;
}) {
  const config = useAtomValue(serverEnvironment.configValueAtom(props.environmentId));
  const persist = usePersistEnvironmentProviderInstanceMutation(props.environmentId);
  const save = (change: { displayName?: string; accentColor?: string }) => {
    if (!config) return;
    const instance = config.settings.providerInstances[props.entry.instanceId] ?? {
      driver: props.entry.driverKind,
    };
    void persist({
      operation: "upsert",
      instanceId: props.entry.instanceId,
      instance: { ...instance, ...change },
    });
  };
  return (
    <>
      <div className="flex items-center justify-between gap-2 px-1 pt-1 text-xs text-muted-foreground">
        <span className="min-w-0 leading-5 text-pretty">
          {accountName(props.entry) === props.entry.displayName
            ? isArabic
              ? "الحصة"
              : "Limits"
            : accountName(props.entry)}
          <LimitWords limits={props.entry.snapshot.usageLimits} model={props.model} />
        </span>
        <button
          type="button"
          aria-expanded={props.editing}
          onClick={() => props.onEditing(!props.editing)}
          className="h-8 shrink-0 px-1 text-foreground/80"
        >
          {t.nameAndColour}
        </button>
      </div>
      {props.editing ? (
        <div className="py-2.5">
          <input
            dir="auto"
            maxLength={14}
            defaultValue={props.entry.displayName}
            aria-label={t.nameAndColour}
            onBlur={(event) => {
              const value = event.target.value.trim();
              if (value && value !== props.entry.displayName) save({ displayName: value });
            }}
            onKeyDown={(event) => {
              if (event.key === "Enter") event.currentTarget.blur();
            }}
            className="mb-2.5 w-full rounded-xl bg-[var(--nish-raised)] px-3 py-2.5 text-base outline-none"
          />
          <div className="flex justify-between">
            {COLORS.map((c) => (
              <button
                key={c}
                type="button"
                aria-label={c}
                aria-pressed={props.colour === c}
                onClick={() => save({ accentColor: c })}
                className="size-7 rounded-full aria-pressed:ring-2 aria-pressed:ring-foreground aria-pressed:ring-offset-2 aria-pressed:ring-offset-popover"
                style={{ background: c }}
              />
            ))}
          </div>
        </div>
      ) : null}
    </>
  );
}

function levelName(level: { readonly id: string; readonly label: string } | undefined): string {
  return level ? effortName(level.id, level.label) : "";
}

function accountName(entry: ProviderInstanceEntry): string {
  const family = accountFamily({
    driver: entry.driverKind,
    instanceId: entry.instanceId,
    displayName: entry.displayName,
  });
  return family ? FAMILY[family].name : entry.displayName;
}

/** At most seven levels show at once; a longer scale scrolls, so the sheet never grows with it. */
const SHOWN_LEVELS = 7;
const BARS = [0, 1, 2, 3, 4] as const;

function Thinking(props: { traits: TraitsSelectionInput; vertical?: boolean }) {
  const traits = useTraitsSelection(props.traits);
  const { effortStyle } = useNishPreferences();
  if (traits.modelIsUnavailable) return null;
  const selects = traits.selectDescriptors;
  const toggles = traits.booleanDescriptors;
  const effort = selects.find(isReasoningSelect) ?? null;
  const levels = effort ? selectableProviderOptionChoices(effort) : [];
  const ultrathinkOffered = effort?.options.some((option) => option.id === "ultrathink") ?? false;
  const ultrathink = traits.ultrathinkPromptControlled;
  const value = effort ? traits.selectValue(effort) : "";
  const index = ultrathink
    ? levels.length - 1
    : Math.max(
        0,
        levels.findIndex((option) => option.id === value),
      );
  const fastToggle = toggles.find((item) => item.id === "fastMode") ?? null;
  const ultracode = toggles.find((item) => item.id === "ultracode") ?? null;
  const tier = selects.find((item) => item.id === "serviceTier") ?? null;
  const others = selects.filter((item) => item !== effort && item !== tier);
  const extras = toggles.filter((item) => item !== fastToggle && item !== ultracode);
  const red = ultracode?.currentValue === true;
  const tierValue = tier ? traits.selectValue(tier) : "";
  const fastBoolean = fastToggle ? traits.booleanValue(fastToggle) : false;
  const tierSpeed = tier ? selectedTierSpeed(tier, tierValue) : null;
  const fast = fastBoolean || tierSpeed !== null;
  const set = (i: number) => {
    const next = levels[Math.max(0, Math.min(levels.length - 1, i))];
    if (!effort || !next || next.id === value) return;
    buzz(i === levels.length - 1 ? [18, 40, 28, 30, 70] : 8);
    traits.changeSelect(effort, next.id);
  };
  // A "Fast" service tier is a mode like the Fast toggle: one switch, not a two-button choice.
  const tierChoices = tier ? selectableProviderOptionChoices(tier) : [];
  const tierFast = tierChoices.find((option) => serviceTierSpeed(option) === "Fast") ?? null;
  const tierUsual =
    tierChoices.find(
      (option) =>
        !serviceTierSpeed(option) && ["default", "standard", "normal"].includes(option.id),
    ) ?? null;
  const tierAsMode =
    !fastToggle &&
    tier !== null &&
    tierFast !== null &&
    tierUsual !== null &&
    tierChoices.length === 2;
  const modes: Array<{
    id: string;
    title: string;
    hint: string;
    on: boolean;
    tone?: "fast" | "red";
    flip: () => void;
  }> = [];
  if (fastToggle)
    modes.push({
      id: "fast",
      title: t.fast,
      hint: isArabic
        ? "ردود أسرع واستهلاك أعلى. بعض الاشتراكات تحسبه رصيدًا إضافيًا."
        : "Quicker replies, higher usage. Some plans bill it as extra usage.",
      on: fastBoolean,
      tone: "fast",
      flip: () => {
        buzz(8);
        traits.changeBoolean(fastToggle.id, !fastBoolean);
      },
    });
  if (tierAsMode && tier && tierFast && tierUsual)
    modes.push({
      id: "tier-fast",
      title: t.fast,
      hint: isArabic ? "ردود أسرع، وتستهلك حصتك أسرع." : "Quicker replies; uses your quota faster.",
      on: fast,
      tone: "fast",
      flip: () => {
        buzz(8);
        traits.changeSelect(tier, fast ? tierUsual.id : tierFast.id);
      },
    });
  if (ultrathinkOffered && effort)
    modes.push({
      id: "ultrathink",
      title: t.ultrathink,
      hint: isArabic ? "أعلى تفكير لهذه الرسالة." : "The deepest thinking for this message.",
      on: ultrathink,
      flip: () => {
        buzz(8);
        const usual = levels.find((option) => option.isDefault) ?? levels[0];
        traits.changeSelect(effort, ultrathink && usual ? usual.id : "ultrathink");
      },
    });
  if (ultracode)
    modes.push({
      id: "ultracode",
      title: t.ultracode,
      hint: isArabic
        ? "ينظّم عمل الوكيل بخطوات ومراجعة. أبطأ وأدق."
        : "Plans, works and reviews in steps. Slower, more thorough.",
      on: red,
      tone: "red",
      flip: () => {
        buzz(red ? 8 : [18, 40, 28, 30, 70]);
        traits.changeBoolean(ultracode.id, !red);
      },
    });
  for (const item of extras)
    modes.push({
      id: item.id,
      title: item.label,
      hint: "",
      on: item.currentValue === true,
      flip: () => traits.changeBoolean(item.id, item.currentValue !== true),
    });
  return (
    <>
      {effort && levels.length > 1 ? (
        <section className="pt-4">
          <h3 className="mb-2 flex items-center justify-between px-1 text-[12px] font-medium tracking-wide text-muted-foreground">
            <span>{t.thinking}</span>
            <span dir="auto" className="text-[14px] font-semibold tracking-normal text-foreground">
              {red ? t.ultracode : ultrathink ? t.ultrathink : levelName(levels[index])}
            </span>
          </h3>
          {effortStyle === "track" ? (
            <EffortTrack
              label={t.thinking}
              text={levelName(levels[index])}
              state={{ count: levels.length, index, fast, red }}
              onSet={set}
              vertical={props.vertical === true}
            />
          ) : (
            <div
              role="radiogroup"
              aria-label={t.thinking}
              data-nish-effort-list
              className="flex flex-col-reverse gap-0.5 overflow-y-auto overscroll-contain"
              style={{ maxHeight: `${SHOWN_LEVELS * 2.875}rem` }}
            >
              {levels.map((option, i) => {
                const checked = !ultrathink && !red && i === index;
                return (
                  <button
                    key={option.id}
                    type="button"
                    role="radio"
                    aria-checked={checked}
                    ref={checked ? (row) => row?.scrollIntoView({ block: "nearest" }) : undefined}
                    onClick={() => set(i)}
                    className="flex h-11 items-center justify-between gap-3 rounded-xl px-3 text-[15px] text-foreground/70 outline-none transition-colors duration-150 hover:bg-foreground/[0.04] focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-foreground/30 aria-checked:bg-foreground/[0.07] aria-checked:font-medium aria-checked:text-foreground"
                  >
                    <span dir="auto">{levelName(option)}</span>
                    <span aria-hidden className="flex items-end gap-0.5">
                      {BARS.map((bar) => (
                        <span
                          key={bar}
                          className={`w-1 rounded-full ${bar <= Math.round(((i + 1) / levels.length) * BARS.length) - 1 ? "bg-current" : "bg-foreground/15"}`}
                          style={{ height: `${6 + bar * 3}px` }}
                        />
                      ))}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </section>
      ) : null}

      {modes.length > 0 ? (
        <section className="pt-4">
          <h3 className="mb-2 px-1 text-[12px] font-medium tracking-wide text-muted-foreground">
            {isArabic ? "الأوضاع" : "Modes"}
          </h3>
          <div className="nish-sheet-group overflow-hidden rounded-2xl">
            {modes.map((mode) => (
              <button
                key={mode.id}
                type="button"
                role="switch"
                aria-checked={mode.on}
                data-nish-mode={mode.id}
                onClick={mode.flip}
                className="flex min-h-14 w-full items-center gap-3 px-4 py-2.5 text-start outline-none focus-visible:bg-foreground/5 [&:not(:last-child)]:border-b [&:not(:last-child)]:border-foreground/[0.06]"
              >
                {mode.tone === "fast" ? (
                  <ZapIcon
                    aria-hidden
                    className={
                      mode.on
                        ? "size-5 shrink-0 fill-current text-amber-500"
                        : "size-5 shrink-0 text-muted-foreground"
                    }
                  />
                ) : null}
                <span className="min-w-0 flex-1">
                  <span dir="auto" className="block text-[15px] text-foreground">
                    {mode.title}
                  </span>
                  {mode.hint ? (
                    <span className="block text-[12px] leading-4 text-muted-foreground">
                      {mode.hint}
                    </span>
                  ) : null}
                </span>
                <span
                  aria-hidden
                  data-on={mode.on || undefined}
                  data-tone={mode.tone}
                  className="nish-toggle relative h-[26px] w-[44px] shrink-0 rounded-full transition-colors duration-200"
                >
                  <span className="nish-toggle-thumb absolute top-[3px] size-5 rounded-full bg-background shadow-sm transition-[inset-inline-start] duration-200" />
                </span>
              </button>
            ))}
          </div>
        </section>
      ) : null}

      {[...(tier && !tierAsMode ? [tier] : []), ...others].map((item) => {
        const choices = selectableProviderOptionChoices(item);
        if (choices.length < 2) return null;
        return (
          <section key={item.id} className="pt-4">
            <h3 className="mb-2 px-1 text-[12px] font-medium tracking-wide text-muted-foreground">
              {item.label}
            </h3>
            <div
              dir="ltr"
              role="radiogroup"
              aria-label={item.label}
              className="nish-segment flex rounded-[14px] p-1"
            >
              {choices.map((option) => (
                <button
                  key={option.id}
                  type="button"
                  role="radio"
                  aria-checked={option.id === traits.selectValue(item)}
                  onClick={() => {
                    buzz(8);
                    traits.changeSelect(item, option.id);
                  }}
                  className="h-9 min-w-0 flex-1 truncate rounded-[10px] px-2 text-[13px] text-muted-foreground outline-none transition-[background-color,color] duration-200 aria-checked:bg-background aria-checked:font-medium aria-checked:text-foreground aria-checked:shadow-sm focus-visible:ring-2 focus-visible:ring-foreground/30"
                >
                  {option.label}
                </button>
              ))}
            </div>
          </section>
        );
      })}
    </>
  );
}

function EffortTrack(props: {
  label: string;
  text: string;
  state: TrackState;
  onSet: (index: number) => void;
  /** On the PC it stands upright beside the models, the lightest level at the bottom. */
  vertical?: boolean;
}) {
  const gesture = useRef<{ x: number; y: number; drag: boolean } | null>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const state = useRef(props.state);
  const still =
    typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
  const all = props.state.count;
  const shown = Math.min(all, SHOWN_LEVELS);
  // A long scale shows ten bars at a time; the arrows or the wheel move along it, and the chosen bar stays in view.
  const [wanted, setWanted] = useState(0);
  const start = Math.min(
    Math.max(wanted, props.state.index - shown + 1, 0),
    props.state.index,
    all - shown,
  );
  const count = shown;
  const index = props.state.index - start;
  const { fast, red } = props.state;
  const sky = skyLevel(props.state.index, all);
  useEffect(() => {
    state.current = { count, index, fast, red, sky };
  }, [count, index, fast, red, sky]);
  const slide = (by: number) => setWanted(Math.min(Math.max(start + by, 0), all - shown));
  useEffect(() => {
    if (!canvas.current) return;
    return paintTrack(canvas.current, () => state.current, still);
    // A still picture has to be painted again after every change.
  }, [still, still ? `${count}.${index}.${fast}.${red}.${sky}` : ""]);
  const pick = (clientX: number, clientY: number) => {
    const box = canvas.current?.getBoundingClientRect();
    if (!box) return;
    props.onSet(
      start +
        Math.floor(
          (props.vertical
            ? (box.bottom - clientY) / box.height
            : (box.right - clientX) / box.width) * count,
        ),
    );
  };
  const track = (
    <canvas
      ref={canvas}
      tabIndex={0}
      role="slider"
      aria-label={props.label}
      aria-valuemin={0}
      aria-valuemax={all - 1}
      aria-valuenow={props.state.index}
      aria-valuetext={props.text}
      className="block h-14 w-full cursor-pointer touch-pan-y select-none outline-none focus-visible:ring-2 focus-visible:ring-white/40"
      // A finger that lands here on its way up or down the sheet only scrolls. A tap picks on release,
      // and a sideways drag picks as it goes.
      onPointerDown={(event) => {
        gesture.current = { x: event.clientX, y: event.clientY, drag: false };
      }}
      onPointerMove={(event) => {
        const from = gesture.current;
        if (!from) return;
        const across = Math.abs(event.clientX - from.x);
        const along = Math.abs(event.clientY - from.y);
        const dx = props.vertical ? along : across;
        const dy = props.vertical ? across : along;
        if (!from.drag) {
          if (dy > 8 && dy >= dx) gesture.current = null;
          if (dx <= 10 || dx < dy * 1.5) return;
          from.drag = true;
          event.currentTarget.setPointerCapture(event.pointerId);
        }
        pick(event.clientX, event.clientY);
      }}
      onPointerUp={(event) => {
        const from = gesture.current;
        gesture.current = null;
        if (from && !from.drag && Math.hypot(event.clientX - from.x, event.clientY - from.y) < 8)
          pick(event.clientX, event.clientY);
      }}
      onPointerCancel={() => {
        gesture.current = null;
      }}
      onKeyDown={(event) => {
        const step = { ArrowLeft: 1, ArrowUp: 1, ArrowRight: -1, ArrowDown: -1 }[event.key];
        if (step) {
          event.preventDefault();
          props.onSet(props.state.index + step);
        }
      }}
    />
  );
  const more = (by: 1 | -1) =>
    shown < all ? (
      <button
        type="button"
        disabled={by > 0 ? start + shown >= all : start <= 0}
        aria-label={
          by > 0
            ? isArabic
              ? "مستويات أعلى"
              : "Higher levels"
            : isArabic
              ? "مستويات أدنى"
              : "Lower levels"
        }
        onClick={() => slide(by * shown)}
        className="grid size-9 shrink-0 place-items-center rounded-full text-muted-foreground outline-none transition-opacity hover:text-foreground focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-foreground/30 disabled:opacity-25"
      >
        <ChevronUpIcon
          aria-hidden
          className={`size-4 ${props.vertical ? (by > 0 ? "" : "rotate-180") : by > 0 ? "-rotate-90" : "rotate-90"}`}
        />
      </button>
    ) : null;
  const onWheel = (event: WheelEvent) => {
    if (shown >= all || event.deltaY === 0) return;
    slide(event.deltaY < 0 ? 1 : -1);
  };
  return props.vertical ? (
    <div className="flex flex-col items-center gap-1" onWheel={onWheel}>
      {more(1)}
      <div data-nish-track-upright className="relative mx-auto h-64 w-14">
        {track}
      </div>
      {more(-1)}
      {shown < all ? (
        <span className="text-xs text-muted-foreground tabular-nums">
          {isArabic ? `${props.state.index + 1} من ${all}` : `${props.state.index + 1} of ${all}`}
        </span>
      ) : null}
    </div>
  ) : shown < all ? (
    <div dir="ltr" className="flex items-center gap-1" onWheel={onWheel}>
      {more(1)}
      <div className="min-w-0 flex-1">{track}</div>
      {more(-1)}
    </div>
  ) : (
    track
  );
}
