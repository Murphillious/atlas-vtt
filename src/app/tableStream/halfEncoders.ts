import { STREAM_CODEC, STREAM_HALF, type StreamFrame } from './streamProtocol';

/** Each half's share of the stream, bits a second: sharp text on a map that mostly stands still. */
const HALF_BITRATE = 20_000_000;
const FRAME_RATE = 60;
/** A frame's place in time, microseconds: its number at the stream's rate, by which an encoder shares out its bits. */
const FRAME_MICROSECONDS = 1_000_000 / FRAME_RATE;
/** Frames an encoder may hold before the next is left out: the picture stays current, not complete. */
const MAX_QUEUED = 2;

/** The half an encoder left out of a frame. */
const NO_HALF = new Uint8Array(0);

/** The window whose constructors make the frames: the one that owns the canvas they are cut from. */
type EncoderWindow = Window & {
  VideoEncoder?: typeof VideoEncoder;
  VideoFrame?: typeof VideoFrame;
  OffscreenCanvas?: typeof OffscreenCanvas;
};

/** One half's own canvas: the half is drawn onto it, since an encoder takes a frame whole whatever part of it is named visible. */
interface HalfCanvas {
  readonly canvas: OffscreenCanvas;
  readonly context: OffscreenCanvasRenderingContext2D;
}

/** H.265 with its parameter sets in the stream itself, so a decoder needs no description beside it. */
function halfConfig(): VideoEncoderConfig {
  const config: VideoEncoderConfig & { hevc: { format: 'annexb' } } = {
    codec: STREAM_CODEC,
    width: STREAM_HALF.width,
    height: STREAM_HALF.height,
    bitrate: HALF_BITRATE,
    framerate: FRAME_RATE,
    latencyMode: 'realtime',
    hardwareAcceleration: 'prefer-hardware',
    hevc: { format: 'annexb' },
  };
  return config;
}

/** Whether `win` can encode the halves; false where it has no video encoder for them. */
export async function halvesEncodable(win: EncoderWindow): Promise<boolean> {
  if (win.VideoEncoder === undefined || win.VideoFrame === undefined || win.OffscreenCanvas === undefined) return false;
  try {
    return (await win.VideoEncoder.isConfigSupported(halfConfig())).supported === true;
  } catch {
    return false;
  }
}

/**
 * Encodes a canvas as the stream's two halves, each by an encoder of its own, and hands out a
 * frame once both halves of it are encoded. Both encoders are asked for a key frame together.
 */
export class HalfEncoders {
  private readonly left: VideoEncoder;
  private readonly right: VideoEncoder;
  private readonly halves: readonly [HalfCanvas, HalfCanvas];
  private readonly waiting = new Map<number, { key: boolean; left?: Uint8Array; right?: Uint8Array }>();
  private closed = false;

  constructor(
    private readonly win: EncoderWindow & { VideoEncoder: typeof VideoEncoder; VideoFrame: typeof VideoFrame; OffscreenCanvas: typeof OffscreenCanvas },
    private readonly out: (frame: StreamFrame) => void,
    private readonly failed: (error: unknown) => void,
  ) {
    this.left = this.encoder('left');
    this.right = this.encoder('right');
    this.halves = [this.half(), this.half()];
  }

  /** Whether another frame would only wait behind those being encoded. */
  get busy(): boolean {
    return this.left.encodeQueueSize >= MAX_QUEUED || this.right.encodeQueueSize >= MAX_QUEUED;
  }

  /**
   * Encodes `canvas` as frame `n`: turned `turn` degrees clockwise and fitted to the stream, whose
   * left and right half each go to their encoder; a key frame where `key`. A canvas turned a
   * quarter is drawn for the stream's sides swapped, so the turn gives it the stream's shape.
   */
  encode(canvas: HTMLCanvasElement, n: number, key: boolean, turn = 0): void {
    if (this.closed) return;
    this.waiting.set(n, { key });
    const { width, height } = STREAM_HALF;
    const sideways = turn === 90 || turn === 270;
    const drawnWidth = sideways ? height : 2 * width;
    const drawnHeight = sideways ? 2 * width : height;
    for (const [encoder, half, side] of [[this.left, this.halves[0], 0], [this.right, this.halves[1], 1]] as const) {
      // The whole picture, turned about the stream's middle, seen through this half's window
      half.context.setTransform(1, 0, 0, 1, width - side * width, height / 2);
      half.context.rotate((turn * Math.PI) / 180);
      half.context.drawImage(canvas, -drawnWidth / 2, -drawnHeight / 2, drawnWidth, drawnHeight);
      const frame = new this.win.VideoFrame(half.canvas, { timestamp: Math.round(n * FRAME_MICROSECONDS) });
      try {
        encoder.encode(frame, { keyFrame: key });
      } finally {
        frame.close();
      }
    }
  }

  close(): void {
    if (this.closed) return;
    this.closed = true;
    for (const encoder of [this.left, this.right]) if (encoder.state !== 'closed') encoder.close();
    this.waiting.clear();
  }

  private half(): HalfCanvas {
    const canvas = new this.win.OffscreenCanvas(STREAM_HALF.width, STREAM_HALF.height);
    const context = canvas.getContext('2d', { alpha: false });
    if (context === null) throw new Error('the table stream got no canvas for a half of its picture');
    return { canvas, context };
  }

  private encoder(side: 'left' | 'right'): VideoEncoder {
    const encoder = new this.win.VideoEncoder({
      output: (chunk) => this.encoded(side, chunk),
      error: (error) => this.failed(error),
    });
    encoder.configure(halfConfig());
    return encoder;
  }

  private encoded(side: 'left' | 'right', chunk: EncodedVideoChunk): void {
    const n = Math.round(chunk.timestamp / FRAME_MICROSECONDS);
    const pair = this.waiting.get(n);
    if (pair === undefined) return;
    const bytes = new Uint8Array(chunk.byteLength);
    chunk.copyTo(bytes);
    pair[side] = bytes;
    // A frame is a key frame only where both halves are: the page starts from both or neither
    pair.key = pair.key && chunk.type === 'key';
    if (pair.left === undefined || pair.right === undefined) return;
    // An encoder may leave a frame out. The other half of that frame still goes, alone and in its
    // place: every later frame of its side is built on it, and a decoder that never got it fails.
    for (const [older, lone] of [...this.waiting]) {
      if (older >= n) continue;
      this.waiting.delete(older);
      if (lone.left !== undefined || lone.right !== undefined) this.out({ n: older, key: false, left: lone.left ?? NO_HALF, right: lone.right ?? NO_HALF });
    }
    this.waiting.delete(n);
    this.out({ n, key: pair.key, left: pair.left, right: pair.right });
  }
}
