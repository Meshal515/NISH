// A stand-in agent for the screen photographs: speaks the Agent Client Protocol over stdio, costs nothing and
// shows a chat with a plan, tool calls, a permission question, code and prose. Test-only; never in the APK.
import { createInterface } from "node:readline";

const send = (message) => process.stdout.write(JSON.stringify({ jsonrpc: "2.0", ...message }) + "\n");
const waiting = new Map();
let nextId = 1000;
const ask = (method, params) =>
  new Promise((resolve) => {
    waiting.set(++nextId, resolve);
    send({ id: nextId, method, params });
  });
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const update = (sessionId, body) => send({ method: "session/update", params: { sessionId, update: body } });
const text = (value) => ({ type: "text", text: value });

async function turn(sessionId) {
  update(sessionId, {
    sessionUpdate: "plan",
    entries: [
      { content: "قراءة ملفات المشروع", priority: "medium", status: "completed" },
      { content: "بناء صفحة الهبوط", priority: "medium", status: "in_progress" },
      { content: "تجربة الصفحة على الجوال", priority: "medium", status: "pending" },
    ],
  });
  update(sessionId, { sessionUpdate: "agent_message_chunk", content: text("أبدأ بقراءة المشروع.\n\n") });
  for (const [id, title, kind] of [["t1", "Read index.html", "read"], ["t2", "ls -la", "execute"]]) {
    update(sessionId, { sessionUpdate: "tool_call", toolCallId: id, title, kind, status: "in_progress" });
    await pause(300);
    update(sessionId, { sessionUpdate: "tool_call_update", toolCallId: id, status: "completed" });
  }
  update(sessionId, {
    sessionUpdate: "agent_message_chunk",
    content: text("جهزت الهيكل:\n\n```html\n<main>\n  <h1>متجري</h1>\n</main>\n```\n\n- واجهة بسيطة\n- تدعم العربي\n\n"),
  });
  await ask("session/request_permission", {
    sessionId,
    toolCall: { toolCallId: "t3", title: "npm run build", kind: "execute", status: "pending" },
    options: [
      { optionId: "yes", name: "Allow", kind: "allow_once" },
      { optionId: "no", name: "Reject", kind: "reject_once" },
    ],
  });
  update(sessionId, { sessionUpdate: "agent_message_chunk", content: text("تم البناء.") });
}

createInterface({ input: process.stdin }).on("line", async (line) => {
  let message;
  try {
    message = JSON.parse(line);
  } catch {
    return;
  }
  const { id, method, params } = message;
  if (method === undefined) {
    waiting.get(id)?.(message.result);
    return;
  }
  if (method === "initialize") {
    send({ id, result: { protocolVersion: 1, agentCapabilities: {}, authMethods: [] } });
  } else if (method === "session/new") {
    send({ id, result: { sessionId: "demo-session" } });
  } else if (method === "session/prompt") {
    await turn(params.sessionId);
    send({ id, result: { stopReason: "end_turn" } });
  } else if (id !== undefined) {
    send({ id, error: { code: -32601, message: "not supported" } });
  }
});
