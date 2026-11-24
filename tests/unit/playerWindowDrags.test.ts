// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { holdTokens } from '../../src/app/lighting/sightOnDrop';
import { isTableStore, PlayerWindowDrags, type TableStore } from '../../src/app/services/PlayerWindowDrags';
import { createViewAtlasStore, type ViewAtlasStore } from '../../src/app/storeFactory';
import { beginHistoryTransaction, endHistoryTransaction, getHistoryStore } from '../../src/app/stores/history';
import type { TokenEntity } from '../../src/app/types';
import type { WallSegment } from '../../src/app/types/wallTypes';
import { createInMemoryApp } from '../mocks/inMemoryVault';

const MAP = { width: 2000, height: 1500 };
const WALL: WallSegment = { id: 'w', kind: 'wall', type: 'solid', p1: { x: 200, y: 0 }, p2: { x: 200, y: 400 } };
const token = (id: string, x: number, y: number, layer: number): TokenEntity => ({ id, kind: 'token', imagePath: `${id}.png`, x, y, layer });

interface Table {
  readonly store: ViewAtlasStore;
  readonly drags: PlayerWindowDrags;
  /** The rulers last asked for: where each dragged token was taken from. */
  rulers(): Record<string, { x: number; y: number }> | null;
  /** How many undo steps the store's history holds. */
  steps(): number;
  undo(): void;
  place(id: string): [number, number];
}

function table(options: { lit?: boolean; snap?: boolean; map?: typeof MAP | null } = {}): Table {
  const store = createViewAtlasStore(createInMemoryApp().app, `table-drags-${Math.random()}`);
  const state = store.getState();
  store.setState({
    persistenceEnabled: false,
    mapLoaded: true,
    lighting: { ...state.lighting, enabled: options.lit === true },
    grid: { ...state.grid, snapToGrid: options.snap === true },
    objects: { ...state.objects, tokens: { ogre: token('ogre', 100, 100, 0), bear: token('bear', 600, 100, 1) }, walls: { w: WALL } },
  });
  const history = getHistoryStore(store);
  if (history === null) throw new Error('the store has no history');
  history.getState().clear();
  const written: unknown = store;
  if (!isTableStore(written)) throw new Error('the view store takes no recipe');
  const tableStore: TableStore = written;
  let rulers: Record<string, { x: number; y: number }> | null = null;
  const drags = new PlayerWindowDrags(tableStore, {
    mapSize: () => (options.map === undefined ? MAP : options.map),
    showRulers: (starts) => {
      rulers = Object.fromEntries(starts);
    },
    now: () => Date.now(),
    setTimer: (run, ms) => setTimeout(run, ms) as unknown as number,
    clearTimer: (timer) => clearTimeout(timer),
  });
  return {
    store,
    drags,
    rulers: () => rulers,
    steps: () => history.getState().pastStates.length,
    undo: () => history.getState().undo(),
    place: (id) => {
      const at = store.getState().objects.tokens[id];
      return [at?.x ?? Number.NaN, at?.y ?? Number.NaN];
    },
  };
}

