import { createHash } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import type { StreamHttpModule, StreamRequest, StreamResponse, StreamSocket } from '../../src/app/tableStream/nodeModules';
import { TableStreamServer, type StreamClient } from '../../src/app/tableStream/TableStreamServer';

const PORT = 47824;
const sha1Base64 = (text: string): string => createHash('sha1').update(text).digest('base64');

interface FakeSocket extends StreamSocket {
  readonly written: (string | Uint8Array)[];
  readonly destroyed: () => boolean;
  emit(event: 'data', chunk: Uint8Array): void;
  emit(event: 'close'): void;
}

function fakeSocket(): FakeSocket {
  const listeners = new Map<string, ((chunk: Uint8Array) => void)[]>();
  const written: (string | Uint8Array)[] = [];
  let destroyed = false;
  return {
    writableLength: 0,
    written,
    destroyed: () => destroyed,
    write: (data) => written.push(data) > 0,
    on: (event: string, listener: (chunk: Uint8Array) => void) => listeners.set(event, [...(listeners.get(event) ?? []), listener]),
    setNoDelay: () => undefined,
    destroy: () => {
      destroyed = true;
    },
    emit: (event: string, chunk?: Uint8Array) => listeners.get(event)?.forEach((listener) => listener(chunk ?? new Uint8Array(0))),
  };
}

interface Served {
  request(request: StreamRequest): { status: number; body: string };
  upgrade(request: StreamRequest): FakeSocket;
  readonly clients: StreamClient[];
  readonly texts: string[];
  readonly closed: ReturnType<typeof vi.fn>;
}

function serve(greeting?: string): Served {
  let handler: ((request: StreamRequest, response: StreamResponse) => void) | undefined;
  let upgrade: ((request: StreamRequest, socket: StreamSocket) => void) | undefined;
  const http: StreamHttpModule = {
    createServer: (onRequest) => {
      handler = onRequest;
      return {
        listen: () => undefined,
        on: (event: string, listener: unknown) => {
          if (event === 'upgrade') upgrade = listener as typeof upgrade;
        },
        close: () => undefined,
      };
    },
  };
  const clients: StreamClient[] = [];
  const texts: string[] = [];
  const closed = vi.fn();
  new TableStreamServer({
    http,
    sha1Base64,
    port: PORT,
    page: () => '<!doctype html>page',
    connected: (client) => {
      clients.push(client);
      // The stream greets a page the moment it connects
      if (greeting !== undefined) client.send(greeting);
      return { text: (text) => texts.push(text), closed };
    },
    onListenError: () => undefined,
  }).start();
  return {
    clients,
    texts,
    closed,
    request: (request) => {
      const reply = { status: 0, body: '' };
      handler?.(request, { writeHead: (status) => (reply.status = status), end: (body) => (reply.body = body ?? '') });
      return reply;
    },
    upgrade: (request) => {
      const socket = fakeSocket();
      upgrade?.(request, socket);
      return socket;
    },
  };
}

const local = { host: `localhost:${PORT}` };
const socketRequest = (headers: Record<string, string> = {}): StreamRequest => ({
  url: '/stream',
  headers: { ...local, origin: `http://localhost:${PORT}`, upgrade: 'websocket', 'sec-websocket-key': 'dGhlIHNhbXBsZSBub25jZQ==', ...headers },
});
const masked = (text: string): Uint8Array => {
  const payload = new TextEncoder().encode(text);
  return Uint8Array.from([0x81, 0x80 | payload.length, 0, 0, 0, 0, ...payload]);
};

describe('the table stream\'s server', () => {
  it('serves the page to this computer and nothing to a request that names another host', () => {
    const served = serve();
    expect(served.request({ url: '/', headers: local })).toEqual({ status: 200, body: '<!doctype html>page' });
    expect(served.request({ url: '/?run&show=video', headers: local }).status).toBe(200);
    expect(served.request({ url: '/other', headers: local }).status).toBe(404);
    expect(served.request({ url: '/', headers: { host: 'evil.example' } }).status).toBe(403);
    expect(served.request({ url: '/', headers: { host: `192.168.0.110:${PORT}` } }).status).toBe(403);
  });

  it('opens the stream to its own page, and delivers what the stream says the moment it connects', () => {
    const served = serve('{"t":"config"}');
    const socket = served.upgrade(socketRequest());
    expect(String(socket.written[0])).toContain('101 Switching Protocols');
    expect(String(socket.written[0])).toContain('Sec-WebSocket-Accept: s3pPLMBiTxaQ9kYGzzhZRbK+xOo=');
    // The greeting sent while the connection was being taken is on the wire
    expect(new TextDecoder().decode((socket.written[1] as Uint8Array).subarray(2))).toBe('{"t":"config"}');
    socket.emit('data', masked('{"t":"key"}'));
    expect(served.texts).toEqual(['{"t":"key"}']);
  });

  it('refuses a socket from another page, another host or another path', () => {
    const served = serve();
    for (const request of [
      socketRequest({ origin: 'https://evil.example' }),
      socketRequest({ origin: '' }),
      socketRequest({ host: 'evil.example' }),
      socketRequest({ 'sec-websocket-key': '' }),
      { ...socketRequest(), url: '/' },
    ]) {
      const socket = served.upgrade(request);
      expect(socket.destroyed()).toBe(true);
      expect(socket.written).toEqual([]);
    }
    expect(served.clients).toHaveLength(0);
  });

  it('holds one page at a time: a second one ends the first', () => {
    const served = serve();
    const first = served.upgrade(socketRequest());
    const second = served.upgrade(socketRequest());
    expect(first.destroyed()).toBe(true);
    expect(served.closed).toHaveBeenCalledTimes(1);
    served.clients[0]?.send('late');
    expect(first.written).toHaveLength(1);
    served.clients[1]?.send('now');
    expect(second.written).toHaveLength(2);
    second.emit('close');
    expect(served.closed).toHaveBeenCalledTimes(2);
  });

  it('ends a connection whose page sends what it should not', () => {
    const served = serve();
    const socket = served.upgrade(socketRequest());
    socket.emit('data', Uint8Array.from([0x82, 0x81, 0, 0, 0, 0, 1]));
    expect(socket.destroyed()).toBe(true);
    expect(served.closed).toHaveBeenCalledTimes(1);
  });
});
