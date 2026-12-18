import { test } from "node:test";
import assert from "node:assert/strict";
import { compareSimulations } from "../lib/compare.mjs";

const run = (units, extra = {}) => ({
  withNishContext: true,
  results: Object.entries(units).map(([id, u]) => ({ id, title: id, ok: true, total: { units: u }, models: ["claude-opus-5-5"], thinking: [{ type: "adaptive" }], ...extra[id] })),
});

test("the same cost passes; a cheaper change passes", () => {
  assert.equal(compareSimulations(run({ a: 100, b: 200 }), run({ a: 100, b: 200 })).result, "success");
  assert.equal(compareSimulations(run({ a: 100, b: 200 }), run({ a: 80, b: 150 })).result, "success");
});

test("one scenario costing more fails, even when the total is lower", () => {
  const r = compareSimulations(run({ a: 100, b: 1000 }), run({ a: 110, b: 500 }));
  assert.equal(r.result, "failure");
  assert.match(r.detail.join("\n"), /a: الاستهلاك زاد 10\.0%/);
});

test("noise within the tolerance passes, just past it fails", () => {
  assert.equal(compareSimulations(run({ a: 1000 }), run({ a: 1009 })).result, "success");
  assert.equal(compareSimulations(run({ a: 1000 }), run({ a: 1011 })).result, "failure");
});

test("a changed model or thinking setting fails even when it is cheaper", () => {
  assert.equal(compareSimulations(run({ a: 100 }), run({ a: 50 }, { a: { models: ["claude-haiku-5-5"] } })).result, "failure");
  assert.equal(compareSimulations(run({ a: 100 }), run({ a: 50 }, { a: { thinking: [{ type: "disabled" }] } })).result, "failure");
});

test("a scenario that did not finish, or vanished, is not success", () => {
  assert.equal(compareSimulations(run({ a: 100 }), run({ a: 100 }, { a: { ok: false } })).result, "failure");
  assert.equal(compareSimulations(run({ a: 100, b: 100 }), run({ a: 100 })).result, "failure");
});

test("missing or mismatched runs are no evidence", () => {
  assert.equal(compareSimulations(run({ a: 1 }), null).result, "missing");
  assert.equal(compareSimulations(null, run({ a: 1 })).result, "missing");
  assert.equal(compareSimulations({ ...run({ a: 1 }), withNishContext: false }, run({ a: 1 })).result, "missing");
  assert.equal(compareSimulations({ ...run({ a: 1 }), cacheTtl: "1h" }, run({ a: 1 })).result, "missing");
});

test("a scenario failing on both sides is reported but does not block the update; failing only in the candidate does", () => {
  const both = compareSimulations(run({ a: 100, b: 200 }, { b: { ok: false } }), run({ a: 100, b: 200 }, { b: { ok: false } }));
  assert.equal(both.result, "success");
  assert.ok(both.detail.some((d) => d.startsWith("b:")));
  assert.equal(compareSimulations(run({ a: 100, b: 200 }), run({ a: 100, b: 200 }, { b: { ok: false } })).result, "failure");
  assert.equal(compareSimulations(run({ a: 100, b: 200 }, { b: { ok: false } }), run({ a: 100, b: 200 })).result, "success");
});
