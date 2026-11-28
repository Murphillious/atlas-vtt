// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PlayerFrameSource } from '../../src/app/services/PlayerFrameMirror';
import { isTableStore } from '../../src/app/services/PlayerWindowDrags';
import { TablePointers } from '../../src/app/services/TablePointers';
import { createViewAtlasStore, type ViewAtlasStore } from '../../src/app/storeFactory';
import { getHistoryStore } from '../../src/app/stores/history';
import type { TokenEntity } from '../../src/app/types';
import { createInMemoryApp } from '../mocks/inMemoryVault';
import { frameSource } from '../mocks/playerFrameSource';

const token = (id: string, x: number, y: number): TokenEntity => ({ id, kind: 'token', imagePath: `${id}.png`, x, y });

interface Table {
  readonly store: ViewAtlasStore;
  readonly pointers: TablePointers;
  enabled: boolean;
  drawing: boolean;
  source: PlayerFrameSource | null;
  place(id: string): [number, number];
  drawings(): number;
  steps(): number;
}

function table(): Table {
  const store = createViewAtlasStore(createInMemoryApp().app, `table-pointers-${Math.random()}`);
  const state = store.getState();
  store.setState({ persistenceEnabled: false, mapLoaded: true, grid: { ...state.grid, snapToGrid: false }, objects: { ...state.objects, tokens: { ogre: token('ogre', 100, 100), bear: token('bear', 600, 100) } } });
  const history = getHistoryStore(store);
  if (history === null) throw new Error('the store has no history');
  history.getState().clear();
  const tableStore: unknown = store;
  if (!isTableStore(tableStore)) throw new Error('the view store takes no recipe');
  const source = frameSource({
    tableStore,
    getMapSize: () => ({ width: 2000, height: 2000 }),
    // Players see both tokens, each within 35 pixels of its centre
    playerTokenAt: (x, y) => Object.values(store.getState().objects.tokens).find((one) => Math.hypot(x - one.x, y - one.y) <= 35)?.id ?? null,
    // Players are shown one pin, at the ogre's place and another at (1500, 1500): a fingertip's reach around each
    playerPinAt: (x, y, reach) => [{ id: 'under-ogre', name: 'Cellar', x: 100, y: 100 }, { id: 'inn', name: 'The Cutlass', x: 1500, y: 1500 }].find((one) => Math.hypot(x - one.x, y - one.y) <= reach) ?? null,
  });
  const made: Table = {
    store,
    pointers: null as never,
    enabled: true,
    drawing: false,
    source,
    place: (id) => {
      const at = store.getState().objects.tokens[id];
      return [at?.x ?? Number.NaN, at?.y ?? Number.NaN];
    },
    drawings: () => Object.keys(store.getState().objects.drawings).length,
    steps: () => history.getState().pastStates.length,
  };
  const pointers = new TablePointers({
    enabled: () => made.enabled,
    source: () => made.source,
    drawing: () => made.drawing,
    look: () => ({ colour: '#086ddd', size: 'm' }),
    setTimer: (run, ms) => setTimeout(run, ms) as unknown as number,
    clearTimer: (timer) => clearTimeout(timer),
  });
  return Object.assign(made, { pointers });
}

