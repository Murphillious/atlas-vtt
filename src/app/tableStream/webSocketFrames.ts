/**
 * The server's side of a WebSocket (RFC 6455), as far as the table stream needs it: the reply to
 * the opening handshake, frames to send, and the messages in what a page sends. Pure: the bytes
 * come and go through whoever holds the socket.
 */

const HANDSHAKE_GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';

export const OPCODE = { continuation: 0, text: 1, binary: 2, close: 8, ping: 9, pong: 10 } as const;
type SentOpcode = typeof OPCODE.text | typeof OPCODE.binary | typeof OPCODE.close | typeof OPCODE.pong;

/** The reply that turns an HTTP request with `key` (its `Sec-WebSocket-Key`) into a WebSocket; `sha1Base64` hashes a text. */
export function handshakeReply(key: string, sha1Base64: (text: string) => string): string {
  return ['HTTP/1.1 101 Switching Protocols', 'Upgrade: websocket', 'Connection: Upgrade', `Sec-WebSocket-Accept: ${sha1Base64(key + HANDSHAKE_GUID)}`, '', ''].join('\r\n');
}

/** One whole message as a frame a server sends: never masked, never split. */
export function serverFrame(opcode: SentOpcode, payload: Uint8Array): Uint8Array {
  const length = payload.length;
  const head = length < 126 ? 2 : length < 65536 ? 4 : 10;
  const frame = new Uint8Array(head + length);
  const view = new DataView(frame.buffer);
  frame[0] = 0x80 | opcode;
  if (head === 2) frame[1] = length;
  else if (head === 4) {
    frame[1] = 126;
    view.setUint16(2, length);
  } else {
    frame[1] = 127;
    view.setUint32(2, Math.floor(length / 2 ** 32));
    view.setUint32(6, length >>> 0);
  }
  frame.set(payload, head);
  return frame;
}

/** What a client sent: a text, a ping to answer with its payload, its goodbye, or something this server ends the connection over. */
export type ClientMessage =
  | { readonly kind: 'text'; readonly text: string }
  | { readonly kind: 'ping'; readonly payload: Uint8Array }
  | { readonly kind: 'close' }
  | { readonly kind: 'refused'; readonly reason: string };

/**
 * Reads a client's frames out of the bytes as they arrive, in pieces of any size. A client's
 * frames are masked; a message may come split over several. Messages are texts of at most
 * `limit` bytes: a longer one, a binary one or an unmasked frame is refused, after which nothing
 * more is read.
 */
export class ClientFrames {
  private pending = new Uint8Array(0);
  private parts: Uint8Array[] = [];
  private partsLength = 0;
  private done = false;

  constructor(private readonly limit: number) {}

  push(chunk: Uint8Array): ClientMessage[] {
    if (this.done) return [];
    const joined = new Uint8Array(this.pending.length + chunk.length);
    joined.set(this.pending);
    joined.set(chunk, this.pending.length);
    this.pending = joined;
    const messages: ClientMessage[] = [];
    for (;;) {
      const message = this.next();
      if (message === 'more') break;
      if (message === null) continue;
      messages.push(message);
      if (message.kind === 'refused' || message.kind === 'close') {
        this.done = true;
        break;
      }
    }
    return messages;
  }

  /** The next message; null for a frame that completes none; 'more' while the next frame has not arrived whole. */
  private next(): ClientMessage | null | 'more' {
    const bytes = this.pending;
    if (bytes.length < 2) return 'more';
    const first = bytes[0] ?? 0;
    const second = bytes[1] ?? 0;
    const final = (first & 0x80) !== 0;
    const opcode = first & 0x0f;
    if ((second & 0x80) === 0) return { kind: 'refused', reason: 'a frame without a mask' };
    let length = second & 0x7f;
    let head = 2;
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    if (length === 126) {
      if (bytes.length < 4) return 'more';
      length = view.getUint16(2);
      head = 4;
    } else if (length === 127) {
      if (bytes.length < 10) return 'more';
      if (view.getUint32(2) !== 0) return { kind: 'refused', reason: 'a frame too long' };
      length = view.getUint32(6);
      head = 10;
    }
    if (length > this.limit) return { kind: 'refused', reason: 'a frame too long' };
    if (bytes.length < head + 4 + length) return 'more';
    const mask = bytes.subarray(head, head + 4);
    const payload = new Uint8Array(length);
    for (let index = 0; index < length; index++) payload[index] = (bytes[head + 4 + index] ?? 0) ^ (mask[index % 4] ?? 0);
    this.pending = bytes.subarray(head + 4 + length);

    if (opcode === OPCODE.close) return { kind: 'close' };
    if (opcode === OPCODE.ping) return { kind: 'ping', payload };
    if (opcode === OPCODE.pong) return null;
    if (opcode === OPCODE.binary) return { kind: 'refused', reason: 'a binary message' };
    if (opcode !== OPCODE.text && opcode !== OPCODE.continuation) return { kind: 'refused', reason: 'an unknown frame' };
    if ((opcode === OPCODE.continuation) === (this.parts.length === 0)) return { kind: 'refused', reason: 'frames out of order' };
    this.parts.push(payload);
    this.partsLength += payload.length;
    if (this.partsLength > this.limit) return { kind: 'refused', reason: 'a message too long' };
    if (!final) return null;
    const whole = new Uint8Array(this.partsLength);
    let at = 0;
    for (const part of this.parts) {
      whole.set(part, at);
      at += part.length;
    }
    this.parts = [];
    this.partsLength = 0;
    return { kind: 'text', text: new TextDecoder().decode(whole) };
  }
}
