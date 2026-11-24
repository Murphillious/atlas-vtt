import { describe, expect, it } from 'vitest';
import { topTokenAt, type TokenDisc } from '../../src/app/pixi/playerTokenAt';

const disc = (id: string, x: number, y: number, order: number, radius = 35): TokenDisc => ({ id, x, y, radius, order });

describe('the token under a point of the players\' frame', () => {
  it('is the one whose disc holds the point, and none beside every token', () => {
    const discs = [disc('ogre', 100, 100, 0), disc('bear', 300, 100, 1)];
    expect(topTokenAt(discs, 110, 90)).toBe('ogre');
    expect(topTokenAt(discs, 300, 134)).toBe('bear');
    expect(topTokenAt(discs, 200, 100)).toBeNull();
  });

  it('ends at the disc\'s edge', () => {
    const discs = [disc('ogre', 100, 100, 0)];
    expect(topTokenAt(discs, 135, 100)).toBe('ogre');
    expect(topTokenAt(discs, 135.5, 100)).toBeNull();
    // The corner of the token's square is outside its disc
    expect(topTokenAt(discs, 130, 130)).toBeNull();
  });

  it('is the one drawn on top of a pile, whichever comes first in the list', () => {
    expect(topTokenAt([disc('under', 100, 100, 2), disc('top', 105, 100, 7)], 102, 100)).toBe('top');
    expect(topTokenAt([disc('top', 105, 100, 7), disc('under', 100, 100, 2)], 102, 100)).toBe('top');
  });

  it('takes a large token by its own radius', () => {
    expect(topTokenAt([disc('giant', 200, 200, 0, 105)], 290, 200)).toBe('giant');
  });

  it('finds none among no tokens', () => {
    expect(topTokenAt([], 0, 0)).toBeNull();
  });
});
