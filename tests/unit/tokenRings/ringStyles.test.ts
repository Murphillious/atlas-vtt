import { afterEach, describe, expect, it, vi } from 'vitest';
import { portraitRing } from '../../../src/app/packages/components/shared/tokenPortraitRing';
import { framedArtDiameter, getTokenRingOuterDiameter, tokenArtBox } from '../../../src/app/pixi/token-renderer/tokenRingMetrics';
import { onRingStylesChange, ringStyleOf, ringStyles, setUserRingStyles } from '../../../src/app/tokenRings/ringStyleRegistry';
import { BUILT_IN_RING_PREFIX, builtInRingStyles, CLASSIC_RING_ID, MAX_RING_OPENING, MIN_RING_OPENING, readRingOpening, ringArtShare, type RingStyle } from '../../../src/app/tokenRings/ringStyles';

const USER_RING: RingStyle = { id: 'ring-user-1', name: 'Runes', kind: 'fixed', image: 'blob:runes', opening: 0.7 };

afterEach(() => setUserRingStyles([]));

describe('ring styles', () => {
  // Tokens store these ids: a renamed one would leave its tokens with the classic ring.
  it('keeps the ids of the built-in rings', () => {
    expect(builtInRingStyles().map((style) => style.id)).toEqual([
      'builtin:classic', 'builtin:band', 'builtin:meander', 'builtin:beaded',
      'builtin:metallic', 'builtin:flaming', 'builtin:wispy', 'builtin:smokey', 'builtin:stone',
      'builtin:gilded-meander', 'builtin:bronze-beaded',
    ]);
    expect(builtInRingStyles().every((style) => style.id.startsWith(BUILT_IN_RING_PREFIX))).toBe(true);
  });

  it('gives the classic ring no opening, so its tokens keep the geometry they had', () => {
    const classic = ringStyleOf(undefined);
    expect(classic.id).toBe(CLASSIC_RING_ID);
    expect(classic.opening).toBeUndefined();
    expect(ringArtShare(classic)).toBeNull();
    expect(framedArtDiameter(70, 4, null)).toBe(70);
    expect(tokenArtBox(70, 4, true, 400, 400)).toEqual({ width: 70, height: 70 });
  });

  it('draws a token whose ring is gone in the classic ring', () => {
    expect(ringStyleOf('ring-deleted').id).toBe(CLASSIC_RING_ID);
  });

  it('fits the art into the opening of a ring whose outer edge stays the token ring\'s', () => {
    const meander = ringStyleOf('builtin:meander');
    const share = ringArtShare(meander);
    expect(share).toBeCloseTo(0.76 * 1.03);
    const outer = getTokenRingOuterDiameter(70, 4);
    expect(framedArtDiameter(70, 4, share)).toBeCloseTo(outer * 0.76 * 1.03);
    expect(framedArtDiameter(70, 4, share)).toBeLessThan(70);
  });

  it('reads an opening only within what a ring can have', () => {
    expect(readRingOpening(0.1)).toBe(MIN_RING_OPENING);
    expect(readRingOpening(2)).toBe(MAX_RING_OPENING);
    expect(readRingOpening(Number.NaN)).toBeUndefined();
    expect(readRingOpening('0.8')).toBeUndefined();
  });

  it('lists the user\'s rings after Atlas\' own and tells listeners when they change', () => {
    const heard = vi.fn();
    const stop = onRingStylesChange(heard);
    setUserRingStyles([USER_RING]);
    expect(heard).toHaveBeenCalledTimes(1);
    expect(ringStyles().at(-1)).toEqual(USER_RING);
    expect(ringStyleOf(USER_RING.id)).toEqual(USER_RING);
    stop();
    setUserRingStyles([]);
    expect(heard).toHaveBeenCalledTimes(1);
  });
});

describe('portrait rings', () => {
  it('leaves the classic ring to the stylesheet', () => {
    expect(portraitRing(undefined)).toEqual({ styleId: CLASSIC_RING_ID, fixed: false, image: undefined, artInset: undefined, popOut: undefined });
  });

  it('names a built-in ring by its id, sets its image and insets the art to its opening', () => {
    const ring = portraitRing('builtin:gilded-meander');
    expect(ring.styleId).toBe('builtin:gilded-meander');
    expect(ring.fixed).toBe(true);
    expect(ring.image).toBe(`url("${ringStyleOf('builtin:gilded-meander').image}")`);
    expect(ring.artInset).toBe(`${((1 - 0.76 * 1.03) / 2 * 100).toFixed(2)}%`);
  });

  it('sets the image of a ring the user added', () => {
    setUserRingStyles([USER_RING]);
    expect(portraitRing(USER_RING.id).image).toBe('url("blob:runes")');
  });
});
