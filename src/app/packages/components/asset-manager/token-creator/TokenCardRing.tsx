import React from 'react';
import { RING_COLOR_VARIABLE, RING_IMAGE_VARIABLE } from '../../shared/tokenPortraitRing';
import { ringStyleOf } from '../../../../tokenRings/ringStyleRegistry';

/** Share of the well the crop circle spans, and the share the classic ring's image takes around it. */
const CROP_SHARE = 80;
const CLASSIC_RING_SHARE = 88;

/**
 * The ring over a card's crop circle, as wide as puts its hole on the circle; a thick ring that would
 * reach past the well keeps to it, covering a little more of the art than the token will. A ring
 * that takes a colour shows the token's, tinted as a portrait's ring is.
 */
export function TokenCardRing({ ringStyleId, ringColor }: { ringStyleId: string | undefined; ringColor: string | undefined }): React.JSX.Element {
  const style = ringStyleOf(ringStyleId);
  const share = style.opening === undefined ? CLASSIC_RING_SHARE : Math.min(100, CROP_SHARE / style.opening);
  const place = { inset: `${(100 - share) / 2}%`, width: `${share}%`, height: `${share}%` };
  if (ringColor === undefined || style.kind !== 'tint') return <img className="atlas-token-card__ring" src={style.image} alt="" style={place} />;
  return <div className="atlas-token-card__ring atlas-token-card__ring--tinted" style={{ ...place, [RING_COLOR_VARIABLE]: ringColor, [RING_IMAGE_VARIABLE]: `url("${style.image}")` } as React.CSSProperties} />;
}
