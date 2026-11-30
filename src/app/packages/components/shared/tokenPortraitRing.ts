import { ringStyleOf } from '../../../tokenRings/ringStyleRegistry';
import { isBuiltInRing, ringArtShare } from '../../../tokenRings/ringStyles';
import './token-ring-styles.scss';

/** What a portrait needs to draw a ring style as the canvas does; both portrait twins read it. */
export interface PortraitRing {
  /** The style's id, by which the stylesheet finds a built-in ring's image. */
  styleId: string;
  /** A fixed design: drawn in its own colours, never tinted. */
  fixed: boolean;
  /** `--atlas-token-ring-image` for a ring the stylesheet does not hold (one the user added). */
  image: string | undefined;
  /** `--atlas-token-art-inset`: how far the art lies inside the ring's outer edge; unset is the classic ring's. */
  artInset: string | undefined;
}

export const RING_IMAGE_VARIABLE = '--atlas-token-ring-image';
export const RING_COLOR_VARIABLE = '--atlas-token-ring-color';
export const ART_INSET_VARIABLE = '--atlas-token-art-inset';
export const FIXED_RING_CLASS = 'atlas-token-ring--fixed';

export function portraitRing(ringStyleId: string | undefined): PortraitRing {
  const style = ringStyleOf(ringStyleId);
  const share = ringArtShare(style);
  return {
    styleId: style.id,
    fixed: style.kind === 'fixed',
    image: isBuiltInRing(style.id) ? undefined : `url("${style.image}")`,
    artInset: share === null ? undefined : `${((1 - share) / 2 * 100).toFixed(2)}%`,
  };
}
