// NISH's conversation log, version 1: the user's own words, verbatim, in order. Nothing here reads an answer key.
// Why the user's words: orders, decisions, corrections and the reasons the user gave all arrive there, while what
// the agent found in files can be found again. When the words outgrow the budget, standing orders and the newest
// messages stay whole and the rest are counted, never paraphrased: a paraphrase can drop a "not".
import { readFileSync } from "node:fs";

export const estimateTokens = (text) => Math.ceil(Buffer.byteLength(text, "utf8") / 4);

// Written once from how people state lasting rules, in English and Arabic, not from any test's facts.
const STANDING = [
  /\b(never|always|must|mustn't|do not|don't|only|from now on|remember|rule|decision|decided|correction|instead|no longer|stop|forbidden|not allowed|without asking|failed|didn't work|doesn't work|next step)\b/i,
  /(لا ت|أبد|ابد|دائم|دايم|لازم|يجب|ممنوع|فقط|بس |من الآن|من الحين|تذكر|قرار|قررنا|تصحيح|بدل|فشل|ما اشتغل|ما زبط|الخطوة الجاية|الخطوة التالية|بدون ما تسأل|بدون إذن)/,
];
export const isStanding = (text) => STANDING.some((re) => re.test(text));

/** The user's typed messages from a Claude Code session transcript, oldest first, numbered from 1. */
export function userMessages(transcriptPath) {
  const out = [];
  for (const line of readFileSync(transcriptPath, "utf8").split("\n")) {
    if (!line) continue;
    let d;
    try { d = JSON.parse(line); } catch { continue; }
    if (d.type !== "user" || d.isMeta || d.isCompactSummary) continue;
    const c = d.message?.content;
    const text = typeof c === "string" ? c : Array.isArray(c) && c.every((b) => b.type === "text") ? c.map((b) => b.text).join("\n") : null;
    if (!text || text.startsWith("<command-") || text.startsWith("<local-command") || text.includes("<system-reminder>")) continue;
    out.push({ n: out.length + 1, text: text.trim() });
  }
  return out;
}

/** The log block for a model: everything if it fits, else standing orders and the newest whole, the rest counted. */
export function buildLog(messages, budget = 8000) {
  const head = "# Conversation log (NISH): the user's own messages, verbatim, oldest first. A later message overrides an earlier one on the same subject. Anything not here was not said by the user.";
  const line = (m) => `(m${m.n}) ${m.text.replace(/\s*\n\s*/g, " / ")}`;
  const all = messages.map(line);
  if (estimateTokens([head, ...all].join("\n")) <= budget) return { text: [head, ...all].join("\n"), kept: messages.length, omitted: 0 };
  const keep = new Set();
  let used = estimateTokens(head) + 40;
  const take = (m) => {
    const t = estimateTokens(line(m)) + 1;
    if (keep.has(m.n) || used + t > budget) return;
    keep.add(m.n); used += t;
  };
  for (const m of [...messages].reverse()) if (isStanding(m.text)) take(m); // newest standing orders first
  for (const m of [...messages].reverse()) take(m);
  const omitted = messages.length - keep.size;
  const body = messages.filter((m) => keep.has(m.n)).map(line);
  return { text: [head, `(${omitted} older messages without a standing order are left out; read the transcript for them.)`, ...body].join("\n"), kept: keep.size, omitted };
}
