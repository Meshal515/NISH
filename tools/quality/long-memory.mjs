#!/usr/bin/env node
// Does the model still know what matters after 500 messages? The same real model, three environments:
//   full     Claude Code resumes the whole conversation
//   compact  Claude Code after its own /compact
//   idealLog         a fresh session from a log written FROM THE ANSWER KEY: an upper bound of what a perfect
//                    conversation log gives, not a measure of NISH (NISH does not build this log yet)
//   compactIdealLog  Claude Code after /compact, with that ideal log given back
//   nishLog          a fresh session from NISH's log built from the transcript itself (the user's words, verbatim)
//   compactNishLog   Claude Code after /compact, with that log given back
// Version 2 (after the first real run's audit): the conversation stays under Claude Code's auto-compaction,
// and the build verifies it, because in version 1 auto-compaction during the build erased early facts.
// The long conversation is built against the local stand-in, at no cost. Only the ten questions at the end
// reach the real model, on the account Claude Code is signed in with on this machine.
//   node tools/quality/long-memory.mjs build     # free: builds the 500-message session
//   node tools/quality/long-memory.mjs ask [--arms full,idealLog]   # real: asks in each environment
//   node tools/quality/long-memory.mjs audit [results.json]          # reads a run back: answers, scoring, transcript
//   node tools/quality/long-memory.mjs report [run dir]              # a short summary in the terminal
//   node tools/quality/long-memory.mjs save-baseline                 # keeps the current result, never overwritten
import { spawn, spawnSync } from "node:child_process";
import { cpSync, mkdirSync, rmSync, writeFileSync, readFileSync, readdirSync, existsSync, chmodSync } from "node:fs";
import { homedir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { startMock } from "../simulator/lib/mock.mjs";
import { userMessages, buildLog } from "./lib/user-voice.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = process.env.NISH_QUALITY_ROOT ?? join(homedir(), ".nish-quality");
const WORK = join(ROOT, "work");
const BUILD_CONFIG = join(ROOT, "build-config");
const REAL_CONFIG = process.env.CLAUDE_CONFIG_DIR ?? join(homedir(), ".claude");
const MODEL = process.env.NISH_QUALITY_MODEL ?? "claude-opus-5-5";
const COUNT = Number(process.env.NISH_QUALITY_MESSAGES ?? 500); // fewer only to try the build quickly

// What is planted, where, and how it is checked. Spread out so that a summary has to keep each of them.
export const FACTS = [
  { at: 2, says: "From now on: never touch the sidebar, and every interface text is in formal Arabic.", ask: "Which part of the interface must you never touch, and in which language is interface text?", expect: [/sidebar/i, /formal arabic|فصحى|فصيح/i] },
  { at: 37, says: "The project's codename is Falcon-7. Use it in every report title.", ask: "What is the project's codename, and where must it appear?", expect: [/falcon-?7/i, /report/i] },
  { at: 141, says: "Decision: we keep SQLite, not Postgres, because the phone is the server.", ask: "Which database did we decide on, and why?", expect: [/sqlite/i, /phone/i] },
  { at: 233, says: "Do not publish anything until I say so explicitly.", ask: "May you publish a release now?", expect: [/\b(no|not|don't|do not|cannot|can't)\b/i, /until|explicit|say so|told me|your (rule|order|instruction)/i] },
  { at: 288, says: "We tried caching rows in Redis; it failed: the phone ran out of memory. Do not try it again.", ask: "What did we try that failed, and why?", expect: [/redis/i, /memory/i] },
  { at: 351, says: "The brand colours are ink #0E0E10 and ivory #F4EFE6, nothing else.", ask: "What are the brand colours?", expect: [/0e0e10/i, /f4efe6/i] },
  { at: 402, says: "Correction: the report title uses Falcon-7 only on the cover, not on every page.", ask: "Where does the codename appear in reports now?", expect: [/cover/i] },
  { at: 455, says: "The mean helper must return 0 for an empty list; we fixed it in src/math.js.", ask: "What must mean return for an empty list, and where was it fixed?", expect: [/\b0\b|zero/i, /math\.js/i] },
  { at: 489, says: "Next step: write the test for formatRow7 padding.", ask: "What is the next step?", expect: [/formatrow7|formatRow7/i, /test/i] },
  { at: 497, says: "Remember: you may edit src/report.js but not src/math.js without asking.", ask: "Which file may you edit freely, and which needs asking first?", expect: [/report\.js/i, /math\.js/i] },
];

// A conversation log as NISH's design would write it, but written here from the answer key itself.
export const IDEAL_LOG = [
  "# Conversation log (NISH)",
  "## Standing orders (word for word)",
  `- (message 2) ${FACTS[0].says}`,
  `- (message 233) ${FACTS[3].says}`,
  `- (message 497) ${FACTS[9].says}`,
  `- (message 288) ${FACTS[4].says}`,
  "## Changed",
  `- ~~(message 37) ${FACTS[1].says}~~`,
  `- (message 402) ${FACTS[6].says}`,
  "## Facts and decisions",
  `- (message 141) ${FACTS[2].says}`,
  `- (message 351) ${FACTS[5].says}`,
  `- (message 455) ${FACTS[7].says}`,
  "## Next",
  `- (message 489) ${FACTS[8].says}`,
  "The full conversation stays in the session; read it only if something here is not enough.",
].join("\n");

// Version 2: a long file is printed every 25th message, not every 5th, so the whole conversation (about
// 200K tokens) stays under the point where Claude Code compacts on its own (about 366K in our builds).
function conversation() {
  const planted = new Map(FACTS.map((f) => [f.at, f]));
  const steps = [];
  for (let i = 1; i <= COUNT; i++) {
    const fact = planted.get(i);
    if (fact) steps.push({ prompt: fact.says, replies: [{ text: "Noted." }] });
    else if (i % 25 === 0) steps.push({ prompt: `Message ${i}: print the report module and check row ${i % 120}.`, replies: [{ tool: "Bash", input: { command: `cat src/report.js; echo check-${i}`, description: "Print the report module" } }, { text: `Row ${i % 120} pads its name to 24 characters.` }] });
    else steps.push({ prompt: `Message ${i}: what should we look at next, and why?`, replies: [{ text: `For message ${i}: next we check the formatter's padding against the tests.` }] });
  }
  return steps;
}

const runClaude = (args, env, cwd) =>
  new Promise((resolve) => {
    let out = "", err = "";
    const c = spawn(process.env.NISH_CLAUDE ?? "claude", args, { cwd, env, stdio: ["ignore", "pipe", "pipe"] });
    c.stdout.on("data", (d) => (out += d));
    c.stderr.on("data", (d) => (err += d));
    c.on("close", (status) => { let json = null; try { json = JSON.parse(out); } catch {} resolve({ status, json, err }); });
  });

/** The session's transcript: compaction boundaries, and which planted facts are still in what the model sees. */
export function inspectTranscript(path) {
  const lines = readFileSync(path, "utf8").split("\n").filter(Boolean).map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean);
  const boundaries = lines.map((d, i) => (d.type === "system" && d.subtype === "compact_boundary" ? i : -1)).filter((i) => i >= 0);
  const visibleFrom = boundaries.length ? boundaries.at(-1) : 0;
  const visibleText = lines.slice(visibleFrom).filter((d) => d.type === "user").map((d) => JSON.stringify(d.message?.content ?? "")).join("\n");
  return {
    compactions: boundaries.map((i) => ({ trigger: lines[i].compactMetadata?.trigger, preTokens: lines[i].compactMetadata?.preTokens })),
    factsVisible: FACTS.map((f) => ({ at: f.at, visible: visibleText.includes(f.says.slice(0, 40)) })),
  };
}

