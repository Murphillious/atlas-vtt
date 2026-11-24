// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PlayerFrameSource } from '../../src/app/services/PlayerFrameMirror';
import { isTableStore } from '../../src/app/services/PlayerWindowDrags';
import { PLAYER_WINDOW_IDLE_CLASS, PLAYER_WINDOW_TOUCH_CLASS, PlayerWindowTouch } from '../../src/app/services/PlayerWindowTouch';
import { createViewAtlasStore, type ViewAtlasStore } from '../../src/app/storeFactory';
import { getHistoryStore } from '../../src/app/stores/history';
import type { PlayerFrame } from '../../src/app/types/playerFrame';
import type { TokenEntity } from '../../src/app/types';
import { installPointerEvents, pointerEvent, type PointerInit } from '../helpers/pointerEvents';
import { createInMemoryApp } from '../mocks/inMemoryVault';
import { frameSource, FRAME } from '../mocks/playerFrameSource';

/** The window is the frame's size, so a point `(dx, dy)` from its middle is that place on the map. */
const WINDOW = { width: FRAME.width, height: FRAME.height };
const MIDDLE = { x: WINDOW.width / 2, y: WINDOW.height / 2 };
const OGRE = { x: 100, y: 100 };

interface Glass {
  readonly store: ViewAtlasStore;
  readonly canvas: HTMLCanvasElement;
  readonly overlays: HTMLElement;
  readonly touch: PlayerWindowTouch;
  readonly tokenAt: ReturnType<typeof vi.fn<(x: number, y: number) => string | null>>;
  enabled: boolean;
  /** Whether the window's pencil is on. */
  drawing: boolean;
  frame: PlayerFrame | null;
  turn: number;
  place(): [number, number];
  steps(): number;
}

/** A pointer event at a place of the map, as the unturned window shows it. */
function at(type: string, world: { x: number; y: number }, init: PointerInit = {}): PointerEvent {
  return pointerEvent(type, { clientX: MIDDLE.x + world.x, clientY: MIDDLE.y + world.y, button: 0, ...init });
}

function glass(): Glass {
  const store = createViewAtlasStore(createInMemoryApp().app, `table-touch-${Math.random()}`);
  const ogre: TokenEntity = { id: 'ogre', kind: 'token', imagePath: 'ogre.png', ...OGRE };
  const state = store.getState();
  store.setState({ persistenceEnabled: false, mapLoaded: true, grid: { ...state.grid, snapToGrid: false }, objects: { ...state.objects, tokens: { ogre } } });
  const history = getHistoryStore(store);
  if (history === null) throw new Error('the store has no history');
  history.getState().clear();
  const tableStore: unknown = store;
  if (!isTableStore(tableStore)) throw new Error('the view store takes no recipe');

  const canvas = document.body.createEl('canvas');
  const overlays = document.body.createDiv();
  vi.spyOn(canvas, 'getBoundingClientRect').mockReturnValue({ left: 0, top: 0, right: WINDOW.width, bottom: WINDOW.height, x: 0, y: 0, ...WINDOW, toJSON: () => ({}) });
  vi.spyOn(canvas, 'clientWidth', 'get').mockReturnValue(WINDOW.width);
  vi.spyOn(canvas, 'clientHeight', 'get').mockReturnValue(WINDOW.height);

  // The players see the ogre, within 35 pixels of its centre
  const tokenAt = vi.fn((x: number, y: number): string | null => {
    const token = store.getState().objects.tokens.ogre;
    return token && Math.hypot(x - token.x, y - token.y) <= 35 ? 'ogre' : null;
  });
  const source: PlayerFrameSource = frameSource({ tableStore, playerTokenAt: tokenAt, getMapSize: () => ({ width: 2000, height: 2000 }) });
  const table: Glass = {
    store, canvas, overlays, tokenAt,
    enabled: true,
    drawing: false,
    frame: FRAME,
    turn: 0,
    touch: null as never,
    place: () => {
      const token = store.getState().objects.tokens.ogre;
      return [token?.x ?? Number.NaN, token?.y ?? Number.NaN];
    },
    steps: () => history.getState().pastStates.length,
  };
  const touch = new PlayerWindowTouch(canvas, overlays, {
    enabled: () => table.enabled,
    source: () => source,
    frame: () => table.frame,
    turnDegrees: () => table.turn,
    drawing: () => table.drawing,
    look: () => ({ colour: '#e93147', size: 'm' }),
  });
  return Object.assign(table, { touch });
}

/** Presses the map at `from`, drags to each of `to` and lets go at the last. */
function drag(g: Glass, from: { x: number; y: number }, to: readonly { x: number; y: number }[], init: PointerInit = {}, target: HTMLElement = g.canvas): void {
  target.dispatchEvent(at('pointerdown', from, init));
  for (const place of to) document.dispatchEvent(at('pointermove', place, init));
  document.dispatchEvent(at('pointerup', to[to.length - 1] ?? from, init));
}

