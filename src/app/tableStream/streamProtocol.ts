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
  | { readonly t: 'status'; readonly text: string }
  /** What dresses the elements shown over the map: a stylesheet, the values of the variables it reads, and the body's classes. */
  | { readonly t: 'style'; readonly css: string; readonly variables: string; readonly bodyClass: string }
  /** One part of what is shown over the map, as HTML: each part is told on its own, when it changes. */
  | { readonly t: 'overlay'; readonly part: OverlayPart; readonly html: string }
  /** The layer those parts stand in: `facing` how far it is turned for its readers, `scale` the initiative list's size; `turn` how far the map is turned, which an image shown over it and the name of a tapped pin follow. */
  | { readonly t: 'layer'; readonly facing: number; readonly scale: number; readonly turn: number }
  /** The image players were shown is shown no more. One that is shown comes as a binary message (`encodeShownImage`). */
  | { readonly t: 'image'; readonly shown: false }
  /** A finger tapped a pin players are shown: its name, and where on the picture the finger was (shares of its width and height). Nothing else of the pin or its note is told. */
  | { readonly t: 'pin'; readonly id: string; readonly name: string; readonly x: number; readonly y: number }
  /** The players' pencil: whether the GM offers it, whether it is on, its ink and the inks to choose from. */
  | ({ readonly t: 'pencil' } & PencilState);

/** The parts of what players see over the map that the page shows, in the order they lie in their layer. */
export const OVERLAY_PARTS = ['widgets', 'initiative', 'dice'] as const;
export type OverlayPart = (typeof OVERLAY_PARTS)[number];

/** The players' pencil as every screen that shows it draws it. */
export interface PencilState {
  readonly allowed: boolean;
  readonly on: boolean;
  readonly ink: string;
  readonly inks: readonly string[];
}

/** A place on the picture as a share of its width and height: (0, 0) its top left, (1, 1) its bottom right. */
export interface PicturePoint {
  readonly x: number;
  readonly y: number;
}

/** Fingers a page may have down at once, and the places one message may name. */
export const MAX_PAGE_POINTERS = 16;
export const MAX_POINTER_PLACES = 32;

/** What the page tells the stream. */
export type PageNote =
  /** Frame `n` is on the screen. */
  | { readonly t: 'shown'; readonly n: number }
  /** The page cannot go on from the frames it has: it needs a key frame. */
  | { readonly t: 'key' }
  /** The page measures the stream: frames come as fast as they can be shown, whether or not the picture changes. */
  | { readonly t: 'run' }
  | { readonly t: 'error'; readonly message: string }
  /** A finger on the picture: it came down, moved through `places`, let go at the last of them, or was lost. */
  | { readonly t: 'pointer'; readonly kind: 'down' | 'move' | 'up' | 'cancel'; readonly id: number; readonly places: readonly PicturePoint[] }
  /** The pencil on the page was tapped on or off, or an ink was picked. */
  | { readonly t: 'pencil'; readonly on: boolean }
  | { readonly t: 'ink'; readonly ink: string };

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
  if (value.t === 'pencil' && 'on' in value && typeof value.on === 'boolean') return { t: 'pencil', on: value.on };
  if (value.t === 'ink' && 'ink' in value && typeof value.ink === 'string' && /^#[0-9a-f]{6}$/.test(value.ink)) return { t: 'ink', ink: value.ink };
  if (value.t === 'p') return pointerNote(value);
  return null;
}

const POINTER_KINDS = { d: 'down', m: 'move', u: 'up', c: 'cancel' } as const;

/**
 * A pointer's note, written short since a moving finger sends many: `k` its kind by its first
 * letter, `id` which finger, `pts` its places as x and y in turn. A place may lie a little
 * outside the picture, where a finger slid off its edge; further out is no place on it.
 */
function pointerNote(value: object): PageNote | null {
  const kind = 'k' in value && typeof value.k === 'string' && Object.hasOwn(POINTER_KINDS, value.k) ? POINTER_KINDS[value.k as keyof typeof POINTER_KINDS] : null;
  const id = 'id' in value && typeof value.id === 'number' && Number.isInteger(value.id) && value.id >= 0 && value.id < MAX_PAGE_POINTERS ? value.id : null;
  const pts = 'pts' in value && Array.isArray(value.pts) ? (value.pts as unknown[]) : [];
  if (kind === null || id === null || pts.length % 2 !== 0 || pts.length > 2 * MAX_POINTER_PLACES) return null;
  if (!pts.every((part) => typeof part === 'number' && part >= -0.5 && part <= 1.5)) return null;
  if (kind !== 'cancel' && pts.length === 0) return null;
  const places: PicturePoint[] = [];
  for (let index = 0; index < pts.length; index += 2) places.push({ x: pts[index] as number, y: pts[index + 1] as number });
  return { t: 'pointer', kind, id, places };
}
