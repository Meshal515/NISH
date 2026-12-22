import { useState } from "react";
import { useAtomValue } from "@effect/atom-react";
import type { AgentRecord, CanvasRestore } from "@t3tools/contracts";
import { Check, Crown, Paperclip, Users, ListChecks } from "lucide-react";
import { serverEnvironment, EMPTY_SERVER_PROVIDERS } from "../../../state/server";
import { deriveProviderInstanceEntries } from "../../../providerInstances";
import { useNishThreads, isRunning, needsYou } from "../data";
import { Sheet } from "./Pages";
import { useSourceFile } from "./MediaPicker";
import { tr } from "./client";
import { Pick } from "../Pick";

export function connected(w: CanvasRestore, me: AgentRecord) {
  const ids = new Set(
    w.nodes.filter((n) => n.type === "agent" && n.refId === me.agentId).map((n) => n.nodeId),
  );
  const links = new Set(
    w.edges.flatMap((e) => (ids.has(e.source) ? [e.target] : ids.has(e.target) ? [e.source] : [])),
  );
  return w.nodes.filter((n) => links.has(n.nodeId));
}
export function Assignment({
  workspace: w,
  me,
  close,
  attach,
  prepare,
  draft,
}: {
  workspace: CanvasRestore;
  me: AgentRecord;
  close: () => void;
  attach: (files: File[]) => Promise<boolean>;
  draft: string;
  prepare: (text: string, send: boolean) => boolean;
}) {
  const lead = w.project.coordinatorId === me.agentId;
  const linked = connected(w, me);
  const load = useSourceFile(me.environmentId);
  const files = linked.flatMap((n) => w.files?.find((f) => f.refId === n.refId) ?? []);
  const providers = deriveProviderInstanceEntries(
    useAtomValue(serverEnvironment.providersValueAtom(me.environmentId)) ?? EMPTY_SERVER_PROVIDERS,
  );
  const threads = useNishThreads();
  const team = w.agents
    .filter(
      (a) =>
        a.agentId !== me.agentId && a.state !== "Archived" && a.environmentId === me.environmentId,
    )
    .map((a) => {
      const t = threads.find((t) => t.environmentId === a.environmentId && a.threadId === t.id);
      const entry = providers.find((p) => p.instanceId === a.instanceId);
      const windows = entry?.snapshot.usageLimits?.windows ?? [];
      const left = windows.length
        ? Math.max(0, Math.floor(100 - Math.max(...windows.map((win) => win.usedPercent))))
        : null;
      const status =
        !t || t.providerInstanceId !== a.instanceId || entry?.isAvailable === false
          ? tr("غير متاح", "Unavailable")
          : needsYou(t)
            ? tr("بانتظارك", "Needs you")
            : isRunning(t)
              ? tr("يعمل", "Working")
              : left === 0
                ? tr("نفدت الحصة", "Limit reached")
                : null;
      return { agent: a, model: t?.modelSelection.model ?? a.modelId ?? a.driver, left, status };
    });
  const [manual, choose] = useState(false);
  const [selected, select] = useState<string[]>([]);
  const [busy, wait] = useState(false);
  const [error, fail] = useState("");
  const [staged, mark] = useState<string[]>([]);
  const [pdfs, setPdfs] = useState(() =>
    files
      .filter(
        (f) => f.attachment.mimeType === "application/pdf" || /\.pdf$/i.test(f.attachment.name),
      )
      .map((f) => f.refId),
  );
  const tasks = w.tasks.filter(
    (t) => t.assigneeId === me.agentId && !["Completed", "Cancelled"].includes(t.state),
  );
  const [taskId, setTask] = useState(tasks.length === 1 ? tasks[0]?.taskId : "");
  const task = tasks.find((t) => t.taskId === taskId);
  const candidates = team.filter(
    (m) => !m.status && (!manual || selected.includes(m.agent.agentId)),
  );
  async function ready(send: boolean) {
    if (busy) return;
    wait(true);
    fail("");
    for (const f of files.filter((f) => pdfs.includes(f.refId) && !staged.includes(f.refId))) {
      const a = f.attachment;
      const ok = await load({ _tag: "attachment", attachmentId: a.id }, a.name, a.mimeType)
        .then((file) => attach([file]))
        .catch(() => false);
      if (!ok) {
        fail(
          tr(
            "تعذّر إرفاق هذا الملف. أعد المحاولة أو ألغِ تحديده. ",
            "Could not attach. Retry or deselect. ",
          ) + a.name,
        );
        wait(false);
        return;
      }
      mark((old) => [...old, f.refId]);
    }
    const teamNames = candidates
      .map((m) =>
        manual
          ? m.agent.name
          : [
              m.agent.name,
              m.agent.role,
              m.model,
              m.left === null ? "" : tr("متبقٍّ ", "left ") + m.left + "%",
            ]
              .filter(Boolean)
              .join(" · "),
      )
      .join("، ");
    const lines = [
      task
        ? tr("ابدأ بالمهمة «", "Start task “") + task.title + tr("».", "”.")
        : tr(
            "اعتمد طلبي وهدف المشروع. إن لم يتضح المطلوب فاسألني.",
            "Use my request and the project goal. Ask if unclear.",
          ),
      lead
        ? tr("راجع الروابط ورتّب المهام على اللوحة.", "Check links and plan on the board.")
        : tr("راجع المراجع المتصلة بك.", "Review your linked references."),
      lead && candidates.length
        ? (manual
            ? tr("استعن فقط بـ ", "Work only with ")
            : tr("اختر الأنسب حسب التخصّص والحصة من ", "Choose by fit and quota from ")) + teamNames
        : tr("اعمل منفردًا.", "Work independently."),
      tr(
        "أبلغني بالتقدّم والعوائق واحفظ الدروس المؤكّدة.",
        "Report progress and blockers. Save verified lessons.",
      ),
    ];
    if (!prepare(lines.join("\n"), send)) {
      fail(tr("تعذّر إدراج التكليف في المحادثة.", "Could not prepare this assignment."));
      wait(false);
    }
  }
  return (
    <Sheet
      title={tr("كلّفني", "Assign work")}
      close={() => {
        if (!busy) close();
      }}
    >
      <fieldset disabled={busy} className="min-w-0 space-y-4">
        <p className="flex items-center gap-2 px-1 text-sm text-muted-foreground">
          {lead && <Crown size={16} />}
          <bdi>{me.name}</bdi> · <bdi className="truncate">{w.project.title}</bdi>
        </p>
        {tasks.length > 0 && (
          <Pick
            className="h-11 w-full rounded-xl border border-border bg-background px-2 text-sm"
            aria-label={tr("المهمة", "Task")}
            value={taskId}
            onChange={(e) => setTask(e.target.value)}
          >
            <option value="">
              {tr("من رسالتي وهدف المشروع", "From my message and project goal")}
            </option>
            {tasks.map((t) => (
              <option value={t.taskId} key={t.taskId}>
                {t.title}
              </option>
            ))}
          </Pick>
        )}
        {lead && team.length > 0 && (
          <div>
            <h3 className="mb-2 text-sm font-medium">
              {tr("من يختار الفريق؟", "Who picks the team?")}
            </h3>
            <div className="grid grid-cols-2 gap-2">
              {[false, true].map((byHand) => (
                <button
                  key={String(byHand)}
                  type="button"
                  aria-pressed={manual === byHand}
                  onClick={() => choose(byHand)}
                  className="flex min-h-20 flex-col justify-between rounded-2xl border border-border p-3 text-sm aria-pressed:border-foreground/60 aria-pressed:bg-muted"
                >
                  {byHand ? <Users size={18} /> : <ListChecks size={18} />}
                  {byHand ? tr("أختار بنفسي", "I’ll choose") : tr("اختر لي", "Choose for me")}
                </button>
              ))}
            </div>
            <p className="my-2 text-xs leading-relaxed text-muted-foreground">
              {tr(
                "يأخذ الأب التخصّص والحصّة المتبقية في الحسبان. تظهر أقل نسبة متبقية من النوافذ المُبلّغ عنها.",
                "The coordinator considers role and quota. The tightest reported window is shown.",
              )}
            </p>
            {team.map(({ agent, model, left, status }) => (
              <button
                key={agent.agentId}
                type="button"
                className="flex min-h-14 w-full items-center gap-2 border-b border-border px-1 text-start text-sm"
                disabled={!!status}
                onClick={() => {
                  choose(true);
                  select((old) =>
                    old.includes(agent.agentId)
                      ? old.filter((id) => id !== agent.agentId)
                      : [...old, agent.agentId],
                  );
                }}
              >
                <span className="min-w-0 flex-1">
                  <bdi className="block truncate">{agent.name}</bdi>
                  <bdi className="block truncate text-xs text-muted-foreground">{model}</bdi>
                </span>
                <span className="text-xs tabular-nums">
                  {status ??
                    (left === null
                      ? tr("الحصة غير متاحة", "Quota unknown")
                      : tr("متبقٍّ ", "Left ") + left + "%")}
                </span>
                {manual && !status && (
                  <span className="grid size-5 place-items-center rounded-full border border-border">
                    {selected.includes(agent.agentId) && <Check size={14} />}
                  </span>
                )}
              </button>
            ))}
            {manual && !candidates.length && (
              <p className="mt-2 text-xs">
                {tr("سيعمل الأب بمفرده.", "The coordinator will work alone.")}
              </p>
            )}
          </div>
        )}
        {files.length > 0 && (
          <div>
            <h3 className="mb-2 text-sm font-medium">{tr("الملفات المتصلة", "Linked files")}</h3>
            {files.map(({ attachment: a, refId }) => (
              <label key={refId} className="flex min-h-10 items-center gap-2 text-xs">
                <Paperclip size={14} />
                <bdi className="min-w-0 flex-1 truncate">{a.name}</bdi>
                <span>
                  {pdfs.includes(refId)
                    ? tr("إرفاق الأصل", "Attach original")
                    : tr("عند الطلب", "On demand")}
                </span>
                <input
                  type="checkbox"
                  checked={pdfs.includes(refId)}
                  disabled={staged.includes(refId)}
                  onChange={(e) =>
                    setPdfs(e.target.checked ? [...pdfs, refId] : pdfs.filter((id) => id !== refId))
                  }
                />
              </label>
            ))}
          </div>
        )}
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
        {draft && (
          <p
            className="max-h-24 overflow-auto whitespace-pre-wrap break-words rounded-xl bg-muted p-3 text-sm"
            dir="auto"
          >
            {draft}
          </p>
        )}
        {task || draft ? (
          <button
            type="button"
            className="min-h-12 w-full rounded-full bg-foreground text-sm font-semibold text-background"
            onClick={() => void ready(true)}
          >
            {busy ? tr("جارٍ التجهيز…", "Preparing…") : tr("إرسال التكليف", "Send assignment")}
          </button>
        ) : (
          <p className="text-xs text-muted-foreground">
            {tr(
              "أضف وصفك إلى المسودة ثم اضغط إرسال لبدء العمل.",
              "Add your instructions to the draft and press Send to start.",
            )}
          </p>
        )}
        <button
          type="button"
          className={
            task || draft
              ? "min-h-10 w-full text-sm"
              : "min-h-12 w-full rounded-full bg-foreground text-sm font-semibold text-background"
          }
          onClick={() => void ready(false)}
        >
          {tr("تجهيز مسودة", "Prepare draft")}
        </button>
      </fieldset>
    </Sheet>
  );
}
