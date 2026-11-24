import { STEADY_SLACK } from '../annotations/penStroke';
import { movedPast } from '../input/longPress';
import type { DrawLook } from '../online/protocol/draw';
import type { PlayerFrame } from '../types/playerFrame';
import { followPointer, type PointerFollow } from '../utils/pointerDrag';
import type { PlayerFrameSource } from './PlayerFrameMirror';
import { PlayerWindowDrags, type TableStore } from './PlayerWindowDrags';
import { PlayerWindowStrokes } from './PlayerWindowStrokes';
import { playerWindowWorldPoint, type Point } from './playerWindowPoint';

/** On the window's body while presses on it move tokens: its map takes them instead of moving the window. */
export const PLAYER_WINDOW_TOUCH_CLASS = 'atlas-player-window--touch';
/** On the body while no pointer has moved for a while: a finger the system takes for a mouse leaves no cursor lying on the table. */
export const PLAYER_WINDOW_IDLE_CLASS = 'atlas-player-window--idle';
const CURSOR_IDLE_MS = 2_000;

export interface PlayerWindowTouchInputs {
  /** Whether presses on the player window move tokens (the player view's setting). */
  enabled(): boolean;
  /** The view whose scene the window shows. */
  source(): PlayerFrameSource | null;
  /** The frame players are shown of `source` live, or null while they see a held picture or none. */
  frame(source: PlayerFrameSource): PlayerFrame | null;
  /** How far the table TV turns the canvas, in degrees clockwise. */
  turnDegrees(): number;
  /** Whether a press on the bare map draws a line (the GM allows it and the window's pencil is on). */
  drawing(): boolean;
  /** The ink a line is drawn in. */
  look(): DrawLook;
}

/** A place in the window, as pointer events name it. */
type ClientPoint = Pick<PointerEvent, 'clientX' | 'clientY'>;

/**
 * Presses on the player window's map: one on a token players see takes it, and the token follows
 * that pointer (a finger, a pen, or the mouse a system makes of either) until it lets go
 * (`PlayerWindowDrags`). Several pointers move several tokens at once. A press beside every token
 * draws a line while the window's pencil is on (`PlayerWindowStrokes`) and does nothing otherwise:
 * the window pans, zooms and selects nothing, which stay the GM's. A pointer that is lost, a window
 * that loses its focus and a picture that is held meanwhile put the token back and drop the line.
 */
export class PlayerWindowTouch {
  private readonly win: Window;
  private readonly follows = new Map<number, PointerFollow>();
  private drags: PlayerWindowDrags | null = null;
  private dragsStore: TableStore | null = null;
  private dragsSource: PlayerFrameSource | null = null;
  private strokes: PlayerWindowStrokes | null = null;
  private idle: number | undefined;

  private readonly body: HTMLElement;
  private readonly surfaces: readonly HTMLElement[];

  /**
   * `overlays` is the layer the players' widgets, lists and rolls stand in, which lies over the
   * whole canvas: a press on the layer itself, beside all of them, is a press on the map under it.
   */
  constructor(private readonly canvas: HTMLCanvasElement, overlays: HTMLElement, private readonly inputs: PlayerWindowTouchInputs) {
    this.win = canvas.ownerDocument.defaultView ?? window;
    this.body = canvas.ownerDocument.body;
    this.surfaces = [canvas, overlays];
    for (const surface of this.surfaces) surface.addEventListener('pointerdown', this.onDown);
    this.win.addEventListener('pointermove', this.onHover);
    this.win.addEventListener('blur', this.onBlur);
    this.refresh();
  }

  /** Follows the setting: switched off, what is held goes back, the window moves by its map and the cursor shows as ever. */
  refresh(): void {
    const enabled = this.inputs.enabled();
    this.body.classList.toggle(PLAYER_WINDOW_TOUCH_CLASS, enabled);
    if (!this.inputs.drawing()) this.dropStrokes();
    if (enabled) return;
    this.dropAll();
    this.wake(false);
  }

  destroy(): void {
    for (const surface of this.surfaces) surface.removeEventListener('pointerdown', this.onDown);
    this.win.removeEventListener('pointermove', this.onHover);
    this.win.removeEventListener('blur', this.onBlur);
    this.body.classList.remove(PLAYER_WINDOW_TOUCH_CLASS);
    this.dropAll();
    this.drags?.stop();
    this.drags = null;
    this.strokes = null;
    this.dragsStore = null;
    this.dragsSource = null;
    this.wake(false);
  }

  private readonly onDown = (event: PointerEvent): void => {
    // A press on a widget, a list or a roll is theirs: only one on the map itself, or on the bare layer over it, is taken
    if (event.target !== event.currentTarget) return;
    if (!this.inputs.enabled() || event.button !== 0 || this.follows.has(event.pointerId)) return;
    const source = this.inputs.source();
    const store = source?.tableStore;
    if (!source || !store) return;
    const at = this.worldOf(event, source);
    const tokenId = at === null ? null : source.playerTokenAt?.(at.x, at.y) ?? null;
    if (at === null) return;
    if (tokenId === null) {
      if (this.inputs.drawing()) this.draw(event, at, store, source);
      return;
    }
    const drags = this.dragsOf(store, source);
    const pointer = event.pointerId;
    if (!drags.press(pointer, tokenId, at)) return;
    event.preventDefault();
    const pressed = { x: event.clientX, y: event.clientY };
    // A press that never leaves its place is no drag: it moves nothing and leaves no undo step
    let dragging = false;
    const follow = followPointer(this.canvas, event, {
      move: (moved) => {
        dragging ||= movedPast(pressed, { x: moved.clientX, y: moved.clientY });
        const to = dragging ? this.worldOf(moved, source) : null;
        if (to !== null) drags.move(pointer, to);
      },
      end: (ended, lost) => {
        this.follows.delete(pointer);
        const to = lost || !dragging ? null : this.worldOf(ended, source);
        if (to === null) drags.cancel(pointer);
        else drags.release(pointer, to);
      },
    });
    follow.capture();
    this.follows.set(pointer, follow);
  };

