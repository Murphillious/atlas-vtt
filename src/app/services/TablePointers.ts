import { STEADY_SLACK } from '../annotations/penStroke';
import { movedPast } from '../input/longPress';
import type { DrawLook } from '../online/protocol/draw';
import type { PlayerFrameSource } from './PlayerFrameMirror';
import { PlayerWindowDrags, type TableStore } from './PlayerWindowDrags';
import { PlayerWindowStrokes } from './PlayerWindowStrokes';
import type { Point } from './playerWindowPoint';

export interface TablePointerInputs {
  /** Whether presses move tokens and draw at all (the player view's setting). */
  enabled(): boolean;
  /** The view whose scene players are shown. */
  source(): PlayerFrameSource | null;
  /** Whether a press on the bare map draws a line (the GM allows it and the pencil is on). */
  drawing(): boolean;
  /** The ink a line is drawn in. */
  look(): DrawLook;
  setTimer(run: () => void, ms: number): number;
  clearTimer(timer: number): void;
}

/** A pin players are shown, as a tap on it names it. */
export interface TappedPin {
  readonly id: string;
  readonly name: string;
}

/** How far from a pin a fingertip may come down and still mean it, in pixels of the glass. */
const PIN_REACH = 24;

/** What a pointer holds: a token, a line or a pin it came down on, from where, and whether it has left that place yet. */
interface Held {
  readonly kind: 'token' | 'line' | 'pin';
  /** The pin it came down on (`kind` pin). */
  readonly pin?: TappedPin;
  readonly source: PlayerFrameSource;
  readonly pressed: Point;
  /** How much of the map one pixel of the glass shows under this pointer, in world pixels. */
  readonly glass: number;
  /** A press that never leaves its place is a tap: it moves nothing, draws nothing and leaves no undo step. */
  dragging: boolean;
}

/**
 * What presses on the players' picture do, wherever the picture stands: in the player window or
 * streamed to a board. A pointer that comes down on a token players see takes it, and the token
 * follows it until it lets go (`PlayerWindowDrags`); one that comes down on the bare map draws a
 * line while the pencil is on (`PlayerWindowStrokes`), and does nothing otherwise. One that comes
 * down on a pin players are shown and lets go in place has tapped it (`up` names the pin), and
 * draws nothing. Pointers are
 * told by map position, so whoever hears them turns their own glass into the map first. Several
 * pointers act at once, each on its own token or line.
 */
export class TablePointers {
  private readonly held = new Map<number, Held>();
  private drags: PlayerWindowDrags | null = null;
  private strokes: PlayerWindowStrokes | null = null;
  private store: TableStore | null = null;
  private source: PlayerFrameSource | null = null;

  constructor(private readonly inputs: TablePointerInputs) {}

  /** A pointer came down at `at`, where one pixel of its glass shows `glass` world pixels; true where it took a token or began a line. */
  down(pointer: number, at: Point, glass: number): boolean {
    if (!this.inputs.enabled() || this.held.has(pointer)) return false;
    const source = this.inputs.source();
    const store = source?.tableStore;
    if (!source || !store) return false;
    this.scene(store, source);
    const tokenId = source.playerTokenAt?.(at.x, at.y) ?? null;
    let kind: Held['kind'];
    const pin = tokenId === null ? source.playerPinAt?.(at.x, at.y, PIN_REACH * glass) ?? null : null;
    if (tokenId !== null) {
      if (this.drags?.press(pointer, tokenId, at) !== true) return false;
      kind = 'token';
    } else if (pin !== null) {
      kind = 'pin';
    } else {
      // The line trails the finger by the same few pixels of glass at any zoom
      if (!this.inputs.drawing() || this.strokes?.press(pointer, at, this.inputs.look(), STEADY_SLACK * glass) !== true) return false;
      kind = 'line';
    }
    this.held.set(pointer, { kind, source, pressed: at, glass, dragging: false, ...(pin !== null && { pin }) });
    return true;
  }

  /** The pointer moved through `places`, the last of them where it is now. */
  move(pointer: number, places: readonly Point[]): void {
    const held = this.held.get(pointer);
    const last = places[places.length - 1];
    if (held === undefined || last === undefined || this.inputs.source() !== held.source) return;
    const onGlass = (point: Point): Point => ({ x: point.x / held.glass, y: point.y / held.glass });
    // A fingertip on a board rolls as it lifts: on a pin, which nothing drags, it has left only once it is off the pin
    const slop = held.kind === 'pin' ? PIN_REACH : undefined;
    held.dragging ||= places.some((place) => movedPast(onGlass(held.pressed), onGlass(place), slop));
    if (!held.dragging) return;
    if (held.kind === 'token') this.drags?.move(pointer, last);
    else if (held.kind === 'line') this.strokes?.move(pointer, places);
  }

  /**
   * The pointer let go at `at`; null where it was lost, which puts a token back and leaves no line.
   * Returns the pin it tapped: one it came down on and never left.
   */
  up(pointer: number, at: Point | null): TappedPin | null {
    const held = this.held.get(pointer);
    if (held === undefined) return null;
    this.held.delete(pointer);
    const kept = at !== null && held.dragging && this.inputs.source() === held.source;
    if (held.kind === 'pin') return at !== null && !held.dragging && this.inputs.source() === held.source ? held.pin ?? null : null;
    if (held.kind === 'token') {
      if (kept) this.drags?.release(pointer, at);
      else this.drags?.cancel(pointer);
    } else if (kept) this.strokes?.release(pointer);
    else this.strokes?.cancel(pointer);
    return null;
  }

  /** Whether `pointer` holds a token or draws a line. */
  holds(pointer: number): boolean {
    return this.held.has(pointer);
  }

  /** Follows the setting and the pencil: switched off, what is held goes back; without the pencil, lines under way go. */
  refresh(): void {
    if (!this.inputs.enabled()) this.cancelAll();
    else if (!this.inputs.drawing()) this.cancelAll((pointer) => this.held.get(pointer)?.kind === 'line');
  }

  /** Every pointer is lost at once, or every one that `only` names. */
  cancelAll(only: (pointer: number) => boolean = () => true): void {
    for (const pointer of [...this.held.keys()]) if (only(pointer)) this.up(pointer, null);
  }

  stop(): void {
    this.cancelAll();
    this.drags?.stop();
    this.drags = null;
    this.strokes = null;
    this.store = null;
    this.source = null;
  }

  /** The drags and lines of the scene players are shown: another scene's store gets its own, and the last one's end. */
  private scene(store: TableStore, source: PlayerFrameSource): void {
    this.source = source;
    if (this.store === store) return;
    this.cancelAll();
    this.drags?.stop();
    this.store = store;
    this.strokes = new PlayerWindowStrokes(store, {
      mapSize: () => this.source?.getMapSize?.() ?? null,
      show: (strokes) => this.source?.showTableStrokes?.(strokes),
    });
    this.drags = new PlayerWindowDrags(store, {
      mapSize: () => this.source?.getMapSize?.() ?? null,
      showRulers: (starts) => this.source?.showTableDrags?.(starts),
      now: () => Date.now(),
      setTimer: (run, ms) => this.inputs.setTimer(run, ms),
      clearTimer: (timer) => this.inputs.clearTimer(timer),
    });
  }
}
