import { useAtomValue } from "@effect/atom-react";
import { useNavigate } from "@tanstack/react-router";
import { selectableProviderOptionChoices, isReasoningSelect } from "@t3tools/client-runtime/model-traits";
import type {
  EnvironmentId,
  ProviderDriverKind,
  ProviderInstanceId,
  RuntimeMode,
} from "@t3tools/contracts";
import { CheckIcon } from "lucide-react";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { createPortal } from "react-dom";

import { usePersistEnvironmentProviderInstanceMutation } from "../../hooks/useSettings";
import type { AppModelOption } from "../../modelSelection";
import type { ProviderInstanceEntry } from "../../providerInstances";
import { serverEnvironment } from "../../state/server";
import { useComposerMenuProps } from "../chat/composerEventScope";
import type { RuntimeModeOption } from "../chat/ComposerFooterControls";
import { ProviderInstanceIcon } from "../chat/ProviderInstanceIcon";
import { useTraitsSelection, type TraitsSelectionInput } from "../chat/TraitsPicker";
import { paintTrack, type TrackState } from "./spaceTrack";
import { accountFamily, FAMILY } from "./family";
import { isArabic, nishDir } from "./text";
import { shellText as t } from "./textShell";

const COLORS = [
  "#ff8a65",
  "#64b5f6",
  "#b39ddb",
  "#81c784",
  "#ffd54f",
  "#f06292",
  "#4dd0e1",
  "#aed581",
];
const SHOWN = 5;

const buzz = (pattern: number | number[]) => {
  try {
    navigator.vibrate?.(pattern);
  } catch {
    // no haptics here
  }
};

/** What is left of the account's shortest window, or null when the provider does not say. */
function remaining(entry: ProviderInstanceEntry): number | null {
  const windows = entry.snapshot.usageLimits?.windows ?? [];
  const window = windows.find((item) => item.kind === "session") ?? windows[0];
  return window ? Math.round(100 - window.usedPercent) : null;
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
  readonly runtimeMode: RuntimeMode;
  readonly runtimeModeOptions: ReadonlyArray<RuntimeModeOption>;
  readonly onRuntimeModeChange: (mode: RuntimeMode) => void;
}

