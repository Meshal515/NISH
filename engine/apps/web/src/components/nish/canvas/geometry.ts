import type { CanvasNode, CanvasEdge, CanvasDrawing, CanvasViewState } from "@t3tools/contracts";
export type Camera = CanvasViewState["camera"];
export type Point = Pick<Camera, "x" | "y">;
export const world = (c: Camera, p: Point) => ({
  x: (p.x - c.x) / c.zoom,
  y: (p.y - c.y) / c.zoom,
});
export const midpoint = (a: Point, b: Point) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
export const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
export function scale(c: Camera, anchor: Point, ratio: number, to = anchor) {
  const p = world(c, anchor);
  const zoom = Math.max(0.18, Math.min(3, c.zoom * ratio));
  return { zoom, x: to.x - p.x * zoom, y: to.y - p.y * zoom };
}
export function fit(nodes: readonly CanvasNode[], w: number, h: number): Camera {
  if (!nodes.length) return { x: 0, y: 0, zoom: 1 };
  const left = Math.min(...nodes.map((n) => n.x)),
    top = Math.min(...nodes.map((n) => n.y));
  const width = Math.max(...nodes.map((n) => n.x + n.width)) - left,
    height = Math.max(...nodes.map((n) => n.y + n.height)) - top;
  const zoom = Math.max(0.18, Math.min((w - 64) / width, (h - 96) / height, 1.25));
  return { zoom, x: w / 2 - (left + width / 2) * zoom, y: h / 2 - (top + height / 2) * zoom };
}
export function arrange({ nodes, edges }: CanvasDrawing, root?: string | null) {
  const depth = new Map(nodes.map((n) => [n.nodeId, 0]));
  const paths = edges.filter((e) => e.type === "delegation" || e.type === "dependency");
  for (let i = 0; i < nodes.length; i++) {
    let changed = false;
    for (const e of paths) {
      const [a, b] = e.type === "delegation" ? [e.source, e.target] : [e.target, e.source];
      const next = (depth.get(a) ?? 0) + 1;
      if ((depth.get(b) ?? 0) < next) {
        depth.set(b, next);
        changed = true;
      }
    }
    if (!changed) break;
  }
  const sorted = nodes.toSorted(
    (a, b) =>
      Number(b.refId === root) - Number(a.refId === root) ||
      (depth.get(a.nodeId) ?? 0) - (depth.get(b.nodeId) ?? 0) ||
      a.type.localeCompare(b.type),
  );
  const cols = Math.ceil(Math.sqrt(nodes.length));
  let x = 0,
    y = 0,
    h = 0,
    col = 0,
    last = -1;
  return sorted.map((n) => {
    const level = depth.get(n.nodeId) ?? 0;
    if (col && (last !== level || col >= cols)) {
      y += h + 72;
      x = h = col = 0;
    }
    last = level;
    const next = { ...n, x, y };
    col++;
    x += n.width + 76;
    h = Math.max(h, n.height);
    return next;
  });
}
export function position(nodes: readonly CanvasNode[], center: Point) {
  let x = center.x - 122,
    y = center.y - 78;
  for (let i = 0; i < nodes.length; i++) {
    if (
      !nodes.some(
        (n) => n.x < x + 252 && n.x + n.width > x - 8 && n.y < y + 164 && n.y + n.height > y - 8,
      )
    )
      break;
    x += Math.round(Math.sqrt(nodes.length)) > 1 && i % 2 === 0 ? 292 : 0;
    y += Math.round(Math.sqrt(nodes.length)) > 1 && i % 2 === 0 ? 0 : 196;
  }
  return { x, y };
}

export function purposes(
  a: CanvasNode,
  b: CanvasNode,
  manual: boolean,
): readonly CanvasEdge["type"][] {
  if (manual) return ["knowledge_ref", "shared_resource", "result"];
  if (a.type === "task" && b.type === "agent") return ["ownership", "review", "communication"];
  if (a.type === "task" && b.type === "task") return ["dependency", "review", "result"];
  if (a.type === "agent" && b.type === "agent") return ["communication", "delegation", "review"];
  if (a.type === "agent" && b.type === "task") return ["review", "result", "knowledge_ref"];
  return ["knowledge_ref", "shared_resource", "result", "review"];
}

