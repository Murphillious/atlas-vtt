import type { PopOut } from '../../../tokenRings/popOut';
import { backdropCss } from '../../../tokenRings/backdrop';
import { ART_BLEED_VARIABLE, ART_INSET_VARIABLE, FIXED_RING_CLASS, POP_OUT_CLASS, POP_OUT_INSET_VARIABLE, POP_OUT_REACH_VARIABLE, BACKDROP_VARIABLE, portraitRing, RING_COLOR_VARIABLE, RING_IMAGE_VARIABLE } from './tokenPortraitRing';
import './token-portrait.scss';

interface TokenPortraitElementOptions {
  src: string;
  alt: string;
  showRing: boolean;
  /** Tints the ring like the canvas does; untinted (white) when omitted. */
  ringColor?: string | undefined;
  /** The token's ring style (`tokenRings/`); the classic ring when omitted. */
  ringStyleId?: string | undefined;
  /** The token's pop-out (`tokenRings/popOut.ts`): its art rises over the ring as on the canvas. */
  popOut?: PopOut | undefined;
  /** What fills the disc behind transparent art (`tokenRings/backdrop.ts`). */
  backdrop?: string | undefined;
  cls?: string | undefined;
}

/** `TokenPortrait` for panels built with the DOM instead of React: the same elements and classes. */
export function createTokenPortrait(parent: HTMLElement, { src, alt, showRing, ringColor, ringStyleId, popOut, backdrop, cls }: TokenPortraitElementOptions): HTMLElement {
  const portrait = parent.createDiv({ cls: 'atlas-token-portrait' });
  if (!showRing) portrait.addClass('atlas-token-portrait--unframed');
  if (cls) portrait.addClass(cls);
  portrait.createDiv({ cls: 'atlas-token-image-wrapper' })
    .createEl('img', { attr: { src, alt, draggable: 'false', decoding: 'async' } });
  if (showRing) {
    const look = portraitRing(ringStyleId, popOut);
    const fill = backdropCss(backdrop);
    if (fill) portrait.style.setProperty(BACKDROP_VARIABLE, fill);
    if (look.artInset) portrait.style.setProperty(ART_INSET_VARIABLE, look.artInset);
    const ring = portrait.createDiv({ cls: 'atlas-token-ring', attr: { 'data-ring-style': look.styleId } });
    if (look.fixed) ring.addClass(FIXED_RING_CLASS);
    if (look.image) ring.style.setProperty(RING_IMAGE_VARIABLE, look.image);
    if (ringColor) ring.style.setProperty(RING_COLOR_VARIABLE, ringColor);
    if (look.popOut) {
      portrait.addClass(POP_OUT_CLASS);
      portrait.style.setProperty(ART_BLEED_VARIABLE, look.popOut.bleed);
      portrait.style.setProperty(POP_OUT_INSET_VARIABLE, look.popOut.inset);
      portrait.style.setProperty(POP_OUT_REACH_VARIABLE, look.popOut.reach);
      portrait.createDiv({ cls: 'atlas-token-popout' }).style.setProperty('background-image', `url("${src}")`);
    }
  }
  return portrait;
}
