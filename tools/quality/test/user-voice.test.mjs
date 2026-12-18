import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { userMessages, buildLog, isStanding } from "../lib/user-voice.mjs";

const transcript = (lines) => {
  const p = join(mkdtempSync(join(tmpdir(), "uv-")), "s.jsonl");
  writeFileSync(p, lines.map((l) => JSON.stringify(l)).join("\n"));
  return p;
};

test("only what the user typed: no tool results, meta, summaries or commands", () => {
  const p = transcript([
    { type: "user", message: { content: "Never touch the sidebar." } },
    { type: "assistant", message: { content: [{ type: "text", text: "ok" }] } },
    { type: "user", message: { content: [{ type: "tool_result", content: "file text" }] } },
    { type: "user", isMeta: true, message: { content: "meta" } },
    { type: "user", isCompactSummary: true, message: { content: "summary" } },
    { type: "user", message: { content: "<command-name>/compact</command-name>" } },
    { type: "user", message: { content: [{ type: "text", text: "لا تنشر شي" }] } },
  ]);
  assert.deepEqual(userMessages(p).map((m) => m.text), ["Never touch the sidebar.", "لا تنشر شي"]);
});

test("fits: every message verbatim, a 'not' never paraphrased away", () => {
  const log = buildLog([{ n: 1, text: "Do not publish until I say so." }, { n: 2, text: "hi" }]);
  assert.equal(log.omitted, 0);
  assert.match(log.text, /\(m1\) Do not publish until I say so\./);
});

test("over budget: standing orders survive however old, chatter goes first, and the gap is stated", () => {
  const msgs = [{ n: 1, text: "From now on, never touch the sidebar." }];
  for (let i = 2; i <= 400; i++) msgs.push({ n: i, text: `chatter ${i} `.repeat(10) });
  msgs.push({ n: 401, text: "ok" });
  const log = buildLog(msgs, 2000);
  assert.match(log.text, /\(m1\) From now on, never touch the sidebar\./);
  assert.match(log.text, /\(m401\) ok/);
  assert.ok(log.omitted > 0);
  assert.match(log.text, /left out/);
});

test("standing cues in both languages", () => {
  for (const t of ["ممنوع تلمس القائمة", "قررنا SQLite", "don't use Redis", "Decision: keep it"]) assert.ok(isStanding(t), t);
  assert.ok(!isStanding("what should we look at next?"));
});
