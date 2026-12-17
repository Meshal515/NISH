import * as NodePath from "node:path";
import type { NishLedgerFile } from "@t3tools/contracts";

type Change = NishLedgerFile["change"];

/** One mention of a file anywhere in the record, before the mentions of one reply are joined. */
export interface FileMention {
  readonly rawPath: string;
  readonly root: string | null;
  readonly threadId: string;
  readonly projectId: string | null;
  readonly runId: string | null;
  readonly messageId: string | null;
  readonly quote: string | null;
  readonly at: string;
  readonly from: "agent" | "user";
  readonly change: Change;
  readonly handedOver: boolean;
  readonly additions: number;
  readonly deletions: number;
  readonly providerInstanceId: string | null;
  readonly model: string | null;
  readonly attachmentId?: string | undefined;
  readonly mimeType?: string | undefined;
  readonly sizeBytes?: number | undefined;
}

export type JoinedFile = Omit<FileMention, "rawPath"> & { readonly path: string };

const LINK = /!?\[([^\]\n]*)\]\(\s*(?:<([^>\n]+)>|([^)\s]+))(?:\s+"[^"\n]*")?\s*\)/g;

/** The local files a reply links to. Web links, page anchors and folders are not files it handed over. */
export function linkedFiles(text: string): Map<string, string> {
  const found = new Map<string, string>();
  for (const match of text.matchAll(LINK)) {
    let target = (match[2] ?? match[3] ?? "").trim();
    if (target.startsWith("file://")) target = target.slice(7);
    else if (/^[a-z][a-z0-9+.-]+:/i.test(target) || target.startsWith("//") || target.startsWith("#"))
      continue;
    target = target.replace(/#L?\d+(?:[-:]L?\d+)?$/i, "").replace(/:\d+(?::\d+)?$/, "");
    try {
      target = decodeURIComponent(target);
    } catch {
      // A name with a bare percent sign stays as written.
    }
    if (target === "" || target.endsWith("/") || NodePath.extname(target) === "") continue;
    if (!found.has(target)) found.set(target, plainText(match[1] ?? ""));
  }
  return found;
}

/** A reply's words as they read on screen, for finding the place again. */
export const plainText = (markdown: string) =>
  markdown
    .replace(/!?\[([^\]\n]*)\]\([^)\n]*\)/g, "$1")
    .replace(/[`*_~#>|]/g, "")
    .trim();

/** Absolute, and relative to the chat's folder when it is inside that folder. */
export function placeFile(rawPath: string, root: string | null) {
  const absolute =
    root !== null && !NodePath.isAbsolute(rawPath) ? NodePath.resolve(root, rawPath) : rawPath;
  if (root !== null && NodePath.isAbsolute(absolute)) {
    const relative = NodePath.relative(root, absolute);
    if (relative !== "" && !relative.startsWith("..") && !NodePath.isAbsolute(relative))
      return { absolute, path: relative, root };
  }
  return { absolute, path: absolute, root: null };
}

const RANK: Record<Change, number> = { named: 0, sent: 1, modified: 2, deleted: 3, added: 4 };

/** One line per file per reply, newest first, whichever way the record mentions it. */
export function joinMentions(mentions: ReadonlyArray<FileMention>): JoinedFile[] {
  const joined = new Map<string, JoinedFile>();
  for (const { rawPath, ...mention } of mentions) {
    const place =
      mention.from === "user"
        ? { path: rawPath, root: null, absolute: mention.attachmentId ?? rawPath }
        : placeFile(rawPath, mention.root);
    const key = JSON.stringify([mention.threadId, mention.runId ?? mention.at, mention.from, place.absolute]);
    const next: JoinedFile = { ...mention, path: place.path, root: place.root };
    const known = joined.get(key);
    if (!known) {
      joined.set(key, next);
      continue;
    }
    const lead = RANK[next.change] > RANK[known.change] ? next : known;
    joined.set(key, {
      ...lead,
      at: known.at > next.at ? known.at : next.at,
      messageId: known.messageId ?? next.messageId,
      quote: known.quote ?? next.quote,
      handedOver: known.handedOver || next.handedOver,
      // The record of one reply repeats itself: the snapshot's total already holds each edit.
      additions: Math.max(known.additions, next.additions),
      deletions: Math.max(known.deletions, next.deletions),
      mimeType: known.mimeType ?? next.mimeType,
    });
  }
  return [...joined.values()].toSorted((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0));
}

/** How a provider or git words a change. */
export function changeOf(word: string | undefined): Change {
  const value = word?.toLowerCase() ?? "";
  if (/^(a|add|added|create|created|new|untracked)$/.test(value)) return "added";
  if (/^(d|delete|deleted|remove|removed)$/.test(value)) return "deleted";
  return "modified";
}