  /** A press on the bare map with the pencil on: a line follows that pointer until it lets go. */
  private draw(event: PointerEvent, at: Point, store: TableStore, source: PlayerFrameSource): void {
    const beside = this.worldOf({ clientX: event.clientX + 1, clientY: event.clientY }, source);
    if (beside === null) return;
    const strokes = this.strokesOf(store, source);
    const pointer = event.pointerId;
    // The line trails the finger by the same few pixels of glass at any zoom
    const slack = STEADY_SLACK * Math.hypot(beside.x - at.x, beside.y - at.y);
    if (!strokes.press(pointer, at, this.inputs.look(), slack)) return;
    event.preventDefault();
    const pressed = { x: event.clientX, y: event.clientY };
    // A tap that never leaves its place draws nothing
    let dragging = false;
    const follow = followPointer(this.canvas, event, {
      move: (moved) => {
        dragging ||= movedPast(pressed, { x: moved.clientX, y: moved.clientY });
        if (!dragging) return;
        // Every place the system saw between two frames, so a fast line keeps its curve
        const seen = moved.getCoalescedEvents?.() ?? [];
        const places = (seen.length > 0 ? seen : [moved]).flatMap((one) => this.worldOf(one, source) ?? []);
        strokes.move(pointer, places);
      },
      end: (_ended, lost) => {
        this.follows.delete(pointer);
        if (lost || !dragging) strokes.cancel(pointer);
        else strokes.release(pointer);
      },
    });
    follow.capture();
    this.follows.set(pointer, follow);
  }

  private readonly onHover = (): void => {
    if (this.inputs.enabled()) this.wake(true);
  };

  private readonly onBlur = (): void => this.dropAll();

  /** The place on the map under a pointer, through the frame players see now; null while they see no live frame of `source`. */
  private worldOf(event: ClientPoint, source: PlayerFrameSource): Point | null {
    if (this.inputs.source() !== source) return null;
    const frame = this.inputs.frame(source);
    if (frame === null) return null;
    const rect = this.canvas.getBoundingClientRect();
    const centre = { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
    const box = { width: this.canvas.clientWidth, height: this.canvas.clientHeight };
    return playerWindowWorldPoint({ x: event.clientX, y: event.clientY }, centre, box, frame, this.inputs.turnDegrees());
  }

  /** The drags of the scene the window shows: another scene's store gets its own, and the last one's end. */
  private dragsOf(store: TableStore, source: PlayerFrameSource): PlayerWindowDrags {
    this.dragsSource = source;
    if (this.drags !== null && this.dragsStore === store) return this.drags;
    this.drags?.stop();
    this.dragsStore = store;
    this.strokes?.cancelAll();
    this.strokes = new PlayerWindowStrokes(store, {
      mapSize: () => this.dragsSource?.getMapSize?.() ?? null,
      show: (strokes) => this.dragsSource?.showTableStrokes?.(strokes),
    });
    this.drags = new PlayerWindowDrags(store, {
      mapSize: () => this.dragsSource?.getMapSize?.() ?? null,
      showRulers: (starts) => this.dragsSource?.showTableDrags?.(starts),
      now: () => Date.now(),
      setTimer: (run, ms) => this.win.setTimeout(run, ms),
      clearTimer: (timer) => this.win.clearTimeout(timer),
    });
    return this.drags;
  }

  /** The lines of the scene the window shows; they share the drags' store, and are made with them. */
  private strokesOf(store: TableStore, source: PlayerFrameSource): PlayerWindowStrokes {
    this.dragsOf(store, source);
    if (this.strokes === null) throw new Error('the player window has no strokes for its scene');
    return this.strokes;
  }

  /** Stops following every pointer, puts what they held back and drops the lines under way. */
  private dropAll(): void {
    for (const follow of this.follows.values()) follow.stop();
    this.follows.clear();
    this.drags?.cancelAll();
    this.strokes?.cancelAll();
  }

  /** Drawing ended while a line was under way: the line goes, and its pointer is followed no longer. Drags stay. */
  private dropStrokes(): void {
    if (this.strokes?.active !== true) return;
    this.dropAll();
  }

  /** Shows the cursor, and while `rest` hides it again once it has rested. */
  private wake(rest: boolean): void {
    if (this.idle !== undefined) this.win.clearTimeout(this.idle);
    this.idle = undefined;
    this.body.classList.remove(PLAYER_WINDOW_IDLE_CLASS);
    if (!rest) return;
    this.idle = this.win.setTimeout(() => {
      this.idle = undefined;
      this.body.classList.add(PLAYER_WINDOW_IDLE_CLASS);
    }, CURSOR_IDLE_MS);
  }
}
