import { isDesktopApp } from '../platform/desktopOnly';

/** A socket of Node's `net`, as far as the stream writes and reads it. */
export interface StreamSocket {
  /** Bytes written and not yet sent. */
  readonly writableLength: number;
  write(data: string | Uint8Array): boolean;
  on(event: 'data', listener: (chunk: Uint8Array) => void): unknown;
  on(event: 'close' | 'error', listener: () => void): unknown;
  setNoDelay(on: boolean): unknown;
  destroy(): void;
}

export interface StreamRequest {
  readonly url?: string;
  readonly headers: Record<string, string | string[] | undefined>;
}

export interface StreamResponse {
  writeHead(status: number, headers: Record<string, string>): unknown;
  end(body?: string): void;
}

export interface StreamHttpServer {
  listen(port: number, host: string, listener: () => void): unknown;
  on(event: 'error', listener: (error: unknown) => void): unknown;
  on(event: 'upgrade', listener: (request: StreamRequest, socket: StreamSocket) => void): unknown;
  close(): unknown;
  closeAllConnections?(): void;
}

export interface StreamHttpModule {
  createServer(handler: (request: StreamRequest, response: StreamResponse) => void): StreamHttpServer;
}

interface CryptoModule {
  createHash(algorithm: 'sha1'): { update(text: string): { digest(encoding: 'base64'): string } };
}

/** A module of Node in the desktop app, where it has the function `has`; null anywhere else. */
function nodeModule<Module>(win: Window, name: string, has: string): Module | null {
  if (!isDesktopApp()) return null;
  try {
    const load: unknown = Reflect.get(win, 'require');
    const loaded: unknown = typeof load === 'function' ? Reflect.apply(load, win, [name]) : null;
    return typeof loaded === 'object' && loaded !== null && typeof Reflect.get(loaded, has) === 'function' ? (loaded as Module) : null;
  } catch {
    return null;
  }
}

/** Node's `http` with the connections it hands over for a WebSocket; null outside the desktop app. */
export function streamHttpOf(win: Window): StreamHttpModule | null {
  return nodeModule<StreamHttpModule>(win, 'http', 'createServer');
}

/** The SHA-1 of a text in base64, which the WebSocket handshake answers with; null outside the desktop app. */
export function sha1Base64Of(win: Window): ((text: string) => string) | null {
  const crypto = nodeModule<CryptoModule>(win, 'crypto', 'createHash');
  return crypto === null ? null : (text) => crypto.createHash('sha1').update(text).digest('base64');
}

interface ChildProcessModule {
  execFile(file: string, args: readonly string[], options: { timeout: number; windowsHide: boolean }, done: (error: unknown, stdout: string, stderr: string) => void): unknown;
}

/**
 * Runs a program with its arguments, without a shell, and gives what it said within `timeoutMs`;
 * null outside the desktop app. One that is not there, fails or takes too long ended badly.
 */
export function runProgramOf(win: Window, timeoutMs: number): ((file: string, args: readonly string[]) => Promise<{ ok: boolean; output: string }>) | null {
  const processes = nodeModule<ChildProcessModule>(win, 'child_process', 'execFile');
  if (processes === null) return null;
  return (file, args) => new Promise((resolve) => {
    try {
      processes.execFile(file, args, { timeout: timeoutMs, windowsHide: true }, (error, stdout, stderr) => {
        resolve({ ok: error === null || error === undefined, output: `${stdout}${stderr}` });
      });
    } catch {
      resolve({ ok: false, output: '' });
    }
  });
}

/** The user's home folder, where a program they installed may lie; null outside the desktop app. */
export function homeFolderOf(win: Window): string | null {
  const os = nodeModule<{ homedir(): string }>(win, 'os', 'homedir');
  try {
    return os?.homedir() ?? null;
  } catch {
    return null;
  }
}
