/* oxlint-disable shadcn/no-unknown-classes -- Scoped styles in canvas.css. */
import { VaultNotes, VaultNoteCard } from "../VaultNotes";
import { useAtomValue } from "@effect/atom-react";
import { useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import {
  AuthOrchestrationOperateScope,
  canonicalJsonDigest,
  type CanvasRequest,
  type CanvasRestore,
  type CanvasSummary,
  type EnvironmentId,
  type AgentRecord,
  type ProviderInstanceId,
} from "@t3tools/contracts";
import { Activity, type Action, type DelegatedStatus } from "./Live";
import { useAgentChat } from "./route";
import { useEnvironmentScope } from "../../../state/session";
import { useThreadShells } from "../../../state/entities";
import { NishSubagentResume } from "../SubagentResume";
import { Crown, ArrowUpRight, BookMarked, MessagesSquare, Square, X } from "lucide-react";
import { useScratchProject } from "../../../hooks/useScratchProject";
import { useEnvironmentSettings } from "../../../hooks/useSettings";
import { newThreadId } from "../../../lib/utils";
import { getAppModelOptionsForInstance } from "../../../modelSelection";
import { providerInstanceEntriesFor } from "../../../providerInstances";
import { serverEnvironment, EMPTY_SERVER_PROVIDERS } from "../../../state/server";
import { vcsEnvironment } from "../../../state/vcs";
import { threadEnvironment } from "../../../state/threads";
import { useAtomCommand } from "../../../state/use-atom-command";
import { ProviderInstanceIcon } from "../../chat/ProviderInstanceIcon";
import { NishModelSheet } from "../ModelSheet";
import {
  isRunning,
  needsYou,
  threadStatus,
  useNishProjects,
  useNishThreads,
  useOpenThread,
} from "../data";
import { PageTree, Sheet, PageMark } from "./Pages";
import { tr, uid } from "./client";
type Edit = Extract<CanvasRequest, { type: "edit" }>["change"];
type Props = {
  record: CanvasRestore;
  environmentId: EnvironmentId;
  close: () => void;
  place: (id: string, change?: Edit) => void;
};
export function AgentPicker({ record, environmentId, close, place }: Props) {
  const settings = useEnvironmentSettings(environmentId);
  const providers =
    useAtomValue(serverEnvironment.providersValueAtom(environmentId)) ?? EMPTY_SERVER_PROVIDERS;
  const entries = providerInstanceEntriesFor(providers, settings, null);
  const models = new Map(
    entries.map((entry) => [entry.instanceId, getAppModelOptionsForInstance(settings, entry)]),
  );
  const workspaces = useNishProjects()
    .flatMap((p) => p.memberProjects)
    .filter(
      (m) =>
        m.environmentId === environmentId &&
        record.project.repositories.some(
          (r) => r.environmentId === environmentId && r.projectId === m.id && r.access === "Write",
        ),
    );
  const checkout = useAtomCommand(vcsEnvironment.createWorktree, { reportFailure: true });
  const [worktreeError, setWorktreeError] = useState("");
  const [workspace, selectWorkspace] = useState<string>();
  const first = entries.find((e) => e.enabled && e.isAvailable && models.get(e.instanceId)?.length);
  const { openScratchProject } = useScratchProject();
  const create = useAtomCommand(threadEnvironment.create, { reportFailure: false });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const threads = useNishThreads().filter(
    (t) => t.environmentId === environmentId && !record.agents.some((a) => a.threadId === t.id),
  );
  const unplaced = record.agents.filter((a) => !record.nodes.some((n) => n.refId === a.agentId));
  const [picker, show] = useState(true);
  const [account, setAccount] = useState<ProviderInstanceId>();
  const current = entries.find((e) => e.instanceId === account) ?? first;
  const bind = async (
    instanceId: ProviderInstanceId,
    model: string,
    existing?: (typeof threads)[number],
  ) => {
    if (busy) return;
    const entry = entries.find((e) => e.instanceId === instanceId);
    if (!entry) return;
    const driver = entry.driverKind;
    const ordinal = record.agents.filter((a) => a.driver === driver).length + 1;
    const name = entry.displayName + " " + String(ordinal).padStart(2, "0");
    const threadId = existing?.id ?? newThreadId();
    const agentId = uid();
    setBusy(true);
    setWorktreeError("");
    setError(false);
    show(false);
    if (!existing) {
      const scratch = workspace
        ? workspaces.find((m) => m.id === workspace)
        : await openScratchProject(environmentId);
      let branch: string | null = null;
      let worktreePath: string | null = null;
      if (workspace) {
        const base = record.project.repositories.find(
          (r) =>
            r.environmentId === environmentId && r.projectId === workspace && r.access === "Write",
        )?.stableBranch;
        if (!base || !scratch) {
          setBusy(false);
          setError(true);
          return;
        }
        const created = await checkout({
          environmentId,
          input: {
            cwd: scratch.workspaceRoot,
            refName: base,
            baseRefName: base,
            newRefName: "canvas/" + record.project.projectId + "/agent-" + agentId,
            path: null,
          },
        });
        if (created._tag !== "Success") {
          setBusy(false);
          setWorktreeError(
            tr(
              "تعذّر عزل مجلد العمل. تحقق من الفرع والصلاحيات.",
              "Worktree unavailable. Check branch and permissions.",
            ),
          );
          return;
        }
        branch = created.value.worktree.refName;
        worktreePath = created.value.worktree.path;
      }
      const result =
        scratch &&
        (await create({
          environmentId,
          input: {
            threadId,
            projectId: scratch.id,
            title: name,
            modelSelection: { instanceId, model },
            runtimeMode: settings.defaultRuntimeMode,
            interactionMode: "default",
            branch,
            worktreePath,
          },
        }));
      if (result?._tag !== "Success") {
        if (worktreePath)
          setWorktreeError(
            tr("راجع نسخة العمل قبل إعادة المحاولة", "Inspect this checkout before retrying") +
              " · " +
              worktreePath,
          );
        setBusy(false);
        setError(true);
        return;
      }
    }
    place(agentId, {
      type: "register",
      lead: record.agents.length === 0,
      agentId,
      threadId,
      environmentId,
      instanceId,
      driver,
      modelId: model,
      name,
      role: tr("مساعد", "Assistant"),
    });
  };
  if (picker && workspaces.length && workspace === undefined)
    return (
      <Sheet title={tr("مكان عمل الوكيل", "Agent workspace")} close={close}>
        {workspaces.map((m) => (
          <button
            key={m.id}
            type="button"
            className="flex min-h-12 w-full items-center gap-2 rounded-xl px-2 text-start text-sm hover:bg-muted"
            disabled={
              !record.project.repositories.some(
                (r) =>
                  r.environmentId === environmentId &&
                  r.projectId === m.id &&
                  r.access === "Write" &&
                  r.stableBranch,
              )
            }
            onClick={() => selectWorkspace(m.id)}
          >
            <BookMarked size={16} />
            {m.title}
            <small className="ms-auto truncate">
              {record.project.repositories.find(
                (r) => r.environmentId === environmentId && r.projectId === m.id,
              )?.stableBranch ?? tr("حدّد الفرع أولًا", "Choose base first")}
            </small>
          </button>
        ))}
        <button
          type="button"
          className="flex min-h-12 w-full items-center gap-2 px-2 text-sm"
          onClick={() => selectWorkspace("")}
        >
          <MessagesSquare size={16} />
          {tr("محادثة دون مستودع", "Chat without a repository")}
        </button>
        <p className="mt-2 p-2 text-xs leading-relaxed text-muted-foreground">
          {tr(
            "يُنشأ للوكيل فرع ومجلد عمل مستقلان من الفرع المحدد. لا تُدمج التغييرات تلقائيًا.",
            "A dedicated branch and worktree will be created from the selected base. Merging is manual.",
          )}
        </p>
      </Sheet>
    );
  if (picker && current)
    return (
      <NishModelSheet
        environmentId={environmentId}
        entries={entries}
        modelsByInstance={models}
        activeInstanceId={current.instanceId}
        model=""
        part="model"
        traits={null}
        lockedProvider={null}
        lockedContinuationGroupKey={null}
        onClose={() => show(false)}
        onPick={(instanceId, model) => {
          if (instanceId !== current.instanceId) {
            setAccount(instanceId);
            return;
          }
          void bind(instanceId, model);
        }}
      />
    );
  return (
    <div className="nc-popup absolute end-3 top-2 max-h-96 overflow-auto">
      <button type="button" onClick={close}>
        <X />
        {tr("إغلاق", "Close")}
      </button>
      {busy ? (
        <p className="p-3 text-sm">{tr("إنشاء محادثة…", "Creating chat…")}</p>
      ) : (
        <>
          {worktreeError && (
            <p role="alert" className="p-3 text-sm wrap-anywhere text-destructive">
              {worktreeError}
            </p>
          )}
          {error && (
            <p className="p-3 text-sm text-destructive">
              {tr("تعذّر إنشاء المحادثة", "Could not create chat")}
            </p>
          )}
          {current ? (
            <button type="button" onClick={() => show(true)}>
              {record.agents.length === 0 && <Crown size={16} />}
              {record.agents.length === 0
                ? tr("اختيار نموذج الأب", "Choose coordinator model")
                : tr("اختيار النموذج", "Choose model")}
            </button>
          ) : (
            <p className="p-3 text-sm">{tr("لا يوجد نموذج متاح", "No model available")}</p>
          )}
          {unplaced.map((a) => (
            <button key={a.agentId} type="button" onClick={() => place(a.agentId)}>
              {a.name}
            </button>
          ))}
          {threads.map((t) => (
            <button
              key={t.id}
              type="button"
              disabled={!entries.some((e) => e.instanceId === t.providerInstanceId)}
              onClick={() => void bind(t.providerInstanceId, t.modelSelection.model, t)}
            >
              <MessagesSquare />
              <span className="truncate">{t.title}</span>
            </button>
          ))}
        </>
      )}
    </div>
  );
}
export function agentStatus(agent: AgentRecord, unverified: boolean) {
  return unverified
    ? tr("التحقق مطلوب", "Unverified")
    : agent.state === "Created"
      ? tr("خامل", "Idle")
      : agent.state;
}
export function AgentBody({
  action,
  delegated,
  inspect,
  agent,
  record,
  zoom,
  save,
  locked,
}: {
  action: Action | undefined;
  delegated: DelegatedStatus | undefined;
  inspect: () => void;
  agent: AgentRecord;
  record: CanvasRestore;
  zoom: number;
  save: (edit: Edit) => void;
  locked: boolean;
}) {
  const open = useAgentChat(record.project.projectId);
  const lead = record.project.coordinatorId === agent.agentId;
  const thread = useThreadShells().find(
    (t) => t.id === agent.threadId && t.environmentId === agent.environmentId && !t.archivedAt,
  );
  const canOperate = useEnvironmentScope(agent.environmentId, AuthOrchestrationOperateScope);
  const interrupt = useAtomCommand(threadEnvironment.interruptTurn, { reportFailure: true });
  const [stopping, setStopping] = useState(false);
  const task = record.tasks.find(
    (t) => t.assigneeId === agent.agentId && t.state !== "Completed" && t.state !== "Cancelled",
  );
  const state =
    action &&
    thread &&
    !needsYou(thread) &&
    isRunning(thread) &&
    thread.runtime?.activeRunId === action.runId ? (
      <Activity kind={action.kind} />
    ) : !thread ? (
      tr("غير متاح", "Unavailable")
    ) : needsYou(thread) || isRunning(thread) ? (
      threadStatus(thread)
    ) : delegated ? (
      {
        idle: tr("خامل", "Idle"),
        pending: tr("بالانتظار", "Pending"),
        running: tr("يعمل", "Running"),
        waiting: tr("ينتظر", "Waiting"),
        completed: tr("اكتمل", "Completed"),
        failed: tr("تعذّر", "Failed"),
        cancelled: tr("أُلغي", "Cancelled"),
        interrupted: tr("متوقّف", "Stopped"),
      }[delegated.status]
    ) : (
      agentStatus(agent, record.unverifiedAgentIds.includes(agent.agentId))
    );
  const color =
    agent.driver === "claudeAgent" || agent.driver === "claude"
      ? "#db805c"
      : agent.driver === "gemini"
        ? "#5386ec"
        : "currentColor";
  return (
    <div className="flex min-h-0 flex-1 flex-col justify-center gap-2">
      <div className="flex items-center gap-2">
        <button
          type="button"
          aria-label={tr("إدارة الوكيل", "Agent controls")}
          onClick={inspect}
          style={{ color }}
        >
          <ProviderInstanceIcon
            driverKind={agent.driver}
            displayName={agent.name}
            showBadge={false}
            iconClassName="size-7"
          />
        </button>
        <input
          className="min-w-0 flex-1 truncate rounded-md font-semibold focus:bg-muted"
          readOnly={locked}
          aria-label={tr("اسم الوكيل", "Agent name")}
          key={agent.name}
          defaultValue={agent.name}
          onFocus={(e) => e.currentTarget.select()}
          onKeyDown={(e) => {
            if (e.key === "Enter") e.currentTarget.blur();
          }}
          onBlur={(e) => {
            const name = e.currentTarget.value.trim() || agent.name;
            e.currentTarget.value = name;
            if (name !== agent.name) save({ type: "rename", agentId: agent.agentId, name });
          }}
        />
        <span className="max-w-20 truncate text-xs text-muted-foreground">{state}</span>
      </div>
      {zoom >= 0.55 && (
        <>
          <button
            type="button"
            className="flex items-center gap-1.5 truncate text-start text-xs text-muted-foreground"
            onClick={inspect}
          >
            {lead ? (
              <>
                <Crown size={14} />
                {tr("أب المشروع", "Project coordinator")}
              </>
            ) : agent.delegation ? (
              tr("وكيل مفوّض", "Delegated agent")
            ) : (
              agent.role
            )}
          </button>
          <span className="truncate text-sm">
            {task?.title ??
              (agent.delegation
                ? (thread?.title ?? agent.name)
                : tr("بانتظار التكليف", "Awaiting assignment"))}
          </span>
        </>
      )}
      {agent.delegation && thread && zoom >= 0.72 && (
        <div className="flex items-center gap-2">
          {canOperate &&
            !locked &&
            (thread.runtime?.activeRunId && (isRunning(thread) || needsYou(thread)) ? (
              <button
                className="rounded-md p-1 hover:bg-muted"
                type="button"
                disabled={stopping}
                aria-label={tr("إيقاف الوكيل", "Stop agent")}
                onClick={() => {
                  setStopping(true);
                  void interrupt({
                    environmentId: agent.environmentId,
                    input: { threadId: agent.threadId },
                  }).finally(() => setStopping(false));
                }}
              >
                <Square size={13} />
              </button>
            ) : (
              <NishSubagentResume
                environmentId={agent.environmentId}
                threadId={agent.threadId}
                title={agent.name}
              />
            ))}
          {!!delegated?.result && (
            <button
              type="button"
              onClick={() => open(agent)}
              aria-label={tr("عرض نتيجة الوكيل", "Open agent result")}
              className="min-w-0 truncate text-start text-xs text-muted-foreground"
            >
              {delegated.result}
            </button>
          )}
        </div>
      )}
      {(zoom >= 1 || (agent.delegation && zoom >= 0.72)) && (
        <button
          type="button"
          className="flex items-center justify-between gap-2 text-xs text-muted-foreground"
          disabled={!thread}
          onClick={() => thread && open(agent)}
        >
          <span className="truncate">{thread?.modelSelection.model ?? agent.modelId}</span>
          <ArrowUpRight size={16} />
        </button>
      )}
    </div>
  );
}
function useReferences() {
  const projects = useNishProjects();
  const threads = useNishThreads();
  const navigate = useNavigate();
  const open = useOpenThread();
  return [
    ...projects
      .filter((p) => p.pinned)
      .map((p) => ({
        sourceId: "project/" + p.projectKey,
        title: p.displayName,
        versionHash: canonicalJsonDigest([p.projectKey, p.displayName]),
        open: () => void navigate({ to: "/nish/project", search: { key: p.projectKey } }),
      })),
    ...threads
      .filter((t) => t.pinnedAt != null)
      .map((t) => ({
        sourceId: "thread/" + t.environmentId + "/" + t.id,
        title: t.title,
        versionHash: canonicalJsonDigest([t.title, t.updatedAt]),
        open: () => open(t),
      })),
  ];
}
export function VaultPicker({
  place,
  close,
  pages,
}: Pick<Props, "place" | "close"> & { pages: readonly CanvasSummary[] }) {
  const refs = useReferences();
  function link(p: CanvasSummary, fileRefId?: string) {
    if (p.pageKind !== "note" && p.pageKind !== "blueprint") return;
    const refId = uid();
    place(refId, {
      type: "vaultRef",
      value: {
        refId,
        providerId: "nish-pages",
        sourceId: p.projectId,
        versionHash: String(p.version),
        kind: p.pageKind,
        ...(fileRefId ? { fileRefId } : {}),
      },
    });
  }
  return (
    <Sheet title={tr("مرجع من الخزنة", "Vault reference")} close={close}>
      <PageTree
        items={pages.filter((p) => p.pageKind === "note" || p.pageKind === "blueprint")}
        current=""
        pick={(p) => link(p)}
        file={link}
      />
      <details className="mt-4 border-t border-border py-3 text-sm">
        <summary className="cursor-pointer">
          {tr("ملفات المشاريع والمثبّتات", "Project files and pins")}
        </summary>
        <VaultNotes
          link={(ref) => {
            const refId = uid();
            place(refId, { type: "vaultRef", value: { ...ref, refId } });
          }}
        />
        {refs.map((r) => (
          <button
            type="button"
            className="flex min-h-11 w-full items-center gap-3"
            key={r.sourceId}
            onClick={() => {
              const refId = uid();
              place(refId, {
                type: "vaultRef",
                value: {
                  providerId: "nish-pins",
                  refId,
                  sourceId: r.sourceId,
                  versionHash: r.versionHash,
                  kind: "reference",
                },
              });
            }}
          >
            <BookMarked />
            <span className="truncate">{r.title}</span>
          </button>
        ))}
      </details>
    </Sheet>
  );
}
export function VaultBody({
  record,
  id,
  pages,
}: {
  record: CanvasRestore;
  id: string;
  pages: readonly CanvasSummary[];
}) {
  const go = useNavigate();
  const ref = record.vaultRefs.find((r) => r.refId === id);
  const item = useReferences().find((r) => r.sourceId === ref?.sourceId);
  if (ref?.providerId === "nish-pages") {
    const page = pages.find((p) => p.projectId === ref.sourceId);
    const name = ref.fileRefId
      ? page?.attachments?.find((f) => f.refId === ref.fileRefId)?.name
      : page?.title;
    return (
      <>
        <span className="flex items-center gap-2 py-3 text-xs text-muted-foreground">
          <PageMark kind={page?.pageKind ?? "note"} />
          {ref.fileRefId
            ? tr("ملف", "File")
            : ref.kind === "blueprint"
              ? tr("مخطط", "Blueprint")
              : tr("ملاحظة", "Note")}
        </span>
        <button
          type="button"
          className="flex min-h-11 items-center justify-between gap-2 text-start font-medium"
          disabled={!name}
          onClick={() =>
            void go({
              to: "/nish/vault",
              search: { page: ref.sourceId, ...(ref.fileRefId ? { asset: ref.fileRefId } : {}) },
            })
          }
        >
          <bdi className="truncate">{name ?? tr("المرجع غير متاح", "Reference unavailable")}</bdi>
          <ArrowUpRight size={16} />
        </button>
        {page && String(page.version) !== ref.versionHash && (
          <small>{tr("تغير المصدر", "Source changed")}</small>
        )}
      </>
    );
  }
  if (ref?.kind === "markdown") return <VaultNoteCard note={ref} />;
  return (
    <>
      <span className="flex items-center gap-2 py-3 text-xs text-muted-foreground">
        <BookMarked size={16} />
        {tr("الخزنة", "Vault")}
      </span>
      <button className="truncate text-start" type="button" disabled={!item} onClick={item?.open}>
        {item?.title ?? tr("المرجع غير متاح", "Reference unavailable")}
      </button>
      {item && item.versionHash !== ref?.versionHash && (
        <small>{tr("تغير المصدر", "Source changed")}</small>
      )}
    </>
  );
}