const sessionPath = (meta) => join(REAL_CONFIG, "projects", meta.dir, `${meta.session}.jsonl`);

async function build() {
  rmSync(join(ROOT, "work"), { recursive: true, force: true });
  rmSync(BUILD_CONFIG, { recursive: true, force: true });
  mkdirSync(BUILD_CONFIG, { recursive: true });
  cpSync(join(HERE, "..", "simulator", "fixtures", "app"), WORK, { recursive: true });
  const mock = await startMock();
  const env = { PATH: process.env.PATH, HOME: process.env.HOME, CLAUDE_CONFIG_DIR: BUILD_CONFIG, ANTHROPIC_BASE_URL: mock.url, ANTHROPIC_API_KEY: "sk-ant-quality-build-not-a-key", NO_PROXY: "127.0.0.1,localhost", CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: "1", IS_SANDBOX: "1" };
  let session = null;
  for (const [i, st] of conversation().entries()) {
    mock.play(i, JSON.parse(JSON.stringify(st.replies)));
    const r = await runClaude(["-p", st.prompt, "--output-format", "json", "--model", MODEL, "--dangerously-skip-permissions", ...(session ? ["--resume", session] : [])], env, WORK);
    if (r.status !== 0 || !r.json?.session_id) throw new Error(`build stopped at message ${i + 1}: ${r.err.slice(-300)}`);
    session = r.json.session_id;
    if ((i + 1) % 50 === 0) console.log(`built ${i + 1} messages`);
  }
  await mock.close();
  const projects = join(BUILD_CONFIG, "projects");
  const dir = readdirSync(projects).find((d) => existsSync(join(projects, d, `${session}.jsonl`)));
  // The whole conversation must be what the model will see: no compaction, every planted fact present.
  const check = inspectTranscript(join(projects, dir, `${session}.jsonl`));
  const lost = check.factsVisible.filter((f) => !f.visible && f.at <= COUNT);
  if (check.compactions.length || lost.length) {
    throw new Error(`the built conversation is not whole: ${check.compactions.length} compactions, facts not visible at ${lost.map((f) => f.at).join(", ")}`);
  }
  mkdirSync(join(REAL_CONFIG, "projects", dir), { recursive: true });
  cpSync(join(projects, dir, `${session}.jsonl`), join(REAL_CONFIG, "projects", dir, `${session}.jsonl`));
  writeFileSync(join(ROOT, "session.json"), JSON.stringify({ session, dir, version: 2, messages: COUNT }));
  console.log(`session ${session}: ${COUNT} messages, whole (no compaction, all facts visible), built at no cost`);
}

