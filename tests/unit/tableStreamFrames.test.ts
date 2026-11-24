import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { ClientFrames, handshakeReply, OPCODE, serverFrame } from '../../src/app/tableStream/webSocketFrames';

const sha1Base64 = (text: string): string => createHash('sha1').update(text).digest('base64');
const bytes = (...values: number[]): Uint8Array => Uint8Array.from(values);
const text = (value: string): Uint8Array => new TextEncoder().encode(value);

/** A client's frame: masked, as a browser sends it. */
function clientFrame(opcode: number, payload: Uint8Array, final = true, mask = [0x37, 0xfa, 0x21, 0x3d]): Uint8Array {
  const head = payload.length < 126 ? [0x80 | payload.length] : [0x80 | 126, payload.length >> 8, payload.length & 0xff];
  return bytes((final ? 0x80 : 0) | opcode, ...head, ...mask, ...payload.map((byte, index) => byte ^ (mask[index % 4] ?? 0)));
}

describe('the table stream\'s WebSocket', () => {
  it('answers the opening handshake as the RFC\'s example does', () => {
    expect(handshakeReply('dGhlIHNhbXBsZSBub25jZQ==', sha1Base64)).toContain('Sec-WebSocket-Accept: s3pPLMBiTxaQ9kYGzzhZRbK+xOo=\r\n');
    expect(handshakeReply('dGhlIHNhbXBsZSBub25jZQ==', sha1Base64).endsWith('\r\n\r\n')).toBe(true);
  });

  it('frames what it sends unmasked, with the length the payload needs', () => {
    expect([...serverFrame(OPCODE.text, text('Hello'))]).toEqual([0x81, 0x05, 0x48, 0x65, 0x6c, 0x6c, 0x6f]);
    const medium = serverFrame(OPCODE.binary, new Uint8Array(300));
    expect([...medium.subarray(0, 4)]).toEqual([0x82, 126, 0x01, 0x2c]);
    expect(medium.length).toBe(304);
    const large = serverFrame(OPCODE.binary, new Uint8Array(70_000));
    expect([...large.subarray(0, 10)]).toEqual([0x82, 127, 0, 0, 0, 0, 0, 0x01, 0x11, 0x70]);
    expect(large.length).toBe(70_010);
  });

  it('reads a masked text, the RFC\'s example', () => {
    const frames = new ClientFrames(1024);
    expect(frames.push(bytes(0x81, 0x85, 0x37, 0xfa, 0x21, 0x3d, 0x7f, 0x9f, 0x4d, 0x51, 0x58))).toEqual([{ kind: 'text', text: 'Hello' }]);
  });

  it('reads messages that arrive in pieces, several at once, and split over frames', () => {
    const frames = new ClientFrames(1024);
    const one = clientFrame(OPCODE.text, text('{"t":"key"}'));
    expect(frames.push(one.subarray(0, 3))).toEqual([]);
    expect(frames.push(one.subarray(3))).toEqual([{ kind: 'text', text: '{"t":"key"}' }]);

    const two = new Uint8Array([...clientFrame(OPCODE.text, text('a')), ...clientFrame(OPCODE.text, text('b'))]);
    expect(frames.push(two).map((message) => (message.kind === 'text' ? message.text : message.kind))).toEqual(['a', 'b']);

    expect(frames.push(clientFrame(OPCODE.text, text('Hel'), false))).toEqual([]);
    expect(frames.push(clientFrame(OPCODE.continuation, text('lo')))).toEqual([{ kind: 'text', text: 'Hello' }]);

    const long = 'x'.repeat(200);
    expect(frames.push(clientFrame(OPCODE.text, text(long)))).toEqual([{ kind: 'text', text: long }]);
  });

  it('hands a ping back to be answered and hears a goodbye', () => {
    const frames = new ClientFrames(1024);
    expect(frames.push(clientFrame(OPCODE.ping, text('hi')))).toEqual([{ kind: 'ping', payload: text('hi') }]);
    expect(frames.push(clientFrame(OPCODE.close, new Uint8Array(0)))).toEqual([{ kind: 'close' }]);
    expect(frames.push(clientFrame(OPCODE.text, text('late')))).toEqual([]);
  });

  it('refuses what a page has no business sending, and reads nothing after', () => {
    const refused = (chunk: Uint8Array, limit = 64): string => new ClientFrames(limit).push(chunk)[0]?.kind ?? 'nothing';
    expect(refused(bytes(0x81, 0x05, 0x48, 0x65, 0x6c, 0x6c, 0x6f))).toBe('refused');
    expect(refused(clientFrame(OPCODE.binary, bytes(1, 2, 3)))).toBe('refused');
    expect(refused(clientFrame(OPCODE.text, text('x'.repeat(100))))).toBe('refused');
    expect(refused(clientFrame(OPCODE.continuation, text('orphan')))).toBe('refused');
    expect(refused(bytes(0x81, 0x80 | 127, 0, 0, 0, 1, 0, 0, 0, 0))).toBe('refused');
    const frames = new ClientFrames(8);
    expect(frames.push(clientFrame(OPCODE.text, text('12345'), false))).toEqual([]);
    expect(frames.push(clientFrame(OPCODE.continuation, text('67890')))[0]?.kind).toBe('refused');
    expect(frames.push(clientFrame(OPCODE.text, text('a')))).toEqual([]);
  });
});
