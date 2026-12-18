// What a request to the Messages API costs, the way Anthropic bills it: the prompt is tools, then system, then
// messages; a cache_control marker makes the prefix up to it cacheable; a later request that starts with the
// same prefix while it is still alive reads it at a tenth of the price, and every hit keeps it alive.
// Token counts are estimated from bytes, the same way for every run: comparisons between two runs are exact,
// absolute numbers are approximate. Nothing here talks to Anthropic.
import { createHash } from "node:crypto";

export const PRICE = { input: 1, cacheWrite5m: 1.25, cacheWrite1h: 2, cacheRead: 0.1, output: 5 };
const TTL = { "5m": 5 * 60_000, "1h": 60 * 60_000 };
const LOOKBACK = 20;
const MIN_CACHEABLE = (model = "") => (/haiku/i.test(model) ? 2048 : 1024);

/** Bytes to tokens: about four bytes a token for English and code. The same rule for every run. */
export const estimateTokens = (text) => Math.ceil(Buffer.byteLength(text, "utf8") / 4);

const canonical = (block) => {
  if (block === null || typeof block !== "object") return JSON.stringify(block);
  const { cache_control, ...rest } = block;
  return JSON.stringify(rest, Object.keys(rest).sort());
};

/** The prompt as Anthropic reads it for caching: one entry per tool, system block and content block. */
export function promptBlocks(body) {
  const blocks = [];
  for (const tool of body.tools ?? []) blocks.push({ part: "tools", text: canonical(tool), mark: tool.cache_control });
  const system = typeof body.system === "string" ? [{ type: "text", text: body.system }] : body.system ?? [];
  for (const b of system) blocks.push({ part: "system", text: canonical(b), mark: b.cache_control });
  for (const [i, m] of (body.messages ?? []).entries()) {
    const content = typeof m.content === "string" ? [{ type: "text", text: m.content }] : m.content ?? [];
    for (const b of content) blocks.push({ part: "messages", text: `${m.role}:${i}:` + canonical(b), mark: b.cache_control });
  }
  return blocks;
}

/** A cache with a clock: prefix hash -> when it expires. One per account, as on Anthropic's side. */
export class PromptCache {
  #entries = new Map();
  #ttl;
  /** @param ttl "1h" to price every marker as a subscription does, else each marker's own TTL. */
  constructor({ ttl } = {}) { this.#ttl = ttl; }
  price(body, now, outputTokens = 0) {
    const blocks = promptBlocks(body);
    let h = createHash("sha256").update(String(body.model ?? "")).digest("hex");
    let cum = 0;
    const points = []; // { index, tokens: prefix tokens up to here, hash, ttl }
    const prefixes = []; // every block's prefix: Anthropic looks back from each marker for an earlier hit
    const byPart = { tools: 0, system: 0, messages: 0 };
    for (const [i, b] of blocks.entries()) {
      const t = estimateTokens(b.text);
      cum += t;
      byPart[b.part] += t;
      h = createHash("sha256").update(h).update(b.text).digest("hex");
      prefixes.push({ tokens: cum, hash: h });
      if (b.mark) points.push({ index: i, tokens: cum, hash: h, ttl: this.#ttl ?? (b.mark.ttl === "1h" ? "1h" : "5m") });
    }
    const total = cum;
    const min = MIN_CACHEABLE(body.model);
    const cacheable = points.filter((p) => p.tokens >= min);
    // A hit is the longest stored prefix found at a marker or up to LOOKBACK blocks before it.
    let hit = null;
    for (const p of cacheable) {
      for (let i = p.index; i >= Math.max(0, p.index - LOOKBACK); i--) {
        const e = this.#entries.get(prefixes[i].hash);
        if (e && e.expires > now && prefixes[i].tokens >= min) {
          if (!hit || prefixes[i].tokens > hit.tokens) hit = { ...prefixes[i], ttlMs: e.ttlMs };
          break;
        }
      }
    }
    if (hit) this.#entries.set(hit.hash, { expires: now + hit.ttlMs, ttlMs: hit.ttlMs });
    const read = hit?.tokens ?? 0;
    const last = cacheable.at(-1);
    const written = last && last.tokens > read ? last.tokens - read : 0;
    const writeTtl = last?.ttl ?? "5m";
    const covered = Math.max(read, last?.tokens ?? 0);
    const input = total - covered;
    for (const p of cacheable) this.#entries.set(p.hash, { expires: now + TTL[p.ttl], ttlMs: TTL[p.ttl] });
    const units =
      input * PRICE.input +
      written * (writeTtl === "1h" ? PRICE.cacheWrite1h : PRICE.cacheWrite5m) +
      read * PRICE.cacheRead +
      outputTokens * PRICE.output;
    return { total, input, cacheWrite: written, cacheWriteTtl: written ? writeTtl : null, cacheRead: read, output: outputTokens, units, byPart, markers: points.length };
  }
}

/** Sums priced requests; `units` is in "input-token equivalents" at the model's base input price. */
export function sum(rows) {
  const out = { requests: rows.length, total: 0, input: 0, cacheWrite: 0, cacheRead: 0, output: 0, units: 0 };
  for (const r of rows) for (const k of ["total", "input", "cacheWrite", "cacheRead", "output", "units"]) out[k] += r[k];
  out.units = Math.round(out.units);
  return out;
}
