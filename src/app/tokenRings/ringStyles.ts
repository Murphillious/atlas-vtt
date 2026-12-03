/**
 * Token ring styles: the frames a token can be drawn in.
 *
 * A style is a square image whose outer edge touches the image's edges. A `tint` ring is
 * greyscale and takes the token's ring colour; a `fixed` ring is drawn as it is. `opening` is
 * the diameter of the hole as a share of the image's width: the ring's outer edge stays where
 * every token's ring lies, and the art fills the hole. The classic ring has none and keeps the
 * geometry every token had before styles existed (`tokenRingMetrics.ts`).
 */

import classicUrl from '../assets/token-ring.webp';
import bandUrl from '../assets/token-rings/band.webp';
import beadedUrl from '../assets/token-rings/beaded.webp';
import bronzeBeadedUrl from '../assets/token-rings/bronze-beaded.webp';
import flamingUrl from '../assets/token-rings/flaming.webp';
import gildedMeanderUrl from '../assets/token-rings/gilded-meander.webp';
import meanderUrl from '../assets/token-rings/meander.webp';
import metallicUrl from '../assets/token-rings/metallic.webp';
import smokeyUrl from '../assets/token-rings/smokey.webp';
import stoneUrl from '../assets/token-rings/stone.webp';
import wispyUrl from '../assets/token-rings/wispy.webp';
import { t } from '../i18n';

export type RingKind = 'tint' | 'fixed';

export interface RingStyle {
  /** Stored on tokens; never rename one. Built-in ids start with `BUILT_IN_RING_PREFIX`. */
  id: string;
  name: string;
  kind: RingKind;
  /** A URL the image loads from: bundled for Atlas' rings, an object URL for one the user added. */
  image: string;
  /** Diameter of the hole as a share of the image's width; unset is the classic geometry. */
  opening?: number;
}

export const BUILT_IN_RING_PREFIX = 'builtin:';
export const CLASSIC_RING_ID = 'builtin:classic';

/** The art reaches this far under the ring's inner edge, so no gap shows where the edge is soft. */
const ART_UNDERLAP = 1.03;
export const MIN_RING_OPENING = 0.4;
export const MAX_RING_OPENING = 0.95;

/** Object URLs of Atlas' ring images, by the data URL the build inlined each as. */
const shortUrls = new Map<string, string>();

/**
 * A short URL for a bundled ring image. The build inlines each as a data URL of tens of kilobytes,
 * which every portrait that names it inline would make the browser parse again; an object URL of
 * the same bytes is a few characters, and the canvas loads it as well.
 */
function shortUrl(dataUrl: string): string {
  const held = shortUrls.get(dataUrl);
  if (held) return held;
  const comma = dataUrl.indexOf(',');
  if (!dataUrl.startsWith('data:') || comma < 0 || typeof URL.createObjectURL !== 'function') return dataUrl;
  try {
    const type = /^data:([^;,]+)/.exec(dataUrl)?.[1] ?? 'image/webp';
    const bytes = Uint8Array.from(atob(dataUrl.slice(comma + 1)), (char) => char.charCodeAt(0));
    const url = URL.createObjectURL(new Blob([bytes], { type }));
    shortUrls.set(dataUrl, url);
    return url;
  } catch {
    return dataUrl;
  }
}

/** Gives back the object URLs of Atlas' ring images, when the plugin unloads. */
export function releaseRingImages(): void {
  for (const url of shortUrls.values()) URL.revokeObjectURL(url);
  shortUrls.clear();
}

/** The ring every token had before styles existed. */
export function classicRingStyle(): RingStyle {
  return { id: CLASSIC_RING_ID, name: t('token.ringStyleClassic'), kind: 'tint', image: classicUrl };
}

/** The rings Atlas brings, the classic one first. */
export function builtInRingStyles(): RingStyle[] {
  return [
    classicRingStyle(),
    { id: 'builtin:band', name: t('token.ringStyleBand'), kind: 'tint', image: shortUrl(bandUrl), opening: 0.84 },
    { id: 'builtin:meander', name: t('token.ringStyleMeander'), kind: 'tint', image: shortUrl(meanderUrl), opening: 0.76 },
    { id: 'builtin:beaded', name: t('token.ringStyleBeaded'), kind: 'tint', image: shortUrl(beadedUrl), opening: 0.8 },
    { id: 'builtin:metallic', name: t('token.ringStyleMetallic'), kind: 'tint', image: shortUrl(metallicUrl), opening: 0.84 },
    { id: 'builtin:flaming', name: t('token.ringStyleFlaming'), kind: 'tint', image: shortUrl(flamingUrl), opening: 0.84 },
    { id: 'builtin:wispy', name: t('token.ringStyleWispy'), kind: 'tint', image: shortUrl(wispyUrl), opening: 0.84 },
    // Its smoke also lies inside the band, over the art's edge, so the art ends under the band.
    { id: 'builtin:smokey', name: t('token.ringStyleSmokey'), kind: 'tint', image: shortUrl(smokeyUrl), opening: 0.89 },
    { id: 'builtin:stone', name: t('token.ringStyleStone'), kind: 'tint', image: shortUrl(stoneUrl), opening: 0.84 },
    { id: 'builtin:gilded-meander', name: t('token.ringStyleGildedMeander'), kind: 'fixed', image: shortUrl(gildedMeanderUrl), opening: 0.76 },
    { id: 'builtin:bronze-beaded', name: t('token.ringStyleBronzeBeaded'), kind: 'fixed', image: shortUrl(bronzeBeadedUrl), opening: 0.8 },
  ];
}

/** An opening a ring can have, from a value of any kind; undefined when it is none. */
export function readRingOpening(value: unknown): number | undefined {
  if (typeof value !== 'number' || !Number.isFinite(value)) return undefined;
  return Math.min(MAX_RING_OPENING, Math.max(MIN_RING_OPENING, value));
}

/** The art's diameter as a share of the ring's outer diameter; null for the classic geometry. */
export function ringArtShare(style: RingStyle): number | null {
  const opening = readRingOpening(style.opening);
  return opening === undefined ? null : Math.min(1, opening * ART_UNDERLAP);
}