export type Port = NonNullable<CanvasEdge["sourcePort"]>;
export const ports = ["left", "right", "top", "bottom"] as const;
const outward = {
  left: { x: -1, y: 0 },
  right: { x: 1, y: 0 },
  top: { x: 0, y: -1 },
  bottom: { x: 0, y: 1 },
};
export function socket(n: CanvasNode, port: Port): Point {
  const v = outward[port];
  return { x: n.x + ((1 + v.x) * n.width) / 2, y: n.y + ((1 + v.y) * n.height) / 2 };
}
export function nearestSocket(n: CanvasNode, p: Point): Port {
  return ports.reduce((a, b) => (distance(socket(n, a), p) <= distance(socket(n, b), p) ? a : b));
}
export function snap(nodes: readonly CanvasNode[], source: string, p: Point, zoom: number) {
  let best: { node: CanvasNode; port: Port } | undefined;
  let radius = Math.min(56, 24 / zoom);
  for (const node of nodes) {
    if (node.nodeId === source) continue;
    for (const port of ports) {
      const d = distance(socket(node, port), p);
      if (d <= radius) {
        radius = d;
        best = { node, port };
      }
    }
  }
  if (best) return best;
  const node = nodes.findLast(
    (n) =>
      n.nodeId !== source &&
      p.x >= n.x &&
      p.x <= n.x + n.width &&
      p.y >= n.y &&
      p.y <= n.y + n.height,
  );
  return node ? { node, port: nearestSocket(node, p) } : undefined;
}
const print = (p: Point) => p.x + "," + p.y;
function extend(p: Point, v: Point, d: number) {
  return { x: p.x + v.x * d, y: p.y + v.y * d };
}
// Use facing sockets for unpinned legacy links. Reversing an edge must retrace its path.
export function route(a: CanvasNode, b: CanvasNode, sourcePort?: Port, targetPort?: Port) {
  const dx = b.x + b.width / 2 - a.x - a.width / 2,
    dy = b.y + b.height / 2 - a.y - a.height / 2;
  const vertical =
    Math.abs(dy) - (a.height + b.height) / 2 > Math.abs(dx) - (a.width + b.width) / 2;
  const from = sourcePort ?? (vertical ? (dy > 0 ? "bottom" : "top") : dx > 0 ? "right" : "left");
  const to = targetPort ?? (vertical ? (dy > 0 ? "top" : "bottom") : dx > 0 ? "left" : "right");
  const start = socket(a, from),
    end = socket(b, to);
  const u = outward[from],
    v = outward[to];
  const span = distance(start, end);
  const forward = (end.x - start.x) * u.x + (end.y - start.y) * u.y;
  const back = (start.x - end.x) * v.x + (start.y - end.y) * v.y;
  const parallel = u.x * v.x + u.y * v.y;
  // If the cards swap places, loop outside both bounds instead of folding through the cards.
  if (parallel === -1 && forward < 0) {
    const lane = u.x ? Math.min(a.y, b.y) - 42 : Math.min(a.x, b.x) - 42;
    const c = extend(start, u, 48),
      d = extend(end, v, 48);
    const p = u.x ? { x: c.x, y: lane } : { x: lane, y: c.y };
    const q = u.x ? { x: d.x, y: lane } : { x: lane, y: d.y };
    const path =
      "M" +
      print(start) +
      " Q" +
      print(c) +
      " " +
      print(midpoint(c, p)) +
      " Q" +
      print(p) +
      " " +
      print(midpoint(p, q)) +
      " Q" +
      print(q) +
      " " +
      print(midpoint(q, d)) +
      " Q" +
      print(d) +
      " " +
      print(end);
    return { from, to, path };
  }
  const reach = (amount: number) =>
    parallel === 1
      ? Math.max(44, Math.min(170, span * 0.43), amount + 32)
      : Math.min(Math.max(12, span * 0.48), Math.max(10, amount * 0.58));
  return {
    from,
    to,
    path: bezier(start, extend(start, u, reach(forward)), extend(end, v, reach(back)), end),
  };
}
function bezier(start: Point, c: Point, d: Point, end: Point) {
  return "M" + print(start) + " C" + print(c) + " " + print(d) + " " + print(end);
}
export function lead(a: CanvasNode, port: Port, p: Point) {
  const start = socket(a, port);
  const c = extend(start, outward[port], Math.min(130, distance(start, p) * 0.45));
  return bezier(start, c, midpoint(c, p), p);
}
