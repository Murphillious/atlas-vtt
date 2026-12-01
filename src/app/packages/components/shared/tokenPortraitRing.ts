import { readPopOut, readPopOutReach } from '../../../tokenRings/popOut';
import { ringStyleOf } from '../../../tokenRings/ringStyleRegistry';
import { CLASSIC_RING_ID, ringArtShare } from '../../../tokenRings/ringStyles';
import './token-ring-styles.scss';

/** What a portrait needs to draw a ring style as the canvas does; both portrait twins read it. */
export interface PortraitRing {
  /** The style's id, by which the stylesheet finds a built-in ring's image. */
  styleId: string;
  /** A fixed design: drawn in its own colours, never tinted. */
  fixed: boolean;
  /** `--atlas-token-ring-image` for every ring but the classic one, which the stylesheet holds. */
  image: string | undefined;
  /** `--atlas-token-art-inset`: how far the art lies inside the ring's outer edge; unset is the classic ring's. */
  artInset: string | undefined;
  /** Set for a pop-out token: how its larger image lies in the disc, and where the part over the ring lies. */
  popOut: PortraitPopOut | undefined;
}

export interface PortraitPopOut {
  /** `--atlas-token-art-bleed`: the image's side as a multiple of the disc's. */
  bleed: string;
  /** `--atlas-token-popout-inset`: where the image's square lies in the portrait; negative where it reaches past it. */
  inset: string;
  /** `--atlas-token-popout-reach`: how far down the image the part over the ring reaches. */
  reach: string;
}

export const RING_IMAGE_VARIABLE = '--atlas-token-ring-image';
export const RING_COLOR_VARIABLE = '--atlas-token-ring-color';
export const ART_INSET_VARIABLE = '--atlas-token-art-inset';
export const FIXED_RING_CLASS = 'atlas-token-ring--fixed';
export const POP_OUT_CLASS = 'atlas-token-portrait--popout';
export const ART_BLEED_VARIABLE = '--atlas-token-art-bleed';
export const POP_OUT_INSET_VARIABLE = '--atlas-token-popout-inset';
export const POP_OUT_REACH_VARIABLE = '--atlas-token-popout-reach';
/** A framed portrait's backdrop (`tokenRings/backdrop.ts`), as a CSS `background`. */
export const BACKDROP_VARIABLE = '--atlas-token-backdrop';

/** The classic ring's art inset as a share of the portrait (`token-portrait.scss`). */
const CLASSIC_ART_INSET = 0.05;

export function portraitRing(ringStyleId: string | undefined, popOutOf?: unknown): PortraitRing {
  const style = ringStyleOf(ringStyleId);
  const share = ringArtShare(style);
  const popOut = readPopOut(popOutOf);
  const artShare = share ?? 1 - 2 * CLASSIC_ART_INSET;
  return {
    styleId: style.id,
    fixed: style.kind === 'fixed',
    image: style.id === CLASSIC_RING_ID ? undefined : `url("${style.image}")`,
    artInset: share === null ? undefined : `${((1 - share) / 2 * 100).toFixed(2)}%`,
    popOut: popOut && { bleed: String(popOut.bleed), inset: `${((1 - artShare * popOut.bleed) / 2 * 100).toFixed(2)}%`, reach: `${(readPopOutReach(popOut.reach) * 100).toFixed(2)}%` },
  };
}
