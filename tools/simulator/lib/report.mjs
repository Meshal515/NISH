// The simulation as the owner reads it. Every number here is simulated: no account was used.
const pct = (n, d) => (d ? `${Math.round((n / d) * 100)}%` : "—");
export function renderSimulation(sim, comparison = null) {
  const L = ["# محاكاة الاستهلاك", ""];
  L.push("> **محاكاة، لا قياس حقيقي.** Claude Code الرسمي على خادم وهمي في الجهاز نفسه، بلا أي حساب. الأرقام بوحدة «توكن إدخال مكافئ»: كل نوع بسعره النسبي (القراءة من الذاكرة المؤقتة 0.1، والكتابة فيها 1.25 لخمس دقائق و2 لساعة، والمخرجات 5). التوكن مقدّر من الحجم بالطريقة نفسها في كل تشغيل، فالمقارنة دقيقة والرقم المطلق تقريبي. ولا تقيس جودة الإجابات.", "");
  L.push(`السياق: ${sim.withNishContext ? "تعليمات NISH وأدواته" : "Claude Code وحده"}.`, "");
  L.push("| السيناريو | الكلفة | الطلبات | من الذاكرة المؤقتة | أول طلب: أدوات / تعليمات / رسائل | النموذج |", "| --- | --- | --- | --- | --- | --- |");
  for (const r of sim.results) {
    const f = r.firstRequest ?? {};
    L.push(`| ${r.ok ? "" : "⛔ "}${r.title} | ${r.total.units.toLocaleString("en")} | ${r.total.requests} | ${pct(r.total.cacheRead, r.total.total)} | ${f.tools ?? "—"} / ${f.system ?? "—"} / ${f.messages ?? "—"} | ${r.models.join("، ")} |`);
  }
  if (comparison) {
    L.push("", "## قبل التغيير وبعده", "", "| السيناريو | قبل | بعد | الفرق |", "| --- | --- | --- | --- |");
    for (const row of comparison.rows) L.push(`| ${row.title} | ${row.before} | ${row.after} | ${(row.delta * 100).toFixed(1)}% |`);
    L.push("", ...comparison.detail.map((d) => `- ${d}`));
  }
  return L.join("\n") + "\n";
}
