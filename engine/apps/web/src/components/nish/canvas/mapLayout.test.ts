import { expect, it } from "vite-plus/test";

import { lay, settle, type Links } from "./mapLayout";

const mark = (id: string) => ({ id, kind: "note" as const, title: id });
const map = (ids: string[], links: [string, string][]): Links => ({
  type: "links",
  marks: ids.map(mark),
  links: links.map(([from, to]) => ({ from, to })),
});

it("counts a pair once however many ways it is linked, and leaves out what is not on the map", () => {
  const { marks, ties } = lay(
    map(
      ["a", "b", "c"],
      [
        ["a", "b"],
        ["b", "a"],
        ["a", "gone"],
        ["c", "c"],
      ],
    ),
  );
  expect(ties.map((t) => [t.a.id, t.b.id])).toEqual([["a", "b"]]);
  expect(marks.find((m) => m.id === "c")!.ties).toBe(0);
});

it("settles into a map whose tied marks end closer than the others, with none on another", () => {
  const ids = Array.from({ length: 30 }, (_, i) => "n" + i);
  const { marks, ties } = lay(
    map(
      ids,
      ids.slice(1, 12).map((id) => ["n0", id]),
    ),
  );
  for (let i = 0; i < 260; i++) settle(marks, ties, Math.max(0.05, 1 - i / 260));
  const gap = (a: { x: number; y: number }, b: { x: number; y: number }) =>
    Math.hypot(a.x - b.x, a.y - b.y);
  const tied = ties.reduce((sum, t) => sum + gap(t.a, t.b), 0) / ties.length;
  const hub = marks.find((m) => m.id === "n0")!;
  const loose = marks.filter((m) => !m.ties);
  expect(tied).toBeLessThan(loose.reduce((sum, m) => sum + gap(hub, m), 0) / loose.length);
  for (const a of marks) for (const b of marks) if (a !== b) expect(gap(a, b)).toBeGreaterThan(14);
  expect(marks.every((m) => Number.isFinite(m.x) && Number.isFinite(m.y))).toBe(true);
});
