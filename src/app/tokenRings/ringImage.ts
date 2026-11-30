import { IMAGE_PRESETS, renderFramedImage } from '../imageProcessing/imageProcessing';

/** A ring image never gets fewer pixels than this, so a small upload still frames a large token. */
const MIN_RING_SIZE = 256;
/** The size a ring is best drawn at, and the least that stays sharp on a large token. */
export const RECOMMENDED_RING_SIZE = IMAGE_PRESETS.ring.maxWidth;
export const MIN_SHARP_RING_SIZE = 512;

/** What may be wrong with an uploaded ring; none of them stops the upload. */
export type RingImageWarning = 'not-square' | 'small' | 'centre-filled';

/** The upload as Atlas stores a ring: centred in a square, transparent where it does not reach, losslessly. */
export async function convertRingImage(file: Blob): Promise<ArrayBuffer> {
  const { maxWidth, quality } = IMAGE_PRESETS.ring;
  const result = await renderFramedImage(file, { centerX: 0.5, centerY: 0.5, width: 1, fit: 'contain' }, { minSize: MIN_RING_SIZE, maxSize: maxWidth, quality });
  return result.image.arrayBuffer();
}

/** What a designer should know about the picture they picked: read from the decoded image. */
export function ringImageWarnings(image: HTMLImageElement): RingImageWarning[] {
  const warnings: RingImageWarning[] = [];
  const { naturalWidth: width, naturalHeight: height } = image;
  if (width === 0 || height === 0) return warnings;
  if (Math.abs(width - height) / Math.max(width, height) > 0.03) warnings.push('not-square');
  if (Math.max(width, height) < MIN_SHARP_RING_SIZE) warnings.push('small');
  const canvas = image.ownerDocument.createElement('canvas');
  canvas.width = canvas.height = 1;
  const context = canvas.getContext('2d');
  if (context) {
    // The pixel in the middle: a ring's centre must be clear, or it covers the art
    context.drawImage(image, width / 2, height / 2, 1, 1, 0, 0, 1, 1);
    if ((context.getImageData(0, 0, 1, 1).data[3] ?? 0) > 16) warnings.push('centre-filled');
  }
  return warnings;
}
