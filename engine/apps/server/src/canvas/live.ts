import type { CanvasActivity, CanvasResult, CanvasSignal } from "@t3tools/contracts";
import * as Clock from "effect/Clock";
import * as Effect from "effect/Effect";
import * as DateTime from "effect/DateTime";
import type * as SqlClient from "effect/sql/SqlClient";

// Only a category leaves this process. Commands, tool arguments and reasoning stay in the thread.
export function describe(type: string, detail: string): CanvasActivity {
  switch (type) {
    case "web_search":
    case "file_search":
      return "searching";
    case "file_change":
      return "editing";
    case "reasoning":
      return "thinking";
    case "assistant_message":
      return "writing";
    case "todo_list":
    case "proposed_plan":
      return "planning";
    case "subagent":
      return "delegating";
    case "compaction":
      return "summarizing";
    case "handoff":
      return "handoff";
    case "command_execution":
    case "dynamic_tool":
      if (
        /(?:^|[ /])(?:vitest|pytest|jest|test|cargo test|go test|playwright)(?:\s|$)/iu.test(detail)
      )
        return "testing";
      if (/^(?:cat|head|tail|less|sed -n|read|view|.*_read)(?:[ _]|$)/iu.test(detail))
        return "reading";
      if (/^(?:rg|find|grep|glob|.*search)(?:[ _]|$)/iu.test(detail)) return "searching";
      if (/^(?:write|edit|apply_patch|.*_write)/iu.test(detail)) return "editing";
      if (/^t3_thread_send|^task_delegate/iu.test(detail)) return "delegating";
      return "running";
    default:
      return "waiting";
  }
}
export const readLive = Effect.fn("Canvas.live")(function* (
  projectId: string,
  sql: SqlClient.SqlClient,
) {
  const activity: { agentId: string; runId: string; kind: CanvasActivity }[] = [];
  const signals: CanvasSignal[] = [];
  const members = yield* sql<{ id: string; thread: string }>`
    SELECT json_extract(a.value,'$.agentId') AS id, t.thread_id AS thread
    FROM canvas_projects p, json_each(p.snapshot,'$.agents') a
    JOIN orchestration_v2_projection_threads t ON t.thread_id=json_extract(a.value,'$.threadId')
    WHERE p.project_id=${projectId} AND t.deleted_at IS NULL AND json_extract(p.snapshot,'$.project.pageKind') IS NULL
    AND json_extract(p.snapshot,'$.project.state') NOT IN ('Archived','Completed')
    AND json_extract(a.value,'$.state')<>'Archived'`;
  if (members.length) {
    const agents = new Map(members.map((m) => [m.thread, m.id]));
    const threads = sql.in([...agents.keys()]);
    const running = yield* sql<{ thread: string; runId: string; type: string; detail: string }>`
      SELECT i.thread_id AS thread,i.run_id AS runId,i.type,
      CASE WHEN i.type='dynamic_tool' THEN substr(json_extract(i.payload_json,'$.toolName'),1,100)
        WHEN i.type='command_execution' THEN substr(json_extract(i.payload_json,'$.input'),1,128) ELSE '' END AS detail
      FROM orchestration_v2_projection_runs r
      CROSS JOIN orchestration_v2_projection_turn_items i
      WHERE r.thread_id IN ${threads} AND r.status IN ('preparing','starting','running','waiting')
      AND i.thread_id=r.thread_id AND i.run_id=r.run_id AND i.status IN ('pending','running','waiting')
      AND i.type NOT IN ('user_message','notification','system_notice') ORDER BY i.updated_at DESC,i.ordinal DESC`;
    const seen = new Set<string>();
    for (const row of running) {
      const agentId = agents.get(row.thread);
      if (!agentId || seen.has(agentId)) continue;
      seen.add(agentId);
      activity.push({ agentId, runId: row.runId, kind: describe(row.type, row.detail ?? "") });
    }
    // Short overlap on indexed timestamps bridges refreshes. The client consumes each id once.
    if (members.length > 1) {
      const since = (yield* Clock.currentTimeMillis) - 12000;
      const messages = yield* sql<{
        messageId: string;
        sender: string;
        recipient: string;
        body: string;
      }>`
        SELECT message_id AS messageId,thread_id AS recipient,json_extract(payload_json,'$.senderThreadId') AS sender,
          substr(coalesce(json_extract(payload_json,'$.text'),''),1,1200) AS body
        FROM orchestration_v2_projection_messages
        WHERE thread_id IN ${threads} AND role='user' AND streaming=0 AND created_at>=${DateTime.formatIso(DateTime.makeUnsafe(since))}
        AND json_extract(payload_json,'$.createdBy')='agent' AND json_extract(payload_json,'$.linkedSender') IS NULL
        AND json_extract(payload_json,'$.senderThreadId') IN ${threads} ORDER BY created_at DESC LIMIT 24`;
      for (const m of messages) {
        const senderId = agents.get(m.sender),
          recipientId = agents.get(m.recipient);
        if (senderId && recipientId && senderId !== recipientId)
          signals.push({
            source: "thread",
            senderId,
            recipientId,
            messageId: m.messageId,
            body: m.body,
          });
      }
      const records = yield* sql<{
        messageId: string;
        senderId: string;
        recipientId: string;
        body: string;
      }>`
        SELECT m.message_id AS messageId,json_extract(m.payload,'$.senderId') AS senderId,json_extract(m.payload,'$.recipientId') AS recipientId,
        substr(json_extract(m.payload,'$.body'),1,1200) AS body
        FROM (SELECT project_id,sequence,payload,message_id FROM canvas_messages WHERE project_id=${projectId} ORDER BY sequence DESC LIMIT 48) m JOIN canvas_events e ON e.project_id=m.project_id AND e.sequence=m.sequence
        WHERE m.project_id=${projectId} AND json_extract(e.payload,'$.occurredAt')>=${since}
        AND json_extract(m.payload,'$.deliveryState') IN ('Sent','Delivered') ORDER BY m.sequence DESC LIMIT 24`;
      const ids = new Set(agents.values());
      for (const m of records)
        if (
          ids.has(m.senderId) &&
          ids.has(m.recipientId) &&
          m.senderId !== m.recipientId &&
          !signals.some((s) => s.messageId === m.messageId)
        )
          signals.push({ ...m, source: "canvas" });
    }
  }
  const delegated = yield* sql<
    NonNullable<Extract<CanvasResult, { type: "live" }>["delegated"]>[number]
  >`
    SELECT json_extract(a.value,'$.agentId') AS agentId, s.status,
      substr(json_extract(s.payload_json,'$.result'),1,320) AS result
    FROM canvas_projects p, json_each(p.snapshot,'$.agents') a
    JOIN orchestration_v2_projection_threads c ON c.thread_id=json_extract(a.value,'$.threadId')
    JOIN orchestration_v2_projection_subagents s ON s.subagent_id = (
      SELECT next.subagent_id FROM orchestration_v2_projection_subagents next
      WHERE next.child_thread_id=c.thread_id AND next.origin='app_owned'
        AND next.thread_id=json_extract(a.value,'$.delegation.parentThreadId')
        AND next.provider=json_extract(a.value,'$.instanceId')
        AND EXISTS (
          SELECT 1 FROM orchestration_v2_projection_subagents original
          WHERE original.subagent_id=json_extract(a.value,'$.delegation.taskId')
            AND original.thread_id=next.thread_id AND original.child_thread_id=c.thread_id
            AND original.run_id=json_extract(a.value,'$.delegation.parentRunId')
            AND original.provider=next.provider AND original.origin='app_owned'
        )
        AND (
          next.subagent_id=json_extract(a.value,'$.delegation.taskId')
          OR EXISTS (
            SELECT 1 FROM orchestration_v2_projection_runs followUp
            WHERE followUp.thread_id=c.thread_id AND followUp.provider=next.provider
              AND json_extract(followUp.payload_json,'$.delegatedTaskId')=next.subagent_id
          )
        )
      ORDER BY next.started_at DESC, next.updated_at DESC, next.subagent_id DESC LIMIT 1
    )
    WHERE p.project_id=${projectId} AND c.deleted_at IS NULL AND c.archived_at IS NULL
      AND json_extract(a.value,'$.state')<>'Archived' ORDER BY s.started_at LIMIT 100`;
  // The board shows what each member last said, from its own finished replies.
  const said: { agentId: string; messageId: string; text: string; asks?: boolean }[] = [];
  for (const member of members.slice(0, 16)) {
    const [reply] = yield* sql<{ messageId: string; text: string; asks: number }>`
      SELECT message_id AS messageId,substr(json_extract(payload_json,'$.text'),1,600) AS text,
        rtrim(json_extract(payload_json,'$.text'),' "»”)*_' || char(10,13)) LIKE '%?'
          OR rtrim(json_extract(payload_json,'$.text'),' "»”)*_' || char(10,13)) LIKE '%؟' AS asks
      FROM orchestration_v2_projection_messages
      WHERE thread_id=${member.thread} AND role='assistant' AND streaming=0
        AND trim(coalesce(json_extract(payload_json,'$.text'),''))<>''
      ORDER BY created_at DESC,message_id DESC LIMIT 1`;
    if (!reply) continue;
    const { asks, ...words } = reply;
    said.push({ agentId: member.id, ...words, ...(asks ? { asks: true } : {}) });
  }
  const [latest] = yield* sql<{
    version: number;
  }>`SELECT sequence AS version FROM canvas_events WHERE project_id=${projectId} ORDER BY sequence DESC LIMIT 1`;
  return {
    type: "live" as const,
    activity,
    signals,
    ...(said.length ? { said } : {}),
    ...(delegated.length ? { delegated } : {}),
    ...latest,
  };
});
