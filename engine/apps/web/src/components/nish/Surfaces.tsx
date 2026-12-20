import type { ReactNode } from "react";
import { useState } from "react";
import {
  CheckIcon, ChevronDownIcon, ChevronRightIcon, CircleHelpIcon, CopyIcon, FolderPlusIcon,
  HistoryIcon, MessageSquarePlusIcon, ShieldCheckIcon,
} from "lucide-react";
import type { NishCopy } from "./copy";
import "./product.css";

export function FirstProject({ t, mark, add, scratch }: {
  t: NishCopy; mark: ReactNode; add: () => void; scratch?: (() => void) | undefined;
}) {
  return <section className="n-first">
    <div className="n-mark">{mark}</div>
    <h1>{t.first}</h1>
    <p>{t.chooseFolder}</p>
    <div className="n-actions">
      <button type="button" className="n-command" onClick={add}>
        <FolderPlusIcon aria-hidden />{t.add}
      </button>
      {scratch && <button type="button" className="n-command" data-tone="quiet" onClick={scratch}>
        <MessageSquarePlusIcon aria-hidden />{t.scratch}
      </button>}
    </div>
  </section>;
}

export interface ReturnPoint {
  key: string;
  title: string;
  status: "review" | "answer" | "recent";
  onOpen: () => void;
}

export function DraftWorkspace({ t, mark, project, group, scratch, recent }: {
  t: NishCopy; mark: ReactNode; project: ReactNode; group: string | null;
  scratch: ReactNode; recent: readonly ReturnPoint[];
}) {
  return <section className="n-draft">
    <div className="n-draft-heading">
      <div className="n-mark">{mark}</div>
      <h1>{t.newThread}</h1>
    </div>
    <div className="n-project">
      <div className="n-picker">{project}</div>
      {scratch && <div className="n-scratch">{scratch}</div>}
    </div>
    {group && <p className="n-group">{t.group} · <bdi>{group}</bdi></p>}
    {recent.length > 0 && <div className="n-recent">
      <h2>{t.resume}</h2>
      {recent.map(({ key, status, title, onOpen }) => {
        const Icon = status === "review" ? ShieldCheckIcon : status === "answer" ? CircleHelpIcon : HistoryIcon;
        return <button key={key} type="button" className="n-thread" data-priority={status !== "recent" || undefined} onClick={onOpen}>
          <Icon aria-hidden />
          <span>{status !== "recent" && <small>{t[status]}</small>}<bdi>{title}</bdi></span>
          <ChevronRightIcon className="n-forward" aria-hidden />
        </button>;
      })}
    </div>}
  </section>;
}

export function Disclosure({ label, children, initial = false }: {
  label: string; children: ReactNode; initial?: boolean;
}) {
  return <details className="n-fold" open={initial || undefined}>
    <summary>{label}<ChevronDownIcon aria-hidden /></summary>
    {children}
  </details>;
}

export function ProblemDetails({ t, message, copy }: {
  t: NishCopy; message: string; copy: (text: string) => Promise<unknown>;
}) {
  const [result, setResult] = useState<"copy" | "copied" | "failed" | "pending">("copy");
  async function copyMessage() {
    setResult("pending");
    try {
      await copy(message);
      setResult("copied");
    } catch {
      setResult("failed");
    }
  }
  return <Disclosure label={t.diagnostics}>
    <pre className="n-diagnostic" dir="auto">{message}</pre>
    <button type="button" className="n-command" data-tone="quiet" onClick={copyMessage}
      disabled={result === "pending"} aria-busy={result === "pending"}>
      {result === "copied" ? <CheckIcon aria-hidden /> : <CopyIcon aria-hidden />}
      <span role="status">{result === "copied" ? t.copied : t.copy}</span>
    </button>
    {result === "failed" && <p role="alert">{t.failed}</p>}
  </Disclosure>;
}

type Reading = readonly [name: string, value: string, note?: string | undefined];

export function Readings({ rows }: { rows: readonly Reading[] }) {
  return <dl className="n-readings">
    {rows.map(([label, value, hint]) => <div key={label}>
      <dt>{label}</dt>
      <dd><bdi>{value}</bdi>{hint && <small>{hint}</small>}</dd>
    </div>)}
  </dl>;
}

export interface TurnQuotaView {
  readonly label: string;
  readonly consumedPercent: number | null;
  readonly beforeUsedPercent: number | null;
  readonly afterUsedPercent: number | null;
  readonly remainingPercent: number | null;
  readonly resetDuringTurn: boolean;
}

export function ReplySummary({ t, cost, pending, identity, tokens, partial, subagents, quota }: {
  t: NishCopy; cost: string | null; pending: boolean; identity: readonly Reading[];
  tokens: readonly Reading[]; partial: boolean; subagents: boolean;
  quota?: TurnQuotaView | null | undefined;
}) {
  return <div className="n-summary">
    {quota && <div className="n-quota">
      <div className="n-quota-head">
        <p>{quota.label}</p>
        <strong>
          <bdi>
            {quota.resetDuringTurn
              ? t.quotaReset
              : quota.consumedPercent !== null
                ? `${quota.consumedPercent}%`
                : t.quotaUnavailable}
          </bdi>
        </strong>
      </div>
      {!quota.resetDuringTurn && quota.afterUsedPercent !== null && (
        <div className="n-quota-bar" aria-hidden>
          {quota.beforeUsedPercent !== null && quota.beforeUsedPercent > 0 && (
            <span
              className="n-quota-before"
              style={{ width: `${Math.min(100, quota.beforeUsedPercent)}%` }}
            />
          )}
          {quota.consumedPercent !== null && quota.consumedPercent > 0 && (
            <span
              className="n-quota-delta"
              style={{
                insetInlineStart: `${Math.min(100, quota.beforeUsedPercent ?? 0)}%`,
                width: `${Math.min(
                  100 - Math.min(100, quota.beforeUsedPercent ?? 0),
                  quota.consumedPercent,
                )}%`,
              }}
            />
          )}
        </div>
      )}
      {!quota.resetDuringTurn && quota.afterUsedPercent !== null && (
        <div className="n-quota-stats">
          {quota.beforeUsedPercent !== null && (
            <span><small>{t.beforeMessage}</small><bdi>{quota.beforeUsedPercent}%</bdi></span>
          )}
          <span><small>{t.afterMessage}</small><bdi>{quota.afterUsedPercent}%</bdi></span>
          {quota.remainingPercent !== null && (
            <span><small>{t.remaining}</small><bdi>{quota.remainingPercent}%</bdi></span>
          )}
        </div>
      )}
    </div>}
    <Readings rows={identity} />
    <div className="n-estimate">
      <p>{t.price}</p>
      <strong role="status" aria-busy={pending} data-reported={cost !== null}>
        <bdi>{cost ?? (pending ? t.calculating : t.unavailable)}</bdi>
      </strong>
      {cost !== null && <small>{t.priceNote}</small>}
    </div>
    {partial && <p className="n-caution">{t.partial}</p>}
    {subagents && <p className="n-caution">{t.subagents}</p>}
    <Disclosure label={t.usage} initial>
      <Readings rows={tokens} />
    </Disclosure>
  </div>;
}
