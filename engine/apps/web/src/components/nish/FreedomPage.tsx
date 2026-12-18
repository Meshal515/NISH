import { createEnvironmentRpcCommand } from "@t3tools/client-runtime/state/runtime";
import {
  type NishFreedomRequestRecord,
  type NishFreedomRpcResult,
  type NishFreedomStatus,
  WS_METHODS,
} from "@t3tools/contracts";
import { useEffect, useEffectEvent, useState } from "react";

import { connectionAtomRuntime } from "../../connection/runtime";
import { usePrimaryEnvironment } from "../../state/environments";
import { useAtomCommand } from "../../state/use-atom-command";
import { NishHead, NishPage, NishTitle, press } from "./Page";
import { isArabic } from "./text";

const t = (ar: string, en: string) => (isArabic ? ar : en);

export const freedomCommand = createEnvironmentRpcCommand(connectionAtomRuntime, {
  label: "nish:freedom",
  tag: WS_METHODS.nishFreedom,
  concurrency: { mode: "serial", key: ({ environmentId }) => environmentId },
});

const ACTION: Record<NishFreedomRequestRecord["action"], [string, string]> = {
  enable: ["إنشاء نسختك من NISH", "Make your copy of NISH"],
  apply: ["تطبيق بناء جديد (يعيد تشغيل المحرك)", "Apply a new build (restarts the engine)"],
  returnToOfficial: ["العودة إلى NISH الرسمي", "Back to the official NISH"],
  restore: ["الرجوع إلى نقطة سابقة", "Go back to an earlier point"],
  update: ["دمج إصدار NISH الجديد مع تعديلاتك", "Merge the new NISH version with your changes"],
  sync: ["مزامنة نسختك بين أجهزتك", "Sync your copy across your devices"],
  setRemote: ["حفظ نسختك في مستودعك", "Keep your copy in your repository"],
  share: ["مشاركة ميزة مع NISH", "Share a feature with NISH"],
};

const button = `h-10 rounded-full px-4 text-[14px] font-medium ${press}`;

