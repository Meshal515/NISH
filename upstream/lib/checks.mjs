// The constitution as code. Each check returns findings; a finding is "fail" (the change is refused), "review"
// (allowed only with the owner's explicit approval, listed in the report) or "pending" (not measured yet, which
// refuses too). Checks never pass by default: an error inside a check becomes a failure of that check.
import { matcher } from "./util.mjs";
import { addedLines, removedLines, isBinary } from "./blobs.mjs";

export const SEVERITY = ["pass", "review", "pending", "error", "fail"]; // ascending
export const worst = (a, b) => (SEVERITY.indexOf(a) >= SEVERITY.indexOf(b) ? a : b);

/** Compiles the constitution once into matchers and regular expressions. */
export function compile(c) {
  const m = (k) => matcher(c[k] ?? []);
  return {
    c,
    robotOwned: m("robotOwned"),
    stateFile: m("stateFiles"),
    protected: m("protected"),
    design: m("designPaths"),
    userFacing: m("userFacingPaths"),
    test: m("testPaths"),
    testInfra: m("testInfraPaths"),
    credential: m("credentialPaths"),
    modelDefault: m("modelDefaultPaths"),
    prompt: m("promptPaths"),
    license: m("licenseFiles"),
    forbidden: c.forbiddenAdded.map((f) => ({ ...f, re: new RegExp(f.pattern, "i") })),
    skip: c.skipMarkers.map((s) => new RegExp(s)),
    modelDefaultRe: new RegExp(c.modelDefaultPattern),
    analytics: c.telemetry.analyticsHosts.map((h) => h.toLowerCase()),
    hostAllow: new Set(c.hostAllowlist),
  };
}

const URL_RE = /\bhttps?:\/\/([a-z0-9.-]+\.[a-z]{2,}|localhost|\d+\.\d+\.\d+\.\d+)(?::\d+)?/gi;
const DOC_RE = /\.(md|mdx|txt|rst)$/i;
const DEP_KEYS = ["dependencies", "devDependencies", "optionalDependencies", "peerDependencies"];

/**
 * Findings for one path changed between `prev` (what NISH has) and `next` (what the update would leave).
 * prev/next are { buf, mode } or null (absent).
 */
