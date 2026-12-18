// Compares two simulation runs of the same scenarios: NISH as it is, and NISH with a change. The change may
// cost no more in any scenario (beyond a small tolerance for byte-level noise), and must not change the model
// or the thinking settings Claude Code sends. Simulated evidence only: it says nothing about answer quality.
export function compareSimulations(base, cand, { tolerance = 0.01 } = {}) {
  const detail = [];
  const rows = [];
  if (!cand?.results?.length) return { result: "missing", detail: ["لا محاكاة للمرشح"], rows };
  if (!base?.results?.length) return { result: "missing", detail: ["لا محاكاة لـNISH كما هي للمقارنة"], rows };
  if (base.withNishContext !== cand.withNishContext || (base.cacheTtl ?? "as requested") !== (cand.cacheTtl ?? "as requested")) {
    return { result: "missing", detail: ["المحاكاتان ليستا بالإعداد نفسه"], rows };
  }
  let worse = false;
  const byId = new Map(base.results.map((r) => [r.id, r]));
  for (const c of cand.results) {
    const b = byId.get(c.id);
    if (!b) { detail.push(`سيناريو جديد بلا مقارنة: ${c.id}`); continue; }
    byId.delete(c.id);
    // Differential, like the tests: only the candidate's own failure blocks. A scenario that fails on NISH as it is
    // too is reported, never held against the update (this held back every T3 update in Dec 2026).
    if (!c.ok && !b.ok) { detail.push(`${c.id}: لم يكتمل في الاثنين، فلا يُحسب ضد التحديث`); continue; }
    if (!c.ok) { worse = true; detail.push(`${c.id}: لم يكتمل في المرشح وحده`); continue; }
    if (!b.ok) { detail.push(`${c.id}: لم يكتمل في NISH كما هي، واكتمل في المرشح`); continue; }
    const delta = (c.total.units - b.total.units) / b.total.units;
    rows.push({ id: c.id, title: c.title, before: b.total.units, after: c.total.units, delta });
    for (const [who, x] of [["NISH كما هي", b], ["المرشح", c]]) {
      const ok = (x.repeats ?? []).filter((u) => u !== null);
      if (ok.length > 1 && Math.max(...ok) > Math.min(...ok) * (1 + tolerance)) detail.push(`${c.id}: تشغيلان مختلفان لـ${who} (${ok.join(" و")}): حُسب الأرخص`);
    }
    if (delta > tolerance) { worse = true; detail.push(`${c.id}: الاستهلاك زاد ${(delta * 100).toFixed(1)}% (${b.total.units} ← ${c.total.units})`); }
    if (JSON.stringify(b.models) !== JSON.stringify(c.models)) { worse = true; detail.push(`${c.id}: تغيّر النموذج ${b.models} ← ${c.models}`); }
    if (JSON.stringify(b.thinking) !== JSON.stringify(c.thinking)) { worse = true; detail.push(`${c.id}: تغيّرت إعدادات التفكير ${JSON.stringify(b.thinking)} ← ${JSON.stringify(c.thinking)}`); }
  }
  for (const id of byId.keys()) { worse = true; detail.push(`${id}: اختفى السيناريو من المرشح`); }
  const before = rows.reduce((s, r) => s + r.before, 0), after = rows.reduce((s, r) => s + r.after, 0);
  if (rows.length) detail.unshift(`المجموع: ${before} ← ${after} (${(((after - before) / before) * 100).toFixed(1)}%)، محاكاة لا قياس حقيقي`);
  return { result: worse ? "failure" : "success", detail, rows, totalDelta: before ? (after - before) / before : 0 };
}
