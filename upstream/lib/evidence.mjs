// Turns the test runs of NISH as it is and of the candidate into the guard's evidence. Only what the update
// made worse counts: a failure NISH already had does not block an update, a new one does. Anything missing,
// unreadable or suspiciously small is not success.
import { errorKey, newErrors } from "./refine.mjs";

const pathTail = (p) => String(p ?? "").replace(/\\/g, "/").replace(/^.*?\/engine\//, "engine/");

/** Failing test ids and the test count from a vitest/jest JSON report, or null if it is not one. */
export function readTestReport(json) {
  if (!json || !Array.isArray(json.testResults)) return null;
  const failed = [];
  let total = 0;
  for (const file of json.testResults) {
    const f = pathTail(file.name);
    const asserts = Array.isArray(file.assertionResults) ? file.assertionResults : [];
    total += asserts.length;
    for (const a of asserts) if (a.status === "failed") failed.push(`${f} > ${a.fullName ?? [...(a.ancestorTitles ?? []), a.title].join(" ")}`);
    if (file.status === "failed" && asserts.every((a) => a.status !== "failed")) failed.push(`${f} (الملف لم يعمل)`);
  }
  return { failed, total, passedTitles: new Set(json.testResults.flatMap((f) => (f.assertionResults ?? []).filter((a) => a.status === "passed").map((a) => a.title))) };
}

const minus = (a, b) => {
  const counts = new Map();
  for (const x of b) counts.set(x, (counts.get(x) ?? 0) + 1);
  return a.filter((x) => { const n = counts.get(x) ?? 0; if (n > 0) { counts.set(x, n - 1); return false; } return true; });
};

/**
 * @returns { result: "success" | "failure" | "missing", detail: string[] }
 */
export function compareTests(baseJson, candJson, { minShare = 0.9 } = {}) {
  const cand = readTestReport(candJson);
  if (!cand) return { result: "missing", detail: ["لا تقرير اختبارات للمرشح"] };
  if (cand.total === 0) return { result: "failure", detail: ["تقرير المرشح بلا أي اختبار"] };
  const base = readTestReport(baseJson);
  const detail = [];
  if (base && cand.total < Math.floor(base.total * minShare)) {
    return { result: "failure", detail: [`اختفت اختبارات: ${base.total} قبل، ${cand.total} بعد`] };
  }
  const fresh = base ? minus(cand.failed, base.failed) : cand.failed;
  if (!base) detail.push("لا تقرير لـNISH كما هي: كل فشل يُحسب جديدًا");
  if (base) detail.push(`فشل كان موجودًا قبل التحديث: ${base.failed.length}`);
  if (fresh.length) return { result: "failure", detail: [...detail, ...fresh.slice(0, 50).map((f) => `فشل جديد: ${f}`)] };
  return { result: "success", detail };
}

/**
 * Typecheck runs: { [project]: { exit: number, output: string } } for NISH and for the candidate.
 * A project whose checker failed without printing a single error did not really run: that is not success.
 */
export function compareTypecheck(base, cand, parse) {
  if (!cand || Object.keys(cand).length === 0) return { result: "missing", detail: ["لم يُفحص المرشح"] };
  const detail = [];
  let failed = false;
  for (const [project, run] of Object.entries(cand)) {
    const ce = parse(run.output ?? "", project);
    if (run.exit !== 0 && ce.length === 0) { failed = true; detail.push(`${project}: توقف الفاحص دون أخطاء مقروءة (رمز ${run.exit})`); continue; }
    const b = base?.[project];
    if (!b) { failed = failed || ce.length > 0; detail.push(`${project}: لا فحص لـNISH كما هي`); }
    const fresh = newErrors(b ? parse(b.output ?? "", project) : [], ce);
    if (fresh.length) { failed = true; for (const e of fresh.slice(0, 30)) detail.push(`${project}: خطأ جديد ${errorKey(e)}`); }
  }
  return { result: failed ? "failure" : "success", detail };
}

/** Output lines of a check that report a problem, without timestamps. */
const problemLines = (text) =>
  String(text ?? "").split("\n").map((l) => l.replace(/\x1b\[[0-9;]*m/g, "").replace(/^\S+Z /, "").replace(/^\[[^\]]+\]\s*/, "").trim())
    .filter((l) => /error|failed|missing|out of date/i.test(l));

export function compareCheckOutput(base, cand) {
  if (!cand) return { result: "missing", detail: ["لم يُشغَّل الفحص على المرشح"] };
  if (cand.exit === 0) return { result: "success", detail: [] };
  if (!base) return { result: "failure", detail: ["فشل، ولا تشغيل لـNISH كما هي للمقارنة"] };
  const fresh = minus(problemLines(cand.output), problemLines(base.output));
  if (base.exit !== 0 && fresh.length === 0) return { result: "success", detail: ["الفشل نفسه موجود قبل التحديث"] };
  return { result: "failure", detail: fresh.length ? fresh.slice(0, 30) : [`رمز الخروج ${cand.exit}`] };
}

/** The budget test inside the server report: it must pass in the candidate. */
export function budgetFromReport(candJson, title = "agent context matches the committed budget") {
  const r = readTestReport(candJson);
  if (!r) return "missing";
  if (r.failed.some((f) => f.includes(title))) return "failure";
  return r.passedTitles.has(title) ? "success" : "missing";
}

/** The shipped web app may not grow by more than `tolerance` (JS gzip and CSS), nor fail to build. */
export function compareBundle(base, cand, { tolerance = 0.02 } = {}) {
  if (!cand) return { result: "missing", detail: ["لم يُبنَ المرشح"] };
  if (cand.exit !== 0 || cand.files === 0) return { result: "failure", detail: ["بناء الواجهة فشل"] };
  if (!base || base.exit !== 0 || base.files === 0) return { result: "missing", detail: ["لا بناء لـNISH كما هي للمقارنة"] };
  const detail = [], grew = [];
  for (const k of ["jsGzip", "css"]) {
    const d = base[k] ? (cand[k] - base[k]) / base[k] : 0;
    detail.push(`${k}: ${base[k]} ← ${cand[k]} (${(d * 100).toFixed(1)}%)`);
    if (d > tolerance) grew.push(k);
  }
  return { result: grew.length ? "failure" : "success", detail };
}
