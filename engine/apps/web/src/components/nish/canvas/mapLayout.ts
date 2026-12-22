import type { CanvasResult } from "@t3tools/contracts";

export type Links = Extract<CanvasResult, { type: "links" }>;
export type Mark = Links["marks"][number] & {
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** How many others it is tied to, either way. */
  ties: number;
};
export type Tie = { a: Mark; b: Mark };

/** Places every mark on a spiral, the most tied first, so settling starts from an open shape. */
export function lay({ marks, links }: Links): { marks: Mark[]; ties: Tie[] } {
  const count = new Map<string, number>();
  const pairs = new Map<string, readonly [string, string]>();
  for (const { from, to } of links) {
    const pair = from < to ? ([from, to] as const) : ([to, from] as const);
    if (from !== to) pairs.set(pair.join("\n"), pair);
  }
  for (const pair of pairs.values()) for (const id of pair) count.set(id, (count.get(id) ?? 0) + 1);
  const placed = marks
    .map((m) => ({ ...m, ties: count.get(m.id) ?? 0, x: 0, y: 0, vx: 0, vy: 0 }))
    .toSorted((a, b) => b.ties - a.ties || a.id.localeCompare(b.id));
  placed.forEach((m, i) => {
    const r = 26 * Math.sqrt(i),
      turn = i * 2.39996;
    m.x = r * Math.cos(turn);
    m.y = r * Math.sin(turn);
  });
  const byId = new Map(placed.map((m) => [m.id, m]));
  const ties = [...pairs.values()].flatMap(([a, b]) => {
    const from = byId.get(a),
      to = byId.get(b);
    return from && to ? [{ a: from, b: to }] : [];
  });
  return { marks: placed, ties };
}
export const size = (m: Pick<Mark, "ties" | "kind">) =>
  (m.kind === "board" ? 8 : m.kind === "memory" ? 3.6 : 5.6) + Math.min(9, Math.sqrt(m.ties) * 2);

/** One step of settling: marks push apart, ties pull together, and the whole leans to the middle. */
export function settle(marks: readonly Mark[], ties: readonly Tie[], heat: number, held?: Mark) {
  for (let i = 0; i < marks.length; i++) {
    const a = marks[i]!;
    for (let j = i + 1; j < marks.length; j++) {
      const b = marks[j]!;
      let dx = a.x - b.x,
        dy = a.y - b.y;
      let d2 = dx * dx + dy * dy;
      if (d2 > 90_000) continue;
      if (d2 < 1) {
        dx = (i % 2 ? 1 : -1) * 0.5;
        dy = 0.5;
        d2 = 1;
      }
      const push = (1500 * heat) / d2;
      a.vx += dx * push;
      a.vy += dy * push;
      b.vx -= dx * push;
      b.vy -= dy * push;
    }
  }
  for (const { a, b } of ties) {
    const dx = b.x - a.x,
      dy = b.y - a.y;
    const d = Math.max(1, Math.hypot(dx, dy));
    const pull = ((d - 74) / d) * 0.11 * heat;
    // A mark many others are tied to moves less, so the map turns around it.
    const share = a.ties / (a.ties + b.ties);
    a.vx += dx * pull * (1 - share) * 2;
    a.vy += dy * pull * (1 - share) * 2;
    b.vx -= dx * pull * share * 2;
    b.vy -= dy * pull * share * 2;
  }
  for (const m of marks) {
    const lean = (m.ties ? 0.012 : 0.024) * heat;
    m.vx = (m.vx - m.x * lean) * 0.62;
    m.vy = (m.vy - m.y * lean) * 0.62;
    if (m === held) {
      m.vx = m.vy = 0;
      continue;
    }
    const speed = Math.hypot(m.vx, m.vy);
    const limit = speed > 24 ? 24 / speed : 1;
    m.x += m.vx * limit;
    m.y += m.vy * limit;
  }
}
