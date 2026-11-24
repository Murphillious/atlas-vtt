/** A token as a press may hit it: its centre and radius in world pixels, and how high it is drawn in its pile. */
export interface TokenDisc {
  readonly id: string;
  readonly x: number;
  readonly y: number;
  readonly radius: number;
  /** Its place in the draw order: of two tokens under a point, the higher one is on top. */
  readonly order: number;
}

/**
 * The token under a world point among `discs`, the one drawn on top where several lie there
 * (as `TokenRenderer.hitTestTokens` picks for the GM's pointer); null where none does.
 */
export function topTokenAt(discs: Iterable<TokenDisc>, worldX: number, worldY: number): string | null {
  let top: TokenDisc | null = null;
  for (const disc of discs) {
    const dx = worldX - disc.x;
    const dy = worldY - disc.y;
    if (dx * dx + dy * dy > disc.radius * disc.radius) continue;
    if (top === null || disc.order >= top.order) top = disc;
  }
  return top?.id ?? null;
}
