// The report the owner reads: verdict first, then each rule, then what was taken and what was held back and why.
const ICON = { pass: "✅", review: "🟡", pending: "⏳", error: "⚠️", fail: "⛔" };
const WORD = { pass: "ناجح", review: "يحتاج موافقتك", pending: "لم يُقس بعد: يمنع الدمج", error: "خطأ في الفحص: يمنع الدمج", fail: "مرفوض" };
const VERDICT = {
  blocked: "⛔ **معزول: لا يُدمج.** فحص واحد على الأقل فشل أو لم يُقس بعد.",
  "ready-for-approval": "🟢 **جاهز لموافقتك.** كل الفحوص نجحت. لا يُدمج إلا بضغطتك.",
  "no-update": "لا جديد في المصدر.",
};

export function renderReport({ source, plan, guard, evidence, runUrl }) {
  const L = [];
  L.push(`# تقرير تحديث ${source.name}`, "");
  L.push(VERDICT[guard?.verdict ?? "blocked"], "");
  if (plan?.structural?.length) {
    L.push("## عوائق هيكلية تحتاج قرارك", "");
    for (const s of plan.structural) if (s.kind === "migration-id") L.push(`- الترحيل رقم **${s.id}** في NISH هو \`${s.nish}\`، وفي المصدر \`${s.upstream}\`. هاتف طبّق ترحيل NISH سيتخطى ترحيل المصدر للأبد. الحل نقل ترحيلات NISH إلى سجل خاص بها، مع ترحيل يصحح الهواتف الحالية.`);
    L.push("");
  }
  if (plan?.features?.length) {
    L.push("## ميزات جديدة من المصدر: محرّكها دخل، وواجهتها تُبنى بتصميم NISH", "");
    L.push("| الميزة | نصوص جديدة في الواجهة | ما أُخذ من المحرك | ما بقي بواجهة NISH |", "| --- | --- | --- | --- |");
    for (const f of plan.features.slice(0, 100)) {
      L.push(`| ${link(source, f)} ${escape(f.subject).slice(0, 80)} | ${escape(f.newStrings.slice(0, 3).join(" · ")).slice(0, 160) || (f.newScreens.length ? `${f.newScreens.length} شاشة جديدة` : "—")} | ${f.engineTaken.length} ملف | ${f.interfaceKept.filter((p) => !p.includes("/i18n/translations/")).length} ملف |`);
    }
    L.push("", "> لكل ميزة منها: الوكيل الثاني يقرر مكانها في واجهة NISH ويبنيها بتصميمها. الملف `plan.json` فيه النصوص والملفات كاملة.", "");
  }
  if (plan) {
    const by = (s) => plan.commits.filter((c) => c.status === s).length;
    L.push(`| | العدد |`, `| --- | --- |`);
    L.push(`| تحديثات جديدة في المصدر | ${plan.commits.length} |`);
    L.push(`| أُخذت كاملة | ${by("taken")} |`);
    L.push(`| أُخذت مع إبقاء ملفات NISH المحمية | ${by("adapted")} |`);
    L.push(`| معزولة | ${by("quarantined")} |`);
    L.push(`| لا تمس NISH | ${by("outside-nish")} |`);
    L.push(`| ملفات تغيّرت في NISH | ${plan.writes.length} |`);
    L.push(`| ملفات محجوزة للمرة القادمة | ${plan.heldFiles.length} |`, "");
  }
  if (guard) {
    L.push("## القواعد", "", "| # | القاعدة | الحالة |", "| --- | --- | --- |");
    for (const r of guard.rules) L.push(`| ${r.id} | ${r.title} | ${ICON[r.severity]} ${WORD[r.severity]} |`);
    L.push("");
    const notable = guard.rules.flatMap((r) => r.checks.flatMap((c) => c.findings.filter((f) => f.severity !== "pass").map((f) => ({ r, f }))));
    const seen = new Set();
    const rows = [];
    for (const { r, f } of notable) {
      const key = `${f.check}|${f.path}|${f.msg}`;
      if (seen.has(key)) continue;
      seen.add(key);
      rows.push(`| ${r.id} | ${ICON[f.severity]} | ${f.path ? "`" + f.path + "`" : "—"} | ${escape(f.msg)} |`);
    }
    for (const f of guard.orphans) rows.push(`| — | ${ICON[f.severity]} | ${f.path ? "`" + f.path + "`" : "—"} | ${escape(f.msg)} |`);
    if (rows.length) {
      L.push("## الأسباب", "", "| القاعدة | | الملف | السبب |", "| --- | --- | --- | --- |");
      L.push(...rows.slice(0, 300));
      if (rows.length > 300) L.push(`| | | | و${rows.length - 300} سببًا آخر في ملف JSON |`);
      L.push("");
    }
  }
  if (plan) {
    const q = plan.commits.filter((c) => c.status === "quarantined");
    if (q.length) {
      L.push("## المعزول", "", "| التحديث | النوع | السبب |", "| --- | --- | --- |");
      for (const c of q.slice(0, 200)) {
        const why = c.reason.direct
          ? `${c.reason.problems.map((p) => p.msg).join("؛ ")} في \`${c.reason.file}\``
          : `يشارك الملف \`${c.reason.file}\` مع تحديث معزول`;
        L.push(`| ${link(source, c)} ${escape(c.subject).slice(0, 90)} | ${c.type} | ${escape(why)} |`);
      }
      if (q.length > 200) L.push(`| و${q.length - 200} غيرها | | |`);
      L.push("");
    }
    const t = plan.commits.filter((c) => c.status === "taken" || c.status === "adapted");
    if (t.length) {
      L.push("## المأخوذ", "", "| التحديث | النوع | المخاطر |", "| --- | --- | --- |");
      for (const c of t.slice(0, 200)) L.push(`| ${link(source, c)} ${escape(c.subject).slice(0, 90)} | ${c.type} | ${c.risks.join("، ") || "—"} |`);
      if (t.length > 200) L.push(`| و${t.length - 200} غيرها | | |`);
      L.push("");
    }
  }
  if (evidence?.details) {
    const NAMES = { typecheck: "الأنواع", "server-tests": "اختبارات الخادم", "web-tests": "اختبارات الواجهة", i18n: "الترجمة", "replay-tokens": "الاستهلاك (محاكاة)", brand: "تسمية NISH", "perf-bundle": "حجم الواجهة" };
    const rows = Object.entries(NAMES).map(([k, name]) => [name, evidence.results?.[k], (evidence.details[k] ?? []).slice(0, 15)]);
    L.push("## الاختبارات: NISH قبل التحديث وبعده", "", "| الفحص | النتيجة |", "| --- | --- |");
    for (const [name, res] of rows) L.push(`| ${name} | ${res === "success" ? "✅ لا شيء أسوأ مما كان" : res === "failure" ? "⛔ أسوأ مما كان" : "⏳ لم يُقس"} |`);
    L.push("");
    for (const [name, , lines] of rows) if (lines.length) { L.push(`**${name}:**`, "", ...lines.map((l) => `- ${escape(l)}`), ""); }
  }
  if (runUrl) L.push(`[سجل التشغيل](${runUrl})`, "");
  L.push("> الروبوت لا يدمج ولا ينشر. قبول المساهمة في المصدر ليس دليلًا على سلامتها، والمحاكاة لا تثبت جودة النموذج: الاختبار الحقيقي بموافقتك فقط.");
  return L.join("\n") + "\n";
}

const escape = (s) => String(s ?? "").replace(/\|/g, "\\|").replace(/\n/g, " ");
const link = (source, c) => {
  const base = source.url.replace(/\.git$/, "");
  return c.pr ? `[#${c.pr}](${base}/pull/${c.pr})` : `[${c.sha.slice(0, 8)}](${base}/commit/${c.sha})`;
};
