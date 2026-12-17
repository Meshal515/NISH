import { lazy, Suspense, useState } from "react";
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
  GitFork,
  Brain,
  Clock3,
} from "lucide-react";
import { useNavigate } from "@tanstack/react-router";
import { ProviderInstanceIcon } from "../../chat/ProviderInstanceIcon";
import { useDescendantSubagentShells, useVisibleThreadShells } from "../../../state/entities";
import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import { useRightPanelStore } from "../../../rightPanelStore";
import { useNishProjects, useNishThreads, needsYou, isRunning, threadStatus } from "../data";
import { Sheet } from "./Pages";
import { tr } from "./client";
import { agentStatus } from "./People";
import { useAgentChat } from "./route";

const Schedule = lazy(() => import("./Schedule"));
const row =
  "flex min-h-11 w-full min-w-0 items-center gap-3 rounded-xl px-2 text-start text-sm hover:bg-muted";
const heading = "mb-1 mt-5 px-2 text-xs font-medium text-muted-foreground";
function Subagents({ agent, open }: { agent: AgentRecord; open: () => void }) {
  const ref = scopeThreadRef(agent.environmentId, agent.threadId);
  const descendants = useDescendantSubagentShells(ref);
  const shells = useVisibleThreadShells(descendants.length > 0);
  if (!descendants.length) return null;
  const byId = new Map(
    shells
      .filter((t) => t.environmentId === agent.environmentId && !t.archivedAt)
      .map((t) => [t.id, t]),
  );
  // The native family selector returns parents before children and filters side chats.
  const depths = new Map([[agent.threadId, 0]]);
  const branches = descendants.flatMap(({ id, lineage }) => {
    const thread = byId.get(id);
    const parent = lineage.parentThreadId;
    const depth = parent ? depths.get(parent) : undefined;
    if (!thread || depth === undefined) return [];
    depths.set(id, depth + 1);
    return [{ thread, depth }];
  });
  if (!branches.length) return null;
  return (
    <button
      type="button"
      className="w-full rounded-xl text-start hover:bg-muted"
      onClick={() => {
        useRightPanelStore.getState().open(ref, "subagents");
        open();
      }}
    >
      <span className="sr-only">{tr("نشاط الوكلاء الفرعيين", "Subagent activity")}</span>
      {branches.map(({ thread, depth }) => (
        <span
          key={thread.id}
          data-nc-child=""
          className="flex min-h-11 items-center gap-2 border-s border-border px-3 py-2 text-xs text-muted-foreground"
          style={{ marginInlineStart: 16 + Math.min(depth, 4) * 12 }}
        >
          <bdi className="min-w-0 flex-1 truncate">{thread.title}</bdi>
          <span>{threadStatus(thread)}</span>
          <ArrowUpRight size={13} />
        </span>
      ))}
    </button>
  );
}
export function Team({
  saveGoal,
  record,
  select,
  focus,
  repos,
}: {
  saveGoal: (goal: string) => void;
  record: CanvasRestore;
  select: (agent: AgentRecord) => void;
  focus: (ref: string) => void;
  repos: () => void;
}) {
  const navigate = useNavigate();
  const threads = useNishThreads();
  const members = useNishProjects().flatMap((p) => p.memberProjects);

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
        <textarea
          aria-label={tr("هدف المشروع", "Project goal")}
          placeholder={tr("اكتب هدف المشروع…", "Add the project goal…")}
          dir="auto"
          rows={2}
          maxLength={600}
          className="mt-2 w-full resize-y rounded-lg bg-background/70 p-2 text-sm leading-relaxed outline-none focus:ring-1 focus:ring-inset focus:ring-ring"
          defaultValue={project.shared.goal}
          readOnly={["Archived", "Completed"].includes(project.state)}
          onBlur={(e) => {
            const value = e.currentTarget.value.trim();
            if (value !== project.shared.goal) saveGoal(value);
          }}
        />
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
          {thread && <Subagents agent={agent} open={() => chat(agent)} />}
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
  const [schedule, setup] = useState(false);
  if (schedule && thread)
    return (
      <Suspense
        fallback={
          <Sheet close={() => setup(false)} title={tr("الجدولة", "Schedule")}>
            …
          </Sheet>
        }
      >
        <Schedule
          thread={thread}
          agent={agent}
          projectId={record.project.projectId}
          board={record.project.title}
          close={() => setup(false)}
        />
      </Suspense>
    );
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
      {thread && (
        <button
          type="button"
          className={row}
          onClick={() => {
            useRightPanelStore
              .getState()
              .open(scopeThreadRef(agent.environmentId, agent.threadId), "subagents");
            chat(agent);
          }}
        >
          <GitFork size={18} />
          {tr("نشاط الوكلاء الفرعيين", "Subagent activity")}
        </button>
      )}
      {thread?.worktreePath && (
        <div className="px-2 py-1 text-xs text-muted-foreground">
          <span>{tr("نسخة عمل مستقلة", "Worktree")}</span> ·{" "}
          <bdi className="break-all">{thread.branch ?? thread.worktreePath}</bdi>
        </div>
      )}
      {thread && !locked && record.project.state !== "Paused" && agent.state !== "Archived" && (
        <button type="button" className={row} onClick={() => setup(true)}>
          <Clock3 size={18} />
          {tr("جدولة متابعة دورية", "Schedule recurring check-in")}
        </button>
      )}
      {!lead && !locked && agent.state !== "Archived" && (
        <button type="button" className={row} onClick={appoint}>
          <Crown size={18} />
          {tr("تعيينه أبًا للمشروع", "Make coordinator")}
        </button>
      )}
      {record.nodes.some((n) => n.refId === agent.agentId) && (
        <button type="button" className={row} onClick={() => focus(agent.agentId)}>
          <Focus size={18} />
          {tr("تحديد على الكانفاس", "Locate on canvas")}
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
                    "يستطيع الوكيل طلب الهدف ودوره ومهامه. يطّلع الأب على الفريق وكل المهام المفتوحة. تظهر وجهات المحادثات بين الوكلاء المصرّح لهم عبر روابط التواصل والتفويض. تبقى صلاحيات الخزنة مستقلة.",
                    "The agent can retrieve its role, goal and tasks. The coordinator can see the team and all open tasks. Opted-in linked agents can discover chat destinations. Vault permissions stay separate.",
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
