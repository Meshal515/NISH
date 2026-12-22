/* oxlint-disable shadcn/no-unknown-classes -- Scoped workspace styles live in canvas.css. */
import type { CanvasNode, CanvasEdge } from "@t3tools/contracts";
import { ArrowLeftRight, Unlink, X } from "lucide-react";
import { lead, route, type Port, type Point } from "./geometry";
import { tr } from "./client";
import { Pick } from "../Pick";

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
type Relation = CanvasEdge["type"];
export type Wire = {
  source: string;
  point: Point;
  side: Port;
  pointer: number;
  snap?: { node: CanvasNode; port: Port } | undefined;
};
export function Links({
  nodes,
  edges,
  wire,
  pick,
  selected,
}: {
  nodes: readonly CanvasNode[];
  edges: readonly CanvasEdge[];
  wire: Wire | null;
  pick: (id: string) => void;
  selected: string;
}) {
  const index = new Map(nodes.map((n) => [n.nodeId, n]));
  const start = wire && index.get(wire.source);
  return (
    <svg className="nc-lines" width="1" height="1">
      {edges.map((e) => {
        const a = index.get(e.source),
          b = index.get(e.target);
        if (!a || !b) return null;
        const { path } = route(a, b, e.sourcePort, e.targetPort);
        return (
          <g key={e.edgeId} fill="none" data-chosen={selected === e.edgeId}>
            <path
              className="nc-thread"
              d={path}
              stroke="currentColor"
              strokeWidth={1.9}
              strokeDasharray={e.type === "knowledge_ref" ? "4 5" : undefined}
            />
            <path
              d="M-3.5 -3.5 L0 0 L-3.5 3.5"
              style={{
                offsetPath: 'path("' + path + '")',
                offsetDistance: "54%",
                offsetRotate: "auto",
                offsetAnchor: "0px 0px",
              }}
              strokeWidth={1.8}
              stroke="currentColor"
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
                if (event.key === "Enter" || event.key === " ") {
                  event.preventDefault();
                  pick(e.edgeId);
                }
              }}
            />
          </g>
        );
      })}
      {start && wire && (
        <path
          d={
            wire.snap
              ? route(start, wire.snap.node, wire.side, wire.snap.port).path
              : lead(start, wire.side, wire.point)
          }
          stroke="var(--foreground)"
          fill="none"
          strokeWidth={2.3}
        />
      )}
    </svg>
  );
}
export function EdgePanel({
  choices,
  edge,
  edit,
  close,
  locked,
}: {
  choices: readonly Relation[];
  edge: CanvasEdge;
  edit: (value: CanvasEdge | null) => void;
  close: () => void;
  locked: boolean;
}) {
  return (
    <div className="nc-popup absolute end-3 top-3 text-sm">
      <div className="flex items-center px-2">
        <Pick
          className="min-w-0 flex-1 bg-background py-3"
          aria-label={tr("العلاقة", "Relationship")}
          disabled={locked}
          value={edge.type}
          onChange={(e) => edit({ ...edge, type: e.target.value as CanvasEdge["type"] })}
        >
          {Array.from(new Set([...choices, edge.type])).map((type) => (
            <option key={type} value={type}>
              {relations[type]}
            </option>
          ))}
        </Pick>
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
            onClick={() => {
              const { sourcePort, targetPort, ...rest } = edge;
              edit({
                ...rest,
                source: edge.target,
                target: edge.source,
                ...(targetPort ? { sourcePort: targetPort } : {}),
                ...(sourcePort ? { targetPort: sourcePort } : {}),
              });
            }}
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
