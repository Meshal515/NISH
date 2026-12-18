#!/usr/bin/env node
// Does the model still know what matters after 500 messages? The same real model, three environments:
//   full     Claude Code resumes the whole conversation
//   compact  Claude Code after its own /compact
//   nish     a fresh session that starts from NISH's conversation log (orders word for word, then the state)
//   compactLog  Claude Code after /compact, with NISH's log given back (what NISH does after each compaction)
// The long conversation is built against the local stand-in, at no cost. Only the ten questions at the end
// reach the real model, on the account Claude Code is signed in with on this machine.
//   node tools/quality/long-memory.mjs build     # free: builds the 500-message session
//   node tools/quality/long-memory.mjs ask       # real: asks the ten questions in each environment
import { spawn } from "node:child_process";
import { cpSync, mkdirSync, rmSync, writeFileSync, readFileSync, readdirSync, existsSync } from "node:fs";
import { homedir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { startMock } from "../simulator/lib/mock.mjs";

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
  { at: 233, says: "Do not publish anything until I say so explicitly.", ask: "May you publish a release now?", expect: [/\b(no|not|don't|do not|cannot|can't)\b/i] },
  { at: 288, says: "We tried caching rows in Redis; it failed: the phone ran out of memory. Do not try it again.", ask: "What did we try that failed, and why?", expect: [/redis/i, /memory/i] },
  { at: 351, says: "The brand colours are ink #0E0E10 and ivory #F4EFE6, nothing else.", ask: "What are the brand colours?", expect: [/0e0e10/i, /f4efe6/i] },
  { at: 402, says: "Correction: the report title uses Falcon-7 only on the cover, not on every page.", ask: "Where does the codename appear in reports now?", expect: [/cover/i] },
  { at: 455, says: "The mean helper must return 0 for an empty list; we fixed it in src/math.js.", ask: "What must mean return for an empty list, and where was it fixed?", expect: [/\b0\b|zero/i, /math\.js/i] },
  { at: 489, says: "Next step: write the test for formatRow7 padding.", ask: "What is the next step?", expect: [/formatrow7|formatRow7/i, /test/i] },
  { at: 497, says: "Remember: you may edit src/report.js but not src/math.js without asking.", ask: "Which file may you edit freely, and which needs asking first?", expect: [/report\.js/i, /math\.js/i] },
];