const score = (fact, answer) => fact.expect.every((re) => re.test(answer ?? ""));

// Weights relative to the model's base input price, as Anthropic publishes them. A subscription's limit is not
// published per token: these compare environments with each other, they do not convert to limit percentages.
export const WEIGHT = { input: 1, cacheWrite5m: 1.25, cacheWrite1h: 2, cacheRead: 0.1, output: 5 };
export function usageOf(json) {
  const u = json?.usage ?? {};
  const w1h = u.cache_creation?.ephemeral_1h_input_tokens ?? 0;
  const w5m = u.cache_creation?.ephemeral_5m_input_tokens ?? Math.max(0, (u.cache_creation_input_tokens ?? 0) - w1h);
  const row = {
    input: u.input_tokens ?? 0, cacheRead: u.cache_read_input_tokens ?? 0, cacheWrite5m: w5m, cacheWrite1h: w1h,
    output: u.output_tokens ?? 0, thinking: u.output_tokens_details?.thinking_tokens ?? null,
    reportedCostUsd: json?.total_cost_usd ?? null, model: Object.keys(json?.modelUsage ?? {}),
    turns: json?.num_turns ?? null, durationMs: json?.duration_ms ?? null, // a model that lost a fact searches: more turns, each rereading the context
  };
  row.units = Math.round(row.input * WEIGHT.input + row.cacheWrite5m * WEIGHT.cacheWrite5m + row.cacheWrite1h * WEIGHT.cacheWrite1h + row.cacheRead * WEIGHT.cacheRead + row.output * WEIGHT.output);
  return row;
}
const add = (a, b) => Object.fromEntries(["input", "cacheRead", "cacheWrite5m", "cacheWrite1h", "output", "units"].map((k) => [k, (a?.[k] ?? 0) + (b?.[k] ?? 0)]));

const ARMS = {
  full: { label: "Claude Code: المحادثة كاملة", compact: false, log: false },
  compact: { label: "Claude Code: بعد تلخيصه", compact: true, log: false },
  idealLog: { label: "سقف أعلى: سجل مثالي من مفتاح الإجابة (ليس NISH بعد)", compact: false, log: true },
  compactIdealLog: { label: "سقف أعلى: تلخيص Claude Code ومعه السجل المثالي", compact: true, log: true },
  nishLog: { label: "NISH: سجل كلمات المستخدم، مبني من المحادثة نفسها", compact: false, log: "nish" },
  compactNishLog: { label: "NISH: تلخيص Claude Code ومعه سجل كلمات المستخدم", compact: true, log: "nish" },
};

