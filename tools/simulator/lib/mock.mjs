// A local stand-in for the Messages API. The agent's requests get the scenario's scripted replies, in order;
// side requests (a title, a summary from a small model) get a short canned answer. Every request is kept whole,
// with the clock time it arrived at, so the cost model can price it later. Listens on 127.0.0.1 only.
import { createServer } from "node:http";
import { estimateTokens } from "./cost.mjs";

export function startMock() {
  const requests = [];
  const state = { now: 0, script: [], step: null, stepGap: 5_000 };

  const server = createServer((req, res) => {
    let raw = "";
    req.on("data", (c) => (raw += c));
    req.on("end", () => {
      let body = {};
      try { body = JSON.parse(raw || "{}"); } catch {}
      const url = req.url ?? "";
      if (url.includes("count_tokens")) {
        res.writeHead(200, { "content-type": "application/json" });
        return res.end(JSON.stringify({ input_tokens: estimateTokens(raw) }));
      }
      if (!url.startsWith("/v1/messages")) {
        res.writeHead(404, { "content-type": "application/json" });
        return res.end("{}");
      }
      const main = Array.isArray(body.tools) && body.tools.length > 0;
      // A compaction gets a summary of a real one's size, not the next scripted reply: it is paid at every
      // compaction and then stays in the context, so its size is part of what is measured.
      const compaction = isCompaction(body);
      const reply = compaction ? { text: SUMMARY } : main ? state.script.shift() ?? { text: "Done." } : { text: "OK" };
      state.now += state.stepGap;
      requests.push({ at: state.now, step: state.step, kind: compaction ? "compaction" : main ? "agent" : "side", body, reply });
      // Claude Code watches the reported size to decide when the window is full and it must compact.
      sse(res, body.model, reply, estimateTokens(raw));
    });
  });

  return new Promise((resolve) => {
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address();
      resolve({
        url: `http://127.0.0.1:${port}`,
        requests,
        /** The replies the agent gets for the next prompt. */
        play(step, replies) { state.step = step; state.script = [...replies]; },
        advance(ms) { state.now += ms; },
        get now() { return state.now; },
        left() { return state.script.length; },
        close: () => new Promise((r) => server.close(r)),
      });
    });
  });
}

let ids = 0;
function sse(res, model, reply, promptTokens = 0) {
  const usage = { input_tokens: promptTokens, output_tokens: 0, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 };
  const events = [["message_start", { type: "message_start", message: { id: `msg_sim_${++ids}`, type: "message", role: "assistant", model, content: [], stop_reason: null, stop_sequence: null, usage } }]];
  if (reply.tool) {
    events.push(["content_block_start", { type: "content_block_start", index: 0, content_block: { type: "tool_use", id: `toolu_sim_${ids}`, name: reply.tool, input: {} } }]);
    events.push(["content_block_delta", { type: "content_block_delta", index: 0, delta: { type: "input_json_delta", partial_json: JSON.stringify(reply.input ?? {}) } }]);
  } else {
    events.push(["content_block_start", { type: "content_block_start", index: 0, content_block: { type: "text", text: "" } }]);
    events.push(["content_block_delta", { type: "content_block_delta", index: 0, delta: { type: "text_delta", text: reply.text ?? "" } }]);
  }
  events.push(["content_block_stop", { type: "content_block_stop", index: 0 }]);
  events.push(["message_delta", { type: "message_delta", delta: { stop_reason: reply.tool ? "tool_use" : "end_turn", stop_sequence: null }, usage: { output_tokens: replyTokens(reply) } }]);
  events.push(["message_stop", { type: "message_stop" }]);
  res.writeHead(200, { "content-type": "text/event-stream" });
  for (const [event, data] of events) res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  res.end();
}

/** What the scripted reply would have cost to write: its text or its tool call. Thinking is not simulated. */
export const replyTokens = (reply) => estimateTokens(reply.tool ? reply.tool + JSON.stringify(reply.input ?? {}) : reply.text ?? "");

const SUMMARY_SENTENCE = "The user and the assistant reviewed the report formatter, its padding rules and the tests, fixed the add helper, kept the sidebar untouched and agreed on the next checks. ";
/** About 3,000 tokens, the order of a real Claude Code compaction summary. */
export const SUMMARY = SUMMARY_SENTENCE.repeat(Math.ceil(12_000 / SUMMARY_SENTENCE.length)).slice(0, 12_000);

/** Claude Code's compaction request: its last user turn tells the model to answer with text only, a summary. */
export function isCompaction(body) {
  const last = body.messages?.at(-1);
  if (last?.role !== "user") return false;
  const text = typeof last.content === "string" ? last.content : JSON.stringify(last.content ?? "");
  return /Respond with TEXT ONLY/.test(text) && /summary/i.test(text);
}
