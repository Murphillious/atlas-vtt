// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import type { GridSystem } from '../../src/app/grid/GridSystem';
import type { MeasurementSettings } from '../../src/app/grid/measurementFormat';
import { DragRuler } from '../../src/app/pixi/token-renderer/DragRuler';
import type { DragRulerView } from '../../src/app/pixi/token-renderer/DragRulerView';
import { TableDragRulers } from '../../src/app/pixi/token-renderer/TableDragRulers';
import type { ViewAtlasState } from '../../src/app/storeFactory';

const CELL = 70;
const center = (col: number, row: number): { x: number; y: number } => ({ x: CELL / 2 + col * CELL, y: CELL / 2 + row * CELL });

interface FakeView {
  draw: ReturnType<typeof vi.fn>;
  clear: ReturnType<typeof vi.fn>;
  dissolve: ReturnType<typeof vi.fn>;
  destroy: ReturnType<typeof vi.fn>;
  layers: { visible: boolean }[];
}

interface Table {
  readonly rulers: TableDragRulers;
  readonly views: FakeView[];
  readonly tokens: Record<string, { id: string; size: number; x: number; y: number; isHidden?: boolean }>;
}

function table(): Table {
  const views: FakeView[] = [];
  const tokens: Table['tokens'] = { ogre: { id: 'ogre', size: 1, ...center(0, 0) }, bear: { id: 'bear', size: 1, ...center(5, 0) } };
  const state = { grid: { snapToGrid: true }, objects: { tokens } };
  const store = { getState: () => state as unknown as ViewAtlasState };
  const gridSystem = {
    getOptions: () => ({ type: 'square', size: CELL, offsetX: 0, offsetY: 0 }),
    snapTokenCenter: (x: number, y: number) => center(Math.floor(x / CELL), Math.floor(y / CELL)),
  };
  const settings = { mode: 'metric', unitType: 'feet', unitDistance: 5, diagonalRule: 'equidistant', rangeBands: [] } as unknown as MeasurementSettings;
  const makeRuler = (): DragRuler => {
    const view: FakeView = { draw: vi.fn(), clear: vi.fn(), dissolve: vi.fn((gone: () => void) => gone()), destroy: vi.fn(), layers: [{ visible: true }, { visible: true }] };
    views.push(view);
    return new DragRuler(view as unknown as DragRulerView, gridSystem as unknown as GridSystem, store, () => settings, () => true, () => true, null, false);
  };
  return { rulers: new TableDragRulers(makeRuler, store), views, tokens };
}

/** The distance a view was last asked to draw. */
const distance = (view: FakeView | undefined): unknown => view?.draw.mock.lastCall?.[1];

describe('the rulers of tokens dragged on the player window', () => {
  it('measure from where a token was taken to where it is now', () => {
    const { rulers, views, tokens } = table();
    const start = center(0, 0);
    rulers.show(new Map([['ogre', start]]));
    expect(views[0]?.draw).not.toHaveBeenCalled();

    Object.assign(tokens.ogre!, center(3, 0));
    rulers.show(new Map([['ogre', start]]));
    expect(distance(views[0])).toBe('15ft');
    expect(views[0]?.layers.every((layer) => layer.visible)).toBe(true);
  });

  it('show one ruler per dragged token', () => {
    const { rulers, views, tokens } = table();
    const starts = new Map([['ogre', center(0, 0)], ['bear', center(5, 0)]]);
    rulers.show(starts);
    Object.assign(tokens.ogre!, center(2, 0));
    Object.assign(tokens.bear!, center(5, 4));
    rulers.show(starts);
    expect(views).toHaveLength(2);
    expect(distance(views[0])).toBe('10ft');
    expect(distance(views[1])).toBe('20ft');
  });

  it('draw nothing anew while the token stays where it is', () => {
    const { rulers, views, tokens } = table();
    const starts = new Map([['ogre', center(0, 0)]]);
    Object.assign(tokens.ogre!, center(1, 0));
    rulers.show(starts);
    rulers.show(starts);
    expect(views[0]?.draw).toHaveBeenCalledTimes(1);
  });

  it('go with their drag, and with a token that left the map', () => {
    const { rulers, views, tokens } = table();
    const starts = new Map([['ogre', center(0, 0)], ['bear', center(5, 0)]]);
    rulers.show(starts);
    rulers.show(new Map([['bear', center(5, 0)]]));
    expect(views[0]?.destroy).toHaveBeenCalledTimes(1);
    delete tokens.bear;
    rulers.show(new Map([['bear', center(5, 0)]]));
    expect(views[1]?.destroy).toHaveBeenCalledTimes(1);
  });

  it('start anew for a token taken again from another place', () => {
    const { rulers, views } = table();
    rulers.show(new Map([['ogre', center(0, 0)]]));
    rulers.show(new Map([['ogre', center(2, 2)]]));
    expect(views).toHaveLength(2);
    expect(views[0]?.destroy).toHaveBeenCalledTimes(1);
  });

  it('take no waypoint from the GM\'s keyboard', () => {
    const { rulers, views, tokens } = table();
    const starts = new Map([['ogre', center(0, 0)]]);
    Object.assign(tokens.ogre!, center(2, 0));
    rulers.show(starts);
    const space = new KeyboardEvent('keydown', { key: ' ', bubbles: true, cancelable: true });
    document.body.dispatchEvent(space);
    expect(space.defaultPrevented).toBe(false);
    Object.assign(tokens.ogre!, center(2, 2));
    rulers.show(starts);
    // Straight from the start: two cells, not two along and two down
    expect(distance(views[0])).toBe('10ft');
  });

  it('hide from players the ruler of a token they do not see', () => {
    const { rulers, tokens } = table();
    const starts = new Map([['ogre', center(0, 0)]]);
    Object.assign(tokens.ogre!, center(1, 0));
    rulers.show(starts);
    expect(rulers.getPlayerViewLayers(() => true)).toEqual([]);
    expect(rulers.getPlayerViewLayers(() => false).map(({ visible }) => visible)).toEqual([false, false]);
  });

  it('are gone when destroyed', () => {
    const { rulers, views } = table();
    rulers.show(new Map([['ogre', center(0, 0)]]));
    rulers.destroy();
    expect(views[0]?.destroy).toHaveBeenCalledTimes(1);
    expect(rulers.getPlayerViewLayers(() => false)).toEqual([]);
  });
});
