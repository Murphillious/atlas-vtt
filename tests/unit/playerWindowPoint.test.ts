import { describe, expect, it } from 'vitest';
import { playerWindowWorldPoint } from '../../src/app/services/playerWindowPoint';
import type { PlayerFrame } from '../../src/app/types/playerFrame';

/** A frame of a window `width` × `height` points, at `resolution` pixels a point. */
function frame(width: number, height: number, changes: Partial<PlayerFrame> = {}): PlayerFrame {
  const resolution = changes.resolution ?? 1;
  return { width: width * resolution, height: height * resolution, resolution, antialias: false, centerX: 0, centerY: 0, scale: 1, ...changes };
}

/** Where the frame's camera puts a world point in the window, the canvas centred on `centre` (`applyCamera`, then the canvas' own place). */
function onGlass(world: { x: number; y: number }, centre: { x: number; y: number }, of: PlayerFrame, cover = 1): { x: number; y: number } {
  return { x: centre.x + (world.x - of.centerX) * of.scale * cover, y: centre.y + (world.y - of.centerY) * of.scale * cover };
}

const CENTRE = { x: 960, y: 540 };
const BOX = { width: 1920, height: 1080 };

describe('the place on the map under a point of the player window', () => {
  it('is the frame\'s centre in the middle of the canvas', () => {
    const shown = frame(1920, 1080, { centerX: 400, centerY: -250, scale: 0.5 });
    expect(playerWindowWorldPoint(CENTRE, CENTRE, BOX, shown, 0)).toEqual({ x: 400, y: -250 });
  });

  it('undoes the frame\'s camera for a point beside the middle', () => {
    const shown = frame(1920, 1080, { centerX: 400, centerY: 300, scale: 2 });
    const world = { x: 520.5, y: 180.25 };
    const point = playerWindowWorldPoint(onGlass(world, CENTRE, shown), CENTRE, BOX, shown, 0);
    expect(point?.x).toBeCloseTo(world.x);
    expect(point?.y).toBeCloseTo(world.y);
  });

  it('does not depend on the frame\'s pixels to a point: a retina window maps as any other', () => {
    const shown = frame(1920, 1080, { resolution: 2, centerX: 100, centerY: 100, scale: 1.5 });
    expect(playerWindowWorldPoint({ x: 960 + 150, y: 540 - 75 }, CENTRE, BOX, shown, 0)).toEqual({ x: 200, y: 50 });
  });

  it('follows a frame of fewer pixels than the window, which the canvas scales up to cover it', () => {
    // Half the window's points each way: the canvas shows every frame point two CSS pixels wide
    const shown = frame(960, 540, { centerX: 0, centerY: 0, scale: 1 });
    expect(playerWindowWorldPoint({ x: 960 + 200, y: 540 + 100 }, CENTRE, BOX, shown, 0)).toEqual({ x: 100, y: 50 });
  });

  it('covers by the larger of the two fits, as `object-fit: cover` does', () => {
    // A held shape a little narrower than the window: the width decides, the height is cropped
    const shown = frame(960, 600, { scale: 1 });
    const point = playerWindowWorldPoint({ x: 960 + 200, y: 540 + 100 }, CENTRE, BOX, shown, 0);
    expect(point).toEqual({ x: 100, y: 50 });
  });

  it('turns with a table TV: a quarter turn swaps the axes about the window\'s middle', () => {
    // The canvas' box is the window as players see it, its sides swapped
    const sideways = { width: 1080, height: 1920 };
    const shown = frame(1080, 1920, { centerX: 0, centerY: 0, scale: 1 });
    // Turned 90° clockwise, the map's +x runs down the screen and its +y to the left
    const at = (client: { x: number; y: number }, box: typeof BOX, of: PlayerFrame, turn: number): number[] => {
      const point = playerWindowWorldPoint(client, CENTRE, box, of, turn);
      // Rounded, so a zero has no sign
      return [Math.round(point?.x ?? Number.NaN) + 0, Math.round(point?.y ?? Number.NaN) + 0];
    };
    expect(at({ x: 960, y: 540 + 100 }, sideways, shown, 90)).toEqual([100, 0]);
    expect(at({ x: 960 - 100, y: 540 }, sideways, shown, 90)).toEqual([0, 100]);
    expect(at({ x: 960 - 100, y: 540 }, BOX, frame(1920, 1080), 180)).toEqual([100, 0]);
    expect(at({ x: 960, y: 540 - 100 }, sideways, shown, 270)).toEqual([100, 0]);
  });

  it('has no place for a frame or a box without a size', () => {
    expect(playerWindowWorldPoint(CENTRE, CENTRE, BOX, frame(0, 1080), 0)).toBeNull();
    expect(playerWindowWorldPoint(CENTRE, CENTRE, { width: 0, height: 0 }, frame(1920, 1080), 0)).toBeNull();
    expect(playerWindowWorldPoint(CENTRE, CENTRE, BOX, frame(1920, 1080, { scale: 0 }), 0)).toBeNull();
  });
});
