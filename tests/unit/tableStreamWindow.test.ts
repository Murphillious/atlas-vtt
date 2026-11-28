// @vitest-environment jsdom
import { createHash } from 'node:crypto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { StreamHttpModule, StreamRequest, StreamSocket } from '../../src/app/tableStream/nodeModules';
import { decodeShownImage, encodeShownImage, fittedSize, type BoardImage } from '../../src/app/tableStream/shownImage';
import { tablePageHtml } from '../../src/app/tableStream/tablePage';
import { TableStream, type StreamedWindow } from '../../src/app/tableStream/TableStream';

const PORT = 47824;

afterEach(() => { vi.useRealTimers(); });

/** A player window as the stream uses it, counting who listens for its frames. */
function fakeWindow(): StreamedWindow & { listeners: number; screens: unknown[]; tapped: { id: string; name: string } | null } {
  const fake = {
    listeners: 0,
    tapped: null as { id: string; name: string } | null,
    screens: [] as unknown[],
    setStreamScreen: (screen: unknown) => void fake.screens.push(screen),
    streamOverlayParts: () => ({ widgets: createDiv(), initiative: createDiv(), dice: createDiv() }),
    streamStyles: () => null,
    readStreamImage: () => Promise.resolve(null),
    streamInitiativeScale: () => 1,
    onMirrored: () => {
      fake.listeners += 1;
      return () => void (fake.listeners -= 1);
    },
    requestStreamFrame: () => undefined,
    streamPointer: (kind: string) => (kind === 'up' ? fake.tapped : null),
    cancelStreamPointers: () => undefined,
    pencilState: () => null,
    onPencilChange: () => () => undefined,
    setPencil: () => undefined,
    pickPencilInk: () => undefined,
  };
  return fake;
}

/** What a page was sent, each message as text: a binary one as the characters of its bytes. */
const sent: string[] = [];
/** The image players are shown, and who hears of another. */
const shown = { blob: null as Blob | null, listeners: new Set<() => void>() };
function show(blob: Blob | null): void {
  shown.blob = blob;
  for (const listener of [...shown.listeners]) listener();
}

/** A stream with a page connected to it, taking the player window `open()` names. */
/** Hands the stream a message as the connected page sent it. */
let fromPage: (text: string) => void = () => undefined;

function streamTo(open: () => StreamedWindow | null): TableStream {
  sent.length = 0;
  shown.blob = null;
  shown.listeners.clear();
  let upgrade: ((request: StreamRequest, socket: StreamSocket) => void) | undefined;
  const http: StreamHttpModule = {
    createServer: () => ({
      listen: () => undefined,
      on: (event: string, listener: unknown) => {
        if (event === 'upgrade') upgrade = listener as typeof upgrade;
      },
      close: () => undefined,
    }),
  };
  const stream = new TableStream({
    http,
    sha1Base64: (text) => createHash('sha1').update(text).digest('base64'),
    port: PORT,
    window: open,
    image: () => shown.blob,
    onImageChange: (listener) => {
      shown.listeners.add(listener);
      return () => void shown.listeners.delete(listener);
    },
    boardImage: async (blob): Promise<BoardImage | null> => (blob.type === 'image/png' ? { mime: blob.type, bytes: new Uint8Array(await blob.arrayBuffer()) } : null),
    layout: () => ({ rotation: 0, trackerEdge: 'right', trackerFacing: 0 }),
    now: () => performance.now(),
    setTimer: (run, ms) => window.setTimeout(run, ms),
    clearTimer: (timer) => window.clearTimeout(timer),
    onListenError: () => undefined,
    onCannotEncode: () => undefined,
  });
  stream.start();
  const socket: StreamSocket = {
    writableLength: 0,
    write: (data) => sent.push(typeof data === 'string' ? data : String.fromCharCode(...data)) > 0,
    on: (event: string, listener: unknown) => {
      // A short text message as a browser sends it: masked, here with a key of zeros
      if (event === 'data') fromPage = (text) => (listener as (chunk: Uint8Array) => void)(Uint8Array.from([0x81, 0x80 | text.length, 0, 0, 0, 0, ...new TextEncoder().encode(text)]));
    },
    setNoDelay: () => undefined,
    destroy: () => undefined,
  };
  upgrade?.({
    url: '/stream',
    headers: { host: `localhost:${PORT}`, origin: `http://localhost:${PORT}`, upgrade: 'websocket', 'sec-websocket-key': 'dGhlIHNhbXBsZSBub25jZQ==' },
  }, socket);
  return stream;
}

describe('the table stream and the player window', () => {
  it('takes the window that was opened anew, and lets go of the one that is gone', async () => {
    vi.useFakeTimers();
    const first = fakeWindow();
    const second = fakeWindow();
    let open: StreamedWindow | null = first;
    const stream = streamTo(() => open);
    expect(first.listeners).toBe(1);
    // Presenting another scene closed the window and opened another: its frames are the picture now
    open = second;
    await vi.advanceTimersByTimeAsync(1500);
    expect(first.listeners).toBe(0);
    expect(first.screens.at(-1)).toBeNull();
    expect(second.listeners).toBe(1);
    stream.stop();
    expect(second.listeners).toBe(0);
  });

  it('waits while no window is open, and takes the next one', async () => {
    vi.useFakeTimers();
    const first = fakeWindow();
    const second = fakeWindow();
    let open: StreamedWindow | null = first;
    const stream = streamTo(() => open);
    open = null;
    await vi.advanceTimersByTimeAsync(1500);
    expect(first.listeners).toBe(0);
    open = second;
    await vi.advanceTimersByTimeAsync(1500);
    expect(second.listeners).toBe(1);
    stream.stop();
  });
});

