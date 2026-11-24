import type { DrawLook } from '../online/protocol/draw';
import type { PlayerFrame } from '../types/playerFrame';
import { followPointer, type PointerFollow } from '../utils/pointerDrag';
import type { PlayerFrameSource } from './PlayerFrameMirror';
import { TablePointers } from './TablePointers';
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
 * Presses on the player window's map, by a finger, a pen, or the mouse a system makes of either:
 * each is turned into its place on the map and handed to `pointers`, which decides what it does
 * (`TablePointers`: a token under it moves, the bare map takes a line while the pencil is on).
 * The window pans, zooms and selects nothing, which stay the GM's. A pointer that is lost, a
 * window that loses its focus and a picture that is held meanwhile put the token back and drop
 * the line.
 */
export class PlayerWindowTouch {
  /** What the window's presses do; the same pointers take presses on a stream of the picture. */
  readonly pointers: TablePointers;
  private readonly win: Window;
  private readonly follows = new Map<number, PointerFollow>();
  private idle: number | undefined;

  private readonly body: HTMLElement;
  private readonly surfaces: readonly HTMLElement[];

  /**
   * `overlays` is the layer the players' widgets, lists and rolls stand in, which lies over the
   * whole canvas: a press on the layer itself, beside all of them, is a press on the map under it.
   */
  constructor(private readonly canvas: HTMLCanvasElement, overlays: HTMLElement, private readonly inputs: PlayerWindowTouchInputs) {
    const win = canvas.ownerDocument.defaultView ?? window;
    this.win = win;
    this.pointers = new TablePointers({
      enabled: () => inputs.enabled(),
      source: () => inputs.source(),
      drawing: () => inputs.drawing(),
      look: () => inputs.look(),
      setTimer: (run, ms) => win.setTimeout(run, ms),
      clearTimer: (timer) => win.clearTimeout(timer),
    });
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
    this.pointers.refresh();
    for (const [pointer, follow] of [...this.follows]) {
      if (this.pointers.holds(pointer)) continue;
      follow.stop();
      this.follows.delete(pointer);
    }
    if (!enabled) this.wake(false);
  }

  destroy(): void {
    for (const surface of this.surfaces) surface.removeEventListener('pointerdown', this.onDown);
    this.win.removeEventListener('pointermove', this.onHover);
    this.win.removeEventListener('blur', this.onBlur);
    this.body.classList.remove(PLAYER_WINDOW_TOUCH_CLASS);
    this.dropOwn();
    this.pointers.stop();
    this.wake(false);
  }

  private readonly onDown = (event: PointerEvent): void => {
    // A press on a widget, a list or a roll is theirs: only one on the map itself, or on the bare layer over it, is taken
    if (event.target !== event.currentTarget) return;
    if (!this.inputs.enabled() || event.button !== 0 || this.follows.has(event.pointerId)) return;
    const source = this.inputs.source();
    if (!source) return;
    const at = this.worldOf(event, source);
    const beside = this.worldOf({ clientX: event.clientX + 1, clientY: event.clientY }, source);
    if (at === null || beside === null) return;
    const pointer = event.pointerId;
    if (!this.pointers.down(pointer, at, Math.hypot(beside.x - at.x, beside.y - at.y))) return;
    event.preventDefault();
    const follow = followPointer(this.canvas, event, {
      move: (moved) => {
        // Every place the system saw between two frames, so a fast line keeps its curve
        const seen = moved.getCoalescedEvents?.() ?? [];
        this.pointers.move(pointer, (seen.length > 0 ? seen : [moved]).flatMap((one) => this.worldOf(one, source) ?? []));
      },
      end: (ended, lost) => {
        this.follows.delete(pointer);
        this.pointers.up(pointer, lost ? null : this.worldOf(ended, source));
      },
    });
    follow.capture();
    this.follows.set(pointer, follow);
  };

  private readonly onHover = (): void => {
    if (this.inputs.enabled()) this.wake(true);
  };

  private readonly onBlur = (): void => this.dropOwn();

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

  /** Stops following the window's own pointers and puts back what they held: a stream's pointers are not the window's to lose. */
  private dropOwn(): void {
    const own = [...this.follows.keys()];
    for (const follow of this.follows.values()) follow.stop();
    this.follows.clear();
    this.pointers.cancelAll((pointer) => own.includes(pointer));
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
