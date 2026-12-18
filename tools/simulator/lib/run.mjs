// Runs one scenario: the real Claude Code, with NISH's instructions and tools when given, against the local
// stand-in, on a copy of a small project. Then prices every request. No account is used: HOME is empty, the
// API key is a dummy, and the only address Claude Code is given is 127.0.0.1.
//
// A scenario is JSON:  { id, title, fixture, steps: [...] }, each step one of
//   { "prompt": "...", "replies": [{ "tool": "Read", "input": {...} }, ..., { "text": "..." }] }
//   { "wait": "2h" }                      the clock moves; caches expire as they would
//   { "newSession": true }                the next prompt starts a fresh conversation
//   { "account": "b" }                    later prompts resume on another account: same conversation, cold cache
// In replies, {work} stands for the project's folder. A prompt or a reply's text may be { "lorem": bytes }:
// deterministic filler of that size, for a summary or a long message whose size matters and words do not.
import { spawn, spawnSync } from "node:child_process";
import { cpSync, mkdirSync, rmSync, writeFileSync, readFileSync, existsSync, readdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { startMock, replyTokens } from "./mock.mjs";
import { PromptCache, sum } from "./cost.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
export const SIM_ROOT = join(HERE, "..");

export function parseDuration(s) {
  const m = /^(\d+(?:\.\d+)?)(s|m|h|d)$/.exec(String(s).trim());
  if (!m) throw new Error(`مدة غير مفهومة: ${s}`);
  return Number(m[1]) * { s: 1e3, m: 6e4, h: 36e5, d: 864e5 }[m[2]];
}

export function validateScenario(s) {
  const errors = [];
  if (!/^[a-z0-9-]+$/.test(s.id ?? "")) errors.push("id: حروف صغيرة وأرقام وشرطات");
  if (!s.title) errors.push("title مطلوب");
  if (!Array.isArray(s.steps) || !s.steps.some((x) => "prompt" in x)) errors.push("steps: خطوة prompt واحدة على الأقل");
  for (const [i, st] of (s.steps ?? []).entries()) {
    const kinds = ["prompt", "wait", "newSession", "account"].filter((k) => k in st);
    if (kinds.length !== 1) errors.push(`الخطوة ${i}: نوع واحد بالضبط`);
    if ("prompt" in st && !Array.isArray(st.replies)) errors.push(`الخطوة ${i}: replies مطلوبة`);
    if (st.wait) try { parseDuration(st.wait); } catch (e) { errors.push(`الخطوة ${i}: ${e.message}`); }
    for (const r of st.replies ?? []) if (!r.tool === !("text" in r)) errors.push(`الخطوة ${i}: كل رد إما tool أو text`);
  }
  return errors;
}

/**
 * @param o.claude   the Claude Code executable
 * @param o.context  NISH's agent context ({ claudeSystemAppend, mcpTools, model? }) or null for Claude Code alone
 * @param o.root     a folder of its own for this run (the project and HOME go under it, always the same paths)
 */
export async function runScenario(scenario, { claude = "claude", context = null, root, model, cacheTtl } = {}) {
  const errors = validateScenario(scenario);
  if (errors.length) throw new Error(`سيناريو غير صالح ${scenario.id}: ${errors.join("؛ ")}`);
  rmSync(root, { recursive: true, force: true });
  const work = join(root, "work"), home = join(root, "home");
  mkdirSync(home, { recursive: true });
  cpSync(join(SIM_ROOT, "fixtures", scenario.fixture ?? "app"), work, { recursive: true });
  const git = (...args) => spawnSync("git", args, { cwd: work, env: { ...process.env, GIT_AUTHOR_NAME: "sim", GIT_AUTHOR_EMAIL: "sim@nish.invalid", GIT_COMMITTER_NAME: "sim", GIT_COMMITTER_EMAIL: "sim@nish.invalid", GIT_AUTHOR_DATE: "2026-01-01T00:00:00Z", GIT_COMMITTER_DATE: "2026-01-01T00:00:00Z" } });
  git("init", "-q", "-b", "main"); git("add", "-A"); git("commit", "-q", "-m", "start");

  let mcpConfig = null;
  if (context) {
    const contextPath = join(root, "agent-context.json");
    writeFileSync(contextPath, JSON.stringify(context));
    mcpConfig = join(root, "mcp.json");
    writeFileSync(mcpConfig, JSON.stringify({ mcpServers: { [context.serverName ?? "t3-code"]: { command: process.execPath, args: [join(SIM_ROOT, "stub-mcp.mjs"), contextPath] } } }));
  }
  const useModel = model ?? context?.model ?? "claude-opus-5-5";
  const mock = await startMock();
  const env = {
    PATH: process.env.PATH, HOME: home, CLAUDE_CONFIG_DIR: join(home, ".claude"), TMPDIR: process.env.TMPDIR ?? "/tmp",
    ANTHROPIC_BASE_URL: mock.url, ANTHROPIC_API_KEY: "sk-ant-simulator-not-a-key",
    NO_PROXY: "127.0.0.1,localhost", no_proxy: "127.0.0.1,localhost",
    DISABLE_TELEMETRY: "1", CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: "1", DISABLE_AUTOUPDATER: "1", DISABLE_ERROR_REPORTING: "1",
    IS_SANDBOX: "1", TZ: "UTC", LANG: "C.UTF-8",
    ...(context?.maxThinkingTokens ? { MAX_THINKING_TOKENS: String(context.maxThinkingTokens) } : {}),
    // Official Claude Code settings NISH may set, such as CLAUDE_CODE_AUTO_COMPACT_WINDOW.
    ...Object.fromEntries(Object.entries(context?.env ?? {}).filter(([k]) => /^(CLAUDE_CODE_|CLAUDE_AUTOCOMPACT_|MAX_THINKING_)/.test(k)).map(([k, v]) => [k, String(v)])),
  };

  const steps = [];
  let session = null, account = "a";
  try {
    for (const [i, st] of scenario.steps.entries()) {
      if (st.wait) { mock.advance(parseDuration(st.wait)); continue; }
      if (st.newSession) { session = null; continue; }
      if (st.account) { account = st.account; continue; }
      mock.play(i, expand(JSON.parse(JSON.stringify(st.replies).replaceAll("{work}", work))));
      const args = ["-p", expandText(st.prompt), "--output-format", "json", "--model", useModel, "--dangerously-skip-permissions"];
      if (session) args.push("--resume", session);
      if (context) args.push("--append-system-prompt", context.claudeSystemAppend ?? "", "--mcp-config", mcpConfig, "--strict-mcp-config");
      // Built-in tools NISH turns off through the official option: their definitions leave every request.
      if (context?.disallowedTools?.length) args.push("--disallowedTools", context.disallowedTools.join(","));
      const before = mock.requests.length;
      const r = await runAsync(claude, args, { cwd: work, env, timeoutMs: 180_000 });
      let out = {};
      try { out = JSON.parse(r.stdout); } catch {}
      session = out.session_id ?? session;
      steps.push({ step: i, account, exit: r.status, error: r.status === 0 ? null : (r.stderr || r.stdout).slice(-600), unplayed: mock.left(), requests: mock.requests.slice(before).map((q) => ({ ...q, account })) });
    }
  } finally {
    await mock.close();
  }

  // Price in arrival order, one cache per account.
  const caches = new Map();
  const priced = [];
  for (const st of steps) for (const q of st.requests) {
    if (!caches.has(q.account)) caches.set(q.account, new PromptCache({ ttl: cacheTtl }));
    priced.push({ step: st.step, kind: q.kind, model: q.body.model, thinking: q.body.thinking ?? null, ...caches.get(q.account).price(q.body, q.at, replyTokens(q.reply)) });
  }
  const agent = priced.filter((p) => p.kind === "agent");
  const compactions = priced.filter((p) => p.kind === "compaction").length;
  const firstAgent = agent[0];
  return {
    id: scenario.id,
    title: scenario.title,
    simulated: true,
    cacheTtl: cacheTtl ?? "as requested",
    model: useModel,
    models: [...new Set(priced.map((p) => p.model))],
    thinking: [...new Set(agent.map((p) => JSON.stringify(p.thinking)))].map((t) => JSON.parse(t)),
    total: sum(priced),
    agent: sum(agent),
    side: sum(priced.filter((p) => p.kind === "side")),
    compactions,
    firstRequest: firstAgent ? { ...firstAgent.byPart, total: firstAgent.total, markers: firstAgent.markers } : null,
    steps: steps.map((s) => ({ step: s.step, account: s.account, exit: s.exit, error: s.error, unplayed: s.unplayed, ...sum(priced.filter((p) => p.step === s.step)) })),
    requests: priced.map(({ step, kind, total, input, cacheWrite, cacheWriteTtl, cacheRead, output, units, markers }) => ({ step, kind, total, input, cacheWrite, cacheWriteTtl, cacheRead, output, units: Math.round(units), markers })),
    ok: steps.every((s) => s.exit === 0 && s.unplayed === 0) && agent.length > 0,
  };
}

export function loadScenarios(dir = join(SIM_ROOT, "scenarios")) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir).filter((f) => f.endsWith(".json")).sort().map((f) => JSON.parse(readFileSync(join(dir, f), "utf8")));
}

// Async on purpose: the stand-in answers from this same process, so a blocking spawn would deadlock it.
function runAsync(cmd, args, { cwd, env, timeoutMs }) {
  return new Promise((resolve) => {
    const child = spawn(cmd, args, { cwd, env, stdio: ["ignore", "pipe", "pipe"] });
    let stdout = "", stderr = "";
    child.stdout.on("data", (d) => (stdout += d));
    child.stderr.on("data", (d) => (stderr += d));
    const timer = setTimeout(() => child.kill("SIGTERM"), timeoutMs);
    child.on("close", (status) => { clearTimeout(timer); resolve({ status, stdout, stderr }); });
    child.on("error", (e) => { clearTimeout(timer); resolve({ status: 127, stdout, stderr: String(e) }); });
  });
}

const FILLER = "The session read the report module, ran the tests, fixed add in src/math.js and agreed to keep the sidebar untouched. ";
export function expandText(t) {
  if (t && typeof t === "object" && "lorem" in t) return FILLER.repeat(Math.ceil(t.lorem / FILLER.length)).slice(0, t.lorem);
  return t;
}
const expand = (replies) => replies.map((r) => ("text" in r ? { ...r, text: expandText(r.text) } : r));
