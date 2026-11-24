/**
 * What the table stream and its page say to each other. The players' picture travels as two
 * halves side by side, each a video stream of its own: some boards' decoders fail on a picture
 * that is wider than 1920 and taller than 1080 at once, and a half is only one of the two.
 */

/** The port the stream listens on, beside the sound remote's. */
export const TABLE_STREAM_PORT = 47824;
/** One half of the picture, in pixels. */
export const STREAM_HALF = { width: 1920, height: 2160 } as const;
/** The whole picture as the player window is asked to draw it: 3840 x 2160 pixels at two per point. */
export const STREAM_SCREEN = { width: STREAM_HALF.width, height: STREAM_HALF.height / 2, resolution: 2 } as const;
/** H.265 Main at level 5.1, which holds a half at 60 frames a second. */
export const STREAM_CODEC = 'hvc1.1.6.L153.B0';
/** A message from the page is a few words; anything longer is not one. */
export const MAX_PAGE_MESSAGE_BYTES = 4096;

/**
 * One frame of the picture: its number and its two halves, each one encoded video frame. A half
 * is empty where its encoder left the frame out; such a frame is decoded as far as it goes and
 * never shown.
 */
export interface StreamFrame {
  readonly n: number;
  /** Whether both halves can be decoded without the frames before them. */
  readonly key: boolean;
  readonly left: Uint8Array;
  readonly right: Uint8Array;
}

/** What the stream tells the page beside frames. */
export type StreamNote =
  | { readonly t: 'config'; readonly codec: string; readonly width: number; readonly height: number }
  /** How long a frame took from the Mac's canvas to the page's, in milliseconds. */
  | { readonly t: 'delay'; readonly ms: number }
  /** Why no picture comes, in words for whoever stands at the board. */
  | { readonly t: 'status'; readonly text: string };

/** What the page tells the stream. */
export type PageNote =
  /** Frame `n` is on the screen. */
  | { readonly t: 'shown'; readonly n: number }
  /** The page cannot go on from the frames it has: it needs a key frame. */
  | { readonly t: 'key' }
  /** The page measures the stream: frames come as fast as they can be shown, whether or not the picture changes. */
  | { readonly t: 'run' }
  | { readonly t: 'error'; readonly message: string };

/**
 * A frame as one binary message: a byte 1, the frame number (4 bytes, big-endian), a byte that is
 * 1 for a key frame, the left half's length (4 bytes), then the left and the right half.
 */
export function encodeStreamFrame(frame: StreamFrame): Uint8Array {
  const header = 10;
  const bytes = new Uint8Array(header + frame.left.length + frame.right.length);
  const view = new DataView(bytes.buffer);
  view.setUint8(0, 1);
  view.setUint32(1, frame.n >>> 0);
  view.setUint8(5, frame.key ? 1 : 0);
  view.setUint32(6, frame.left.length);
  bytes.set(frame.left, header);
  bytes.set(frame.right, header + frame.left.length);
  return bytes;
}

/**
 * The frame a binary message holds, or null for a message that is none. Self-contained: the page
 * runs this very function (`tablePageHtml`), so it names nothing outside itself.
 */
export function decodeStreamFrame(message: ArrayBuffer): StreamFrame | null {
  const header = 10;
  if (message.byteLength < header) return null;
  const view = new DataView(message);
  if (view.getUint8(0) !== 1) return null;
  const leftLength = view.getUint32(6);
  if (leftLength > message.byteLength - header) return null;
  return {
    n: view.getUint32(1),
    key: view.getUint8(5) === 1,
    left: new Uint8Array(message, header, leftLength),
    right: new Uint8Array(message, header + leftLength),
  };
}

/** What a page's text message says, or null for anything else: the page is another program on the network's side of the socket. */
export function parsePageNote(text: string): PageNote | null {
  if (text.length > MAX_PAGE_MESSAGE_BYTES) return null;
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return null;
  }
  if (typeof value !== 'object' || value === null || !('t' in value)) return null;
  if (value.t === 'key') return { t: 'key' };
  if (value.t === 'run') return { t: 'run' };
  if (value.t === 'shown' && 'n' in value && typeof value.n === 'number' && Number.isInteger(value.n) && value.n >= 0) return { t: 'shown', n: value.n };
  if (value.t === 'error' && 'message' in value && typeof value.message === 'string') return { t: 'error', message: value.message.slice(0, 500) };
  return null;
}
