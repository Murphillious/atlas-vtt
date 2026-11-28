/**
 * Shows `fresh` in `target` by changing what `target` holds until it is `fresh`, never by putting
 * new elements in the place of ones that already stand there: an element that is the same kind in
 * the same place stays the element it was and takes only its new attributes and content, and an
 * element named by `data-roll` (a roll's card or panel) is found again by that name wherever it
 * stands. An element that is taken out and put in again plays every animation it has anew, so a
 * card whose neighbours changed blinked as if it were a new roll; a canvas put anew is blank.
 *
 * Self-contained: the stream's page runs this very function (`tablePageHtml`), so it names nothing
 * outside itself.
 */
export function showInPlace(target: Element, fresh: readonly Node[]): void {
  const ELEMENT = 1;
  const named = (node: Node | undefined): string | null => (node !== undefined && node.nodeType === ELEMENT ? (node as Element).getAttribute('data-roll') : null);
  const sync = (into: Element, from: readonly Node[]): void => {
    const told = new Set(from.map((node) => named(node)));
    from.forEach((next, index) => {
      // A named element that is told no more goes first, so those after it keep their place without being moved
      while (named(into.childNodes[index]) !== null && !told.has(named(into.childNodes[index]))) into.childNodes[index]?.remove();
      const here = into.childNodes[index];
      const name = named(next);
      let match: Node | null = null;
      if (name !== null) {
        match = [...into.children].find((child) => child.getAttribute('data-roll') === name && child.tagName === (next as Element).tagName) ?? null;
      } else if (here !== undefined && here.nodeType === next.nodeType && named(here) === null && (next.nodeType !== ELEMENT || (here as Element).tagName === (next as Element).tagName)) {
        match = here;
      }
      if (match === null) {
        into.insertBefore(next, here ?? null);
        return;
      }
      // Moved only where its place changed: a card that stays where it is is never taken out
      if (match !== here) into.insertBefore(match, here ?? null);
      if (next.nodeType !== ELEMENT) {
        if (match.nodeValue !== next.nodeValue) match.nodeValue = next.nodeValue;
        return;
      }
      const kept = match as Element;
      const now = next as Element;
      for (const attribute of kept.getAttributeNames()) if (!now.hasAttribute(attribute)) kept.removeAttribute(attribute);
      for (const attribute of now.getAttributeNames()) {
        const value = now.getAttribute(attribute) ?? '';
        if (kept.getAttribute(attribute) !== value) kept.setAttribute(attribute, value);
      }
      sync(kept, [...now.childNodes]);
    });
    while (into.childNodes.length > from.length) into.lastChild?.remove();
  };
  sync(target, fresh);
}
