/* oxlint-disable shadcn/no-unknown-classes -- Scoped workspace styles live in canvas.css. */
import type { CanvasNode, CanvasEdge } from "@t3tools/contracts";
import { ArrowLeftRight, Unlink, X } from "lucide-react";
import type { Point } from "./geometry";
import { tr } from "./client";

export const relations: Record<CanvasEdge["type"], string> = {
  delegation: tr("تفويض", "Delegation"),
  dependency: tr("اعتماد", "Dependency"),
  knowledge_ref: tr("مرجع", "Reference"),
  shared_resource: tr("مورد مشترك", "Shared resource"),
  review: tr("مراجعة", "Review"),
  result: tr("نتيجة", "Result"),
  communication: tr("تواصل", "Communication"),
  ownership: tr("إسناد", "Assignment"),
};
export function infer(source: CanvasNode, target: CanvasNode): CanvasEdge["type"] {
  if (source.type === "task" && target.type === "agent") return "ownership";
  if (source.type === "task" && target.type === "task") return "dependency";
  if (source.type === "agent" && target.type === "agent") return "communication";
  if (source.type === "report" && target.type === "task") return "result";
  return "knowledge_ref";
}
export type Wire = { source: string; point: Point; side: number };
function curve(a: CanvasNode, b: Point, side: number) {
  const x = a.x + (side === 1 ? a.width : 0),
    y = a.y + a.height / 2;
  const dx = side * Math.max(52, Math.abs(x - b.x) * 0.48);
  return (
    "M" +
    x +
    "," +
    y +
    " C" +
    (x + dx) +
    "," +
    y +
    " " +
    (b.x - dx) +
    "," +
    b.y +
    " " +
    b.x +
    "," +
    b.y
  );
}
export function Links({
  nodes,
  edges,
  wire,
  pick,
}: {
  nodes: readonly CanvasNode[];
  edges: readonly CanvasEdge[];
  wire: Wire | null;
  pick: (id: string) => void;
}) {
  const index = new Map(nodes.map((n) => [n.nodeId, n]));
  const start = wire && index.get(wire.source);
  return (
    <svg className="nc-lines" width="1" height="1">
      <defs>
        <marker id="nc-end" markerWidth="7" markerHeight="7" refX="9" refY="3" orient="auto">
          <path d="M0 0 L6 3 L0 6" fill="currentColor" />
        </marker>
      </defs>
      {edges.map((e) => {
        const a = index.get(e.source),
          b = index.get(e.target);
        if (!a || !b) return null;
        const side = a.x + a.width / 2 <= b.x + b.width / 2 ? 1 : -1;
        const path = curve(a, { x: b.x + (side === 1 ? 0 : b.width), y: b.y + b.height / 2 }, side);
        return (
          <g key={e.edgeId} fill="none">
            <path
              d={path}
              markerEnd="url(#nc-end)"
              stroke="currentColor"
              strokeWidth={2}
              strokeDasharray={e.type === "knowledge_ref" ? "5 5" : undefined}
            />
            <path
              d={path}
              data-edge={e.edgeId}
              stroke="transparent"
              strokeWidth={22}
              role="button"
              tabIndex={0}
              aria-label={relations[e.type]}
              onClick={() => pick(e.edgeId)}
              onKeyDown={(event) => {
                if (event.key === "Enter") pick(e.edgeId);
              }}
            />
          </g>
        );
      })}
      {start && wire && (
        <path
          d={curve(start, wire.point, wire.side)}
          stroke="currentColor"
          fill="none"
          strokeWidth={2}
        />
      )}
    </svg>
  );
}
export function EdgePanel({
  edge,
  edit,
  close,
  locked,
}: {
  edge: CanvasEdge;
  edit: (value: CanvasEdge | null) => void;
  close: () => void;
  locked: boolean;
}) {
  return (
    <div className="nc-popup absolute end-3 top-3 text-sm">
      <div className="flex items-center px-2">
        <select
          className="min-w-0 flex-1 bg-background py-3"
          aria-label={tr("العلاقة", "Relationship")}
          disabled={locked}
          value={edge.type}
          onChange={(e) => edit({ ...edge, type: e.target.value as CanvasEdge["type"] })}
        >
          {Object.entries(relations).map(([type, label]) => (
            <option key={type} value={type}>
              {label}
            </option>
          ))}
        </select>
        <button
          style={{ width: 38 }}
          type="button"
          onClick={close}
          aria-label={tr("إغلاق", "Close")}
        >
          <X />
        </button>
      </div>
      {edge.history && (
        <p className="px-3 py-1 text-xs text-muted-foreground">
          {new Date(edge.history.updatedAt).toLocaleString()}
        </p>
      )}
      {!locked && (
        <>
          <button
            type="button"
            onClick={() => edit({ ...edge, source: edge.target, target: edge.source })}
          >
            <ArrowLeftRight />
            {tr("عكس الاتجاه", "Reverse")}
          </button>
          <button type="button" onClick={() => edit(null)}>
            <Unlink />
            {tr("فصل", "Disconnect")}
          </button>
        </>
      )}
    </div>
  );
}
