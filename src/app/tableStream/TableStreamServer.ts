import type { StreamHttpModule, StreamHttpServer, StreamRequest, StreamSocket } from './nodeModules';
import { MAX_PAGE_MESSAGE_BYTES } from './streamProtocol';
import { ClientFrames, handshakeReply, OPCODE, serverFrame } from './webSocketFrames';

/** The page on the other end of the socket. */
export interface StreamClient {
  /** Bytes sent to the page that have not left this computer yet. */
  readonly backlog: number;
  send(message: string | Uint8Array): void;
  close(): void;
}

/** What the stream does with a page: hears its texts, and that it is gone. */
export interface StreamClientHandler {
  text(text: string): void;
  closed(): void;
}

export interface TableStreamServerDeps {
  readonly http: StreamHttpModule;
  readonly sha1Base64: (text: string) => string;
  readonly port: number;
  /** The page, asked for with every load. */
  page(): string;
  /** A page connected: the one before it, if any, was closed first. */
  connected(client: StreamClient): StreamClientHandler;
  onListenError(error: unknown): void;
}

const header = (request: StreamRequest, name: string): string => {
  const value = request.headers[name];
  return typeof value === 'string' ? value : '';
};

/**
 * Serves the table's page and its stream on this computer alone (127.0.0.1): a board reaches it
 * through its cable (`adb reverse`), where the page is `http://localhost`, which a browser takes
 * for secure and so offers its video decoder to. One page at a time is connected. Requests that
 * name another host, and sockets opened by a page of another origin, are refused: a web page open
 * in a browser on this computer could otherwise read the players' picture.
 */
export class TableStreamServer {
  private server: StreamHttpServer | null = null;
  /** The connected page; its handler is there once the stream has taken it, which may send to it meanwhile. */
  private current: { socket: StreamSocket; handler: StreamClientHandler | null } | null = null;
  private readonly encoder = new TextEncoder();

  constructor(private readonly deps: TableStreamServerDeps) {}

  start(): void {
    if (this.server) return;
    const server = this.deps.http.createServer((request, response) => {
      if (!this.local(request)) {
        response.writeHead(403, { 'Content-Type': 'text/plain' });
        response.end('Not from here');
        return;
      }
      // The page reads what follows a question mark itself
      if ((request.url ?? '').split('?')[0] !== '/') {
        response.writeHead(404, { 'Content-Type': 'text/plain' });
        response.end('Not found');
        return;
      }
      response.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
      response.end(this.deps.page());
    });
    server.on('error', (error) => this.deps.onListenError(error));
    server.on('upgrade', (request, socket) => this.upgrade(request, socket));
    server.listen(this.deps.port, '127.0.0.1', () => undefined);
    this.server = server;
  }

  stop(): void {
    this.drop();
    this.server?.close();
    this.server?.closeAllConnections?.();
    this.server = null;
  }

  private hosts(): string[] {
    return [`localhost:${this.deps.port}`, `127.0.0.1:${this.deps.port}`];
  }

  private local(request: StreamRequest): boolean {
    return this.hosts().includes(header(request, 'host'));
  }

  private upgrade(request: StreamRequest, socket: StreamSocket): void {
    const key = header(request, 'sec-websocket-key');
    const ownPage = this.hosts().some((host) => header(request, 'origin') === `http://${host}`);
    if (!this.local(request) || !ownPage || request.url !== '/stream' || key === '' || header(request, 'upgrade').toLowerCase() !== 'websocket') {
      socket.destroy();
      return;
    }
    this.drop();
    socket.setNoDelay(true);
    socket.write(handshakeReply(key, this.deps.sha1Base64));
    const frames = new ClientFrames(MAX_PAGE_MESSAGE_BYTES);
    const client: StreamClient = {
      get backlog(): number {
        return socket.writableLength;
      },
      send: (message) => {
        if (this.current?.socket !== socket) return;
        socket.write(typeof message === 'string' ? serverFrame(OPCODE.text, this.encoder.encode(message)) : serverFrame(OPCODE.binary, message));
      },
      close: () => this.end(socket),
    };
    const entry: { socket: StreamSocket; handler: StreamClientHandler | null } = { socket, handler: null };
    this.current = entry;
    entry.handler = this.deps.connected(client);
    socket.on('data', (chunk) => {
      for (const message of frames.push(chunk)) {
        if (message.kind === 'text') entry.handler?.text(message.text);
        else if (message.kind === 'ping') socket.write(serverFrame(OPCODE.pong, message.payload));
        else this.end(socket);
      }
    });
    socket.on('close', () => this.end(socket));
    socket.on('error', () => this.end(socket));
  }

  /** Lets go of `socket`, once: its page is told nothing more, and whoever followed it hears that it is gone. */
  private end(socket: StreamSocket): void {
    if (this.current?.socket !== socket) return;
    const { handler } = this.current;
    this.current = null;
    socket.destroy();
    handler?.closed();
  }

  private drop(): void {
    if (this.current) this.end(this.current.socket);
  }
}
