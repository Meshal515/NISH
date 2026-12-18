import { test } from "node:test";
import assert from "node:assert/strict";
import { PromptCache, estimateTokens, PRICE } from "../lib/cost.mjs";

const big = (n, c = "x") => c.repeat(n * 4);
const request = (msgs, { ttl, model = "claude-sonnet-4-5", tools = [{ name: "Bash", description: big(3000) }] } = {}) => ({
  model,
  tools: tools.map((t, i) => (i === tools.length - 1 ? { ...t, cache_control: { type: "ephemeral", ...(ttl ? { ttl } : {}) } } : t)),
  system: [{ type: "text", text: big(500) }],
  messages: msgs,
});
const user = (text, mark) => ({ role: "user", content: [{ type: "text", text, ...(mark ? { cache_control: { type: "ephemeral" } } : {}) }] });

test("the first request writes the cache, the next one within five minutes reads it", () => {
  const c = new PromptCache();
  const a = c.price(request([user("hi")]), 0);
  assert.equal(a.cacheRead, 0);
  assert.ok(a.cacheWrite >= 3000);
  const b = c.price(request([user("hi"), { role: "assistant", content: "ok" }, user("more")]), 60_000);
  assert.equal(b.cacheRead, a.cacheWrite);
  assert.ok(b.units < a.units / 3, "a cached prefix costs a tenth");
});

test("after five minutes the cache is gone and the whole prefix is written again", () => {
  const c = new PromptCache();
  const a = c.price(request([user("hi")]), 0);
  const late = c.price(request([user("hi")]), 6 * 60_000);
  assert.equal(late.cacheRead, 0);
  assert.equal(late.cacheWrite, a.cacheWrite);
});

test("every hit keeps the entry alive; a one-hour marker lives an hour and costs twice to write", () => {
  const c = new PromptCache();
  c.price(request([user("hi")]), 0);
  c.price(request([user("hi")]), 4 * 60_000);
  assert.ok(c.price(request([user("hi")]), 8 * 60_000).cacheRead > 0, "refreshed at 4 minutes");
  const h = new PromptCache();
  const w = h.price(request([user("hi")], { ttl: "1h" }), 0);
  assert.equal(w.cacheWriteTtl, "1h");
  assert.ok(h.price(request([user("hi")], { ttl: "1h" }), 50 * 60_000).cacheRead > 0);
  assert.equal(w.units, w.input * PRICE.input + w.cacheWrite * PRICE.cacheWrite1h);
});

test("a changed tool breaks the cache from that point on, not before", () => {
  const c = new PromptCache();
  const first = c.price(request([user("hi", true)]), 0);
  const changed = c.price(request([user("hi", true)], { tools: [{ name: "Bash", description: big(3000, "y") }] }), 1000);
  assert.equal(changed.cacheRead, 0);
  assert.equal(changed.cacheWrite, first.cacheWrite);
});

test("a prefix shorter than the model's minimum is never cached", () => {
  const c = new PromptCache();
  const tiny = { model: "claude-sonnet-4-5", system: [{ type: "text", text: "short", cache_control: { type: "ephemeral" } }], messages: [user("hi")] };
  const r = c.price(tiny, 0);
  assert.equal(r.cacheWrite, 0);
  assert.equal(c.price(tiny, 1000).cacheRead, 0);
});

test("token estimate is stable and byte based", () => {
  assert.equal(estimateTokens("abcd"), 1);
  assert.equal(estimateTokens("abcde"), 2);
  assert.equal(estimateTokens("ع"), 1);
});

test("a marker that moved to the newest message still finds the earlier prefix (the 20-block lookback)", () => {
  const c = new PromptCache();
  const turn1 = [user("hi", true)];
  const a = c.price(request(turn1), 0);
  const turn2 = [user("hi"), { role: "assistant", content: [{ type: "text", text: "ok" }] }, user("more", true)];
  const b = c.price(request(turn2), 30_000);
  assert.equal(b.cacheRead, a.cacheWrite, "reads all of turn one, not only the tools");
  assert.ok(b.cacheWrite > 0 && b.cacheWrite < 60, `writes only the new tail, wrote ${b.cacheWrite}`);
});
