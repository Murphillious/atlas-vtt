import React from 'react';
import { RevealImage } from '../primitives/RevealImage';
import { Skeleton } from '../primitives/Skeleton';
import { ART_INSET_VARIABLE, FIXED_RING_CLASS, portraitRing, RING_COLOR_VARIABLE, RING_IMAGE_VARIABLE } from './tokenPortraitRing';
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
export function TokenPortrait({ src, alt, ringColor, ringStyleId, showRing = true, className, style, lazy, reveal, pending }: TokenPortraitProps): React.JSX.Element {
  const ring = portraitRing(ringStyleId);
  const ringStyle = {
    ...(ringColor && { [RING_COLOR_VARIABLE]: ringColor }),
    ...(ring.image && { [RING_IMAGE_VARIABLE]: ring.image }),
  } as React.CSSProperties;
  const frameStyle = showRing && ring.artInset ? ({ ...style, [ART_INSET_VARIABLE]: ring.artInset } as React.CSSProperties) : style;

  return (
    <div className={`atlas-token-portrait ${showRing ? '' : 'atlas-token-portrait--unframed'} ${className ?? ''}`} style={frameStyle}>
      <div className="atlas-token-image-wrapper">
        <Art src={src} alt={alt} lazy={lazy} reveal={reveal} pending={pending} />
      </div>
      {showRing && <div className={`atlas-token-ring ${ring.fixed ? FIXED_RING_CLASS : ''}`} data-ring-style={ring.styleId} style={ringStyle} />}
    </div>
  );
}
