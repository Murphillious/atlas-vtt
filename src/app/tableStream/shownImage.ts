import { withDecodedImage } from '../imageProcessing/imageElement';

/**
 * An image the GM shows the players (Display Image on Player View), as the stream's page gets it:
 * the image itself, once, never video. It is no part of the map's picture, so the page lays it
 * over everything else, turned as the map is.
 */
export interface BoardImage {
  readonly mime: string;
  readonly bytes: Uint8Array;
}

/** The longer side of a board's picture: an image larger than this is sent scaled down to it. */
export const BOARD_IMAGE_SIDE = 3840;
/** An image no larger than this many bytes, of a kind every browser shows, is sent as the file it is. */
const AS_IT_IS_BYTES = 8 * 1024 * 1024;
const AS_IT_IS = new Set(['image/png', 'image/jpeg', 'image/webp', 'image/gif']);
/** The side a vector, which has no pixels of its own, is drawn at where it names no size. */
const UNSIZED_VECTOR_SIDE = 1024;

/** The size an image of `width` by `height` is sent at: its own, or fitted within `side` where it is larger. */
export function fittedSize(width: number, height: number, side: number): { width: number; height: number } {
  const fit = Math.min(1, side / Math.max(width, height));
  return { width: Math.max(1, Math.round(width * fit)), height: Math.max(1, Math.round(height * fit)) };
}

/**
 * `blob` as a board is sent it: the file itself where a browser shows it and it is no larger than
 * the board, else its picture drawn at the board's size as WebP. Null for what cannot be drawn.
 */
export async function boardImage(blob: Blob): Promise<BoardImage | null> {
  try {
    return await withDecodedImage(blob, async (image) => {
      const vector = blob.type === 'image/svg+xml';
      const own = { width: image.naturalWidth || (vector ? UNSIZED_VECTOR_SIDE : 0), height: image.naturalHeight || (vector ? UNSIZED_VECTOR_SIDE : 0) };
      if (!(own.width > 0) || !(own.height > 0)) return null;
      if (AS_IT_IS.has(blob.type) && blob.size <= AS_IT_IS_BYTES && Math.max(own.width, own.height) <= BOARD_IMAGE_SIDE) {
        return { mime: blob.type, bytes: new Uint8Array(await blob.arrayBuffer()) };
      }
      // A vector is drawn as large as the board shows it; pixels are only ever scaled down
      const size = vector
        ? fittedSize(own.width * (BOARD_IMAGE_SIDE / Math.max(own.width, own.height)), own.height * (BOARD_IMAGE_SIDE / Math.max(own.width, own.height)), BOARD_IMAGE_SIDE)
        : fittedSize(own.width, own.height, BOARD_IMAGE_SIDE);
      const canvas = new OffscreenCanvas(size.width, size.height);
      const context = canvas.getContext('2d');
      if (context === null) return null;
      context.imageSmoothingQuality = 'high';
      context.drawImage(image, 0, 0, size.width, size.height);
      const drawn = await canvas.convertToBlob({ type: 'image/webp', quality: 0.9 });
      return { mime: 'image/webp', bytes: new Uint8Array(await drawn.arrayBuffer()) };
    });
  } catch {
    return null;
  }
}

/** A shown image as one binary message: a byte 2, the length of its type (one byte), the type, then the image. */
export function encodeShownImage(image: BoardImage): Uint8Array {
  const mime = new TextEncoder().encode(image.mime).subarray(0, 255);
  const bytes = new Uint8Array(2 + mime.length + image.bytes.length);
  bytes[0] = 2;
  bytes[1] = mime.length;
  bytes.set(mime, 2);
  bytes.set(image.bytes, 2 + mime.length);
  return bytes;
}

/**
 * The shown image a binary message holds, or null for a message that is none (a frame of the
 * picture). Self-contained: the page runs this very function (`tablePageHtml`).
 */
export function decodeShownImage(message: ArrayBuffer): { mime: string; bytes: Uint8Array } | null {
  if (message.byteLength < 2) return null;
  const head = new Uint8Array(message, 0, 2);
  const length = head[1] ?? 0;
  if (head[0] !== 2 || message.byteLength < 2 + length) return null;
  const mime = new TextDecoder().decode(new Uint8Array(message, 2, length));
  // Only an image is shown as one, whatever the message names
  if (!/^image\/[a-z0-9.+-]+$/.test(mime)) return null;
  return { mime, bytes: new Uint8Array(message, 2 + length) };
}
