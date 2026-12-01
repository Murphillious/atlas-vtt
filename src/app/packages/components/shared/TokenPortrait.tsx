import React from 'react';
import { RevealImage } from '../primitives/RevealImage';
import { Skeleton } from '../primitives/Skeleton';
import { ART_BLEED_VARIABLE, ART_INSET_VARIABLE, FIXED_RING_CLASS, POP_OUT_CLASS, POP_OUT_INSET_VARIABLE, POP_OUT_REACH_VARIABLE, BACKDROP_VARIABLE, portraitRing, RING_COLOR_VARIABLE, RING_IMAGE_VARIABLE } from './tokenPortraitRing';
import type { PopOut } from '../../../tokenRings/popOut';
import { backdropCss } from '../../../tokenRings/backdrop';
import './token-portrait.scss';

interface TokenPortraitProps {
  /** The art; ignored while `pending`. */
  src: string;
  showRing?: boolean | undefined;
  alt: string;
  /** Tints the ring like the canvas does; untinted (white) when omitted. */
  ringColor?: string | undefined;
  /** The token's ring style (`tokenRings/`); the classic ring when omitted. */
  ringStyleId?: string | undefined;
  /** The token's pop-out (`tokenRings/popOut.ts`): its art rises over the ring as on the canvas. */
  popOut?: PopOut | undefined;
  /** What fills the disc behind transparent art (`tokenRings/backdrop.ts`). */
  backdrop?: string | undefined;
  className?: string | undefined;
  style?: React.CSSProperties | undefined;
  /** Defer loading until the portrait nears the viewport, for long lists. */
  lazy?: boolean | undefined;
  /** Holds the art's place with a placeholder until it can be painted, then fades it in. */
  reveal?: boolean | undefined;
  /** The art is not there yet: the frame shows its placeholder alone. */
  pending?: boolean | undefined;
}

function Art({ src, alt, lazy, reveal, pending }: Pick<TokenPortraitProps, 'src' | 'alt' | 'lazy' | 'reveal' | 'pending'>): React.JSX.Element {
  if (pending) return <Skeleton className="atlas-image-placeholder" live />;
  if (reveal) return <RevealImage src={src} alt={alt} lazy={lazy} />;
  return <img src={src} alt={alt} draggable={false} decoding="async" loading={lazy ? 'lazy' : undefined} />;
}

/** Circular token art framed by the same ring image the canvas draws. */
export function TokenPortrait({ src, alt, ringColor, ringStyleId, popOut, backdrop, showRing = true, className, style, lazy, reveal, pending }: TokenPortraitProps): React.JSX.Element {
  const ring = portraitRing(ringStyleId, showRing ? popOut : undefined);
  const ringStyle = {
    ...(ringColor && { [RING_COLOR_VARIABLE]: ringColor }),
    ...(ring.image && { [RING_IMAGE_VARIABLE]: ring.image }),
  } as React.CSSProperties;
  const fill = showRing ? backdropCss(backdrop) : undefined;
  const frameStyle = {
    ...style,
    ...(fill && { [BACKDROP_VARIABLE]: fill }),
    ...(showRing && ring.artInset && { [ART_INSET_VARIABLE]: ring.artInset }),
    ...(ring.popOut && { [ART_BLEED_VARIABLE]: ring.popOut.bleed, [POP_OUT_INSET_VARIABLE]: ring.popOut.inset, [POP_OUT_REACH_VARIABLE]: ring.popOut.reach }),
  } as React.CSSProperties;

  return (
    <div className={`atlas-token-portrait ${showRing ? '' : 'atlas-token-portrait--unframed'} ${ring.popOut ? POP_OUT_CLASS : ''} ${className ?? ''}`} style={frameStyle}>
      <div className="atlas-token-image-wrapper">
        <Art src={src} alt={alt} lazy={lazy} reveal={reveal} pending={pending} />
      </div>
      {showRing && <div className={`atlas-token-ring ${ring.fixed ? FIXED_RING_CLASS : ''}`} data-ring-style={ring.styleId} style={ringStyle} />}
      {ring.popOut && !pending && src && <div className="atlas-token-popout" style={{ backgroundImage: `url("${src}")` }} />}
    </div>
  );
}