describe('pointers on the players\' picture', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('move the token they came down on, and draw on the bare map only while the pencil is on', () => {
    const t = table();
    expect(t.pointers.down(1, { x: 100, y: 100 }, 1)).toBe(true);
    t.pointers.move(1, [{ x: 200, y: 150 }, { x: 400, y: 300 }]);
    t.pointers.up(1, { x: 400, y: 300 });
    expect(t.place('ogre')).toEqual([400, 300]);

    expect(t.pointers.down(2, { x: 1000, y: 1000 }, 1)).toBe(false);
    t.drawing = true;
    expect(t.pointers.down(2, { x: 1000, y: 1000 }, 1)).toBe(true);
    t.pointers.move(2, [{ x: 1100, y: 1050 }]);
    t.pointers.up(2, { x: 1100, y: 1050 });
    expect(t.drawings()).toBe(1);
    expect(t.steps()).toBe(2);
  });

  it('name the pin a finger tapped, and nothing where it slid away, was lost, or a token stood over the pin', () => {
    const t = table();
    t.drawing = true;
    expect(t.pointers.down(1, { x: 1510, y: 1495 }, 1)).toBe(true);
    expect(t.pointers.up(1, { x: 1510, y: 1495 })).toMatchObject({ id: 'inn', name: 'The Cutlass' });
    // A tap on a pin draws no line and leaves no undo step
    expect(t.drawings()).toBe(0);
    expect(t.steps()).toBe(0);

    t.pointers.down(2, { x: 1500, y: 1500 }, 1);
    t.pointers.move(2, [{ x: 1700, y: 1700 }]);
    expect(t.pointers.up(2, { x: 1700, y: 1700 })).toBeNull();
    expect(t.drawings()).toBe(0);

    t.pointers.down(3, { x: 1500, y: 1500 }, 1);
    expect(t.pointers.up(3, null)).toBeNull();

    // The token over a pin takes the finger, as it does anywhere
    t.pointers.down(4, { x: 100, y: 100 }, 1);
    expect(t.pointers.up(4, { x: 100, y: 100 })).toBeNull();
  });

  it('act together: two fingers move two tokens while a third draws', () => {
    const t = table();
    t.drawing = true;
    t.pointers.down(1, { x: 100, y: 100 }, 1);
    t.pointers.down(2, { x: 600, y: 100 }, 1);
    t.pointers.down(3, { x: 1000, y: 1000 }, 1);
    t.pointers.move(1, [{ x: 100, y: 400 }]);
    t.pointers.move(2, [{ x: 600, y: 400 }]);
    t.pointers.move(3, [{ x: 1200, y: 1200 }]);
    for (const [pointer, at] of [[1, { x: 100, y: 400 }], [2, { x: 600, y: 400 }], [3, { x: 1200, y: 1200 }]] as const) t.pointers.up(pointer, at);
    expect(t.place('ogre')).toEqual([100, 400]);
    expect(t.place('bear')).toEqual([600, 400]);
    expect(t.drawings()).toBe(1);
  });

  it('take a tap for a tap, by the glass it was made on, however far that is on the map', () => {
    const t = table();
    t.drawing = true;
    // Zoomed far out: one pixel of glass is 20 of the map, so 40 map pixels are two of the glass
    t.pointers.down(1, { x: 100, y: 100 }, 20);
    t.pointers.move(1, [{ x: 140, y: 100 }]);
    t.pointers.up(1, { x: 140, y: 100 });
    expect(t.place('ogre')).toEqual([100, 100]);
    // Zoomed in: the same 40 map pixels are a drag
    t.pointers.down(1, { x: 100, y: 100 }, 0.5);
    t.pointers.move(1, [{ x: 140, y: 100 }]);
    t.pointers.up(1, { x: 140, y: 100 });
    expect(t.place('ogre')).toEqual([140, 100]);
    expect(t.steps()).toBe(1);
  });

  it('put a token back and leave no line when they are lost, all of them or only some', () => {
    const t = table();
    t.drawing = true;
    t.pointers.down(1, { x: 100, y: 100 }, 1);
    t.pointers.down(1_000_001, { x: 600, y: 100 }, 1);
    t.pointers.down(1_000_002, { x: 1000, y: 1000 }, 1);
    t.pointers.move(1, [{ x: 100, y: 400 }]);
    t.pointers.move(1_000_001, [{ x: 600, y: 400 }]);
    t.pointers.move(1_000_002, [{ x: 1200, y: 1200 }]);
    // A stream ended: its fingers are lost, the window's own goes on
    t.pointers.cancelAll((pointer) => pointer >= 1_000_000);
    expect(t.place('bear')).toEqual([600, 100]);
    expect(t.pointers.holds(1)).toBe(true);
    t.pointers.up(1, null);
    expect(t.place('ogre')).toEqual([100, 100]);
    expect(t.drawings()).toBe(0);
    expect(t.steps()).toBe(0);
  });

  it('follow the setting and the pencil: off, what they held goes back', () => {
    const t = table();
    t.drawing = true;
    t.pointers.down(1, { x: 100, y: 100 }, 1);
    t.pointers.down(2, { x: 1000, y: 1000 }, 1);
    t.pointers.move(1, [{ x: 100, y: 400 }]);
    t.pointers.move(2, [{ x: 1200, y: 1200 }]);
    t.drawing = false;
    t.pointers.refresh();
    expect(t.pointers.holds(2)).toBe(false);
    expect(t.pointers.holds(1)).toBe(true);
    t.enabled = false;
    t.pointers.refresh();
    expect(t.place('ogre')).toEqual([100, 100]);
    expect(t.pointers.down(3, { x: 100, y: 100 }, 1)).toBe(false);
    expect(t.drawings()).toBe(0);
  });

  it('take nothing while players are shown no scene', () => {
    const t = table();
    t.source = null;
    expect(t.pointers.down(1, { x: 100, y: 100 }, 1)).toBe(false);
  });
});