export function fileFindings(k, path, prev, next) {
  const out = [];
  const add = (check, severity, msg) => out.push({ check, severity, path, msg });
  const isTest = k.test(path);

  if (k.robotOwned(path) && !k.stateFile(path)) add("robot-owned", "fail", "ملف يملكه الروبوت أو الحماية: لا يغيّره تحديث");
  if (k.protected(path)) add("protected-paths", "fail", "ملف محمي لـNISH: تبقى نسختنا");
  if (/(^|\/)app\/buddy\/assistant\/Updates\.java$/.test(path)) add("buddy-self-update", "fail", "التحديث الذاتي الخاص بـBuddy");
  if ((prev?.mode === "120000" || next?.mode === "120000") && prev?.buf?.toString() !== next?.buf?.toString()) {
    add("no-symlinks", "fail", "رابط رمزي جديد أو متغيّر قد يشير خارج المكان المسموح");
  }
  if (k.credential(path)) add("credentials-untouched", "fail", "يلمس بيانات الدخول أو المصادقة");
  if (k.license(path)) add("license-intact", "fail", "تغيير في ملف رخصة أو إشعار حقوق");
  if (k.testInfra(path)) add("test-infra", "review", "تغيير في إعداد الاختبارات أو البناء");

  const migDir = k.c.migrations.dir + "/";
  if (path.startsWith(migDir) && prev && !isTest) add("migrations-safe", "fail", "تعديل أو حذف ترحيل قاعدة بيانات منشور: يكسر بيانات المستخدمين");

  if (prev && !next && isTest) add("tests-not-removed", "review", "حذف ملف اختبار");
  if (path === k.c.androidManifest && next) {
    for (const l of addedLines(prev?.buf, next.buf)) if (/<uses-permission|<permission\b|android:sharedUserId/.test(l)) add("android-permissions", "fail", `صلاحية أندرويد جديدة: ${l.trim()}`);
  }

  const bin = isBinary(prev?.buf) || isBinary(next?.buf);
  if (!next || bin) {
    if (bin && k.design(path)) add("design-touch", "review", "ملف تصميم ثنائي");
    return out;
  }
  if (k.design(path)) add("design-touch", "review", "ملف واجهة عدّلته NISH أو تعتمد عليه: راجع الشكل");

  const plus = addedLines(prev?.buf, next.buf);
  const minus = removedLines(prev?.buf, next.buf);
  const doc = DOC_RE.test(path);

  for (const f of k.forbidden) {
    const inScope =
      f.scope === "any" ? !isTest : f.scope === "androidRes" ? path.startsWith("app/src/main/res/") : k.userFacing(path) && !isTest;
    if (!inScope) continue;
    for (const l of plus) if (f.re.test(l)) { add("forbidden-added", "fail", `${f.id}: ${l.trim().slice(0, 160)}`); break; }
  }
  if (isTest) {
    for (const l of plus) for (const re of k.skip) if (re.test(l)) { add("no-test-skips", "fail", `تعطيل اختبار: ${l.trim().slice(0, 160)}`); break; }
    const count = (lines) => lines.filter((l) => /\b(?:it|test)(?:\.\w+)?\s*\(/.test(l)).length;
    const before = count(minus), after = count(plus);
    if (before > after) add("tests-not-removed", "review", `اختبارات أقل في الملف: حُذف ${before} وأُضيف ${after}`);
  }
  if (!isTest && !doc) {
    for (const l of plus) {
      const low = l.toLowerCase();
      const hit = k.analytics.find((h) => low.includes(h));
      if (hit) { add("analytics-hosts", "fail", `خدمة إحصائيات أو تتبع: ${hit}`); break; }
    }
    const hosts = new Set();
    for (const l of plus) for (const m of l.matchAll(URL_RE)) {
      const h = m[1].toLowerCase();
      if (!k.hostAllow.has(h) && ![...k.hostAllow].some((a) => h.endsWith("." + a))) hosts.add(h);
    }
    for (const h of hosts) add("external-hosts", "review", `عنوان خارجي جديد: ${h}`);
  }
  if (path === k.c.telemetry.configFile) {
    for (const l of minus) if (l.includes(k.c.telemetry.envKey)) { add("telemetry-off", "fail", "تغيّر مفتاح إطفاء الإحصائيات الذي تعتمد عليه NISH"); break; }
  }
  if (k.modelDefault(path) || (k.prompt(path) && [...plus, ...minus].some((l) => k.modelDefaultRe.test(l)))) {
    add("model-defaults", "review", "تغيير في النموذج الافتراضي أو درجة التفكير");
  }
  if (k.prompt(path) && !isTest) add("prompt-touch", "review", "يغيّر تعليمات النموذج أو أدواته: قد يغيّر الاستهلاك");
  if (/(^|\/)package\.json$/.test(path)) {
    for (const dep of newDependencies(prev?.buf, next.buf)) add("new-dependencies", "review", `حزمة جديدة: ${dep}`);
  }
  if (/\.gradle(\.kts)?$/.test(path)) {
    for (const l of plus) if (/^\s*(implementation|api|runtimeOnly|kapt|ksp)\b/.test(l)) add("new-dependencies", "review", `مكتبة أندرويد: ${l.trim()}`);
  }
  if (!k.license(path)) {
    for (const l of minus) if (/\bCopyright\b|SPDX-License-Identifier/i.test(l)) { add("license-intact", "fail", `حُذف سطر حقوق: ${l.trim().slice(0, 120)}`); break; }
  }
  return out;
}

function newDependencies(prevBuf, nextBuf) {
  const parse = (b) => { try { return b ? JSON.parse(b.toString()) : {}; } catch { return null; } };
  const a = parse(prevBuf), b = parse(nextBuf);
  if (!b) return ["(package.json لا يُقرأ)"];
  const names = (o) => new Set(DEP_KEYS.flatMap((key) => Object.keys((o ?? {})[key] ?? {})));
  const before = names(a);
  return [...names(b)].filter((n) => !before.has(n));
}

/** Validates an upstream state file: only these keys, only full commit ids. */
export function stateFindings(path, buf) {
  const fail = (msg) => [{ check: "state-schema", severity: "fail", path, msg }];
  let s;
  try { s = JSON.parse(buf.toString()); } catch { return fail("ملف الحالة ليس JSON"); }
  const keys = Object.keys(s).sort().join(",");
  if (keys !== "base,fileBases") return fail(`مفاتيح غير مسموحة: ${keys}`);
  const sha = (v) => typeof v === "string" && /^[0-9a-f]{40}$/.test(v);
  if (!sha(s.base)) return fail("base ليس معرّف التزام كاملًا");
  if (typeof s.fileBases !== "object" || Array.isArray(s.fileBases) || s.fileBases === null) return fail("fileBases ليس كائنًا");
  for (const [p, v] of Object.entries(s.fileBases)) {
    if (!sha(v)) return fail(`قيمة غير صالحة لـ ${p}`);
    if (p.startsWith("/") || p.split("/").some((seg) => seg === ".." || seg === "." || seg === "")) return fail(`مسار غير صالح: ${p}`);
  }
  return [];
}

/** Migration ids registered in Migrations.ts: [[id, name], ...]. */
export function registeredMigrations(text) {
  const out = [];
  for (const m of text.matchAll(/^\s*\[\s*(\d+)\s*,\s*"([^"]+)"\s*,/gm)) out.push([Number(m[1]), m[2]]);
  return out;
}

/** Whole-candidate migration rules: unique ids, an id never changes meaning, new ones need the upgrade check. */
export function migrationFindings(k, baseText, candText) {
  const out = [];
  const add = (severity, msg) => out.push({ check: "migrations-safe", severity, path: k.c.migrations.registry, msg });
  const before = registeredMigrations(baseText ?? "");
  const after = registeredMigrations(candText ?? "");
  if (candText && after.length === 0) add("fail", "لم أقرأ أي ترحيل من السجل: لا أستطيع الحكم");
  const seen = new Map();
  for (const [id, name] of after) {
    if (seen.has(id)) add("fail", `رقم ترحيل مكرر ${id}: ${seen.get(id)} و${name}`);
    seen.set(id, name);
  }
  const was = new Map(before);
  for (const [id, name] of was) {
    if (!seen.has(id)) add("fail", `حُذف الترحيل ${id} (${name}) من السجل: قواعد بيانات المستخدمين سجلته مطبّقًا`);
    else if (seen.get(id) !== name) add("fail", `الرقم ${id} صار يعني ${seen.get(id)} بدل ${name}: قاعدة بيانات المستخدم تتخطاه وتنكسر`);
  }
  const added = after.filter(([id]) => !was.has(id));
  if (added.length) add("pending", `ترحيلات جديدة (${added.map(([i, n]) => `${i} ${n}`).join("، ")}): تحتاج نسخة احتياطية واختبار ترقية على بيانات قديمة`);
  return { findings: out, added };
}

/** Budget: no value may grow; a missing value cannot be judged. */
export function budgetFindings(k, baseBuf, candBuf) {
  const path = k.c.agentContextBudget;
  const out = [];
  const parse = (b) => { try { return JSON.parse(b.toString()); } catch { return null; } };
  const a = baseBuf && parse(baseBuf), b = candBuf && parse(candBuf);
  if (!a || !b) return [{ check: "agent-context-budget", severity: "fail", path, msg: "ميزانية التعليمات مفقودة أو لا تُقرأ" }];
  for (const [key, v] of Object.entries(a)) {
    if (typeof b[key] !== "number") out.push({ check: "agent-context-budget", severity: "fail", path, msg: `اختفى القياس ${key}` });
    else if (b[key] > v) out.push({ check: "agent-context-budget", severity: "fail", path, msg: `${key} زاد من ${v} إلى ${b[key]} بايت` });
  }
  for (const key of Object.keys(b)) if (!(key in a)) out.push({ check: "agent-context-budget", severity: "review", path, msg: `قياس جديد ${key}` });
  return out;
}
