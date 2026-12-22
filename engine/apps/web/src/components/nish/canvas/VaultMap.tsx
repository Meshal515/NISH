/* oxlint-disable shadcn/no-unknown-classes -- Scoped styles live in canvas.css. */
import type { EnvironmentId } from "@t3tools/contracts";
import { useNavigate } from "@tanstack/react-router";
import { ArrowUpRight, Scan, Search } from "lucide-react";
import { useEffect, useEffectEvent, useRef, useState, type PointerEvent as Pointer } from "react";

import { tr, useCanvas } from "./client";
import { lay, settle, size, type Links, type Mark, type Tie } from "./mapLayout";
import { Tool } from "./Board";

type Kind = Mark["kind"];
const kinds: readonly (readonly [Kind, string, string])[] = [
  ["note", tr("ملاحظات", "Notes"), tr("ملاحظة", "Note")],
  ["blueprint", tr("مخططات", "Blueprints"), tr("مخطط", "Blueprint")],
  ["board", tr("لوحات", "Boards"), tr("لوحة", "Board")],
  ["memory", tr("ذاكرة", "Memory"), tr("ذاكرة", "Memory")],
];
const nameOf = (kind: Kind) => kinds.find(([k]) => k === kind)?.[2];

/** Reads what refers to what in the vault. Null while it loads. */
export function useLinks(environmentId: EnvironmentId) {
  const call = useEffectEvent(useCanvas(environmentId));
  const [links, set] = useState<Links | null | "failed">(null);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- one read of the vault per visit
  useEffect(() => {
    let live = true;
    void call({ type: "links" }).then((r) => {
      if (live) set(r?.type === "links" ? r : "failed");
    });
    return () => {
      live = false;
    };
  }, [environmentId]);
  return links;
}
function useOpenMark() {
  const go = useNavigate();
  return (mark: Pick<Mark, "id" | "kind">) =>
    void (mark.kind === "board"
      ? go({ to: "/nish/canvas", search: { board: mark.id } })
      : go({
          to: "/nish/vault",
          search: mark.kind === "memory" ? { mode: "memory" } : { page: mark.id },
        }));
}

/** What points at this page, under its text: the way back that a link alone does not give. */
export function Backlinks({ environmentId, id }: { environmentId: EnvironmentId; id: string }) {
  const map = useLinks(environmentId);
  const open = useOpenMark();
  if (!map || map === "failed") return null;
  const from = new Set(map.links.filter((l) => l.to === id).map((l) => l.from));
  const marks = map.marks.filter((m) => from.has(m.id));
  if (!marks.length) return null;
  return (
    <section className="mt-6 border-t border-border pt-4">
      <h2 className="mb-1 text-sm text-muted-foreground">
        {tr("تشير إلى هذه الصفحة", "Refers to this page")}
      </h2>
      {marks.map((m) => (
        <button
          key={m.id}
          type="button"
          className="-mx-2 flex min-h-11 w-full items-center gap-3 rounded-xl px-2 text-start text-[15px] hover:bg-muted"
          onClick={() => open(m)}
        >
          <i aria-hidden className="nc-mark" data-kind={m.kind} />
          <bdi className="min-w-0 flex-1 truncate">{m.title}</bdi>
          <small className="text-muted-foreground">{nameOf(m.kind)}</small>
        </button>
      ))}
    </section>
  );
}

export function VaultMap({ environmentId }: { environmentId: EnvironmentId }) {
  const links = useLinks(environmentId);
  if (links === null)
    return (
      <p role="status" className="m-auto text-sm text-muted-foreground">
        {tr("تُرسم الخريطة…", "Drawing the map…")}
      </p>
    );
  if (links === "failed")
    return (
      <button type="button" className="m-auto text-sm" onClick={() => window.location.reload()}>
        {tr("تعذّرت قراءة الخزنة. أعد التحميل", "Could not read the vault. Reload")}
      </button>
    );
  if (!links.marks.length)
    return (
      <div className="m-auto max-w-72 text-center">
        <h2 className="text-lg font-semibold">{tr("الخريطة فارغة", "The map is empty")}</h2>
        <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
          {tr(
            "اكتب ملاحظتين واربط بينهما بكتابة [[ ثم اسم الأخرى. تظهر الصلة هنا.",
            "Write two notes and link them by typing [[ and the other's name. The tie shows here.",
          )}
        </p>
      </div>
    );
  return <Graph links={links} />;
}

