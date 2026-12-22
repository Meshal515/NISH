import type { CanvasResult } from "@t3tools/contracts";
import * as Effect from "effect/Effect";
import type * as SqlClient from "effect/sql/SqlClient";

type Links = Extract<CanvasResult, { type: "links" }>;
type Kind = Links["marks"][number]["kind"];
const wiki = /\[\[([^[\]\n|]+)(?:\|[^[\]\n]+)?\]\]/g;
const stable = "nish-page:";
const titleKey = (title: string) => title.trim().normalize("NFKC").toLocaleLowerCase();
/** Text a person wrote as code is not a link. */
const prose = (text: string) => text.replace(/(`{3,}|~{3,})[\s\S]*?(\1|$)|`[^`\n]*`/g, " ");
const list = (json: string | null): ReadonlyArray<Record<string, unknown>> =>
  json ? (JSON.parse(json) as ReadonlyArray<Record<string, unknown>>) : [];

/** Everything the person keeps and how it refers to each other: notes, blueprints, boards and memories. */
export const readLinks = Effect.fn("Canvas.readLinks")(function* (
  userId: string,
  sql: SqlClient.SqlClient,
) {
  const pages = yield* sql<{
    id: string;
    title: string;
    kind: string | null;
    document: string | null;
    texts: string | null;
    refs: string | null;
  }>`SELECT p.project_id AS id, json_extract(snapshot,'$.project.title') AS title,
      json_extract(snapshot,'$.project.pageKind') AS kind,
      json_extract(snapshot,'$.document') AS document,
      json_extract(snapshot,'$.texts') AS texts, json_extract(snapshot,'$.vaultRefs') AS refs
    FROM canvas_projects p
    WHERE json_extract(snapshot,'$.project.state')<>'Archived'
      AND coalesce(json_extract(snapshot,'$.project.pageKind'),'board') IN ('note','blueprint','board')
      AND (json_extract(snapshot,'$.project.pageKind') IS NULL OR EXISTS (
        SELECT 1 FROM canvas_events first WHERE first.project_id=p.project_id AND first.sequence=1
          AND json_extract(first.payload,'$.actor.userId')=${userId}))
    ORDER BY p.project_id LIMIT 1000`;
  const memories = yield* sql<{ id: string; text: string; scope: string; link: string | null }>`
    SELECT json_extract(payload,'$.id') AS id, substr(json_extract(payload,'$.text'),1,160) AS text,
      json_extract(payload,'$.scope') AS scope, json_extract(payload,'$.link') AS link
    FROM vault_latest WHERE owner=${userId} AND provider=''
      AND json_extract(payload,'$.deleted')=0 AND json_extract(payload,'$.text')<>''
    ORDER BY json_extract(payload,'$.updated') DESC LIMIT 400`;
  const marks: { id: string; kind: Kind; title: string }[] = [];
  const known = new Set<string>();
  const titles = new Map<string, string | null>();
  for (const p of pages) {
    marks.push({ id: p.id, kind: (p.kind ?? "board") as Kind, title: p.title });
    known.add(p.id);
    if (p.kind === null) continue;
    // A name two pages share points at neither, as it does in the note itself.
    const key = titleKey(p.title);
    titles.set(key, titles.has(key) ? null : p.id);
  }
  const links = new Map<string, { from: string; to: string }>();
  const join = (from: string, to: string | null | undefined) => {
    if (to && to !== from && known.has(to)) links.set(from + "\n" + to, { from, to });
  };
  const target = (name: string) => {
    if (!name.startsWith(stable)) return titles.get(titleKey(name));
    try {
      return decodeURIComponent(name.slice(stable.length));
    } catch {
      return null;
    }
  };
  for (const p of pages) {
    const words = [p.document ?? "", ...list(p.texts).map((t) => String(t.content ?? ""))];
    for (const text of words)
      if (text.includes("[["))
        for (const [, name] of prose(text).matchAll(wiki)) join(p.id, target(name!.trim()));
    for (const ref of list(p.refs))
      if (ref.providerId === "nish-pages") join(p.id, String(ref.sourceId));
  }
  const place = (key: string | null) => /^(?:doc|canvas):(.+)$/.exec(key ?? "")?.[1];
  for (const m of memories) {
    const id = "memory:" + m.id;
    marks.push({ id, kind: "memory", title: m.text });
    join(id, place(m.scope));
    join(id, place(m.link));
  }
  return { type: "links" as const, marks, links: [...links.values()] };
});
