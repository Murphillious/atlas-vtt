import { annotationRoom } from '../annotations/annotationList';
import { drawCell } from '../annotations/drawSizes';
import type { LiveDrawing } from '../annotations/madeDrawing';
import { steadied } from '../annotations/penStroke';
import { nearEdge, playerDrawing, strokeUnderWay } from '../online/gm/drawCheck';
import type { MapSize } from '../online/gm/moveCheck';
import { MAX_PLAYER_STROKE_POINTS, type DrawLook } from '../online/protocol/draw';
import { levelObjects } from '../levels/levelObjects';
import type { TableStore } from './PlayerWindowDrags';
import type { Point } from './playerWindowPoint';

/** Who made a drawing drawn on the player window (`DrawingStroke.by`): the GM clears the table's drawings as players' drawings. */
export const TABLE_AUTHOR = 'table';

export interface TableStrokePorts {
  /** The map's size in world pixels, or null while it is unknown. */
  mapSize(): MapSize | null;
  /** Shows the strokes under way, by pointer, on the GM's map and in the players' frame. */
  show?(strokes: ReadonlyMap<number, LiveDrawing>): void;
}

/** A pointer's stroke: its ink, the steadied points so far, and where the pointer itself was last. */
interface Stroke {
  readonly look: DrawLook;
  /** How far the steadied line may trail the pointer, world pixels. */
  readonly slack: number;
  readonly points: Point[];
  raw: Point;
}

/**
 * Lines drawn on the player window itself, by fingers, pens or a mouse on the glass players sit
 * at. A stroke grows under its pointer, steadied as the GM's pen is, and becomes an ordinary
 * drawing when the pointer lets go: one store write, so one undo step, made by `TABLE_AUTHOR`,
 * shown to players, and held to what a player's drawing may be (`playerDrawing`). The GM erases
 * it with the Draw tool. Several pointers draw several lines at once.
 */
export class PlayerWindowStrokes {
  private readonly strokes = new Map<number, Stroke>();

  constructor(private readonly store: TableStore, private readonly ports: TableStrokePorts) {}

  /** Whether any pointer draws. */
  get active(): boolean {
    return this.strokes.size > 0;
  }

  /** A pointer starts a line at `at` in `look`; false where one of it is under way or `at` lies off the map. */
  press(pointer: number, at: Point, look: DrawLook, slack: number): boolean {
    if (this.strokes.has(pointer) || !this.onMap(at)) return false;
    this.strokes.set(pointer, { look, slack, points: [{ x: at.x, y: at.y }], raw: at });
    return true;
  }

  /** The pointer moved through `places`: its line follows, as long as a player's stroke may be and no further than the map's edge. */
  move(pointer: number, places: readonly Point[]): void {
    const stroke = this.strokes.get(pointer);
    if (stroke === undefined) return;
    for (const at of places) {
      if (stroke.points.length >= MAX_PLAYER_STROKE_POINTS - 1 || !this.onMap(at)) continue;
      stroke.raw = at;
      const last = stroke.points[stroke.points.length - 1] ?? null;
      const next = steadied(last, at, stroke.slack);
      if (last === null || next.x !== last.x || next.y !== last.y) stroke.points.push(next);
    }
    this.show();
  }

  /** The pointer let go: its line becomes a drawing, where it has a size and the scene has room for one. */
  release(pointer: number): void {
    const stroke = this.strokes.get(pointer);
    if (stroke === undefined) return;
    this.strokes.delete(pointer);
    const state = this.store.getState();
    // The line ends where the pointer was, not where the steadied line had come to
    const drawing = playerDrawing('pen', [...stroke.points, stroke.raw], false, stroke.look, drawCell(state.grid));
    if (drawing !== null && annotationRoom(levelObjects(state)).drawings > 0) state.addDrawing({ ...drawing, points: drawing.points.map(({ x, y }) => ({ x, y })), by: TABLE_AUTHOR });
    this.show();
  }

  /** The pointer was lost: its line leaves nothing. */
  cancel(pointer: number): void {
    if (this.strokes.delete(pointer)) this.show();
  }

  /** Every pointer is lost at once. */
  cancelAll(): void {
    if (this.strokes.size === 0) return;
    this.strokes.clear();
    this.show();
  }

  private onMap(at: Point): boolean {
    return nearEdge(at, this.ports.mapSize(), drawCell(this.store.getState().grid));
  }

  private show(): void {
    if (this.ports.show === undefined) return;
    const cell = drawCell(this.store.getState().grid);
    const shown = new Map<number, LiveDrawing>();
    for (const [pointer, { points, look }] of this.strokes) {
      const drawing = strokeUnderWay('pen', points, false, look, cell);
      if (drawing !== null) shown.set(pointer, drawing);
    }
    this.ports.show(shown);
  }
}