type View = { x: number; y: number; zoom: number };
function Graph({ links }: { links: Links }) {
  const open = useOpenMark();
  const [graph] = useState(() => lay(links));
  const [hidden, hide] = useState<readonly Kind[]>([]);
  const [query, search] = useState("");
  const [picked, pick] = useState<Mark>();
  const surface = useRef<HTMLCanvasElement>(null);
  const view = useRef<View>({ x: 0, y: 0, zoom: 1 });
  const heat = useRef(1);
  const touched = useRef(false);
  const frame = useRef(0);
  const fingers = useRef(new Map<number, { x: number; y: number }>());
  const grab = useRef<{ mark?: Mark; moved: boolean; gap: number } | null>(null);

  const shows = (m: Mark) => !hidden.includes(m.kind);
  const term = query.trim().toLocaleLowerCase();
  const near = new Set<Mark>();
  if (picked)
    for (const { a, b } of graph.ties) {
      if (a === picked) near.add(b);
      if (b === picked) near.add(a);
    }
  const bright = (m: Mark) =>
    term ? m.title.toLocaleLowerCase().includes(term) : !picked || m === picked || near.has(m);

  function whole() {
    const el = surface.current;
    const marks = graph.marks.filter(shows);
    if (!el || !marks.length) return;
    const xs = marks.map((m) => m.x),
      ys = marks.map((m) => m.y);
    const left = Math.min(...xs),
      right = Math.max(...xs),
      top = Math.min(...ys),
      bottom = Math.max(...ys);
    const zoom = Math.min(
      1.7,
      Math.max(
        0.15,
        Math.min(
          (el.clientWidth - 150) / Math.max(1, right - left),
          (el.clientHeight - 210) / Math.max(1, bottom - top),
        ),
      ),
    );
    view.current = { zoom, x: (-(left + right) / 2) * zoom, y: (-(top + bottom) / 2) * zoom };
  }
  const draw = useEffectEvent(() => {
    const el = surface.current;
    const ink = el?.getContext("2d");
    if (!el || !ink) return;
    const ratio = window.devicePixelRatio || 1;
    const w = el.clientWidth,
      h = el.clientHeight;
    if (el.width !== Math.round(w * ratio) || el.height !== Math.round(h * ratio)) {
      el.width = Math.round(w * ratio);
      el.height = Math.round(h * ratio);
    }
    const style = getComputedStyle(el);
    const color = style.color,
      paper = style.backgroundColor;
    const { x, y, zoom } = view.current;
    ink.setTransform(ratio, 0, 0, ratio, 0, 0);
    ink.clearRect(0, 0, w, h);
    const at = (m: Mark) => [w / 2 + x + m.x * zoom, h / 2 + y + m.y * zoom] as const;
    ink.strokeStyle = ink.fillStyle = color;
    ink.lineWidth = 1;
    const drawTies = (some: (t: Tie) => boolean, alpha: number, width: number) => {
      ink.globalAlpha = alpha;
      ink.lineWidth = width;
      ink.beginPath();
      for (const tie of graph.ties) {
        if (!shows(tie.a) || !shows(tie.b) || !some(tie)) continue;
        ink.moveTo(...at(tie.a));
        ink.lineTo(...at(tie.b));
      }
      ink.stroke();
    };
    const lit = (t: Tie) =>
      picked ? t.a === picked || t.b === picked : bright(t.a) && bright(t.b);
    drawTies((t) => !lit(t), 0.09, 1);
    drawTies(lit, picked ? 0.75 : 0.28, picked ? 1.6 : 1.1);
    const scale = Math.max(0.55, Math.min(1.8, Math.sqrt(zoom)));
    for (const m of graph.marks) {
      if (!shows(m)) continue;
      const [px, py] = at(m);
      if (px < -40 || py < -40 || px > w + 40 || py > h + 40) continue;
      const r = size(m) * scale;
      ink.globalAlpha = bright(m) ? 1 : 0.16;
      ink.beginPath();
      if (m.kind === "blueprint") ink.roundRect(px - r, py - r, r * 2, r * 2, r * 0.45);
      else if (m.kind === "board")
        for (let i = 0; i < 6; i++) {
          const turn = (Math.PI / 3) * i - Math.PI / 6;
          ink.lineTo(px + r * 1.15 * Math.cos(turn), py + r * 1.15 * Math.sin(turn));
        }
      else ink.arc(px, py, r, 0, Math.PI * 2);
      ink.closePath();
      if (m.kind === "note") ink.fill();
      else {
        ink.fillStyle = m.kind === "memory" ? color : paper;
        if (m.kind === "memory") ink.globalAlpha *= 0.55;
        ink.fill();
        ink.fillStyle = color;
        ink.lineWidth = m.kind === "board" ? 2.4 : 1.8;
        if (m.kind !== "memory") ink.stroke();
      }
      if (m === picked) {
        ink.lineWidth = 1.6;
        ink.beginPath();
        ink.arc(px, py, r + 6, 0, Math.PI * 2);
        ink.stroke();
      }
    }
    // Names last, over everything, and only where they have room to be read.
    ink.textAlign = "center";
    ink.textBaseline = "top";
    ink.font = "500 12px " + style.fontFamily;
    const taken: (readonly [number, number, number])[] = [];
    const named = graph.marks
      .filter((m) => shows(m) && bright(m))
      .toSorted((a, b) => Number(b === picked) - Number(a === picked) || b.ties - a.ties);
    for (const m of named) {
      if (m.kind === "memory" && m !== picked && !near.has(m) && zoom < 1.5) continue;
      const [px, py] = at(m);
      if (px < 0 || py < 0 || px > w || py > h) continue;
      const text = m.title.length > 26 ? m.title.slice(0, 25) + "…" : m.title;
      const half = ink.measureText(text).width / 2 + 6,
        ty = py + size(m) * scale + 6;
      if (
        m !== picked &&
        taken.some(([ox, oy, o]) => Math.abs(ox - px) < o + half && Math.abs(oy - ty) < 17)
      )
        continue;
      taken.push([px, ty, half]);
      ink.globalAlpha = 0.86;
      ink.lineJoin = "round";
      ink.lineWidth = 4;
      ink.strokeStyle = paper;
      ink.strokeText(text, px, ty);
      ink.globalAlpha = 1;
      ink.fillText(text, px, ty);
      ink.strokeStyle = color;
    }
    ink.globalAlpha = 1;
  });
  const run = useEffectEvent(() => {
    cancelAnimationFrame(frame.current);
    const step = () => {
      if (heat.current > 0.02) {
        settle(graph.marks, graph.ties, heat.current, grab.current?.mark);
        heat.current *= graph.marks.length > 300 ? 0.95 : 0.975;
        if (!touched.current) whole();
        frame.current = requestAnimationFrame(step);
      }
      draw();
    };
    frame.current = requestAnimationFrame(step);
  });
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- a canvas is drawn, not rendered
  useEffect(() => {
    const el = surface.current;
    if (!el) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      while (heat.current > 0.02) {
        settle(graph.marks, graph.ties, heat.current);
        heat.current *= 0.965;
      }
      whole();
    }
    run();
    const resized = new ResizeObserver(() => {
      if (!touched.current) whole();
      draw();
    });
    resized.observe(el);
    const theme = new MutationObserver(() => draw());
    theme.observe(document.documentElement, { attributes: true });
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      zoomAt(Math.exp(-e.deltaY * 0.0015), e.offsetX, e.offsetY);
    };
    el.addEventListener("wheel", wheel, { passive: false });
    return () => {
      cancelAnimationFrame(frame.current);
      resized.disconnect();
      theme.disconnect();
      el.removeEventListener("wheel", wheel);
    };
  }, [graph]);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- redraw for what is searched, hidden or picked
  useEffect(() => draw(), [hidden, term, picked]);

  function zoomAt(ratio: number, px: number, py: number) {
    const el = surface.current;
    if (!el) return;
    touched.current = true;
    const { x, y, zoom } = view.current;
    const next = Math.max(0.12, Math.min(5, zoom * ratio));
    const cx = px - el.clientWidth / 2,
      cy = py - el.clientHeight / 2;
    view.current = {
      zoom: next,
      x: cx - ((cx - x) / zoom) * next,
      y: cy - ((cy - y) / zoom) * next,
    };
    run();
  }
  const spot = (e: Pointer) => {
    const box = surface.current!.getBoundingClientRect();
    return { x: e.clientX - box.left, y: e.clientY - box.top };
  };
  function find(p: { x: number; y: number }) {
    const el = surface.current!;
    const { x, y, zoom } = view.current;
    let best: Mark | undefined,
      reach = 26;
    for (const m of graph.marks) {
      if (!shows(m)) continue;
      const d = Math.hypot(
        el.clientWidth / 2 + x + m.x * zoom - p.x,
        el.clientHeight / 2 + y + m.y * zoom - p.y,
      );
      if (d < reach) {
        reach = d;
        best = m;
      }
    }
    return best;
  }
  function down(e: Pointer<HTMLCanvasElement>) {
    const p = spot(e);
    e.currentTarget.setPointerCapture(e.pointerId);
    fingers.current.set(e.pointerId, p);
    const [a, b] = fingers.current.values();
    const mark = b ? undefined : find(p);
    grab.current = {
      ...(mark ? { mark } : {}),
      moved: !!b,
      gap: a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0,
    };
  }
  function move(e: Pointer<HTMLCanvasElement>) {
    const old = fingers.current.get(e.pointerId);
    const held = grab.current;
    if (!old || !held) return;
    const p = spot(e);
    if (!held.moved && Math.hypot(p.x - old.x, p.y - old.y) < 5) return;
    held.moved = true;
    touched.current = true;
    fingers.current.set(e.pointerId, p);
    const [a, b] = fingers.current.values();
    if (a && b) {
      const gap = Math.hypot(a.x - b.x, a.y - b.y);
      if (held.gap) zoomAt(gap / held.gap, (a.x + b.x) / 2, (a.y + b.y) / 2);
      held.gap = gap;
      return;
    }
    if (held.mark) {
      held.mark.x += (p.x - old.x) / view.current.zoom;
      held.mark.y += (p.y - old.y) / view.current.zoom;
      heat.current = Math.max(heat.current, 0.32);
    } else {
      view.current = {
        ...view.current,
        x: view.current.x + p.x - old.x,
        y: view.current.y + p.y - old.y,
      };
    }
    run();
  }
  function up(e: Pointer<HTMLCanvasElement>) {
    fingers.current.delete(e.pointerId);
    const held = grab.current;
    if (fingers.current.size) {
      grab.current = { moved: true, gap: 0 };
      return;
    }
    grab.current = null;
    if (held && !held.moved && e.type !== "pointercancel") pick(held.mark);
  }
  return (
    <div className="relative min-h-0 flex-1 overflow-hidden">
      <canvas
        ref={surface}
        className="nc-map"
        role="img"
        aria-label={tr("خريطة الخزنة", "Vault map")}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={up}
        onDoubleClick={(e) => {
          const box = e.currentTarget.getBoundingClientRect();
          const mark = find({ x: e.clientX - box.left, y: e.clientY - box.top });
          if (mark) open(mark);
        }}
      />
      <div className="nc-status">
        <label className="nc-pill nc-find">
          <Search size={16} aria-hidden />
          <input
            type="search"
            dir="auto"
            value={query}
            aria-label={tr("ابحث في الخريطة", "Search the map")}
            placeholder={tr("ابحث في الخريطة", "Search the map")}
            onChange={(e) => search(e.target.value)}
          />
        </label>
      </div>
      <div className="nc-dock">
        {picked && (
          <div className="nc-found">
            <i aria-hidden className="nc-mark" data-kind={picked.kind} />
            <span className="min-w-0 flex-1">
              <bdi className="block line-clamp-2 font-medium">{picked.title}</bdi>
              <small className="text-muted-foreground">
                {nameOf(picked.kind)}
                {tr("، صلاتها ", ", ties ")}
                {picked.ties}
              </small>
            </span>
            <button type="button" className="nc-do" onClick={() => open(picked)}>
              {tr("افتح", "Open")}
              <ArrowUpRight size={15} className="rtl:-scale-x-100" />
            </button>
          </div>
        )}
        <div className="nc-tools">
          {kinds
            .filter(([kind]) => graph.marks.some((m) => m.kind === kind))
            .map(([kind, name]) => (
              <button
                key={kind}
                type="button"
                className="nc-key"
                aria-pressed={!hidden.includes(kind)}
                onClick={() =>
                  hide(hidden.includes(kind) ? hidden.filter((k) => k !== kind) : [...hidden, kind])
                }
              >
                <i aria-hidden className="nc-mark" data-kind={kind} />
                {name}
              </button>
            ))}
          <Tool
            name={tr("إظهار الكل", "Show all")}
            click={() => {
              touched.current = false;
              whole();
              run();
            }}
          >
            <Scan />
          </Tool>
        </div>
      </div>
    </div>
  );
}