let made: Glass[] = [];
const make = (): Glass => {
  const g = glass();
  made.push(g);
  return g;
};

beforeEach(() => {
  installPointerEvents();
  vi.useFakeTimers();
});
afterEach(() => {
  for (const g of made) g.touch.destroy();
  made = [];
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  document.body.empty();
  document.body.className = '';
});

describe('presses on the player window\'s map', () => {
  it('drag the token under them to where they let go, as one undo step', () => {
    for (const pointerType of ['mouse', 'touch', 'pen'] as const) {
      const g = make();
      drag(g, OGRE, [{ x: 200, y: 150 }, { x: 400, y: 300 }], { pointerType, pointerId: 7 });
      expect(g.place()).toEqual([400, 300]);
      expect(g.steps()).toBe(1);
      expect(g.store.getState().heldTokens).toEqual({});
    }
  });

  it('take a press on the bare layer over the map as one on the map', () => {
    const g = make();
    drag(g, OGRE, [{ x: 300, y: 100 }], {}, g.overlays);
    expect(g.place()).toEqual([300, 100]);
  });

  it('leave a press on a widget, a list or a roll to it', () => {
    const g = make();
    const widget = g.overlays.createDiv();
    drag(g, OGRE, [{ x: 300, y: 100 }], {}, widget);
    expect(g.tokenAt).not.toHaveBeenCalled();
    expect(g.place()).toEqual([OGRE.x, OGRE.y]);
  });

  it('do nothing beside every token', () => {
    const g = make();
    drag(g, { x: 500, y: 500 }, [{ x: 600, y: 600 }]);
    expect(g.place()).toEqual([OGRE.x, OGRE.y]);
    expect(g.steps()).toBe(0);
  });

  it('move nothing and leave no undo step for a tap', () => {
    const g = make();
    drag(g, OGRE, [{ x: OGRE.x + 3, y: OGRE.y + 2 }]);
    expect(g.place()).toEqual([OGRE.x, OGRE.y]);
    expect(g.steps()).toBe(0);
    expect(g.store.getState().heldTokens).toEqual({});
  });

  it('take only the primary button of a mouse', () => {
    const g = make();
    drag(g, OGRE, [{ x: 300, y: 300 }], { button: 2 });
    expect(g.place()).toEqual([OGRE.x, OGRE.y]);
  });

  it('do nothing while the setting is off, and the window keeps moving by its map', () => {
    const g = make();
    g.enabled = false;
    g.touch.refresh();
    expect(document.body.classList.contains(PLAYER_WINDOW_TOUCH_CLASS)).toBe(false);
    drag(g, OGRE, [{ x: 300, y: 300 }]);
    expect(g.place()).toEqual([OGRE.x, OGRE.y]);

    g.enabled = true;
    g.touch.refresh();
    expect(document.body.classList.contains(PLAYER_WINDOW_TOUCH_CLASS)).toBe(true);
    drag(g, OGRE, [{ x: 300, y: 300 }]);
    expect(g.place()).toEqual([300, 300]);
  });

  it('put the token back when the setting is switched off mid-drag', () => {
    const g = make();
    g.canvas.dispatchEvent(at('pointerdown', OGRE));
    document.dispatchEvent(at('pointermove', { x: 300, y: 300 }));
    expect(g.place()).toEqual([300, 300]);
    g.enabled = false;
    g.touch.refresh();
    expect(g.place()).toEqual([OGRE.x, OGRE.y]);
    document.dispatchEvent(at('pointermove', { x: 500, y: 500 }));
    expect(g.place()).toEqual([OGRE.x, OGRE.y]);
    expect(g.steps()).toBe(0);
  });

  it('take no token while players see a held picture, and put a dragged one back when it comes', () => {
    const g = make();
    g.frame = null;
    drag(g, OGRE, [{ x: 300, y: 300 }]);
    expect(g.place()).toEqual([OGRE.x, OGRE.y]);

    g.frame = FRAME;
    g.canvas.dispatchEvent(at('pointerdown', OGRE));
    document.dispatchEvent(at('pointermove', { x: 300, y: 300 }));
    g.frame = null;
    document.dispatchEvent(at('pointerup', { x: 320, y: 300 }));
    expect(g.place()).toEqual([OGRE.x, OGRE.y]);
    expect(g.steps()).toBe(0);
  });

  it('put the token back when the pointer is lost or the window loses its focus', () => {
    const lost = make();
    lost.canvas.dispatchEvent(at('pointerdown', OGRE, { pointerType: 'touch', pointerId: 3 }));
    document.dispatchEvent(at('pointermove', { x: 300, y: 300 }, { pointerType: 'touch', pointerId: 3 }));
    document.dispatchEvent(at('pointercancel', { x: 300, y: 300 }, { pointerType: 'touch', pointerId: 3 }));
    expect(lost.place()).toEqual([OGRE.x, OGRE.y]);

    const blurred = make();
    blurred.canvas.dispatchEvent(at('pointerdown', OGRE));
    document.dispatchEvent(at('pointermove', { x: 300, y: 300 }));
    window.dispatchEvent(new Event('blur'));
    expect(blurred.place()).toEqual([OGRE.x, OGRE.y]);
    document.dispatchEvent(at('pointerup', { x: 400, y: 400 }));
    expect(blurred.place()).toEqual([OGRE.x, OGRE.y]);
  });

  it('follow the frame players see: paused on another place and zoom, the token stays under the finger', () => {
    const g = make();
    // Players are held on a view twice as close, centred on the ogre
    g.frame = { ...FRAME, centerX: OGRE.x, centerY: OGRE.y, scale: 2 };
    // The ogre is in the window's middle; 200 pixels of glass are 100 of map
    drag(g, { x: 0, y: 0 }, [{ x: 200, y: 0 }]);
    expect(g.place()).toEqual([OGRE.x + 100, OGRE.y]);
  });

  it('follow a table TV\'s turn', () => {
    const g = make();
    g.turn = 180;
    // Turned half round, the ogre shows opposite its place about the middle
    drag(g, { x: -OGRE.x, y: -OGRE.y }, [{ x: -300, y: -OGRE.y }]);
    const [x, y] = g.place();
    expect(x).toBeCloseTo(300);
    expect(y).toBeCloseTo(OGRE.y);
  });

  it('hide a resting cursor, and show it again when it moves', () => {
    const g = make();
    window.dispatchEvent(at('pointermove', { x: 10, y: 10 }));
    expect(document.body.classList.contains(PLAYER_WINDOW_IDLE_CLASS)).toBe(false);
    vi.advanceTimersByTime(2_500);
    expect(document.body.classList.contains(PLAYER_WINDOW_IDLE_CLASS)).toBe(true);
    window.dispatchEvent(at('pointermove', { x: 20, y: 10 }));
    expect(document.body.classList.contains(PLAYER_WINDOW_IDLE_CLASS)).toBe(false);
    g.touch.destroy();
    vi.advanceTimersByTime(5_000);
    expect(document.body.classList.contains(PLAYER_WINDOW_IDLE_CLASS)).toBe(false);
  });

  it('hear nothing once destroyed', () => {
    const g = make();
    g.touch.destroy();
    expect(document.body.classList.contains(PLAYER_WINDOW_TOUCH_CLASS)).toBe(false);
    drag(g, OGRE, [{ x: 300, y: 300 }]);
    expect(g.place()).toEqual([OGRE.x, OGRE.y]);
  });

  it('draw a line on the bare map while the pencil is on, and still move the token under them', () => {
    const g = make();
    g.drawing = true;
    drag(g, { x: 500, y: 500 }, [{ x: 560, y: 520 }, { x: 640, y: 600 }], { pointerId: 3 });
    const drawings = Object.values(g.store.getState().objects.drawings);
    expect(drawings).toHaveLength(1);
    expect(drawings[0]).toMatchObject({ type: 'pen', color: '#e93147', by: 'table' });
    expect(drawings[0]?.hidden).toBeUndefined();
    expect(drawings[0]?.points.at(-1)).toEqual({ x: 640, y: 600 });
    expect(g.steps()).toBe(1);

    drag(g, OGRE, [{ x: 300, y: 100 }], { pointerId: 4 });
    expect(g.place()).toEqual([300, 100]);
    expect(Object.values(g.store.getState().objects.drawings)).toHaveLength(1);
  });

  it('draw nothing while the pencil is off, for a tap, or once the pencil goes off mid-line', () => {
    const g = make();
    drag(g, { x: 500, y: 500 }, [{ x: 640, y: 600 }]);
    g.drawing = true;
    drag(g, { x: 500, y: 500 }, []);
    g.canvas.dispatchEvent(at('pointerdown', { x: 500, y: 500 }));
    document.dispatchEvent(at('pointermove', { x: 600, y: 600 }));
    g.drawing = false;
    g.touch.refresh();
    document.dispatchEvent(at('pointerup', { x: 700, y: 700 }));
    expect(Object.values(g.store.getState().objects.drawings)).toHaveLength(0);
    expect(g.steps()).toBe(0);
  });

  it('drop the line under way when the window loses its focus', () => {
    const g = make();
    g.drawing = true;
    g.canvas.dispatchEvent(at('pointerdown', { x: 500, y: 500 }));
    document.dispatchEvent(at('pointermove', { x: 600, y: 600 }));
    window.dispatchEvent(new Event('blur'));
    document.dispatchEvent(at('pointerup', { x: 700, y: 700 }));
    expect(Object.values(g.store.getState().objects.drawings)).toHaveLength(0);
  });
});
