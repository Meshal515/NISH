import { describe, it, expect } from "vite-plus/test";
import { purposes, arrange, fit as fitNodes, scale, world } from "./geometry";
const nodes = ["b", "a"].map((nodeId, i) => ({
  nodeId,
  refId: nodeId,
  type: "task" as const,
  x: 200 * i,
  y: 10,
  width: 180,
  height: 120,
}));
describe("Canvas geometry", () => {
  it("anchors wheel and translating pinch to the same point", () => {
    const c = { x: -12, y: 89, zoom: 1.5 },
      p = { x: 90, y: 23 },
      q = { x: 190, y: 60 };
    expect(world(scale(c, p, 2), p)).toEqual(world(c, p));
    expect(world(scale(c, p, 2, q), q)).toEqual(world(c, p));
  });
  it("fits on a phone and arranges prerequisites first without mutating the original", () => {
    const c = fitNodes(nodes, 360, 650);
    expect(c.x).toBeGreaterThan(0);
    expect(c.x + c.zoom * 380).toBeLessThan(360);
    const arranged = arrange({
      type: "drawing",
      nodes,
      texts: [],
      edges: [{ source: "b", target: "a", type: "dependency", edgeId: "e" }],
    });
    expect(arranged[0]?.nodeId).toBe("a");
    expect(arranged[1]?.y).toBeGreaterThan(120);
    expect(nodes[0]?.y).toBe(10);
  });
});
it("limits manual links and distinguishes a person-to-person relationship from a task assignment", () => {
  const task = nodes[0]!;
  const agent = { ...task, type: "agent" as const };
  expect(purposes(agent, agent, false)).toEqual(["communication", "delegation", "review"]);
  expect(purposes(task, agent, false)[0]).toBe("ownership");
  expect(purposes(task, agent, true)).toEqual(["knowledge_ref", "shared_resource", "result"]);
});

import { route, snap, socket } from "./geometry";
it("routes a stack vertically and preserves exact sockets while reversing a pinned link", () => {
  const a = nodes[0]!,
    b = { ...nodes[1]!, x: a.x, y: 230 };
  const vertical = route(a, b);
  expect(vertical).toMatchObject({ from: "bottom", to: "top" });
  expect(vertical.path).toMatch(/^M90,130 C.* 90,230$/);
  expect(route(a, b, "right", "right").path).toMatch(/^M180,70 C.* 180,290$/);
  expect(route(b, a, "right", "right").path).toMatch(/^M180,290 C.* 180,70$/);
  expect(route(a, nodes[1]!)).toMatchObject({ from: "right", to: "left" });
  expect(socket(a, "bottom")).toEqual({ x: 90, y: 130 });
  expect(snap([a, b], a.nodeId, { x: 89, y: 215 }, 1)?.port).toBe("top");
  expect(snap([a, b], a.nodeId, { x: 89, y: 215 }, 2)).toBeUndefined();
  expect(snap([a, b], a.nodeId, { x: 80, y: 70 }, 1)).toBeUndefined();
});
