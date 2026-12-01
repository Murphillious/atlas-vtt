/**
 * Token backdrops: what fills a framed token's disc behind its art, where the art is transparent.
 *
 * A token names its backdrop in one string: a colour (`#rrggbb`), one of Atlas' gradients
 * (`gradient:<key>`) or an image the user keeps in the vault (`image:<file name>`,
 * `BackdropImages`). A backdrop that cannot be resolved, such as an image that is gone, is none.
 */

import { t } from '../i18n';
import { announceFramingChange } from './ringStyleRegistry';

export type Backdrop =
  | { kind: 'color'; color: string }
  | { kind: 'gradient'; from: string; to: string }
  | { kind: 'image'; url: string };

export interface BackdropChoice {
  /** What a token stores. Never rename a gradient's key. */
  value: string;
  name: string;
}

const GRADIENT_PREFIX = 'gradient:';
export const BACKDROP_IMAGE_PREFIX = 'image:';
const COLOR = /^#[0-9a-f]{6}$/i;
export const DEFAULT_BACKDROP_COLOR = '#4b598b';

/** Atlas' gradients, top colour to bottom colour. */
const GRADIENTS: ReadonlyMap<string, { from: string; to: string }> = new Map([
  ['plum', { from: '#8a6c7b', to: '#623b56' }],
  ['teal-sage', { from: '#789388', to: '#2d5155' }],
  ['slate-blue', { from: '#7788a8', to: '#4b598b' }],
  ['ochre-taupe', { from: '#c6b6a8', to: '#a68d75' }],
]);

/** Object URLs of the user's backdrop images, by file name. */
let images: ReadonlyMap<string, string> = new Map();

/** Replaces the user's backdrop images and tells whoever draws tokens. */
export function setBackdropImages(next: ReadonlyMap<string, string>): void {
  images = next;
  announceFramingChange();
}

export function backdropGradients(): BackdropChoice[] {
  return [
    { value: `${GRADIENT_PREFIX}plum`, name: t('token.backdropPlum') },
    { value: `${GRADIENT_PREFIX}teal-sage`, name: t('token.backdropTealSage') },
    { value: `${GRADIENT_PREFIX}slate-blue`, name: t('token.backdropSlateBlue') },
    { value: `${GRADIENT_PREFIX}ochre-taupe`, name: t('token.backdropOchreTaupe') },
  ];
}

/** The user's backdrop images in alphabetical order, each named after its file. */
export function backdropImages(): BackdropChoice[] {
  return [...images.keys()].sort((a, b) => a.localeCompare(b)).map((file) => ({ value: `${BACKDROP_IMAGE_PREFIX}${file}`, name: file.replace(/\.[^.]+$/, '') }));
}

export function isBackdropColor(value: unknown): boolean {
  return typeof value === 'string' && COLOR.test(value);
}

/** The backdrop a token or asset names, from a value of any kind; undefined when it names none this Atlas can draw. */
export function backdropOf(value: unknown): Backdrop | undefined {
  if (typeof value !== 'string') return undefined;
  if (COLOR.test(value)) return { kind: 'color', color: value };
  if (value.startsWith(GRADIENT_PREFIX)) {
    const gradient = GRADIENTS.get(value.slice(GRADIENT_PREFIX.length));
    return gradient && { kind: 'gradient', ...gradient };
  }
  if (value.startsWith(BACKDROP_IMAGE_PREFIX)) {
    const url = images.get(value.slice(BACKDROP_IMAGE_PREFIX.length));
    return url === undefined ? undefined : { kind: 'image', url };
  }
  return undefined;
}

/** The backdrop as a CSS `background`, for a portrait's disc; undefined for none. */
export function backdropCss(value: unknown): string | undefined {
  const backdrop = backdropOf(value);
  if (!backdrop) return undefined;
  if (backdrop.kind === 'color') return backdrop.color;
  if (backdrop.kind === 'gradient') return `linear-gradient(${backdrop.from}, ${backdrop.to})`;
  return `url("${backdrop.url}") center / cover no-repeat`;
}
