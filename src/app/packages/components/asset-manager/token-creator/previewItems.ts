import { t } from '../../../../i18n';
import { assetNameFromFileName } from '../../../../services/assetImageFiles';
import { portraitOf, splitArtSpan } from '../../../../tokenRings/popOut';
import { readRingColor } from '../../../../tokenRings/ringColors';
import { cropReset } from './cropMath';
import type { EditTokenInput, PreviewImage, TokenPreview } from './types';

export function revokeIfBlob(url: string): void {
  if (url.startsWith('blob:')) URL.revokeObjectURL(url);
}

/** Cards show the converted image once it is ready, never the upload itself, which may be far too large to paint cheaply. */
export function previewFromFile(file: File): TokenPreview {
  const { fileName, artSpan } = splitArtSpan(file.name);
  const baseName = assetNameFromFileName(fileName);
  return {
    id: `token-${Date.now()}-${Math.random().toString(36).slice(2, 11)}`,
    file,
    previewUrl: '',
    name: baseName || t('creator.untitled'),
    // A picture that says how wide it is drawn brings its own ring
    ...(artSpan !== null && { showRing: false, artSpan }),
    ...cropReset({ file }),
    isSelected: true,
    isOptimizing: true,
  };
}

export function previewFromEdit(token: EditTokenInput): TokenPreview {
  const ringColor = readRingColor(token.ringColor);
  return {
    id: token.id,
    tags: token.tags,
    showRing: token.showRing ?? true,
    ...(token.ringStyleId !== undefined && { ringStyleId: token.ringStyleId }),
    ...(ringColor !== undefined && { ringColor }),
    ...(token.popOut && { popOut: true, popOutReach: token.popOutReach }),
    ...(token.backdrop !== undefined && { backdrop: token.backdrop }),
    ...(token.size !== undefined && { size: token.size }),
    file: null,
    previewUrl: token.imageUrl,
    name: token.name,
    ...cropReset({ file: null, showRing: token.showRing ?? true, popOut: token.popOut }),
    isSelected: true,
    isOptimizing: false,
  };
}

/** `previews` with the conversion results that had not reached the list yet; an image they replace is given back. */
export function withQueuedPatches(previews: readonly TokenPreview[], patches: ReadonlyMap<string, Partial<TokenPreview>>): TokenPreview[] {
  return previews.map((preview) => {
    const patch = patches.get(preview.id);
    if (!patch) return preview;
    if (patch.previewUrl) revokeIfBlob(preview.previewUrl);
    return { ...preview, ...patch };
  });
}

/** Prototype: `images` without the portrait files among them (`portraitOf`), each handed to the image it is named after. */
export function withPortraits(images: readonly PreviewImage[]): PreviewImage[] {
  const portraits = new Map(images.flatMap(({ file }) => { const name = portraitOf(file.name); return name === null ? [] : [[name, file] as const]; }));
  if (portraits.size === 0) return [...images];
  return images.filter(({ file }) => portraitOf(file.name) === null).map((image) => {
    const portraitFile = portraits.get(splitArtSpan(image.file.name).fileName);
    return portraitFile ? { ...image, portraitFile } : image;
  });
}
