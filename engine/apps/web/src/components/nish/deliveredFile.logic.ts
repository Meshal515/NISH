/**
 * Whether the link at [start, end) is the only thing on its line, a list mark or emphasis aside: an agent handing over
 * a file, not mentioning one in a sentence.
 */
export function standsAlone(text: string, start: number, end: number): boolean {
  const lineStart = text.lastIndexOf("\n", start - 1) + 1;
  const next = text.indexOf("\n", end);
  const before = text.slice(lineStart, start);
  const after = text.slice(end, next === -1 ? undefined : next);
  return /^\s*(?:(?:[-*+]|\d+[.)])\s+)?[*_]{0,3}$/.test(before) && /^[*_]{0,3}\s*$/.test(after);
}