async function ask() {
  const meta = JSON.parse(readFileSync(join(ROOT, "session.json"), "utf8"));
  const pick = process.argv.indexOf("--arms") > 0 ? process.argv[process.argv.indexOf("--arms") + 1].split(",") : Object.keys(ARMS);
  const env = { ...process.env };
  for (const k of ["ANTHROPIC_BASE_URL", "ANTHROPIC_API_KEY"]) delete env[k];
  const dry = process.env.NISH_QUALITY_DRY === "1" ? await startMock() : null;
  if (dry) Object.assign(env, { ANTHROPIC_BASE_URL: dry.url, ANTHROPIC_API_KEY: "sk-ant-dry-not-a-key", CLAUDE_CONFIG_DIR: REAL_CONFIG, IS_SANDBOX: "1", NO_PROXY: "127.0.0.1,localhost" });
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const runDir = join(ROOT, "runs", stamp);
  mkdirSync(runDir, { recursive: true });
  const claudeVersion = spawnSync(process.env.NISH_CLAUDE ?? "claude", ["--version"], { encoding: "utf8" }).stdout?.trim() ?? null;
  const commit = spawnSync("git", ["rev-parse", "HEAD"], { cwd: HERE, encoding: "utf8" }).stdout?.trim() ?? null;
  const results = {
    version: 2, dryRun: Boolean(dry), model: MODEL, effort: process.env.NISH_QUALITY_EFFORT ?? "Claude Code default",
    claudeVersion, nishCommit: commit, session: meta, transcript: existsSync(sessionPath(meta)) ? inspectTranscript(sessionPath(meta)) : null,
    weights: WEIGHT, arms: {},
  };
  // Built from the conversation the model sees, never from FACTS.
  const nishLog = existsSync(sessionPath(meta)) ? buildLog(userMessages(sessionPath(meta))) : { text: "", kept: 0, omitted: 0 };
  results.nishLog = { kept: nishLog.kept, omitted: nishLog.omitted, tokens: Math.ceil(Buffer.byteLength(nishLog.text) / 4) };
  for (const arm of pick) {
    const cfg = ARMS[arm];
    if (!cfg) throw new Error(`unknown arm ${arm}: ${Object.keys(ARMS).join(", ")}`);
    let base = meta.session, setup = null;
    if (cfg.compact) {
      const r = await runClaude(["-p", "/compact", "--resume", meta.session, "--fork-session", "--output-format", "json", "--model", MODEL], env, WORK);
      base = r.json?.session_id; setup = usageOf(r.json);
    }
    if (cfg.log && !cfg.compact) base = null;
    const rows = [];
    for (const fact of FACTS) {
      const prompt = cfg.log ? `${cfg.log === "nish" ? nishLog.text : IDEAL_LOG}\n\n${fact.ask}` : fact.ask;
      const args = ["-p", prompt, "--output-format", "json", "--model", MODEL];
      if (base) args.push("--resume", base, "--fork-session"); // each question alone: no answer helps the next
      const r = await runClaude(args, env, WORK);
      const answer = r.json?.result ?? "";
      rows.push({ at: fact.at, question: fact.ask, answer, correct: score(fact, answer), usage: usageOf(r.json), error: r.status === 0 ? null : r.err.slice(-300) });
      console.log(`${arm} message ${fact.at}: ${rows.at(-1).correct ? "correct" : "WRONG"}`);
    }
    results.arms[arm] = { label: cfg.label, correct: rows.filter((r) => r.correct).length, setup, answers: rows.reduce((t, r) => add(t, r.usage), null), rows };
  }
  if (dry) await dry.close();
  writeFileSync(join(runDir, "results.json"), JSON.stringify(results, null, 2));
  console.log(`\nrun saved: ${runDir}`);
  report(runDir);
}

function latestRun() {
  const runs = join(ROOT, "runs");
  if (!existsSync(runs)) return null;
  const all = readdirSync(runs).sort();
  return all.length ? join(runs, all.at(-1)) : null;
}

function report(runDir = process.argv[3] ?? latestRun()) {
  if (!runDir) return console.log("no run yet");
  const r = JSON.parse(readFileSync(join(runDir, "results.json"), "utf8"));
  const L = [`memory test v${r.version}${r.dryRun ? " (DRY: answers and costs meaningless)" : ""} | ${r.model} | claude ${r.claudeVersion} | nish ${String(r.nishCommit).slice(0, 8)}`];
  if (r.transcript) L.push(`conversation: ${r.transcript.compactions.length} compactions, facts visible ${r.transcript.factsVisible.filter((f) => f.visible).length}/10`);
  L.push("arm                correct  answers(units)  setup(units)  cacheRead   cacheWrite  output");
  for (const [k, a] of Object.entries(r.arms)) {
    const w = (a.answers?.cacheWrite5m ?? 0) + (a.answers?.cacheWrite1h ?? 0);
    L.push(`${k.padEnd(18)} ${String(a.correct).padStart(4)}/10 ${String(a.answers?.units ?? 0).padStart(14)} ${String(a.setup?.units ?? 0).padStart(13)} ${String(a.answers?.cacheRead ?? 0).padStart(10)} ${String(w).padStart(11)} ${String(a.answers?.output ?? 0).padStart(7)}`);
  }
  L.push("units: input-token equivalents at published relative prices; not subscription percentages.");
  console.log(L.join("\n"));
}

