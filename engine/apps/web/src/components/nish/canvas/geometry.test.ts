import { describe, it, expect } from "vite-plus/test";
import type { CanvasDrawing } from "@t3tools/contracts";
import { purposes, arrange, fit as fitNodes, position, rebase, scale, world } from "./geometry";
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

describe("Saving beside a team that draws too", () => {
  const card = (nodeId: string, x = 0) => ({ ...nodes[0]!, nodeId, refId: "ref-" + nodeId, x });
  const owns = (edgeId: string, source: string, target: string) => ({
    edgeId,
    source,
    target,
    type: "ownership" as const,
  });
  const board = (over: Partial<CanvasDrawing> = {}): CanvasDrawing => ({
    type: "drawing",
    nodes: [card("a"), card("b")],
    edges: [],
    texts: [{ refId: "ref-a", content: "one" }],
    ...over,
  });
  it("keeps what an agent added while a person moved another card", () => {
    const next = rebase(
      board(),
      board({ nodes: [card("a", 90), card("b")] }),
      board({ nodes: [card("a"), card("b", 40), card("c")] }),
    );
    expect(next.nodes.map((n) => [n.nodeId, n.x])).toEqual([
      ["a", 90],
      ["b", 40],
      ["c", 0],
    ]);
  });
  it("takes away what a person removed, with its text and lines, and nothing else", () => {
    const next = rebase(
      board({ edges: [owns("e", "a", "b")] }),
      board({ nodes: [card("b")], texts: [] }),
      board({
        nodes: [card("a"), card("b"), card("c")],
        edges: [owns("e", "a", "b"), owns("f", "c", "b")],
      }),
    );
    expect(next.nodes.map((n) => n.nodeId)).toEqual(["b", "c"]);
    expect(next.edges.map((e) => e.edgeId)).toEqual(["f"]);
    expect(next.texts).toEqual([]);
  });
  it("does not bring back a card the team removed", () => {
    const next = rebase(
      board(),
      board({ nodes: [card("a", 5), card("b")] }),
      board({ nodes: [card("b")] }),
    );
    expect(next.nodes.map((n) => n.nodeId)).toEqual(["b"]);
    expect(next.texts).toEqual([]);
  });
  it("leaves one owner on a task when both assigned it", () => {
    const next = rebase(
      board(),
      board({ edges: [owns("mine", "a", "b")] }),
      board({ nodes: [card("a"), card("b"), card("c")], edges: [owns("theirs", "a", "c")] }),
    );
    expect(next.edges.map((e) => e.edgeId)).toEqual(["mine"]);
  });
  it("undoes one gesture without undoing the team's", () => {
    const before = board(),
      after = board({ nodes: [card("a", 90), card("b")] });
    const now = board({ nodes: [card("a", 90), card("b"), card("c")] });
    expect(rebase(after, before, now).nodes.map((n) => [n.nodeId, n.x])).toEqual([
      ["a", 0],
      ["b", 0],
      ["c", 0],
    ]);
  });
  it("keeps the shown cards clear of the controls and new cards clear of the others", () => {
    const clear = { top: 60, bottom: 160, left: 20, right: 20 };
    const c = fitNodes([card("a"), card("b", 400)], 390, 700, clear);
    expect(c.x).toBeGreaterThanOrEqual(20);
    expect(c.y + c.zoom * 130).toBeLessThanOrEqual(540);
    const taken = [{ ...card("a"), x: 0, y: 0, width: 264, height: 184 }];
    const at = position(taken, { x: 132, y: 92 }, { width: 264, height: 184 });
    expect(at.y >= 184 || at.x >= 264).toBe(true);
  });
});
