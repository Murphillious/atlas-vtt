import type { DecodedHalf, FramePairs } from './framePairs';
import { framePairs } from './framePairs';
import { decodeStreamFrame, type StreamFrame } from './streamProtocol';

/** What the page is given of this module's own code: it runs in a browser that has none of Atlas. */
interface PageParts {
  framePairs<Half extends DecodedHalf>(show: (n: number, left: Half, right: Half) => void): FramePairs<Half>;
  decodeStreamFrame(message: ArrayBuffer): StreamFrame | null;
}

/**
 * The table's page, as it runs in the board's browser: takes the stream's frames from the socket,
 * decodes the two halves with a hardware decoder each and draws them side by side as one picture.
 * A tap makes it full screen. A line of numbers at the top says how the stream fares.
 *
 * Self-contained: `tablePageHtml` writes this function's own text into the page, so it names
 * nothing outside itself but what it is handed (`parts`) and the browser.
 */
export function tablePage(parts: PageParts): void {
  const canvas = document.querySelector('canvas');
  const status = document.querySelector('#status');
  if (!canvas || !status) return;
  const say = (text: string): void => {
    status.textContent = text;
  };
  if (typeof VideoDecoder === 'undefined') {
    say('This browser offers no video decoder to this page. Open it as http://localhost.');
    return;
  }
  /**
   * How the halves reach the screen: played by a video element each (the default: on a Vibe board
   * 30 frames a second, where drawing 4K onto a canvas reached 15), drawn onto one canvas
   * (`?show=canvas`, and wherever a page cannot feed a video element frames), or not at all
   * (`?show=none`, which measures decoding alone). `?run` has frames sent without end, to measure
   * the stream on a picture that stands still.
   */
  const asked = new URLSearchParams(location.search);
  const showing = asked.get('show') ?? 'video';

  type Generator = { readonly writable: WritableStream<VideoFrame> };
  const Track = (window as unknown as { MediaStreamTrackGenerator?: new (init: { kind: 'video' }) => Generator & MediaStreamTrack }).MediaStreamTrackGenerator;
  const writers: WritableStreamDefaultWriter<VideoFrame>[] = [];
  let context: CanvasRenderingContext2D | null = null;
  const videos = [...document.querySelectorAll('video')];
  if (showing === 'video' && Track !== undefined && videos.length === 2) {
    canvas.hidden = true;
    for (const video of videos) {
      const track = new Track({ kind: 'video' });
      video.hidden = false;
      video.srcObject = new MediaStream([track]);
      writers.push(track.writable.getWriter());
    }
  } else if (showing !== 'none') {
    context = canvas.getContext('2d', { alpha: false, desynchronized: true });
  }

  let decoders: VideoDecoder[] = [];
  let config: VideoDecoderConfig | null = null;
  /** No frame can be decoded until a key frame came: after a start, an error or a gap. */
  let needsKey = true;
  let frames = 0;
  let delay = 0;
  let size = '';
  /** When each frame went to the decoders, and what decoding and showing took since the last count, in ms. */
  const sentToDecode = new Map<number, number>();
  let decodeTime = 0;
  let showTime = 0;
  const socket = new WebSocket(`ws://${location.host}/stream`);
  socket.binaryType = 'arraybuffer';
  const tell = (note: object): void => {
    if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify(note));
  };

  const pairs = parts.framePairs<VideoFrame>((n, left, right) => {
    const started = performance.now();
    decodeTime += started - (sentToDecode.get(n) ?? started);
    for (const sent of [...sentToDecode.keys()]) if (sent <= n) sentToDecode.delete(sent);
    const [leftWriter, rightWriter] = writers;
    if (leftWriter !== undefined && rightWriter !== undefined) {
      // A video element lets go of the frame it was given; the pair's own is let go by the pairing
      void leftWriter.write(left.clone());
      void rightWriter.write(right.clone());
    } else if (context !== null) {
      if (canvas.width !== left.displayWidth * 2 || canvas.height !== left.displayHeight) {
        canvas.width = left.displayWidth * 2;
        canvas.height = left.displayHeight;
      }
      context.drawImage(left, 0, 0);
      context.drawImage(right, left.displayWidth, 0);
    }
    showTime += performance.now() - started;
    frames += 1;
    size = `${left.displayWidth * 2} x ${left.displayHeight}`;
    tell({ t: 'shown', n });
  });

  /** The frame each decoder was last given, for an error to name. */
  const given = [0, 0];
  const failed = (error: unknown, side?: string): void => {
    needsKey = true;
    pairs.clear();
    sentToDecode.clear();
    tell({ t: 'error', message: String(error) });
    tell({ t: 'key' });
    say(`Decoder${side === undefined ? '' : ` (${side})`}: ${String(error)} after frames ${given.join(' and ')}`);
    start();
  };

  function start(): void {
    for (const decoder of decoders) if (decoder.state !== 'closed') decoder.close();
    decoders = [];
    if (config === null) return;
    for (const side of ['left', 'right'] as const) {
      const decoder = new VideoDecoder({ output: (frame) => pairs.add(frame.timestamp, side, frame), error: (error) => failed(error, side) });
      decoder.configure(config);
      decoders.push(decoder);
    }
  }

  socket.addEventListener('message', (event: MessageEvent<unknown>) => {
    if (typeof event.data === 'string') {
      const note = JSON.parse(event.data) as { t?: string; codec?: string; width?: number; height?: number; ms?: number; text?: string };
      if (note.t === 'config' && note.codec !== undefined && note.width !== undefined && note.height !== undefined) {
        config = { codec: note.codec, codedWidth: note.width, codedHeight: note.height, hardwareAcceleration: 'prefer-hardware', optimizeForLatency: true };
        needsKey = true;
        start();
        if (asked.has('run')) tell({ t: 'run' });
      } else if (note.t === 'delay' && note.ms !== undefined) delay = note.ms;
      else if (note.t === 'status' && note.text !== undefined) say(note.text);
      return;
    }
    const frame = event.data instanceof ArrayBuffer ? parts.decodeStreamFrame(event.data) : null;
    const [left, right] = decoders;
    if (frame === null || left === undefined || right === undefined) return;
    // A key frame is one for both halves; a frame with a half left out is none
    if (needsKey && !(frame.key && frame.left.length > 0 && frame.right.length > 0)) {
      tell({ t: 'key' });
      return;
    }
    needsKey = false;
    const type = frame.key ? 'key' : 'delta';
    try {
      sentToDecode.set(frame.n, performance.now());
      for (const [index, decoder, data] of [[0, left, frame.left], [1, right, frame.right]] as const) {
        if (data.length === 0) continue;
        given[index] = frame.n;
        decoder.decode(new EncodedVideoChunk({ type, timestamp: frame.n, data }));
      }
    } catch (error) {
      failed(error);
    }
  });
  socket.addEventListener('open', () => say('Connected. Waiting for the picture.'));
  /** Gives the hardware decoders back: a board has few, and a page that keeps them leaves the next one none. */
  const letGo = (): void => {
    pairs.clear();
    config = null;
    start();
  };
  socket.addEventListener('close', () => {
    say('The stream ended. Reload the page to connect again.');
    letGo();
  });
  window.addEventListener('pagehide', () => {
    socket.close();
    letGo();
  });

  window.setInterval(() => {
    if (socket.readyState !== WebSocket.OPEN || size === '') return;
    const each = (total: number): string => (frames > 0 ? (total / frames).toFixed(1) : '0');
    say(`${size} · ${frames} frames/s · ${Math.round(delay)} ms from the Mac · decoding ${each(decodeTime)} ms · showing ${each(showTime)} ms (${showing})`);
    frames = 0;
    decodeTime = 0;
    showTime = 0;
  }, 1000);

  document.addEventListener('pointerup', () => {
    if (document.fullscreenElement === null) void document.documentElement.requestFullscreen().catch(() => undefined);
  });
  document.addEventListener('dblclick', () => status.toggleAttribute('hidden'));
}