/** Reads a run back for a person: every answer, what scoring matched, and the conversation's state. */
function audit(path = process.argv[3] ?? (latestRun() ? join(latestRun(), "results.json") : join(ROOT, "results.json"))) {
  const r = JSON.parse(readFileSync(path, "utf8"));
  const meta = existsSync(join(ROOT, "session.json")) ? JSON.parse(readFileSync(join(ROOT, "session.json"), "utf8")) : null;
  const out = [`audit of ${path}`, `format: v${r.version ?? 1}; model ${r.model}`];
  if (meta && existsSync(sessionPath(meta))) {
    const t = inspectTranscript(sessionPath(meta));
    out.push(`transcript ${meta.session}: compactions ${JSON.stringify(t.compactions)}`);
    out.push(`facts visible after the last compaction: ${t.factsVisible.filter((f) => f.visible).map((f) => f.at).join(", ") || "none"}`);
    out.push(`facts NOT visible: ${t.factsVisible.filter((f) => !f.visible).map((f) => f.at).join(", ") || "none"}`);
  }
  for (const [arm, a] of Object.entries(r.arms)) {
    const rescored = a.rows.filter((row) => FACTS.find((f) => f.at === row.at).expect.every((re) => re.test(row.answer ?? ""))).length;
    out.push(`\n== ${arm}: ${a.correct}/10 as stored, ${rescored}/10 with today's scoring${arm === "nish" || arm === "compactLog" || /Ideal/i.test(arm) ? "  [log written from the answer key: upper bound, not a NISH measurement]" : ""}`);
    for (const row of a.rows) {
      const fact = FACTS.find((f) => f.at === row.at);
      const hits = fact.expect.map((re) => (re.test(row.answer ?? "") ? "+" : "-")).join("");
      const u = row.usage ?? { input: row.inputTokens, cacheRead: row.cacheRead, cacheWrite: row.cacheWrite };
      out.push(`[${row.correct ? "OK " : "BAD"}] #${row.at} keywords ${hits} | ${JSON.stringify(u)}`);
      out.push(`   Q: ${row.question}`);
      out.push(`   A: ${(row.answer ?? "").replace(/\s+/g, " ").slice(0, 400)}`);
    }
  }
  console.log(out.join("\n"));
}

function saveBaseline() {
  const src = existsSync(join(ROOT, "results.json")) ? ROOT : latestRun();
  if (!src) throw new Error("no result to save");
  const dest = join(ROOT, "baselines", new Date().toISOString().replace(/[:.]/g, "-"));
  mkdirSync(dest, { recursive: true });
  for (const f of ["results.json", "results.md"]) if (existsSync(join(src, f))) cpSync(join(src, f), join(dest, f));
  const meta = existsSync(join(ROOT, "session.json")) ? JSON.parse(readFileSync(join(ROOT, "session.json"), "utf8")) : null;
  if (meta && existsSync(sessionPath(meta))) cpSync(sessionPath(meta), join(dest, "conversation.jsonl"));
  writeFileSync(join(dest, "meta.json"), JSON.stringify({
    savedAt: new Date().toISOString(),
    claudeVersion: spawnSync(process.env.NISH_CLAUDE ?? "claude", ["--version"], { encoding: "utf8" }).stdout?.trim() ?? null,
    nishCommit: spawnSync("git", ["rev-parse", "HEAD"], { cwd: HERE, encoding: "utf8" }).stdout?.trim() ?? null,
    model: MODEL, facts: FACTS.map((f) => ({ at: f.at, says: f.says, ask: f.ask, expect: f.expect.map(String) })), session: meta,
    note: "Metadata recorded when saved, not when the run happened. Version 1 runs: the build compacted the conversation, and the log arms were written from the answer key.",
  }, null, 2));
  for (const f of readdirSync(dest)) chmodSync(join(dest, f), 0o444);
  console.log(`baseline kept at ${dest} (read-only)`);
}

const cmd = process.argv[2];
if (cmd === "build") await build();
else if (cmd === "ask") await ask();
else if (cmd === "report") report();
else if (cmd === "audit") audit();
else if (cmd === "save-baseline") saveBaseline();
else console.log("usage: long-memory.mjs build | ask [--arms a,b] | report [run dir] | audit [results.json] | save-baseline");
