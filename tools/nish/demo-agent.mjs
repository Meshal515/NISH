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

const choices = (pairs) => pairs.map(([value, name]) => ({ value, name }));
const config = [
  {
    type: "select", id: "model", name: "Model", category: "model", currentValue: "opus",
    options: choices([["opus", "Opus 5.5"], ["fable", "Fable 5.2"], ["sonnet", "Sonnet 5.5"], ["haiku", "Haiku 5.5"]]),
  },
  {
    type: "select", id: "effort", name: "Reasoning", category: "thought_level", currentValue: "high",
    options: choices([["low", "Low"], ["medium", "Medium"], ["high", "High"], ["xhigh", "Extra High"], ["max", "Max"]]),
  },
];

// One reply with everything the chat can draw, so a change to any of it shows in the pictures.
const RICH = `تم البناء. هذه مقارنة سريعة:

| الصفحة | قبل | بعد |
|---|---:|---:|
| الدخول | 820ms | 310ms |
| المتجر | 1.4s | 640ms |

معادلة التحسن: $1 - \\frac{310}{820} \\approx 62\\%$

\`\`\`mermaid
flowchart LR
  A[الدخول] --> B{صحيح؟}
  B -- نعم --> C[المتجر]
  B -- لا --> A
\`\`\`

> الملف المعدّل: \`src/Login.tsx\`

1. شغّل \`npm run dev\`
2. افتح [الصفحة](http://localhost:5173)
- [x] الاختبارات
- [ ] النشر
`;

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
  const steps = [
    { id: "t1", title: "Read index.html", kind: "read", locations: [{ path: "index.html" }] },
    { id: "t2", title: "Read src/styles.css", kind: "read", locations: [{ path: "src/styles.css" }] },
    { id: "t4", title: "grep -rn login src", kind: "search" },
    {
      id: "t5", title: "Edit src/Login.tsx", kind: "edit", locations: [{ path: "src/Login.tsx" }],
      content: [{
        type: "diff", path: "src/Login.tsx",
        oldText: "export function Login() {\n  return null;\n}\n",
        newText: "export function Login() {\n  const top = useInsets();\n  return <main style={{ paddingTop: top }}>\n    <h1>دخول</h1>\n  </main>;\n}\n",
      }],
    },
    {
      id: "t6", title: "npm test", kind: "execute", ms: 5000,
      content: [{ type: "content", content: text("> vitest run\n\n ✓ src/Login.test.tsx (4 tests) 212ms\n\n Test Files  1 passed (1)\n      Tests  4 passed (4)") }],
    },
  ];
  for (const { id, ms = 300, content, ...call } of steps) {
    update(sessionId, { sessionUpdate: "tool_call", toolCallId: id, ...call, status: "in_progress" });
    await pause(ms);
    update(sessionId, { sessionUpdate: "tool_call_update", toolCallId: id, status: "completed", ...(content ? { content } : {}) });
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
  update(sessionId, { sessionUpdate: "agent_message_chunk", content: text(RICH) });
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
    send({ id, result: { sessionId: "demo-session", configOptions: config } });
  } else if (method === "session/set_config_option") {
    const option = config.find((item) => item.id === params.configId);
    if (option) option.currentValue = params.value;
    send({ id, result: { configOptions: config } });
  } else if (method === "session/prompt") {
    await turn(params.sessionId);
    send({ id, result: { stopReason: "end_turn" } });
  } else if (id !== undefined) {
    send({ id, error: { code: -32601, message: "not supported" } });
  }
});
