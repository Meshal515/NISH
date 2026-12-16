import type { AgentRecord, CanvasRestore } from "@t3tools/contracts";
import {
  ArrowUpRight,
  AtSign,
  CheckSquare,
  Crown,
  FolderGit2,
  ChartNoAxesColumn,
  MessagesSquare,
  Focus,
  Brain,
  Clock3,
} from "lucide-react";
import { useNavigate } from "@tanstack/react-router";
import { ProviderInstanceIcon } from "../../chat/ProviderInstanceIcon";
import { useThreadShells } from "../../../state/entities";
import { useNishProjects, useNishThreads, needsYou, isRunning, threadStatus } from "../data";
import { Sheet } from "./Pages";
import { tr } from "./client";
import { agentStatus } from "./People";
import { useAgentChat } from "./route";

const row =
  "flex min-h-11 w-full min-w-0 items-center gap-3 rounded-xl px-2 text-start text-sm hover:bg-muted";
const heading = "mb-1 mt-5 px-2 text-xs font-medium text-muted-foreground";
export function Team({
  record,
  select,
  focus,
  repos,
}: {
  record: CanvasRestore;
  select: (agent: AgentRecord) => void;
  focus: (ref: string) => void;
  repos: () => void;
}) {
  const navigate = useNavigate();
  const threads = useNishThreads();
  const members = useNishProjects().flatMap((p) => p.memberProjects);
  const shells = useThreadShells();
  const chat = useAgentChat(record.project.projectId);
  const { project, agents, tasks } = record;
  const leader = agents.find((a) => a.agentId === project.coordinatorId);
  const team = agents.map((agent) => ({
    agent,
    thread: threads.find((t) => t.id === agent.threadId && t.environmentId === agent.environmentId),
  }));
  const working = team.filter(({ thread }) => thread && isRunning(thread)).length;
  const open = tasks.filter((t) => !["Completed", "Cancelled"].includes(t.state));
  return (
    <>
      <div className="mb-3 rounded-2xl bg-muted/60 p-4">
        <h2 className="truncate font-semibold">{project.title}</h2>
        <div className="my-3 flex gap-4 text-xs text-muted-foreground">
          <span>
            {tr("يعمل الآن", "Working")}{" "}
            <bdi>
              {working} / {agents.length}
            </bdi>
          </span>
          <span>
            {tr("مهام مفتوحة", "Open tasks")} {open.length}
          </span>
        </div>
        {leader ? (
          <button
            className="flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-foreground px-3 text-sm text-background"
            type="button"
            disabled={!team.some((t) => t.agent === leader && t.thread)}
            onClick={() => chat(leader)}
          >
            <Crown size={16} />
            <span className="truncate">
              {tr("محادثة الأب", "Chat with coordinator")} · {leader.name}
            </span>
          </button>
        ) : (
          <p className="text-xs leading-relaxed">
            {agents.length
              ? tr("اختر وكيلًا وعيّنه أبًا للمشروع.", "Select an agent to appoint a coordinator.")
              : tr(
                  "أضف وكيلًا ليصبح أبًا للمشروع.",
                  "Add your first agent to coordinate this project.",
                )}
          </p>
        )}
      </div>
      <h3 className={heading}>{tr("الفريق", "Team")}</h3>
      {team.map(({ agent, thread }) => (
        <div key={agent.agentId}>
          <button type="button" className={row} onClick={() => select(agent)}>
            <ProviderInstanceIcon
              driverKind={agent.driver}
              displayName={agent.name}
              showBadge={false}
              iconClassName="size-5"
            />
            <span className="min-w-0 flex-1 truncate">{agent.name}</span>
            {agent === leader && <Crown size={15} />}
            <small className="text-muted-foreground">
              {!thread
                ? tr("غير متاح", "Unavailable")
                : needsYou(thread) || isRunning(thread)
                  ? threadStatus(thread)
                  : agentStatus(agent, record.unverifiedAgentIds.includes(agent.agentId))}
            </small>
          </button>
          {shells
            .filter(
              (child) =>
                child.environmentId === agent.environmentId &&
                child.lineage.relationshipToParent === "subagent" &&
                child.lineage.parentThreadId === agent.threadId &&
                !child.archivedAt,
            )
            .map((child) => (
              <div
                key={child.id}
                data-nc-child=""
                className="ms-4 flex items-center gap-2 border-s border-border px-3 py-2 text-xs text-muted-foreground"
              >
                <bdi className="min-w-0 flex-1 truncate">{child.title}</bdi>
                <span>{threadStatus(child)}</span>
              </div>
            ))}
        </div>
      ))}
      {open.length > 0 && <h3 className={heading}>{tr("المهام الحالية", "Current tasks")}</h3>}
      {open.map((task) => (
        <button key={task.taskId} type="button" className={row} onClick={() => focus(task.taskId)}>
          <CheckSquare size={17} />
          <span className="min-w-0 flex-1 truncate">{task.title}</span>
          <small className="max-w-24 truncate text-muted-foreground">
            {agents.find((a) => a.agentId === task.assigneeId)?.name ??
              tr("غير مسندة", "Unassigned")}
          </small>
        </button>
      ))}
      <div className="my-3 border-y border-border/60 py-2">
        <button type="button" className={row} onClick={repos}>
          <FolderGit2 size={17} />
          {tr("المستودعات", "Repositories")}
          <span className="ms-auto text-muted-foreground">{project.repositories.length}</span>
        </button>
        {project.repositories.map((link) => {
          const member = members.find(
            (m) => m.environmentId === link.environmentId && m.id === link.projectId,
          );
          return (
            <button
              type="button"
              key={link.repoId}
              className="mb-1 flex min-h-10 w-full items-center gap-2 rounded-xl bg-muted/60 px-3 text-xs"
              onClick={repos}
            >
              <bdi className="truncate">
                {member?.title ?? tr("مشروع غير متصل", "Offline project")}
              </bdi>
              <span className="ms-auto shrink-0 text-muted-foreground">
                {link.access === "Write" ? tr("تعديل", "Write") : tr("قراءة", "Read")}
              </span>
            </button>
          );
        })}
        <button type="button" className={row} onClick={() => void navigate({ to: "/usage" })}>
          <ChartNoAxesColumn size={17} />
          {tr("استهلاك الحسابات", "Account usage")}
          <ArrowUpRight className="ms-auto" size={15} />
        </button>
        <button
          type="button"
          className={row}
          onClick={() => void navigate({ to: "/nish/vault", search: { mode: "memory" } })}
        >
          <Brain size={17} />
          {tr("الذاكرة والصلاحيات", "Memory and permissions")}
        </button>
        <button
          type="button"
          className={row}
          onClick={() => void navigate({ to: "/settings/scheduled-tasks" })}
        >
          <Clock3 size={17} />
          {tr("الأتمتة", "Automations")}
        </button>
      </div>
    </>
  );
}
export function AgentActions({
  record,
  agent,
  close,
  focus,
  allowBrief,
  appoint,
  rename,
  locked,
}: {
  record: CanvasRestore;
  agent: AgentRecord;
  close: () => void;
  focus: (ref: string) => void;
  allowBrief: (enabled: boolean) => void;
  appoint: () => void;
  rename: (name: string) => void;
  locked: boolean;
}) {
  const chat = useAgentChat(record.project.projectId);
  const thread = useNishThreads().find(
    (t) => t.id === agent.threadId && t.environmentId === agent.environmentId,
  );
  const lead = agent.agentId === record.project.coordinatorId;
  return (
    <Sheet
      title={lead ? tr("أب المشروع", "Project coordinator") : tr("إدارة الوكيل", "Agent controls")}
      close={close}
    >
      <div className="mb-3 flex items-center gap-3 rounded-2xl bg-muted/60 p-4">
        <ProviderInstanceIcon
          driverKind={agent.driver}
          displayName={agent.name}
          showBadge={false}
          iconClassName="size-8"
        />
        <div className="min-w-0 flex-1">
          <input
            key={agent.name}
            aria-label={tr("تغيير الاسم", "Rename agent")}
            className="w-full truncate font-semibold"
            readOnly={locked}
            defaultValue={agent.name}
            onFocus={(e) => e.target.select()}
            onKeyDown={(e) => {
              if (e.key === "Enter") e.currentTarget.blur();
            }}
            onBlur={(e) => {
              const name = e.target.value.trim() || agent.name;
              e.target.value = name;
              if (name !== agent.name) rename(name);
            }}
          />
          <div className="truncate text-xs text-muted-foreground">
            {thread?.modelSelection.model ?? agent.modelId} ·{" "}
            {thread?.providerInstanceId ?? agent.instanceId}
          </div>
        </div>
      </div>
      <button type="button" className={row} disabled={!thread} onClick={() => chat(agent)}>
        <MessagesSquare size={18} />
        {thread ? tr("فتح المحادثة", "Open chat") : tr("المحادثة غير متاحة", "Chat unavailable")}
        <AtSign className="ms-auto" size={16} />
      </button>
      {!lead && !locked && agent.state !== "Archived" && (
        <button type="button" className={row} onClick={appoint}>
          <Crown size={18} />
          {tr("تعيينه أبًا للمشروع", "Make coordinator")}
        </button>
      )}
      {record.nodes.some((n) => n.refId === agent.agentId) && (
        <button type="button" className={row} onClick={() => focus(agent.agentId)}>
          <Focus size={18} />
          {tr("تحديد على اللوحة", "Locate on canvas")}
        </button>
      )}
      {!locked && agent.state !== "Archived" && (
        <label className="my-2 flex cursor-pointer items-start gap-3 rounded-xl bg-muted/50 p-3 text-sm">
          <input
            className="mt-1"
            type="checkbox"
            checked={!!agent.briefAccess}
            disabled={
              !agent.briefAccess && (!thread || thread.providerInstanceId !== agent.instanceId)
            }
            onChange={(e) => allowBrief(e.target.checked)}
          />
          <span>
            {tr("السماح بقراءة موجز المشروع", "Allow project brief access")}
            <small className="mt-1 block leading-relaxed text-muted-foreground">
              {thread?.providerInstanceId !== agent.instanceId
                ? tr("المزوّد المرتبط غير متاح.", "Linked provider unavailable.")
                : tr(
                    "يستطيع الوكيل طلب الهدف ودوره ومهامه. يطّلع الأب على الفريق وكل المهام المفتوحة. تبقى صلاحيات الخزنة مستقلة.",
                    "The agent can retrieve its role, goal and tasks. The coordinator can see the team and all open tasks. Vault permissions stay separate.",
                  )}
            </small>
          </span>
        </label>
      )}
      {record.tasks
        .filter((t) => t.assigneeId === agent.agentId)
        .map((t) => (
          <button className={row} type="button" key={t.taskId} onClick={() => focus(t.taskId)}>
            <CheckSquare size={17} />
            <span className="truncate">{t.title}</span>
          </button>
        ))}
    </Sheet>
  );
}
