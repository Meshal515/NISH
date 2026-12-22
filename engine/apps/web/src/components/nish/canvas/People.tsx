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
import { Activity, type Action, type DelegatedStatus, type Said } from "./Live";
import { useAgentChat } from "./route";
import { useEnvironmentScope } from "../../../state/session";
import { useThreadShells } from "../../../state/entities";
import { NishSubagentResume } from "../SubagentResume";
import {
  Crown,
  ArrowUpRight,
  BookMarked,
  FolderGit2,
  MessagesSquare,
  Plus,
  Sparkles,
  Square,
} from "lucide-react";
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
import { resolveNishThreadState } from "../ThreadStatusBadge";
import { PageTree, Sheet, PageMark } from "./Pages";
import { closed } from "./Tasks";
import { tr, uid } from "./client";
type Edit = Extract<CanvasRequest, { type: "edit" }>["change"];
const choice =
  "flex min-h-12 w-full items-center gap-3 rounded-xl px-2 text-start text-[15px] hover:bg-muted disabled:opacity-40";
type Props = {
  record: CanvasRestore;
  environmentId: EnvironmentId;
  close: () => void;
  /** `fresh`: a chat made just now, which has not heard anything yet. */
  place: (id: string, change?: Edit, fresh?: boolean) => void;
};
export function AgentPicker({
  record,
  environmentId,
  close,
  place,
  startIn,
  chooseRepository,
}: Props & {
  /** The project just linked for this agent, or "" to work without one. */
  startIn: string | undefined;
  chooseRepository: () => void;
}) {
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
  const [workspace, selectWorkspace] = useState(startIn);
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
    const register: Edit = {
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
    };
    place(agentId, register, !existing);
  };
  if (picker && workspace === undefined && (workspaces.length > 0 || !record.agents.length))
    return (
      <Sheet title={tr("أين يعمل الوكيل؟", "Where does the agent work?")} close={close}>
        {workspaces.map((m) => (
          <button
            key={m.id}
            type="button"
            className={choice}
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
            <FolderGit2 size={18} />
            <bdi className="min-w-0 truncate">{m.title}</bdi>
            <small className="ms-auto max-w-32 truncate text-muted-foreground">
              {record.project.repositories.find(
                (r) => r.environmentId === environmentId && r.projectId === m.id,
              )?.stableBranch ?? tr("حدّد الفرع أولًا", "Choose base first")}
            </small>
          </button>
        ))}
        <button type="button" className={choice} onClick={chooseRepository}>
          <Plus size={18} />
          {workspaces.length
            ? tr("مستودع آخر من GitHub", "Another repository from GitHub")
            : tr("اختر مستودعًا من GitHub", "Choose a repository from GitHub")}
        </button>
        <button type="button" className={choice} onClick={() => selectWorkspace("")}>
          <MessagesSquare size={18} />
          {tr("دون مستودع الآن", "No repository for now")}
        </button>
        <p className="mt-2 px-2 text-xs leading-relaxed text-muted-foreground">
          {tr(
            "يعمل كل وكيل في فرع ونسخة خاصة به، فلا يتعارض مع غيره. لا يُدمج شيء تلقائيًا.",
            "Each agent works on its own branch and copy, so they never collide. Nothing merges by itself.",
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
    <Sheet title={tr("وكيل جديد", "New agent")} close={close}>
      {busy ? (
        <p role="status" className="px-2 py-4 text-[15px]">
          {tr("ينضم إلى اللوحة…", "Joining the board…")}
        </p>
      ) : (
        <>
          {worktreeError && (
            <p role="alert" className="p-2 text-sm wrap-anywhere text-destructive">
              {worktreeError}
            </p>
          )}
          {error && (
            <p role="alert" className="p-2 text-sm text-destructive">
              {tr("تعذّر إنشاء المحادثة. أعد المحاولة.", "Could not create the chat. Try again.")}
            </p>
          )}
          {current ? (
            <button type="button" className={choice} onClick={() => show(true)}>
              {record.agents.length === 0 ? <Crown size={18} /> : <Sparkles size={18} />}
              {record.agents.length === 0
                ? tr("اختر نموذج قائد الفريق", "Choose the lead's model")
                : tr("اختر النموذج", "Choose a model")}
            </button>
          ) : (
            <p className="p-2 text-sm">{tr("لا يوجد نموذج متاح", "No model available")}</p>
          )}
          {unplaced.map((a) => (
            <button
              key={a.agentId}
              type="button"
              className={choice}
              onClick={() => place(a.agentId)}
            >
              <ProviderInstanceIcon
                driverKind={a.driver}
                displayName={a.name}
                showBadge={false}
                iconClassName="size-5"
              />
              <bdi className="truncate">{a.name}</bdi>
            </button>
          ))}
          {threads.length > 0 && (
            <h3 className="mt-4 mb-1 px-2 text-xs text-muted-foreground">
              {tr("أو ضم محادثة موجودة", "Or bring in a chat you have")}
            </h3>
          )}
          {threads.map((t) => (
            <button
              key={t.id}
              type="button"
              className={choice}
              disabled={!entries.some((e) => e.instanceId === t.providerInstanceId)}
              onClick={() => void bind(t.providerInstanceId, t.modelSelection.model, t)}
            >
              <MessagesSquare size={18} />
              <bdi className="truncate">{t.title}</bdi>
            </button>
          ))}
        </>
      )}
    </Sheet>
  );
}
export function agentStatus(agent: AgentRecord, unverified: boolean) {
  return unverified
    ? tr("التحقق مطلوب", "Unverified")
    : agent.state === "Created"
      ? tr("جاهز", "Ready")
      : agent.state;
}
/** The model as people know it ("Opus 5.6"), not its identifier. */
function useModelName(
  agent: AgentRecord,
  thread: ReturnType<typeof useThreadShells>[number] | undefined,
) {
  const providers = useAtomValue(serverEnvironment.providersValueAtom(agent.environmentId));
  const slug = thread?.modelSelection.model ?? agent.modelId;
  const instance = thread?.modelSelection.instanceId ?? agent.instanceId;
  return (
    providers?.find((p) => p.instanceId === instance)?.models.find((m) => m.slug === slug)?.name ??
    slug
  );
}
/** What a member says, without the marks its chat draws as headings and lists. */
const plain = (text: string) =>
  text
    .replace(/```[\s\S]*?(```|$)/g, " ")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/^\s{0,3}(#{1,6}|>|[-*+]|\d+\.)\s+/gm, "")
    .replace(/[*_`]{1,3}/g, "")
    .replace(/\s+/g, " ")
    .trim();
export function AgentBody({
  action,
  delegated,
  said,
  inspect,
  agent,
  record,
  zoom,
  locked,
}: {
  action: Action | undefined;
  delegated: DelegatedStatus | undefined;
  said: Said | undefined;
  inspect: () => void;
  agent: AgentRecord;
  record: CanvasRestore;
  zoom: number;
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
  const task = record.tasks.find((t) => t.assigneeId === agent.agentId && !closed(t.state));
  const running = !!thread && isRunning(thread);
  const blocked = !!thread && needsYou(thread);
  const last = thread && resolveNishThreadState(thread);
  const failed = last === "failed" || last === "limited";
  const asking = !!thread && !running && !blocked && !failed && !!said?.asks;
  const model = useModelName(agent, thread);
  const state = !thread ? (
    tr("غير متاح", "Unavailable")
  ) : blocked ? (
    threadStatus(thread)
  ) : running ? (
    action && thread.runtime?.activeRunId === action.runId ? (
      <Activity kind={action.kind} />
    ) : (
      threadStatus(thread)
    )
  ) : failed && !delegated ? (
    last === "limited" ? (
      tr("انتهت الحصة", "Limit reached")
    ) : (
      tr("تعذّر الرد", "No answer")
    )
  ) : delegated ? (
    {
      idle: tr("جاهز", "Ready"),
      pending: tr("بالانتظار", "Pending"),
      running: tr("يعمل", "Running"),
      waiting: tr("ينتظر", "Waiting"),
      completed: tr("اكتمل", "Completed"),
      failed: tr("تعذّر", "Failed"),
      cancelled: tr("أُلغي", "Cancelled"),
      interrupted: tr("متوقّف", "Stopped"),
    }[delegated.status]
  ) : asking ? (
    tr("يسألك", "Asks you")
  ) : (
    agentStatus(agent, record.unverifiedAgentIds.includes(agent.agentId))
  );
  const tone = !thread
    ? "bad"
    : blocked || asking
      ? "ask"
      : running || delegated?.status === "running"
        ? "live"
        : failed || delegated?.status === "failed"
          ? "bad"
          : "quiet";
  const far = zoom < 0.55;
  const words = plain(said?.text ?? "") || delegated?.result;
  return (
    <>
      <header className="nc-head">
        <button
          type="button"
          className="nc-face"
          aria-label={tr("إدارة ", "Manage ") + agent.name}
          onClick={inspect}
          style={far ? { fontSize: 15 * Math.min(1.9, 0.62 / zoom) } : undefined}
        >
          <ProviderInstanceIcon
            driverKind={agent.driver}
            displayName={agent.name}
            showBadge={false}
            iconClassName="size-6"
          />
          <bdi>{agent.name}</bdi>
          {lead && <Crown size={14} aria-label={tr("قائد الفريق", "Team lead")} />}
        </button>
        <span className="nc-state" data-tone={tone}>
          {!(running && action) && <i aria-hidden />}
          {!far && state}
        </span>
      </header>
      {!far && (
        <button
          type="button"
          className="nc-open"
          disabled={!thread}
          aria-label={tr("فتح محادثة ", "Open chat with ") + agent.name}
          onClick={() => open(agent)}
        >
          <span dir="auto" className="nc-said" data-empty={!words}>
            {words ||
              (running
                ? tr("ينظر إلى اللوحة…", "Looking at the board…")
                : failed
                  ? tr("لم يصل رده. اضغط لترى السبب.", "Its answer did not arrive. Tap to see why.")
                  : tr("اكتب له ليبدأ", "Write to it to begin"))}
          </span>
        </button>
      )}
      {!far && (
        <footer className="nc-foot">
          <span className="nc-owner">
            <bdi>{task?.title ?? (agent.delegation ? thread?.title : undefined) ?? model}</bdi>
          </span>
          {agent.delegation &&
            thread &&
            canOperate &&
            !locked &&
            (thread.runtime?.activeRunId && (running || blocked) ? (
              <button
                className="nc-do"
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
        </footer>
      )}
    </>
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
