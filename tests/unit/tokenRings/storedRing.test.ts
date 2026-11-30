import { describe, expect, it } from 'vitest';
import { MAX_RING_OPENING } from '../../../src/app/tokenRings/ringStyles';
import { cleanRingName, DEFAULT_RING_OPENING, MAX_RING_NAME_LENGTH, parseStoredRing } from '../../../src/app/tokenRings/storedRing';

const RING = { id: 'ring-1', name: ' Runes ', kind: 'tint', imagePath: 'atlas-vtt/token-rings/runes.png', opening: 0.7 };

describe('a ring as its record file holds it', () => {
  it('reads a whole record, its name trimmed', () => {
    expect(parseStoredRing(RING)).toEqual({ ...RING, name: 'Runes' });
  });

  // The file is the vault's: a sync tool, a hand edit or a newer Atlas may have written it.
  it('reads no ring from a record it cannot draw', () => {
    expect(parseStoredRing(null)).toBeNull();
    expect(parseStoredRing({ ...RING, kind: 'animated' })).toBeNull();
    expect(parseStoredRing({ ...RING, imagePath: '' })).toBeNull();
    expect(parseStoredRing({ ...RING, name: '   ' })).toBeNull();
    expect(parseStoredRing({ ...RING, id: 7 })).toBeNull();
  });

  it('gives a ring without a usable opening the default, and holds one to what a ring can have', () => {
    expect(parseStoredRing({ ...RING, opening: 'wide' })?.opening).toBe(DEFAULT_RING_OPENING);
    expect(parseStoredRing({ ...RING, opening: 4 })?.opening).toBe(MAX_RING_OPENING);
  });

  it('takes no name longer than a ring may have', () => {
    expect(cleanRingName('x'.repeat(MAX_RING_NAME_LENGTH))).toHaveLength(MAX_RING_NAME_LENGTH);
    expect(cleanRingName('x'.repeat(MAX_RING_NAME_LENGTH + 1))).toBeNull();
  });
});
