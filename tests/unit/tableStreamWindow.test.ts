// @vitest-environment jsdom
import { createHash } from 'node:crypto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { StreamHttpModule, StreamRequest, StreamSocket } from '../../src/app/tableStream/nodeModules';
import { TableStream, type StreamedWindow } from '../../src/app/tableStream/TableStream';

const PORT = 47824;

afterEach(() => { vi.useRealTimers(); });

/** A player window as the stream uses it, counting who listens for its frames. */
function fakeWindow(): StreamedWindow & { listeners: number; screens: unknown[] } {
  const fake = {
    listeners: 0,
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
    streamPointer: () => undefined,
    cancelStreamPointers: () => undefined,
    pencilState: () => null,
    onPencilChange: () => () => undefined,
    setPencil: () => undefined,
    pickPencilInk: () => undefined,
  };
  return fake;
}

/** A stream with a page connected to it, taking the player window `open()` names. */
function streamTo(open: () => StreamedWindow | null): TableStream {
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
    layout: () => ({ rotation: 0, trackerEdge: 'right', trackerFacing: 0 }),
    now: () => performance.now(),
    setTimer: (run, ms) => window.setTimeout(run, ms),
    clearTimer: (timer) => window.clearTimeout(timer),
    onListenError: () => undefined,
    onCannotEncode: () => undefined,
  });
  stream.start();
  const socket: StreamSocket = { writableLength: 0, write: () => true, on: () => undefined, setNoDelay: () => undefined, destroy: () => undefined };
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