/** Freedom: what models asked to change in NISH itself, waiting for the person, and the state of their copy. */
export function FreedomPage() {
  const primary = usePrimaryEnvironment();
  const environmentId = primary?.environmentId ?? null;
  const run = useAtomCommand(freedomCommand, { reportFailure: false });
  const [status, setStatus] = useState<NishFreedomStatus | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const call = async (input: Parameters<typeof run>[0]["input"], key: string) => {
    if (!environmentId || busy) return;
    setBusy(key);
    const result = (await run({ environmentId, input })) as {
      readonly _tag: string;
      readonly value?: NishFreedomRpcResult;
      readonly error?: { readonly reason?: string };
    };
    setBusy(null);
    if (result._tag === "Success" && result.value) {
      setStatus(result.value.status);
      setMessage(result.value.done);
    } else {
      setMessage(
        result.error?.reason ?? t("تعذّر الوصول إلى المحرك.", "Could not reach the engine."),
      );
    }
  };

  // The engine's Freedom state is read each time this screen opens, and again when the environment changes.
  const load = useEffectEvent(() => void call({ type: "status" }, "status"));
  useEffect(() => load(), [environmentId]);

  const pending = status?.pending ?? [];
  const done = status?.done ?? [];
  return (
    <NishPage>
      <NishTitle title={t("الحرية", "Freedom")} back />
      <p className="text-[15px] leading-7 text-muted-foreground">
        {t(
          "اطلب من أي نموذج تغيير NISH نفسه. يُبنى التغيير في نسختك، ولا يُطبَّق إلا بموافقتك هنا.",
          "Ask any model to change NISH itself. Changes are built in your copy and applied only when you approve them here.",
        )}
      </p>

      {message ? (
        <p
          role="status"
          className="mt-4 rounded-2xl bg-[var(--nish-surface)] px-4 py-3 text-[14px] leading-6"
        >
          {message}
        </p>
      ) : null}

      <NishHead>{t("بانتظار موافقتك", "Waiting for you")}</NishHead>
      {pending.length === 0 ? (
        <p className="py-2 text-[14px] text-muted-foreground">
          {t("لا شيء الآن.", "Nothing right now.")}
        </p>
      ) : (
        <ul className="flex flex-col gap-3">
          {pending.map((request) => (
            <li
              key={request.id}
              data-freedom-request={request.action}
              className="rounded-2xl bg-[var(--nish-surface)] p-4"
            >
              <p className="text-[15px] font-medium">{t(...ACTION[request.action])}</p>
              <p dir="auto" className="mt-1 text-[14px] leading-6 text-muted-foreground">
                {request.summary}
              </p>
              {request.askedBy ? (
                <p dir="ltr" className="mt-1 text-[12px] text-muted-foreground">
                  {request.askedBy}
                </p>
              ) : null}
              {Object.keys(request.args).length > 0 ? (
                <pre
                  dir="ltr"
                  className="mt-2 overflow-x-auto rounded-xl bg-background px-3 py-2 text-[12px]"
                >
                  {Object.entries(request.args)
                    .map(([k, v]) => `${k}: ${v}`)
                    .join("\n")}
                </pre>
              ) : null}
              <div className="mt-3 flex gap-2">
                <button
                  type="button"
                  disabled={busy !== null}
                  className={`${button} bg-foreground text-background`}
                  onClick={() => void call({ type: "approve", requestId: request.id }, request.id)}
                >
                  {busy === request.id ? t("يُطبَّق…", "Applying…") : t("موافق", "Approve")}
                </button>
                <button
                  type="button"
                  disabled={busy !== null}
                  className={`${button} border border-border`}
                  onClick={() =>
                    void call({ type: "deny", requestId: request.id }, `deny-${request.id}`)
                  }
                >
                  {t("رفض", "Deny")}
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}

      {done.length > 0 ? (
        <>
          <NishHead>{t("ما تغيّر", "What changed")}</NishHead>
          <ul className="flex flex-col gap-3">
            {done.map((entry) => (
              <li
                key={entry.id}
                data-freedom-done={entry.action}
                className="rounded-2xl bg-[var(--nish-surface)] p-4"
              >
                <p className="text-[15px] font-medium">{t(...ACTION[entry.action])}</p>
                <p dir="auto" className="mt-1 text-[14px] leading-6 text-muted-foreground">
                  {entry.result}
                </p>
                {entry.by ? (
                  <p dir="ltr" className="mt-1 text-[12px] text-muted-foreground">
                    {entry.by}
                  </p>
                ) : null}
                {entry.undo === "available" ? (
                  <button
                    type="button"
                    disabled={busy !== null}
                    className={`${button} mt-3 border border-border`}
                    onClick={() => void call({ type: "undo", entryId: entry.id }, entry.id)}
                  >
                    {busy === entry.id ? t("يُسترجع…", "Undoing…") : t("استرجاع", "Undo")}
                  </button>
                ) : entry.undo === "used" ? (
                  <p className="mt-2 text-[13px] text-muted-foreground">
                    {t("استُرجع.", "Undone.")}
                  </p>
                ) : null}
              </li>
            ))}
          </ul>
        </>
      ) : null}

      <NishHead>{t("نسختك", "Your copy")}</NishHead>
      {status ? (
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-[14px]">
          <dt className="text-muted-foreground">{t("الحالة", "State")}</dt>
          <dd>
            {status.source.enabled
              ? t(`مفعّلة على فرع ${status.source.branch}`, `On branch ${status.source.branch}`)
              : t("لم تُنشأ بعد. اطلبها من أي نموذج.", "Not made yet. Ask any model for it.")}
          </dd>
          {status.source.enabled ? (
            <>
              <dt className="text-muted-foreground">{t("تعديلاتك", "Your changes")}</dt>
              <dd>{status.source.ownCommits}</dd>
              <dt className="text-muted-foreground">{t("محفوظة في", "Kept in")}</dt>
              <dd dir="ltr" className="truncate">
                {status.source.personalRemote ?? t("هذا الجهاز فقط", "This device only")}
              </dd>
            </>
          ) : null}
          <dt className="text-muted-foreground">{t("المحرك", "Engine")}</dt>
          <dd>
            {status.engine.runningOwnBuild ? t("بناؤك", "Your build") : t("الرسمي", "Official")}
          </dd>
        </dl>
      ) : null}
      {status?.engine.setAside ? (
        <p className="mt-3 rounded-2xl bg-[var(--nish-surface)] px-4 py-3 text-[14px] leading-6">
          {t(
            `أوقف NISH بناءك وعاد للرسمي: ${status.engine.setAside.reason}. بناؤك محفوظ.`,
            `NISH set your build aside and runs the official one: ${status.engine.setAside.reason}. Your build is kept.`,
          )}
        </p>
      ) : null}
      {status?.source.enabled && !status.source.personalRemote ? (
        <p className="mt-3 text-[13px] leading-6 text-muted-foreground">
          {t(
            "نسختك على هذا الجهاز فقط: إن ضاع أو حُذف التطبيق ضاعت تعديلاتك. احفظ نسخة احتياطية أو اربطها بمستودعك.",
            "Your copy is on this device only: lose it or remove the app and your changes go too. Save a backup or keep it in your repository.",
          )}
        </p>
      ) : null}
      {status?.source.enabled ? (
        <button
          type="button"
          disabled={busy !== null}
          className={`${button} mt-4 border border-border`}
          onClick={() => void call({ type: "backup" }, "backup")}
        >
          {busy === "backup" ? t("يُحفظ…", "Saving…") : t("نسخة احتياطية الآن", "Back up now")}
        </button>
      ) : null}
    </NishPage>
  );
}
