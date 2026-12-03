import { backdropCss } from '../../tokenRings/backdrop';

/**
 * What fills a combatant's card behind its token's art, as a CSS `background`: the token's backdrop, which the map
 * draws inside its ring. Without it, art cut out for a backdrop would stand on the bare card. A token without a ring
 * has none on the map, so none here.
 */
export function cardBackdrop(token: { readonly showRing?: boolean | undefined; readonly backdrop?: string | undefined } | undefined): string | undefined {
  return token && token.showRing !== false ? backdropCss(token.backdrop) : undefined;
}