describe('tokens dragged on the player window', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('follow their pointer live and are put down as one undo step', () => {
    const t = table();
    expect(t.drags.press(1, 'ogre', { x: 100, y: 100 })).toBe(true);
    expect(t.steps()).toBe(0);
    t.drags.move(1, { x: 150, y: 120 });
    t.drags.move(1, { x: 160, y: 300 });
    expect(t.place('ogre')).toEqual([160, 300]);
    expect(t.store.getState().heldTokens).toEqual({ ogre: { x: 100, y: 100 } });
    expect(t.steps()).toBe(0);

    t.drags.release(1, { x: 170, y: 310 });
    expect(t.place('ogre')).toEqual([170, 310]);
    expect(t.store.getState().heldTokens).toEqual({});
    expect(t.drags.active).toBe(false);
    expect(t.steps()).toBe(1);

    t.undo();
    expect(t.place('ogre')).toEqual([100, 100]);
  });

  it('keep the place under the pointer they were taken at', () => {
    const t = table();
    // Pressed 20 right of and 10 below the ogre's centre
    t.drags.press(1, 'ogre', { x: 120, y: 110 });
    t.drags.move(1, { x: 320, y: 410 });
    expect(t.place('ogre')).toEqual([300, 400]);
    t.drags.release(1, { x: 320, y: 410 });
    expect(t.place('ogre')).toEqual([300, 400]);
  });

  it('are put down on top of the others, snapped where the scene\'s grid snaps', () => {
    const t = table({ snap: true });
    const cell = t.store.getState().grid?.size ?? 0;
    expect(cell).toBeGreaterThan(0);
    t.drags.press(1, 'ogre', { x: 100, y: 100 });
    t.drags.move(1, { x: 4.3 * cell, y: 2.4 * cell });
    t.drags.release(1, { x: 4.3 * cell, y: 2.4 * cell });
    expect(t.place('ogre')).toEqual([4.5 * cell, 2.5 * cell]);
    expect(t.store.getState().objects.tokens.ogre?.layer).toBeGreaterThan(1);
  });

  it('leave no undo step and move nothing for a press that is let go where it was', () => {
    const t = table();
    t.drags.press(1, 'ogre', { x: 100, y: 100 });
    t.drags.cancel(1);
    expect(t.place('ogre')).toEqual([100, 100]);
    expect(t.steps()).toBe(0);
    expect(t.store.getState().heldTokens).toEqual({});
  });

  it('go back where they were taken from when their pointer is lost', () => {
    const t = table();
    t.drags.press(1, 'ogre', { x: 100, y: 100 });
    t.drags.move(1, { x: 400, y: 400 });
    t.drags.cancel(1);
    expect(t.place('ogre')).toEqual([100, 100]);
    expect(t.steps()).toBe(0);
    expect(t.store.getState().heldTokens).toEqual({});
  });

  it('stop at a wall on a lit scene, and pass it on one that is not', () => {
    const lit = table({ lit: true });
    lit.drags.press(1, 'ogre', { x: 100, y: 100 });
    lit.drags.move(1, { x: 300, y: 100 });
    expect(lit.place('ogre')[0]).toBeLessThan(200);
    lit.drags.release(1, { x: 300, y: 100 });
    expect(lit.place('ogre')[0]).toBeLessThan(200);

    const unlit = table();
    unlit.drags.press(1, 'ogre', { x: 100, y: 100 });
    unlit.drags.move(1, { x: 300, y: 100 });
    unlit.drags.release(1, { x: 300, y: 100 });
    expect(unlit.place('ogre')).toEqual([300, 100]);
  });

  it('stay on the map when the pointer leaves its edge', () => {
    const t = table();
    t.drags.press(1, 'ogre', { x: 100, y: 100 });
    t.drags.move(1, { x: -250, y: 3000 });
    expect(t.place('ogre')).toEqual([0, MAP.height]);
    t.drags.release(1, { x: -250, y: 3000 });
    expect(t.place('ogre')).toEqual([0, MAP.height]);
    expect(t.steps()).toBe(1);
  });

  it('move two at once under two pointers, as one undo step', () => {
    const t = table();
    t.drags.press(1, 'ogre', { x: 100, y: 100 });
    t.drags.press(2, 'bear', { x: 600, y: 100 });
    t.drags.move(1, { x: 150, y: 300 });
    t.drags.move(2, { x: 700, y: 350 });
    expect(t.place('ogre')).toEqual([150, 300]);
    expect(t.place('bear')).toEqual([700, 350]);
    t.drags.release(1, { x: 150, y: 300 });
    expect(t.steps()).toBe(0);
    expect(t.drags.active).toBe(true);
    t.drags.release(2, { x: 700, y: 350 });
    expect(t.steps()).toBe(1);
    t.undo();
    expect(t.place('ogre')).toEqual([100, 100]);
    expect(t.place('bear')).toEqual([600, 100]);
  });

  it('are one pointer\'s at a time: a second pointer on a held token takes nothing', () => {
    const t = table();
    expect(t.drags.press(1, 'ogre', { x: 100, y: 100 })).toBe(true);
    expect(t.drags.press(2, 'ogre', { x: 100, y: 100 })).toBe(false);
    t.drags.move(2, { x: 900, y: 900 });
    expect(t.place('ogre')).toEqual([100, 100]);
    t.drags.move(1, { x: 200, y: 200 });
    expect(t.place('ogre')).toEqual([200, 200]);
  });

  it('take no token that is on the map no longer', () => {
    const t = table();
    expect(t.drags.press(1, 'dragon', { x: 0, y: 0 })).toBe(false);
    expect(t.drags.active).toBe(false);
  });

  it('are not taken for stopped while a finger rests on the glass', () => {
    const t = table();
    t.drags.press(1, 'ogre', { x: 100, y: 100 });
    t.drags.move(1, { x: 300, y: 300 });
    vi.advanceTimersByTime(20_000);
    expect(t.store.getState().heldTokens).toEqual({ ogre: { x: 100, y: 100 } });
    expect(t.steps()).toBe(0);
    t.drags.release(1, { x: 320, y: 300 });
    expect(t.place('ogre')).toEqual([320, 300]);
    expect(t.steps()).toBe(1);
  });

  it('give way to the GM, who takes a token meanwhile', () => {
    const t = table();
    t.drags.press(1, 'ogre', { x: 100, y: 100 });
    t.drags.move(1, { x: 300, y: 300 });

    // The GM drags the bear as Atlas's own drag does
    holdTokens(t.store, ['bear']);
    t.store.getState().setIsDragging(true);
    beginHistoryTransaction(t.store);
    t.store.getState().setTokenPositions([{ id: 'bear', x: 800, y: 800 }]);
    t.drags.move(1, { x: 500, y: 500 });
    expect(t.place('ogre')).toEqual([300, 300]);
    t.store.getState().setIsDragging(false);
    t.store.getState().dropTokens([{ id: 'bear', x: 800, y: 800 }]);
    endHistoryTransaction(t.store);
    holdTokens(t.store, []);

    t.drags.release(1, { x: 500, y: 500 });
    expect(t.place('bear')).toEqual([800, 800]);
    expect(t.store.getState().heldTokens).toEqual({});
    expect(t.drags.active).toBe(false);
  });

  it('put everything back when the window is lost', () => {
    const t = table();
    t.drags.press(1, 'ogre', { x: 100, y: 100 });
    t.drags.press(2, 'bear', { x: 600, y: 100 });
    t.drags.move(1, { x: 300, y: 300 });
    t.drags.move(2, { x: 900, y: 300 });
    t.drags.cancelAll();
    expect(t.place('ogre')).toEqual([100, 100]);
    expect(t.place('bear')).toEqual([600, 100]);
    expect(t.steps()).toBe(0);
    expect(t.drags.active).toBe(false);
  });

  it('move freely where the map\'s size is unknown', () => {
    const t = table({ map: null });
    t.drags.press(1, 'ogre', { x: 100, y: 100 });
    t.drags.move(1, { x: 2500, y: 100 });
    t.drags.release(1, { x: 2500, y: 100 });
    expect(t.place('ogre')).toEqual([2500, 100]);
  });

  it('are measured from where they were taken while they are dragged, and no longer once put down', () => {
    const { drags, rulers } = table();
    expect(rulers()).toBeNull();
    drags.press(1, 'ogre', { x: 100, y: 100 });
    drags.move(1, { x: 150, y: 300 });
    expect(rulers()).toEqual({ ogre: { x: 100, y: 100 } });
    drags.move(1, { x: 150, y: 500 });
    expect(rulers()).toEqual({ ogre: { x: 100, y: 100 } });
    drags.release(1, { x: 150, y: 500 });
    expect(rulers()).toEqual({});
  });

  it('are measured no longer once their pointer is lost or the window is', () => {
    const { drags, rulers } = table();
    drags.press(1, 'ogre', { x: 100, y: 100 });
    drags.move(1, { x: 150, y: 300 });
    drags.cancel(1);
    expect(rulers()).toEqual({});
    drags.press(2, 'bear', { x: 600, y: 100 });
    drags.move(2, { x: 700, y: 300 });
    expect(rulers()).toEqual({ bear: { x: 600, y: 100 } });
    drags.stop();
    expect(rulers()).toEqual({});
  });
});
