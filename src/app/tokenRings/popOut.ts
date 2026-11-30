/**
 * Pop-out tokens: art that rises over its ring.
 *
 * A pop-out token's image is larger than its disc by `bleed`: the disc shows the middle of it
 * under the ring, as every framed token's art, and the part of the image in the token's zone is
 * drawn once more over the ring. The zone turns with the art. `top-half` is the first zone:
 * everything above the token's middle pops out, everything below stays under the ring.
 */

import { isRecord } from '../utils/guards';

export type PopOutZone = 'top-half';

export interface PopOut {
  zone: PopOutZone;
  /** Side of the token's image as a multiple of its disc's diameter. */
  bleed: number;
}

/** How a library token is framed, which the tokens placed from it take over. */
export interface TokenFraming {
  /** The ring style (`ringStyles.ts`); unset is the classic ring. */
  ringStyleId?: string;
  /** The token's image is larger than its disc and rises over the ring. */
  popOut?: PopOut;
}

/**
 * The bleed of a new pop-out token: the token creator's whole well around its crop circle
 * (`TOKEN_CROP_FRACTION`), so what the well shows is what the token keeps.
 */
export const POP_OUT_BLEED = 1.25;
const MAX_BLEED = 3;

/** The pop-out a new token is saved with. */
export function newPopOut(): PopOut {
  return { zone: 'top-half', bleed: POP_OUT_BLEED };
}

/** The pop-out a token or asset holds, from a value of any kind; undefined when it holds none this Atlas draws. */
export function readPopOut(value: unknown): PopOut | undefined {
  if (!isRecord(value) || value.zone !== 'top-half') return undefined;
  const { bleed } = value;
  if (typeof bleed !== 'number' || !Number.isFinite(bleed) || bleed <= 1) return undefined;
  return { zone: 'top-half', bleed: Math.min(MAX_BLEED, bleed) };
}

/** Whether two pop-outs are drawn alike. */
export function samePopOut(a: PopOut | undefined, b: PopOut | undefined): boolean {
  return a?.zone === b?.zone && a?.bleed === b?.bleed;
}