describe('a pin a finger tapped on the stream\'s page', () => {
  it('is named to the page where the finger was, by its name alone', async () => {
    vi.useFakeTimers();
    const win = fakeWindow();
    const stream = streamTo(() => win);
    await vi.advanceTimersByTimeAsync(10);
    win.tapped = { id: 'inn', name: 'The Cutlass' };
    fromPage('{"t":"p","k":"d","id":0,"pts":[0.25,0.75]}');
    expect(sent.filter((text) => text.includes('"t":"pin"'))).toHaveLength(0);
    fromPage('{"t":"p","k":"u","id":0,"pts":[0.25,0.75]}');
    const told = sent.filter((text) => text.includes('"t":"pin"'));
    expect(told).toHaveLength(1);
    expect(told[0]).toContain('{"t":"pin","id":"inn","name":"The Cutlass","x":0.25,"y":0.75}');
    // A finger that tapped no pin tells nothing
    win.tapped = null;
    fromPage('{"t":"p","k":"u","id":0,"pts":[0.5,0.5]}');
    expect(sent.filter((text) => text.includes('"t":"pin"'))).toHaveLength(1);
    stream.stop();
  });

  it('has its place on the page, where it takes no finger', () => {
    const html = tablePageHtml();
    expect(html).toContain('<div id="pin-names">');
    expect(html).toMatch(/#pin-names \{[^}]*pointer-events: none; \}/);
  });

  it('lies, like everything on the page, on the glass as the page measures it, never on the browser\'s vw and vh alone', () => {
    const css = /<style>([\s\S]*?)<\/style>/.exec(tablePageHtml())?.[1] ?? '';
    // A board's browser in full screen took vh for a tenth more than the screen: every length names the measured size first
    expect(css.replace(/var\(--page-[wh], 100v[wh]\)/g, '')).not.toMatch(/\d(vw|vh)\b/);
    expect(tablePageHtml()).toMatch(/setProperty\(['"]--page-h['"]/);
  });
});

describe('an image shown to players, on the stream\'s page', () => {
  const png = (): Blob => new Blob([Uint8Array.from([7, 8, 9])], { type: 'image/png' });

  it('travels as one message that is no frame, and only an image is read from it', () => {
    const message = encodeShownImage({ mime: 'image/webp', bytes: Uint8Array.from([1, 2, 3]) });
    expect(message[0]).toBe(2);
    const read = decodeShownImage(message.buffer as ArrayBuffer);
    expect(read?.mime).toBe('image/webp');
    expect([...(read?.bytes ?? [])]).toEqual([1, 2, 3]);
    // A frame of the picture begins with 1; a message that names no image shows nothing
    expect(decodeShownImage(Uint8Array.from([1, 0, 0, 0, 1, 1, 0, 0, 0, 0]).buffer)).toBeNull();
    expect(decodeShownImage(encodeShownImage({ mime: 'text/html', bytes: Uint8Array.from([60]) }).buffer as ArrayBuffer)).toBeNull();
    expect(decodeShownImage(Uint8Array.from([2, 200, 1]).buffer)).toBeNull();
  });

  it('is sent no larger than the board, and never larger than it is', () => {
    expect(fittedSize(7680, 4320, 3840)).toEqual({ width: 3840, height: 2160 });
    expect(fittedSize(1000, 4000, 3840)).toEqual({ width: 960, height: 3840 });
    expect(fittedSize(800, 600, 3840)).toEqual({ width: 800, height: 600 });
  });

  it('reaches the page when it is shown, another when it is replaced, and word of it when it is closed', async () => {
    vi.useFakeTimers();
    const stream = streamTo(() => fakeWindow());
    await vi.advanceTimersByTimeAsync(10);
    // Nothing is shown as the page connects: it is told so
    expect(sent.filter((text) => text.includes('"t":"image"'))).toHaveLength(1);
    show(png());
    await vi.advanceTimersByTimeAsync(10);
    expect(sent.filter((text) => text.includes('image/png'))).toHaveLength(1);
    show(png());
    await vi.advanceTimersByTimeAsync(10);
    expect(sent.filter((text) => text.includes('image/png'))).toHaveLength(2);
    show(null);
    await vi.advanceTimersByTimeAsync(10);
    expect(sent.filter((text) => text.includes('"t":"image"'))).toHaveLength(2);
    stream.stop();
    expect(shown.listeners.size).toBe(0);
  });

  it('that cannot be drawn shows nothing, and one that took long never follows a later word', async () => {
    vi.useFakeTimers();
    const stream = streamTo(() => fakeWindow());
    await vi.advanceTimersByTimeAsync(10);
    show(new Blob(['x'], { type: 'text/plain' }));
    await vi.advanceTimersByTimeAsync(10);
    expect(sent.filter((text) => text.includes('"t":"image"'))).toHaveLength(2);
    // Shown and closed at once: the image, drawn a moment later, is not sent after the word that it is gone
    show(png());
    show(null);
    await vi.advanceTimersByTimeAsync(10);
    expect(sent.filter((text) => text.includes('image/png'))).toHaveLength(0);
    stream.stop();
  });

  it('has its place on the page, above the glass that takes fingers', () => {
    const html = tablePageHtml();
    expect(html).toContain('<div id="shown">');
    expect(html).toContain('function decodeShownImage');
  });
});
