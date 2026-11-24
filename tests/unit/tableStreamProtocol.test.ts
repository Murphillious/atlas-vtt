// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { framePairs } from '../../src/app/tableStream/framePairs';
import { decodeStreamFrame, encodeStreamFrame, parsePageNote } from '../../src/app/tableStream/streamProtocol';
import { tablePageHtml } from '../../src/app/tableStream/tablePage';

const half = (name: string): { name: string; close: ReturnType<typeof vi.fn> } => ({ name, close: vi.fn() });

describe('the table stream\'s frames', () => {
  it('come out of a message as they went in', () => {
    const frame = { n: 70_000, key: true, left: Uint8Array.from([1, 2, 3]), right: Uint8Array.from([9, 8]) };
    const message = encodeStreamFrame(frame);
    const read = decodeStreamFrame(message.buffer as ArrayBuffer);
    expect(read).toEqual(frame);
    expect(decodeStreamFrame(encodeStreamFrame({ ...frame, key: false, left: new Uint8Array(0) }).buffer as ArrayBuffer)).toMatchObject({ key: false, left: new Uint8Array(0), right: frame.right });
  });

  it('are none where the message is too short, of another kind, or lies about its left half', () => {
    expect(decodeStreamFrame(new ArrayBuffer(4))).toBeNull();
    const other = encodeStreamFrame({ n: 1, key: false, left: Uint8Array.from([1]), right: Uint8Array.from([2]) });
    other[0] = 7;
    expect(decodeStreamFrame(other.buffer as ArrayBuffer)).toBeNull();
    const lying = encodeStreamFrame({ n: 1, key: false, left: Uint8Array.from([1]), right: Uint8Array.from([2]) });
    new DataView(lying.buffer).setUint32(6, 500);
    expect(decodeStreamFrame(lying.buffer as ArrayBuffer)).toBeNull();
  });
});

describe('what a table page says', () => {
  it('is read where it is one of the page\'s notes', () => {
    expect(parsePageNote('{"t":"key"}')).toEqual({ t: 'key' });
    expect(parsePageNote('{"t":"shown","n":12}')).toEqual({ t: 'shown', n: 12 });
    expect(parsePageNote(JSON.stringify({ t: 'error', message: 'x'.repeat(900) }))).toEqual({ t: 'error', message: 'x'.repeat(500) });
  });

  it('is nothing otherwise', () => {
    for (const text of ['', 'key', '[]', 'null', '{"t":"shown"}', '{"t":"shown","n":-1}', '{"t":"shown","n":1.5}', '{"t":"shown","n":"1"}', '{"t":"error"}', '{"t":"else"}', `{"t":"key","pad":"${'x'.repeat(5000)}"}`]) {
      expect(parsePageNote(text)).toBeNull();
    }
  });
});

describe('the two halves of a frame', () => {
  it('are shown only together, and let go after', () => {
    const show = vi.fn();
    const pairs = framePairs(show);
    const left = half('l1');
    const right = half('r1');
    pairs.add(1, 'left', left);
    expect(show).not.toHaveBeenCalled();
    pairs.add(1, 'right', right);
    expect(show).toHaveBeenCalledExactlyOnceWith(1, left, right);
    expect(left.close).toHaveBeenCalledTimes(1);
    expect(right.close).toHaveBeenCalledTimes(1);
  });

  it('never show a half beside the other half of another frame', () => {
    const show = vi.fn();
    const pairs = framePairs(show);
    const stale = half('l1');
    pairs.add(1, 'left', stale);
    pairs.add(2, 'right', half('r2'));
    expect(show).not.toHaveBeenCalled();
    pairs.add(2, 'left', half('l2'));
    expect(show.mock.calls.map(([n]) => n)).toEqual([2]);
    // Frame 1 waited in vain: its half is let go, and its partner is too when it comes late
    expect(stale.close).toHaveBeenCalledTimes(1);
    const late = half('r1');
    pairs.add(1, 'right', late);
    expect(late.close).toHaveBeenCalledTimes(1);
    expect(show).toHaveBeenCalledTimes(1);
  });

  it('are let go when the page starts over, and even where showing them throws', () => {
    const waiting = half('l5');
    const pairs = framePairs(() => {
      throw new Error('no canvas');
    });
    pairs.add(5, 'left', waiting);
    pairs.clear();
    expect(waiting.close).toHaveBeenCalledTimes(1);
    const left = half('l6');
    const right = half('r6');
    pairs.add(6, 'left', left);
    expect(() => pairs.add(6, 'right', right)).toThrow('no canvas');
    expect(left.close).toHaveBeenCalledTimes(1);
    expect(right.close).toHaveBeenCalledTimes(1);
  });
});