/** The phone's model picker: accounts as quota rings, their models, then how hard to think. */
export function NishModelSheet(props: Props) {
  const navigate = useNavigate();
  const layer = useComposerMenuProps();
  const [all, setAll] = useState(false);
  const [editing, setEditing] = useState(false);
  const [access, setAccess] = useState(false);
  const rail = useRef<HTMLDivElement>(null);

  const accounts = props.entries.filter(
    (entry) =>
      entry.enabled &&
      entry.isAvailable &&
      (props.modelsByInstance.get(entry.instanceId)?.length ?? 0) > 0 &&
      (props.lockedProvider === null ||
        (entry.driverKind === props.lockedProvider &&
          (props.lockedContinuationGroupKey === null ||
            entry.continuationGroupKey === props.lockedContinuationGroupKey))),
  );
  const active = accounts.find((entry) => entry.instanceId === props.activeInstanceId) ?? null;
  const colour = (entry: ProviderInstanceEntry) =>
    entry.accentColor ?? COLORS[Math.max(0, accounts.indexOf(entry)) % COLORS.length]!;
  const models = props.modelsByInstance.get(props.activeInstanceId) ?? [];
  const chosen = models.findIndex((item) => item.slug === props.model);
  const listed =
    all || models.length <= SHOWN + 1
      ? models
      : chosen >= SHOWN
        ? [...models.slice(0, SHOWN - 1), models[chosen]!]
        : models.slice(0, SHOWN);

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

  return createPortal(
    <div {...layer} dir={nishDir} className="fixed inset-0 z-[80]">
      <button
        type="button"
        aria-label={t.back}
        onClick={props.onClose}
        className="absolute inset-0 bg-black/60 duration-200 animate-in fade-in motion-reduce:animate-none"
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label={t.modelTitle}
        className="absolute inset-x-0 top-0 max-h-[92dvh] overflow-y-auto overscroll-contain rounded-b-[28px] border-b border-white/10 bg-[#0f0e0c] px-4 pt-[max(env(safe-area-inset-top),0.75rem)] pb-3 text-[#f4f1e9] duration-300 ease-out animate-in slide-in-from-top [scrollbar-width:none] motion-reduce:animate-none"
      >
        <div ref={rail} className="flex gap-1.5 overflow-x-auto py-1.5 [scrollbar-width:none]">
          {accounts.map((entry) => {
            const left = remaining(entry);
            const on = entry.instanceId === props.activeInstanceId;
            const c = colour(entry);
            return (
              <button
                key={entry.instanceId}
                type="button"
                aria-pressed={on}
                onClick={() => pickAccount(entry)}
                className="flex w-[66px] shrink-0 flex-col items-center gap-1 text-[11px] text-[#a29d92] outline-none focus-visible:ring-2 focus-visible:ring-white/40 aria-pressed:text-[#f4f1e9]"
              >
                <span
                  className="relative size-[52px] rounded-full p-[3px]"
                  style={{ background: `conic-gradient(${c} ${left ?? 100}%, #2a2620 0)` }}
                >
                  <span
                    className="grid size-full place-items-center rounded-full border-2 border-[#0f0e0c] bg-[#0f0e0c] text-[17px] font-semibold"
                    style={{ color: c }}
                  >
                    {entry.displayName.replace(/^ال/, "").slice(0, 1).toUpperCase()}
                  </span>
                  {on ? (
                    <span className="absolute -top-0.5 -right-0.5 grid size-[18px] place-items-center rounded-full bg-[#f4f1e9] text-[#0e0d0c] ring-2 ring-[#0f0e0c]">
                      <CheckIcon aria-hidden className="size-3" strokeWidth={3} />
                    </span>
                  ) : null}
                  <span className="absolute -bottom-0.5 -left-0.5 grid size-[18px] place-items-center rounded-md border border-white/10 bg-[#1a1815]">
                    <ProviderInstanceIcon
                      driverKind={entry.driverKind}
                      displayName={entry.displayName}
                      showBadge={false}
                      iconClassName="size-3"
                    />
                  </span>
                </span>
                <span dir="auto" className="max-w-16 truncate">
                  {entry.displayName}
                </span>
                <span className={`text-[10px] tabular-nums ${left !== null && left < 20 ? "text-[#ffb454]" : ""}`}>
                  {left === null ? " " : `${left}%`}
                </span>
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => {
              props.onClose();
              void navigate({ to: "/welcome" });
            }}
            className="flex w-[66px] shrink-0 flex-col items-center gap-1 text-[11px] text-[#a29d92]"
          >
            <span className="grid size-[52px] place-items-center rounded-full border border-dashed border-white/20 text-xl">
              +
            </span>
            {t.addAccount}
          </button>
        </div>

        {active ? (
          <AccountLine
            environmentId={props.environmentId}
            entry={active}
            editing={editing}
            onEditing={setEditing}
            colour={colour(active)}
          />
        ) : null}

        <div className="py-2">
          {listed.map((item) => {
            const on = item.slug === props.model;
            const reason = props.disabledReason?.(props.activeInstanceId, item.slug) ?? null;
            return (
              <button
                key={item.slug}
                type="button"
                aria-pressed={on}
                disabled={reason !== null}
                title={reason ?? undefined}
                onClick={() => {
                  if (on) return;
                  buzz(8);
                  props.onPick(props.activeInstanceId, item.slug);
                }}
                className="relative flex h-[46px] w-full items-center justify-between rounded-[16px_16px_16px_6px] px-3.5 text-base text-[#cfc9be] outline-none focus-visible:ring-2 focus-visible:ring-white/40 disabled:opacity-40 aria-pressed:bg-[#1f1c18] aria-pressed:font-medium aria-pressed:text-[#f4f1e9]"
              >
                <span dir="ltr" className="truncate">
                  {item.name}
                </span>
                {on ? <CheckIcon aria-hidden className="size-4" /> : null}
              </button>
            );
          })}
          {models.length > listed.length || all ? (
            <button
              type="button"
              onClick={() => setAll(!all)}
              className="h-9 px-3.5 text-[13px] text-[#a29d92]"
            >
              {all ? t.fewerModels : `${t.allModels} (${models.length})`}
            </button>
          ) : null}
        </div>

        {props.traits ? <Thinking traits={props.traits} /> : null}

        <button
          type="button"
          aria-expanded={access}
          onClick={() => setAccess(!access)}
          className="mt-2 flex h-11 w-full items-center justify-between border-t border-white/10 text-[13px] text-[#a29d92]"
        >
          <span>{t.permissions}</span>
          <span className="text-[#f4f1e9]">
            {props.runtimeModeOptions.find((option) => option.mode === props.runtimeMode)?.label}
          </span>
        </button>
        {access
          ? props.runtimeModeOptions.map((option) => (
              <button
                key={option.mode}
                type="button"
                aria-pressed={option.mode === props.runtimeMode}
                onClick={() => {
                  buzz(8);
                  props.onRuntimeModeChange(option.mode);
                  setAccess(false);
                }}
                className="flex h-11 w-full items-center gap-3 rounded-xl px-3 text-start text-sm aria-pressed:bg-[#1f1c18]"
              >
                <option.icon aria-hidden className="size-4 shrink-0" />
                <span className="flex-1">{option.label}</span>
                {option.mode === props.runtimeMode ? <CheckIcon aria-hidden className="size-4" /> : null}
              </button>
            ))
          : null}
        <div aria-hidden className="mx-auto mt-2 h-1 w-10 rounded-full bg-[#4a463f]" />
      </div>
    </div>,
    document.body,
  );
}

/** Which agent this account is, what it has left, and its name and colour. */
function AccountLine(props: {
  environmentId: EnvironmentId;
  entry: ProviderInstanceEntry;
  editing: boolean;
  onEditing: (editing: boolean) => void;
  colour: string;
}) {
  const config = useAtomValue(serverEnvironment.configValueAtom(props.environmentId));
  const persist = usePersistEnvironmentProviderInstanceMutation(props.environmentId);
  const left = remaining(props.entry);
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
      <div className="flex items-center justify-between gap-2 border-b border-white/10 py-1 text-xs text-[#a29d92]">
        <span className="min-w-0 truncate">
          {accountName(props.entry)}
          {left === null ? "" : ` · ${t.quotaLeft} ${left}%`}
        </span>
        <button
          type="button"
          aria-expanded={props.editing}
          onClick={() => props.onEditing(!props.editing)}
          className="h-9 shrink-0 px-2 text-[#f4f1e9]"
        >
          {t.nameAndColour}
        </button>
      </div>
      {props.editing ? (
        <div className="border-b border-white/10 py-2.5">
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
            className="mb-2.5 w-full rounded-xl bg-[#1a1815] px-3 py-2.5 text-base outline-none"
          />
          <div className="flex justify-between">
            {COLORS.map((c) => (
              <button
                key={c}
                type="button"
                aria-label={c}
                aria-pressed={props.colour === c}
                onClick={() => save({ accentColor: c })}
                className="size-7 rounded-full aria-pressed:ring-2 aria-pressed:ring-white aria-pressed:ring-offset-2 aria-pressed:ring-offset-[#0f0e0c]"
                style={{ background: c }}
              />
            ))}
          </div>
        </div>
      ) : null}
    </>
  );
}

const LEVELS: Record<string, string> = {
  minimal: "أدنى",
  low: "خفيف",
  medium: "متوسط",
  high: "عالٍ",
  xhigh: "عالٍ جداً",
  max: "الأقصى",
};

function levelName(level: { readonly id: string; readonly label: string } | undefined): string {
  if (!level) return "";
  return (isArabic ? LEVELS[level.id] : undefined) ?? level.label;
}

function accountName(entry: ProviderInstanceEntry): string {
  const family = accountFamily({ driver: entry.driverKind, instanceId: entry.instanceId, displayName: entry.displayName });
  return family ? FAMILY[family].name : entry.displayName;
}

const CHIP =
  "min-h-11 flex-1 rounded-full bg-[#1a1815] px-3 text-sm font-medium whitespace-nowrap outline-none transition-[background-color,color,scale] duration-200 active:scale-95 motion-reduce:transition-none focus-visible:ring-2 focus-visible:ring-white/40 aria-pressed:bg-[#f4f1e9] aria-pressed:text-[#0e0d0c]";

function Thinking(props: { traits: TraitsSelectionInput }) {
  const traits = useTraitsSelection(props.traits);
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
    : Math.max(0, levels.findIndex((option) => option.id === value));
  const fastToggle = toggles.find((item) => item.id === "fastMode") ?? null;
  const ultracode = toggles.find((item) => item.id === "ultracode") ?? null;
  const tier = selects.find((item) => item.id === "serviceTier") ?? null;
  const others = selects.filter((item) => item !== effort && item !== tier);
  const extras = toggles.filter((item) => item !== fastToggle && item !== ultracode);
  const red = ultracode?.currentValue === true;
  const tierValue = tier ? traits.selectValue(tier) : "";
  const fast = fastToggle?.currentValue === true || /fast/i.test(tierValue);
  const set = (i: number) => {
    const next = levels[Math.max(0, Math.min(levels.length - 1, i))];
    if (!effort || !next || next.id === value) return;
    buzz(i === levels.length - 1 ? [18, 40, 28, 30, 70] : 8);
    traits.changeSelect(effort, next.id);
  };
  return (
    <div className="border-t border-white/10 pt-3">
      {effort && levels.length > 1 ? (
        <>
          <div className="mb-2 flex items-center justify-between">
            <span className="text-[13px] text-[#a29d92]">{t.thinking}</span>
            <span dir="auto" className="text-base font-semibold">
              {red ? t.ultracode : ultrathink ? t.ultrathink : levelName(levels[index])}
            </span>
          </div>
          <EffortTrack
            label={t.thinking}
            text={levelName(levels[index])}
            state={{ count: levels.length, index, fast, red }}
            onSet={set}
          />
        </>
      ) : null}
      <div className="mt-3 flex flex-wrap gap-2">
        {fastToggle ? (
          <button
            type="button"
            aria-pressed={fast}
            onClick={() => {
              buzz(8);
              traits.changeBoolean(fastToggle.id, !fast);
            }}
            className={`${CHIP} aria-pressed:!bg-[#6fe3ff]`}
          >
            ⚡ {t.fast}
          </button>
        ) : null}
        {ultracode ? (
          <button
            type="button"
            aria-pressed={red}
            onClick={() => {
              buzz(red ? 8 : [18, 40, 28, 30, 70]);
              traits.changeBoolean(ultracode.id, !red);
            }}
            className={`${CHIP} aria-pressed:!bg-[#d23a44] aria-pressed:!text-white`}
          >
            {t.ultracode}
          </button>
        ) : null}
        {ultrathinkOffered && effort ? (
          <button
            type="button"
            aria-pressed={ultrathink}
            onClick={() => {
              buzz(8);
              const usual = levels.find((option) => option.isDefault) ?? levels[0];
              traits.changeSelect(effort, ultrathink && usual ? usual.id : "ultrathink");
            }}
            className={CHIP}
          >
            {t.ultrathink}
          </button>
        ) : null}
        {extras.map((item) => (
          <button
            key={item.id}
            type="button"
            aria-pressed={item.currentValue === true}
            onClick={() => traits.changeBoolean(item.id, item.currentValue !== true)}
            className={CHIP}
          >
            {item.label}
          </button>
        ))}
      </div>
      {[...(tier ? [tier] : []), ...others].map((item) => (
        <div key={item.id} className="mt-3">
          <div className="mb-1.5 text-[13px] text-[#a29d92]">{item.label}</div>
          <div dir="ltr" className="flex flex-wrap gap-2">
            {selectableProviderOptionChoices(item).map((option) => (
              <button
                key={option.id}
                type="button"
                aria-pressed={option.id === traits.selectValue(item)}
                onClick={() => {
                  buzz(8);
                  traits.changeSelect(item, option.id);
                }}
                className={CHIP}
              >
                {option.label}
              </button>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

function EffortTrack(props: {
  label: string;
  text: string;
  state: TrackState;
  onSet: (index: number) => void;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const state = useRef(props.state);
  const still = typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
  const { count, index, fast, red } = props.state;
  useEffect(() => {
    state.current = { count, index, fast, red };
  }, [count, index, fast, red]);
  useEffect(() => {
    if (!canvas.current) return;
    return paintTrack(canvas.current, () => state.current, still);
    // A still picture has to be painted again after every change.
  }, [still, still ? `${count}.${index}.${fast}.${red}` : ""]);
  const pick = (clientX: number) => {
    const box = canvas.current?.getBoundingClientRect();
    if (box) props.onSet(Math.floor(((box.right - clientX) / box.width) * count));
  };
  return (
    <canvas
      ref={canvas}
      tabIndex={0}
      role="slider"
      aria-label={props.label}
      aria-valuemin={0}
      aria-valuemax={count - 1}
      aria-valuenow={index}
      aria-valuetext={props.text}
      className="block h-14 w-full cursor-pointer touch-none select-none outline-none focus-visible:ring-2 focus-visible:ring-white/40"
      onPointerDown={(event) => {
        event.currentTarget.setPointerCapture(event.pointerId);
        pick(event.clientX);
      }}
      onPointerMove={(event) => {
        if (event.currentTarget.hasPointerCapture(event.pointerId)) pick(event.clientX);
      }}
      onKeyDown={(event) => {
        const step = { ArrowLeft: 1, ArrowUp: 1, ArrowRight: -1, ArrowDown: -1 }[event.key];
        if (step) {
          event.preventDefault();
          props.onSet(index + step);
        }
      }}
    />
  );
}
