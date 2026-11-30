import { ART_INSET_VARIABLE, FIXED_RING_CLASS, portraitRing, RING_COLOR_VARIABLE, RING_IMAGE_VARIABLE } from './tokenPortraitRing';
import './token-portrait.scss';

interface TokenPortraitElementOptions {
  src: string;
  alt: string;
  showRing: boolean;
  /** Tints the ring like the canvas does; untinted (white) when omitted. */
  ringColor?: string | undefined;
  /** The token's ring style (`tokenRings/`); the classic ring when omitted. */
  ringStyleId?: string | undefined;
  cls?: string | undefined;
}

/** `TokenPortrait` for panels built with the DOM instead of React: the same elements and classes. */
export function createTokenPortrait(parent: HTMLElement, { src, alt, showRing, ringColor, ringStyleId, cls }: TokenPortraitElementOptions): HTMLElement {
  const portrait = parent.createDiv({ cls: 'atlas-token-portrait' });
  if (!showRing) portrait.addClass('atlas-token-portrait--unframed');
  if (cls) portrait.addClass(cls);
  portrait.createDiv({ cls: 'atlas-token-image-wrapper' })
    .createEl('img', { attr: { src, alt, draggable: 'false', decoding: 'async' } });
  if (showRing) {
    const look = portraitRing(ringStyleId);
    if (look.artInset) portrait.style.setProperty(ART_INSET_VARIABLE, look.artInset);
    const ring = portrait.createDiv({ cls: 'atlas-token-ring', attr: { 'data-ring-style': look.styleId } });
    if (look.fixed) ring.addClass(FIXED_RING_CLASS);
    if (look.image) ring.style.setProperty(RING_IMAGE_VARIABLE, look.image);
    if (ringColor) ring.style.setProperty(RING_COLOR_VARIABLE, ringColor);
  }
  return portrait;
}
