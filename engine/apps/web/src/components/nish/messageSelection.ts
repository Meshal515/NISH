/**
 * A selection on a phone belongs to the message it began in. Dragging its handle past the message, or "Select all",
 * used to take the whole page with its buttons and menus; here it ends with the message.
 */
const MESSAGE = "[data-message-id]";

const messageAt = (node: Node | null) =>
  (node instanceof Element ? node : (node?.parentElement ?? null))?.closest<HTMLElement>(MESSAGE) ??
  null;

export function keepSelectionInMessage(doc: Document = document): () => void {
  let started: HTMLElement | null = null;
  let timer = 0;

  const onStart = (event: Event) => {
    started = messageAt(event.target as Node | null);
  };

  const clamp = () => {
    const selection = doc.getSelection();
    if (!selection || selection.isCollapsed || selection.rangeCount === 0) return;
    if (!started?.isConnected) return;
    const range = selection.getRangeAt(0);
    if (started.contains(range.startContainer) && started.contains(range.endContainer)) return;
    if (!range.intersectsNode(started)) return;
    const whole = doc.createRange();
    whole.selectNodeContents(started);
    const inside = range.cloneRange();
    if (!started.contains(range.startContainer))
      inside.setStart(whole.startContainer, whole.startOffset);
    if (!started.contains(range.endContainer)) inside.setEnd(whole.endContainer, whole.endOffset);
    selection.removeAllRanges();
    selection.addRange(inside);
  };

  // While a handle moves the selection changes continuously; correcting it then would take the handle away.
  const onChange = () => {
    window.clearTimeout(timer);
    timer = window.setTimeout(clamp, 260);
  };

  doc.addEventListener("selectstart", onStart);
  doc.addEventListener("selectionchange", onChange);
  // A copy right after the drag must not outrun the timer.
  doc.addEventListener("copy", clamp, true);
  return () => {
    window.clearTimeout(timer);
    doc.removeEventListener("selectstart", onStart);
    doc.removeEventListener("selectionchange", onChange);
    doc.removeEventListener("copy", clamp, true);
  };
}
