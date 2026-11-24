// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import type { LiveDrawing } from '../../src/app/annotations/madeDrawing';
import { MAX_PLAYER_STROKE_POINTS, type DrawLook } from '../../src/app/online/protocol/draw';
import { isTableStore } from '../../src/app/services/PlayerWindowDrags';
import { PlayerWindowStrokes, TABLE_AUTHOR } from '../../src/app/services/PlayerWindowStrokes';
import { createViewAtlasStore, type ViewAtlasStore } from '../../src/app/storeFactory';
import { getHistoryStore } from '../../src/app/stores/history';
import type { DrawingStroke } from '../../src/app/types';
import { createInMemoryApp } from '../mocks/inMemoryVault';

const MAP = { width: 2000, height: 1500 };
const RED: DrawLook = { colour: '#e93147', size: 'm' };
const BLUE: DrawLook = { colour: '#086ddd', size: 'm' };

interface Table {
  readonly store: ViewAtlasStore;
  readonly strokes: PlayerWindowStrokes;
  /** The strokes last shown under way, by pointer. */
  shown(): ReadonlyMap<number, LiveDrawing>;
  drawings(): DrawingStroke[];
  steps(): number;
  undo(): void;
}

function table(): Table {
  const store = createViewAtlasStore(createInMemoryApp().app, `table-strokes-${Math.random()}`);
  store.setState({ persistenceEnabled: false, mapLoaded: true });
  const history = getHistoryStore(store);
  if (history === null) throw new Error('the store has no history');
  history.getState().clear();
  const written: unknown = store;
  if (!isTableStore(written)) throw new Error('the view store takes no recipe');
  let shown: ReadonlyMap<number, LiveDrawing> = new Map();
  const strokes = new PlayerWindowStrokes(written, {
    mapSize: () => MAP,
    show: (now) => {
      shown = now;
    },
  });
  return {
    store,
    strokes,
    shown: () => shown,
    drawings: () => Object.values(store.getState().objects.drawings),
    steps: () => history.getState().pastStates.length,
    undo: () => history.getState().undo(),
  };
}

describe('lines drawn on the player window', () => {
  it('become one drawing of the table\'s, shown to players, as one undo step', () => {
    const { strokes, drawings, steps, undo, shown } = table();
    expect(strokes.press(1, { x: 100, y: 100 }, RED, 3)).toBe(true);
    strokes.move(1, [{ x: 150, y: 120 }, { x: 220, y: 200 }]);
    expect(shown().get(1)).toMatchObject({ type: 'pen', color: '#e93147' });
    expect(drawings()).toHaveLength(0);

    strokes.release(1);
    const [drawing] = drawings();
    expect(drawings()).toHaveLength(1);
    expect(drawing).toMatchObject({ kind: 'drawing', type: 'pen', color: '#e93147', by: TABLE_AUTHOR });
    expect(drawing?.hidden).toBeUndefined();
    expect(drawing?.points[0]).toEqual({ x: 100, y: 100 });
    // The line ends under the finger, not where the steadied line had come to
    expect(drawing?.points.at(-1)).toEqual({ x: 220, y: 200 });
    expect(shown().size).toBe(0);
    expect(steps()).toBe(1);
    undo();
    expect(drawings()).toHaveLength(0);
  });

  it('leave nothing when their pointer is lost, or all are', () => {
    const { strokes, drawings, steps, shown } = table();
    strokes.press(1, { x: 100, y: 100 }, RED, 3);
    strokes.move(1, [{ x: 300, y: 300 }]);
    strokes.cancel(1);
    strokes.press(2, { x: 100, y: 100 }, RED, 3);
    strokes.move(2, [{ x: 300, y: 300 }]);
    strokes.cancelAll();
    strokes.release(2);
    expect(drawings()).toHaveLength(0);
    expect(steps()).toBe(0);
    expect(shown().size).toBe(0);
    expect(strokes.active).toBe(false);
  });

  it('are drawn by two pointers at once, each in its own ink', () => {
    const { strokes, drawings, shown } = table();
    strokes.press(1, { x: 100, y: 100 }, RED, 3);
    strokes.press(2, { x: 900, y: 100 }, BLUE, 3);
    expect(strokes.press(2, { x: 900, y: 100 }, BLUE, 3)).toBe(false);
    strokes.move(1, [{ x: 200, y: 200 }]);
    strokes.move(2, [{ x: 800, y: 300 }]);
    expect(shown().size).toBe(2);
    strokes.release(1);
    strokes.release(2);
    expect(drawings().map(({ color }) => color).sort()).toEqual(['#086ddd', '#e93147']);
  });

  it('do not start off the map, and stop at its edge', () => {
    const { strokes, drawings } = table();
    expect(strokes.press(1, { x: -5000, y: 100 }, RED, 3)).toBe(false);
    strokes.press(2, { x: 1900, y: 100 }, RED, 3);
    strokes.move(2, [{ x: 1950, y: 100 }, { x: 9000, y: 100 }]);
    strokes.release(2);
    const xs = drawings()[0]?.points.map(({ x }) => x) ?? [];
    expect(Math.max(...xs)).toBe(1950);
  });

  it('are no longer than a player\'s stroke may be', () => {
    const { strokes, drawings } = table();
    strokes.press(1, { x: 0, y: 0 }, RED, 0);
    // A zigzag, so thinning keeps every point
    strokes.move(1, Array.from({ length: MAX_PLAYER_STROKE_POINTS * 2 }, (_, index) => ({ x: (index % 1900) + 1, y: index % 2 === 0 ? 100 : 400 })));
    strokes.release(1);
    expect(drawings()).toHaveLength(1);
    expect(drawings()[0]?.points.length).toBeLessThanOrEqual(MAX_PLAYER_STROKE_POINTS);
  });

  it('go with the players\' drawings when the GM clears those, and leave the GM\'s own', () => {
    const { store, strokes, drawings } = table();
    strokes.press(1, { x: 100, y: 100 }, RED, 3);
    strokes.move(1, [{ x: 300, y: 300 }]);
    strokes.release(1);
    const mine = store.getState().addDrawing({ ...drawings()[0]!, by: undefined });
    store.getState().clearAnnotations('players');
    expect(drawings().map(({ id }) => id)).toEqual([mine]);
  });
});
