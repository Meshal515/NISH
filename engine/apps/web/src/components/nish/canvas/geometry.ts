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
