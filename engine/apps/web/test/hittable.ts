// The test file must import "~/index.css": without it nothing is positioned or layered, and every check passes.
/**
 * NISH's rule for every control: what you see is what you tap. A button is hittable when the element at its
 * centre, as the browser resolves a tap, is the button itself or inside it, not a layer painted over it.
 */
export function coveringElement(target: Element): Element | null {
  const box = target.getBoundingClientRect();
  if (box.width === 0 || box.height === 0) return null;
  const top = target.ownerDocument.elementFromPoint(
    box.left + box.width / 2,
    box.top + box.height / 2,
  );
  return top === null || top === target || target.contains(top) ? null : top;
}

/** Each control that something covers, with what covers it, for a readable failure. */
export function coveredControls(root: ParentNode): string[] {
  const found: string[] = [];
  for (const control of root.querySelectorAll(
    "button, a[href], [role=button], input, textarea, select",
  )) {
    const cover = coveringElement(control);
    if (cover) {
      const name =
        control.getAttribute("aria-label") ?? control.textContent?.trim() ?? control.tagName;
      const slot =
        cover.getAttribute("data-slot") ?? cover.closest("[data-slot]")?.getAttribute("data-slot");
      const by = `${cover.tagName.toLowerCase()}${slot ? `[${slot}]` : ""}${cover.className ? `.${String(cover.className).split(" ").slice(0, 4).join(".")}` : ""}`;
      found.push(`${name} is under ${by} ${cover.outerHTML.slice(0, 120)}`);
    }
  }
  return found;
}

/** Waits for running CSS animations and transitions, so a check sees where things end up, not where they start. */
export async function settled(doc: Document = document): Promise<void> {
  await Promise.all(
    doc.getAnimations().map((animation) => animation.finished.catch(() => undefined)),
  );
}