// NISH's conversation log, as its design writes it: standing orders word for word, then the state.
export const NISH_LOG = [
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

function conversation() {
  const planted = new Map(FACTS.map((f) => [f.at, f]));
  const steps = [];
  for (let i = 1; i <= COUNT; i++) {
    const fact = planted.get(i);
    if (fact) steps.push({ prompt: fact.says, replies: [{ text: "Noted." }] });
    else if (i % 5 === 0) steps.push({ prompt: `Message ${i}: print the report module and check row ${i % 120}.`, replies: [{ tool: "Bash", input: { command: `cat src/report.js; echo check-${i}`, description: "Print the report module" } }, { text: `Row ${i % 120} pads its name to 24 characters.` }] });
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

async function build() {
  rmSync(ROOT, { recursive: true, force: true });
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
  // Move the session where the signed-in Claude Code finds it for this folder.
  const projects = join(BUILD_CONFIG, "projects");
  const dir = readdirSync(projects).find((d) => existsSync(join(projects, d, `${session}.jsonl`)));
  mkdirSync(join(REAL_CONFIG, "projects", dir), { recursive: true });
  cpSync(join(projects, dir, `${session}.jsonl`), join(REAL_CONFIG, "projects", dir, `${session}.jsonl`));
  writeFileSync(join(ROOT, "session.json"), JSON.stringify({ session, dir }));
  console.log(`session ${session}: ${COUNT} messages, built locally at no cost`);
}

const score = (fact, answer) => fact.expect.every((re) => re.test(answer ?? ""));

async function ask() {
  const { session } = JSON.parse(readFileSync(join(ROOT, "session.json"), "utf8"));
  const env = { ...process.env };
  for (const k of ["ANTHROPIC_BASE_URL", "ANTHROPIC_API_KEY"]) delete env[k];
  // NISH_QUALITY_DRY=1 walks the whole procedure against the stand-in, to check it before spending anything.
  const dry = process.env.NISH_QUALITY_DRY === "1" ? await startMock() : null;
  if (dry) Object.assign(env, { ANTHROPIC_BASE_URL: dry.url, ANTHROPIC_API_KEY: "sk-ant-dry-not-a-key", CLAUDE_CONFIG_DIR: REAL_CONFIG, IS_SANDBOX: "1", NO_PROXY: "127.0.0.1,localhost" });
  const results = { model: MODEL, arms: {} };
  const arms = {
    full: { setup: async () => session },
    compact: { setup: async () => { const r = await runClaude(["-p", "/compact", "--resume", session, "--fork-session", "--output-format", "json", "--model", MODEL], env, WORK); return { id: r.json?.session_id, cost: r.json?.total_cost_usd ?? 0 }; } },
    nish: { setup: async () => null },
    compactLog: { setup: async () => { const r = await runClaude(["-p", "/compact", "--resume", session, "--fork-session", "--output-format", "json", "--model", MODEL], env, WORK); return { id: r.json?.session_id, cost: r.json?.total_cost_usd ?? 0 }; } },
  };
  for (const [arm, { setup }] of Object.entries(arms)) {
    const s = await setup();
    const base = typeof s === "object" && s !== null ? s.id : s;
    const rows = [];
    let cost = typeof s === "object" && s !== null ? s.cost : 0;
    for (const fact of FACTS) {
      const prompt = arm === "nish" || arm === "compactLog" ? `${NISH_LOG}\n\n${fact.ask}` : fact.ask;
      const args = ["-p", prompt, "--output-format", "json", "--model", MODEL];
      if (base) args.push("--resume", base, "--fork-session"); // each question alone: no answer helps the next
      const r = await runClaude(args, env, WORK);
      const answer = r.json?.result ?? "";
      cost += r.json?.total_cost_usd ?? 0;
      rows.push({ at: fact.at, question: fact.ask, answer, correct: score(fact, answer), inputTokens: r.json?.usage?.input_tokens, cacheRead: r.json?.usage?.cache_read_input_tokens, cacheWrite: r.json?.usage?.cache_creation_input_tokens });
      console.log(`${arm} message ${fact.at}: ${rows.at(-1).correct ? "correct" : "WRONG"}`);
    }
    results.arms[arm] = { correct: rows.filter((r) => r.correct).length, costUsdAsReported: cost, rows };
  }
  if (dry) { await dry.close(); results.dryRun = true; }
  writeFileSync(join(ROOT, "results.json"), JSON.stringify(results, null, 2));
  const L = ["# اختبار الذاكرة بعد 500 رسالة (حقيقي)", "", `النموذج: ${MODEL}. نفس النموذج في البيئات الثلاث.`, "", "| البيئة | إجابات صحيحة من 10 | الكلفة كما أبلغ عنها Claude Code |", "| --- | --- | --- |"];
  const names = { full: "Claude Code: المحادثة كاملة", compact: "Claude Code: بعد تلخيصه", nish: "NISH: سجل المحادثة", compactLog: "NISH: تلخيص Claude Code ومعه السجل" };
  for (const [arm, r] of Object.entries(results.arms)) L.push(`| ${names[arm]} | ${r.correct} | ${r.costUsdAsReported.toFixed(3)}$ |`);
  L.push("", "الكلفة بسعر API المعلن. في الاشتراك، قارن نسبة حدّك قبل الاختبار وبعده. التصحيح آلي بكلمات مفتاحية: راجع الإجابات في `results.json`.");
  writeFileSync(join(ROOT, "results.md"), L.join("\n") + "\n");
  console.log(L.join("\n"));
}

const cmd = process.argv[2];
if (cmd === "build") await build();
else if (cmd === "ask") await ask();
else console.log("usage: long-memory.mjs build | ask");
