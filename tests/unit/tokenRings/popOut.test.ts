import { describe, expect, it } from 'vitest';
import { cropReset, popOutPlacement, TOKEN_CROP_FRACTION, tokenCropPlacement } from '../../../src/app/packages/components/asset-manager/token-creator/cropMath';
import { popOutField, savedPopOut } from '../../../src/app/packages/components/asset-manager/token-creator/saveEditedPreview';
import { portraitRing } from '../../../src/app/packages/components/shared/tokenPortraitRing';
import { newPopOut, POP_OUT_BLEED, readPopOut, samePopOut } from '../../../src/app/tokenRings/popOut';

describe('pop-out tokens', () => {
  // What the creator's well shows is what a pop-out token keeps: its crop circle is the token's disc.
  it('keeps the whole well of the creator around its crop circle', () => {
    expect(POP_OUT_BLEED * TOKEN_CROP_FRACTION).toBeCloseTo(1);
    expect(newPopOut()).toEqual({ zone: 'top-half', bleed: POP_OUT_BLEED });
  });

  it('places the image in the well as the card shows it', () => {
    expect(popOutPlacement(1, { x: 0, y: 0 })).toEqual({ centerX: 0.5, centerY: 0.5, width: 1 });
    const moved = popOutPlacement(1.5, { x: 0.1, y: -0.2 });
    expect(moved.centerX).toBeCloseTo(0.6);
    expect(moved.centerY).toBeCloseTo(0.3);
    expect(moved.width).toBeCloseTo(1.5);
  });

  it('shows in its disc what a cropped token of the same placement shows', () => {
    const cropped = tokenCropPlacement(1.2, { x: 0.05, y: 0.1 });
    const whole = popOutPlacement(1.2, { x: 0.05, y: 0.1 });
    // The disc is the middle 1 / bleed of the pop-out image
    expect((whole.centerX - 0.5) * POP_OUT_BLEED + 0.5).toBeCloseTo(cropped.centerX);
    expect((whole.centerY - 0.5) * POP_OUT_BLEED + 0.5).toBeCloseTo(cropped.centerY);
    expect(whole.width * POP_OUT_BLEED).toBeCloseTo(cropped.width);
  });

  it('opens a stored pop-out token filling the well, a stored cropped one fitting the circle', () => {
    expect(cropReset({ file: null, showRing: true, popOut: true }).imageScale).toBe(1);
    expect(cropReset({ file: null, showRing: true }).imageScale).toBe(TOKEN_CROP_FRACTION);
  });

  it('reaches to the middle unless the token says how far', () => {
    expect(readPopOut({ zone: 'top-half', bleed: 1.25 })).toEqual({ zone: 'top-half', bleed: 1.25 });
    expect(readPopOut({ zone: 'top-half', bleed: 1.25, reach: 0.8 })?.reach).toBe(0.8);
    expect(readPopOut({ zone: 'top-half', bleed: 1.25, reach: 7 })?.reach).toBe(1);
    expect(readPopOut({ zone: 'top-half', bleed: 1.25, reach: 0 })?.reach).toBe(0.25);
    expect(readPopOut({ zone: 'top-half', bleed: 1.25, reach: 'low' })).toEqual({ zone: 'top-half', bleed: 1.25 });
  });

  it('saves the reach the card was set to, and none for the middle', () => {
    expect(savedPopOut({ showRing: true, popOut: true, popOutReach: 0.85 })).toEqual({ zone: 'top-half', bleed: POP_OUT_BLEED, reach: 0.85 });
    expect(savedPopOut({ showRing: true, popOut: true, popOutReach: 0.5 })).toEqual(newPopOut());
    expect(samePopOut(newPopOut(0.85), newPopOut())).toBe(false);
  });

  it('tells a portrait where its art over the ring ends', () => {
    expect(portraitRing(undefined, newPopOut())?.popOut?.reach).toBe('50.00%');
    expect(portraitRing(undefined, newPopOut(0.85))?.popOut?.reach).toBe('85.00%');
  });

  it('saves a pop-out only on a token with a ring', () => {
    expect(savedPopOut({ showRing: true, popOut: true })).toEqual(newPopOut());
    expect(savedPopOut({ showRing: false, popOut: true })).toBeUndefined();
    expect(popOutField({ showRing: true })).toEqual({});
  });

  // A token's pop-out comes from a map file or a record file: anything may stand there.
  it('reads no pop-out it cannot draw', () => {
    expect(readPopOut(undefined)).toBeUndefined();
    expect(readPopOut({ zone: 'left-half', bleed: 1.25 })).toBeUndefined();
    expect(readPopOut({ zone: 'top-half', bleed: 1 })).toBeUndefined();
    expect(readPopOut({ zone: 'top-half', bleed: Number.NaN })).toBeUndefined();
    expect(readPopOut({ zone: 'top-half', bleed: 50 })?.bleed).toBe(3);
    expect(samePopOut(readPopOut({ zone: 'top-half', bleed: 1.25 }), newPopOut())).toBe(true);
    expect(samePopOut(undefined, newPopOut())).toBe(false);
  });

  it('lays the larger image over the portrait so its disc is the ring\'s opening', () => {
    const classic = portraitRing(undefined, newPopOut()).popOut;
    // The classic disc is 90 % of the portrait; the image 1.25 times that, centred
    expect(classic).toEqual({ bleed: '1.25', inset: `${((1 - 0.9 * 1.25) / 2 * 100).toFixed(2)}%`, reach: '50.00%' });
    expect(portraitRing(undefined).popOut).toBeUndefined();
  });
});
