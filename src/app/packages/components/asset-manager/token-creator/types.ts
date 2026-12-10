import type { ScaleDown } from '../../../../imageProcessing/imageJob';

export type CreatorMode = 'token' | 'map';

export interface EditTokenInput {
  showRing?: boolean;
  ringStyleId?: string | undefined;
  ringColor?: string | undefined;
  /** The stored image is a pop-out token's: wider than its disc. */
  popOut?: boolean | undefined;
  popOutReach?: number | undefined;
  backdrop?: string | undefined;
  size?: number | undefined;
  id: string;
  name: string;
  imageUrl: string;
  imagePath?: string | undefined;
  tags: string[];
}

/** Offset of the image centre from the well centre, as a fraction of the well width. */
export interface ImagePosition {
  x: number;
  y: number;
}

export interface PreviewImage {
  file: File;
  tags?: string[];
  showRing?: boolean;
  ringStyleId?: string | undefined;
  ringColor?: string | undefined;
  popOut?: boolean | undefined;
  size?: number | undefined;
  name?: string;
  statblockPath?: string;
  /** The vault image the preview was read from. */
  vaultPath?: string;
  /** Prototype: the ring-less picture cards show for it (`portraitOf`). */
  portraitFile?: File | undefined;
}

/** Where the creator takes images from: uploads, statblock art or images already in the vault. */
export type CreatorSource = 'images' | 'statblocks' | 'vault';

export interface TokenPreview {
  tags?: string[];
  statblockPath?: string;
  /** The vault image the preview was read from. */
  vaultPath?: string;
  showRing?: boolean;
  /** The ring style saved on the asset (`tokenRings/`); undefined is the classic ring. */
  ringStyleId?: string | undefined;
  /** The colour of a ring that takes one; undefined is the ring's own. */
  ringColor?: string | undefined;
  /** Saved as a pop-out token (`tokenRings/popOut.ts`): the whole well is kept and the art rises over the ring. */
  popOut?: boolean | undefined;
  /** How far down the well the art over the ring reaches, as a share of its height; undefined is its middle. */
  popOutReach?: number | undefined;
  /** What fills the disc behind transparent art (`tokenRings/backdrop.ts`); undefined is nothing. */
  backdrop?: string | undefined;
  /** Default footprint saved on the asset; undefined keeps 1×1. */
  size?: number | undefined;
  /** Prototype: how wide the ring-less picture is drawn, read from the upload's name (`splitArtSpan`). */
  artSpan?: number | undefined;
  portraitFile?: File | undefined;
  id: string;
  /** Original upload; null when editing an existing asset without replacing its image. */
  file: File | null;
  /** Percentage by which the background conversion shrank the upload. */
  compressionRatio?: number;
  /** Pixels the conversion took from an upload larger than Atlas keeps. */
  scaledDown?: ScaleDown | undefined;
  previewUrl: string;
  name: string;
  imageScale: number;
  imagePosition: ImagePosition;
  isSelected: boolean;
  isOptimizing: boolean;
  /** Why the upload cannot be converted (too large, or a huge image in a form Atlas cannot read); the card shows it instead of the upload. */
  refused?: string | undefined;
}

export type TokenPreviewPatch = Partial<Pick<TokenPreview, 'name' | 'imageScale' | 'imagePosition' | 'showRing' | 'ringStyleId' | 'ringColor' | 'popOut' | 'popOutReach' | 'backdrop' | 'size' | 'tags'>>;

export const ZOOM_MIN = 0.5;
export const ZOOM_MAX = 3;
export const ZOOM_STEP = 0.1;

export function clampZoom(scale: number): number {
  return Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, scale));
}

/** The ring style of the token creator's previews as a whole. */
export interface RingStyleDefaults {
  /** The ring style new images start with, and what the rail's picker shows without images. */
  defaultRingStyle: string | undefined;
  /** Gives every preview the style and makes it the default of images added later. */
  setAllRingStyles: (ringStyleId: string | undefined) => void;
  /** Sets the default of images added later alone (the collection's default ring). */
  setDefaultRingStyle: (ringStyleId: string | undefined) => void;
}
