/**
 * Pop-out tokens: art that rises over its ring.
 *
 * A pop-out token's image is larger than its disc by `bleed`: the disc shows the middle of it
 * under the ring, as every framed token's art, and the part of the image in the token's zone is
 * drawn once more over the ring. The zone turns with the art. `top-half` is the first zone: the
 * image's top pops out, down to its middle or as far as `reach` says, and the rest stays under the ring.
 */

import { isRecord } from '../utils/guards';

export type PopOutZone = 'top-half';

export interface PopOut {
  zone: PopOutZone;
  /** Side of the token's image as a multiple of its disc's diameter. */
  bleed: number;
  /** How far down the image the part over the ring reaches, as a share of its height; unset is its middle. */
  reach?: number;
}

/** How a library token is framed, which the tokens placed from it take over. */
export interface TokenFraming {
  /** The ring style (`ringStyles.ts`); unset is the classic ring. */
  ringStyleId?: string;
  /** The colour of a ring that takes one (`RingStyle.kind`); unset is the ring's own. */
  ringColor?: string;
  /** The token's image is larger than its disc and rises over the ring. */
  popOut?: PopOut;
  /** What fills the disc behind transparent art (`backdrop.ts`); unset is nothing. */
  backdrop?: string;
  /** Prototype: how wide a ring-less picture is drawn (`readArtSpan`). */
  artSpan?: number;
  /** Prototype: the ring-less picture cards show for art that has its ring baked in. */
  portraitPath?: string;
}

const MAX_ART_SPAN = 3;

/**
 * Prototype: how many times its token's width a ring-less picture's longest side spans. A picture that brings its
 * own ring, with art rising over it, is wider than the ring, and its ring should still fill the cell. 1 where unset.
 */
export function readArtSpan(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) && value > 1 ? Math.min(MAX_ART_SPAN, value) : 1;
}

const ART_SPAN_MARK = /\.span(\d{4})(?=\.[^.]+$)/;

/** Prototype: the span a picture's maker wrote before its file's extension (`.span1389` is 1.389; null for none), and the name without it. */
export function splitArtSpan(fileName: string): { fileName: string; artSpan: number | null } {
  const mark = ART_SPAN_MARK.exec(fileName);
  return mark ? { fileName: fileName.replace(ART_SPAN_MARK, ''), artSpan: readArtSpan(Number(mark[1]) / 1000) } : { fileName, artSpan: null };
}

/**
 * The bleed of a new pop-out token: the token creator's whole well around its crop circle
 * (`TOKEN_CROP_FRACTION`), so what the well shows is what the token keeps.
 */
export const POP_OUT_BLEED = 1.25;
const MAX_BLEED = 3;
export const DEFAULT_POP_OUT_REACH = 0.5;
export const MIN_POP_OUT_REACH = 0.25;
export const MAX_POP_OUT_REACH = 1;

/** A reach a pop-out can have, from a value of any kind; the middle when it is none. */
export function readPopOutReach(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return DEFAULT_POP_OUT_REACH;
  return Math.min(MAX_POP_OUT_REACH, Math.max(MIN_POP_OUT_REACH, value));
}

/** The pop-out a new token is saved with; a reach to the middle is not written, as before reaches existed. */
export function newPopOut(reach?: number): PopOut {
  const kept = readPopOutReach(reach);
  return { zone: 'top-half', bleed: POP_OUT_BLEED, ...(kept !== DEFAULT_POP_OUT_REACH && { reach: kept }) };
}

/** The pop-out a token or asset holds, from a value of any kind; undefined when it holds none this Atlas draws. */
export function readPopOut(value: unknown): PopOut | undefined {
  if (!isRecord(value) || value.zone !== 'top-half') return undefined;
  const { bleed } = value;
  if (typeof bleed !== 'number' || !Number.isFinite(bleed) || bleed <= 1) return undefined;
  return { ...newPopOut(readPopOutReach(value.reach)), bleed: Math.min(MAX_BLEED, bleed) };
}

/** Whether two pop-outs are drawn alike. */
export function samePopOut(a: PopOut | undefined, b: PopOut | undefined): boolean {
  return a?.zone === b?.zone && a?.bleed === b?.bleed && a?.reach === b?.reach;
}

const PORTRAIT_MARK = /\.portrait(?=\.[^.]+$)/;

/** Prototype: a file named `Name.portrait.png` is the ring-less picture cards show for the token made from `Name.spanNNNN.png`; its name without the mark, or null. */
export function portraitOf(fileName: string): string | null {
  return PORTRAIT_MARK.test(fileName) ? fileName.replace(PORTRAIT_MARK, '') : null;
}