describe('the table\'s page', () => {
  it('carries its own code: a script that parses, with the frame format and the pairing written into it', () => {
    const html = tablePageHtml();
    const script = /<script>([\s\S]*)<\/script>/.exec(html)?.[1] ?? '';
    expect(html.startsWith('<!doctype html>')).toBe(true);
    expect(script).toContain('framePairs:');
    expect(script).toContain('decodeStreamFrame:');
    // Parsed, not run: the page's code is whole and names nothing a parser could not resolve
    expect(() => new Function(script)).not.toThrow();
  });
});

describe('a frame with a half left out', () => {
  it('travels with that half empty', () => {
    const frame = { n: 9, key: false, left: new Uint8Array(0), right: Uint8Array.from([4, 5]) };
    expect(decodeStreamFrame(encodeStreamFrame(frame).buffer as ArrayBuffer)).toEqual(frame);
  });
});

describe('a finger a table page tells of', () => {
  it('is read with its kind, its number and its places on the picture', () => {
    expect(parsePageNote('{"t":"p","k":"d","id":0,"pts":[0.25,0.5]}')).toEqual({ t: 'pointer', kind: 'down', id: 0, places: [{ x: 0.25, y: 0.5 }] });
    expect(parsePageNote('{"t":"p","k":"m","id":3,"pts":[0.1,0.2,0.3,0.4]}')).toEqual({ t: 'pointer', kind: 'move', id: 3, places: [{ x: 0.1, y: 0.2 }, { x: 0.3, y: 0.4 }] });
    expect(parsePageNote('{"t":"p","k":"u","id":1,"pts":[1.02,-0.01]}')).toMatchObject({ kind: 'up', places: [{ x: 1.02, y: -0.01 }] });
    expect(parsePageNote('{"t":"p","k":"c","id":1,"pts":[]}')).toEqual({ t: 'pointer', kind: 'cancel', id: 1, places: [] });
  });

  it('is nothing where its note is not what a page sends', () => {
    const places = (count: number): string => JSON.stringify(Array.from({ length: count }, () => 0.5));
    for (const text of [
      '{"t":"p","k":"x","id":0,"pts":[0,0]}',
      '{"t":"p","k":"constructor","id":0,"pts":[0,0]}',
      '{"t":"p","k":"d","id":-1,"pts":[0,0]}',
      '{"t":"p","k":"d","id":16,"pts":[0,0]}',
      '{"t":"p","k":"d","id":0.5,"pts":[0,0]}',
      '{"t":"p","k":"d","id":0,"pts":[0]}',
      '{"t":"p","k":"d","id":0,"pts":[]}',
      '{"t":"p","k":"d","id":0}',
      '{"t":"p","k":"m","id":0,"pts":[0,"1"]}',
      '{"t":"p","k":"m","id":0,"pts":[0,null]}',
      '{"t":"p","k":"m","id":0,"pts":[9,0]}',
      '{"t":"p","k":"m","id":0,"pts":[0,-3]}',
      `{"t":"p","k":"m","id":0,"pts":${places(66)}}`,
    ]) {
      expect(parsePageNote(text), text).toBeNull();
    }
    expect(parsePageNote(`{"t":"p","k":"m","id":0,"pts":${places(64)}}`)).toMatchObject({ kind: 'move' });
  });
});

describe('the pencil a table page taps', () => {
  it('is read as on, off or an ink, and nothing else', () => {
    expect(parsePageNote('{"t":"pencil","on":true}')).toEqual({ t: 'pencil', on: true });
    expect(parsePageNote('{"t":"ink","ink":"#e93147"}')).toEqual({ t: 'ink', ink: '#e93147' });
    for (const text of ['{"t":"pencil"}', '{"t":"pencil","on":"yes"}', '{"t":"ink","ink":"red"}', '{"t":"ink","ink":"#E93147ff"}', '{"t":"ink"}']) expect(parsePageNote(text)).toBeNull();
  });
});
