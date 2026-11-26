/**
 * Shows `fresh` in `target`, keeping every element of `target` that `fresh` names again: elements
 * that match `selector` and carry the same `data-roll`. A kept element takes the classes its new
 * self has, and its content where that differs, and stays the element it was, so an entrance it has played is not played again, which
 * putting a new element in its place would do. Everything else in `target` is `fresh`'s.
 *
 * Self-contained: the stream's page runs this very function (`tablePageHtml`), so it names nothing
 * outside itself.
 */
export function showKeepingCards(target: Element, fresh: readonly Node[], selector: string): void {
  const kept = new Map<string, Element>();
  for (const card of target.querySelectorAll(selector)) {
    const key = card.getAttribute('data-roll');
    if (key !== null) kept.set(key, card);
  }
  for (const node of fresh) {
    if (!('querySelectorAll' in node)) continue;
    const within = node as Element;
    for (const card of [...(within.matches(selector) ? [within] : []), ...within.querySelectorAll(selector)]) {
      const old = kept.get(card.getAttribute('data-roll') ?? '');
      // A card nothing holds yet (the very node handed in) cannot be exchanged for another
      if (old === undefined || card.parentNode === null) continue;
      old.className = card.className;
      // What the card holds may have changed too (a roll that became a row): then it takes the new content, and only then
      if (old.innerHTML !== card.innerHTML) old.replaceChildren(...card.childNodes);
      card.parentNode.replaceChild(old, card);
    }
  }
  target.replaceChildren(...fresh);
}
