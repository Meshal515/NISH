// Markdown stays canonical. Blank lines in fenced code never create draggable blocks.
export function splitBlocks(text: string) {
  const parts: string[] = [];
  let lines: string[] = [],
    fence = "";
  const input = text.split("\n");
  for (const [index, line] of input.entries()) {
    const marker = /^ {0,3}(`{3,}|~{3,})/.exec(line)?.[1];
    if (!fence && marker) fence = marker;
    else if (fence && marker?.startsWith(fence) && line.trim() === marker) fence = "";
    if (!fence && !line && lines.length && index < input.length - 1) {
      parts.push(lines.join("\n"));
      lines = [];
    } else lines.push(line);
  }
  parts.push(lines.join("\n"));
  return parts;
}
export function moveBlock<T>(items: readonly T[], index: number, step: number) {
  const copy = [...items];
  if (index >= 0 && index < items.length && index + step >= 0 && index + step < items.length) {
    const [item] = copy.splice(index, 1);
    if (item !== undefined) copy.splice(index + step, 0, item);
  }
  return copy;
}