/**
 * The page as the stream serves it: one file, with this module's functions written into it by
 * their own text, so the page and Atlas share one frame format and one pairing rule.
 */
export function tablePageHtml(): string {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, user-scalable=no">
<title>Atlas table</title>
<style>
  html, body { margin: 0; height: 100%; background: #000; overflow: hidden; touch-action: none; }
  canvas { position: fixed; inset: 0; width: 100vw; height: 100vh; object-fit: contain; }
  canvas[hidden], video[hidden] { display: none; }
  video { position: fixed; top: 0; width: 50vw; height: 100vh; object-fit: fill; }
  video.left { left: 0; }
  video.right { left: 50vw; }
  #status { position: fixed; z-index: 1; top: 8px; left: 8px; padding: 8px; border-radius: 8px; background: rgba(0, 0, 0, 0.6); color: #fff; font: 14px system-ui, sans-serif; }
  #status[hidden] { display: none; }
</style>
</head>
<body>
<canvas width="16" height="9"></canvas>
<video class="left" muted autoplay playsinline hidden></video>
<video class="right" muted autoplay playsinline hidden></video>
<div id="status">Connecting</div>
<script>
(${tablePage.toString()})({ framePairs: ${framePairs.toString()}, decodeStreamFrame: ${decodeStreamFrame.toString()} });
</script>
</body>
</html>`;
}
