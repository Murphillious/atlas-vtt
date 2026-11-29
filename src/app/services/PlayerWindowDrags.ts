import { isLit } from '../online/gm/atlasLighting';
import { MoveRate, sceneWalls, type MapSize, type MoveContext } from '../online/gm/moveCheck';
import { PlayerDrags } from '../online/gm/playerDrags';
import type { MoveState, MoveStore } from '../online/gm/playerMoves';
import { levelObjects } from '../levels/levelObjects';
import type { ViewAtlasState } from '../storeFactory';
import { mapTokens } from '../tokens/offMap';
import type { Point } from './playerWindowPoint';

/** The scene the table's pointers name: there is one, the one the player window shows. */
const SCENE = 'player-window';
/** A resting finger says so this often, so its drag is not taken for one that stopped (`DRAG_IDLE_MS`). */
const HEARTBEAT_MS = 1_000;
/** Pointers of the GM's own machine come at the display's rate, several at once. */
const TABLE_DRAG_BURST = 240;
const TABLE_DRAGS_PER_SECOND = 240;

/** The view store of the scene the player window shows, written as the GM writes it. */
export interface TableStore extends MoveStore {
  getState(): MoveState & ViewAtlasState;
  subscribe(listener: (state: MoveState & ViewAtlasState) => void): () => void;
}

/**
 * Whether a view's store can be written as the table writes it. Atlas's view stores take a recipe
 * (their immer middleware), which their declared type leaves out, so it is asked of the store itself.
 */
export function isTableStore(value: unknown): value is TableStore {
  return (typeof value === 'object' || typeof value === 'function') && value !== null
    && 'getState' in value && typeof value.getState === 'function'
    && 'setState' in value && typeof value.setState === 'function'
    && 'subscribe' in value && typeof value.subscribe === 'function';
}

export interface TableDragPorts {
  /** The map's size in world pixels, or null while it is unknown. */
  mapSize(): MapSize | null;
  /** Measures the drags under way for the table and the GM: where each dragged token was taken from, by token id. */
  showRulers?(starts: ReadonlyMap<string, Point>): void;
  now(): number;
  setTimer(run: () => void, ms: number): number;
  clearTimer(timer: number): void;
}

/** A pointer's hold of a token: which, how far its centre lies from the pointer, and where the pointer last took it. */
interface Hold {
  readonly tokenId: string;
  readonly offset: Point;
  at: Point;
}

const senderOf = (pointer: number): string => `table:${pointer}`;

/**
 * Tokens dragged on the player window itself, by fingers, pens or a mouse on the glass players sit
 * at. Each pointer is a player of its own to `PlayerDrags`, which moves the tokens as it moves those
 * of online players: followed live through the store, stopped at walls on a lit scene, put down
 * snapped as the GM's own drop, one undo step for the drags under way together, and given up to the
 * GM the moment the GM holds a token. A token is one pointer's at a time, and keeps the place under
 * the pointer it was taken at. Which tokens may be taken is the caller's to say (those players see).
 */
export class PlayerWindowDrags {
  private readonly drags: PlayerDrags;
  private readonly holds = new Map<number, Hold>();
  private readonly unsubscribe: () => void;
  private beat: number | undefined;
  /** Whether a ruler may still show: once none does, the store's other changes are not told on. */
  private measuring = false;

  constructor(private readonly store: TableStore, private readonly ports: TableDragPorts) {
    this.drags = new PlayerDrags(store, {
      context: (state) => this.context(state),
      now: () => ports.now(),
      setTimer: (run, ms) => ports.setTimer(run, ms),
      clearTimer: (timer) => ports.clearTimer(timer),
    }, new MoveRate(TABLE_DRAG_BURST, TABLE_DRAGS_PER_SECOND));
    this.unsubscribe = store.subscribe((state) => {
      this.drags.storeChanged(state);
      this.showRulers();
    });
  }

  /** Whether any pointer holds a token. */
  get active(): boolean {
    return this.holds.size > 0;
  }

  /** A pointer takes the token under it at `at`; false where another pointer holds it or it is on the map no longer. */
  press(pointer: number, tokenId: string, at: Point): boolean {
    if (this.holds.has(pointer) || this.holderOf(tokenId) !== undefined) return false;
    const token = mapTokens(levelObjects(this.store.getState()))[tokenId];
    if (token === undefined) return false;
    this.holds.set(pointer, { tokenId, offset: { x: token.x - at.x, y: token.y - at.y }, at });
    return true;
  }

  /** The pointer moved to `at`: its token follows, as far as walls and the GM let it. */
  move(pointer: number, at: Point): void {
    const hold = this.holds.get(pointer);
    if (hold === undefined) return;
    hold.at = at;
    this.send(pointer, hold);
    this.showRulers();
    this.armBeat();
  }

  /** The pointer let go at `at`: its token is put down there, if a drag of it was under way. */
  release(pointer: number, at: Point): void {
    const hold = this.holds.get(pointer);
    if (hold === undefined) return;
    hold.at = at;
    this.drags.drop(senderOf(pointer), { t: 'move', scene: SCENE, id: hold.tokenId, ...this.placeOf(hold) });
    this.letGo(pointer);
  }

  /** The pointer was lost: its token goes back where it was taken from. */
  cancel(pointer: number): void {
    const hold = this.holds.get(pointer);
    if (hold === undefined) return;
    this.drags.cancel(senderOf(pointer), { t: 'drag-cancel', scene: SCENE, id: hold.tokenId });
    this.letGo(pointer);
  }

  /** Every pointer is lost at once: the window lost its focus, or shows this scene no longer. */
  cancelAll(): void {
    for (const pointer of [...this.holds.keys()]) this.cancel(pointer);
  }

  /** Ends everything and stops hearing the store. */
  stop(): void {
    this.cancelAll();
    this.drags.stop();
    this.unsubscribe();
    this.showRulers();
  }

  /** The rulers follow the drags under way: every step of one, and its end once. */
  private showRulers(): void {
    const starts = this.drags.starts();
    if (starts.size === 0 && !this.measuring) return;
    this.measuring = starts.size > 0;
    this.ports.showRulers?.(starts);
  }

  private send(pointer: number, hold: Hold): void {
    this.drags.receive(senderOf(pointer), { t: 'drag', scene: SCENE, id: hold.tokenId, ...this.placeOf(hold) });
  }

  /** Where the pointer takes its token's centre, kept on the map: a finger that leaves the map's edge leaves the token at it. */
  private placeOf(hold: Hold): Point {
    const x = hold.at.x + hold.offset.x;
    const y = hold.at.y + hold.offset.y;
    const map = this.ports.mapSize();
    if (map === null) return { x, y };
    return { x: Math.min(Math.max(x, 0), map.width), y: Math.min(Math.max(y, 0), map.height) };
  }

  private holderOf(tokenId: string): number | undefined {
    for (const [pointer, hold] of this.holds) if (hold.tokenId === tokenId) return pointer;
    return undefined;
  }

  private context(state: MoveState): MoveContext {
    const view = this.store.getState();
    const map = this.ports.mapSize();
    return {
      scene: SCENE,
      // The table knows tokens by their own ids, and only those a pointer holds
      listedToken: (alias) => (this.holderOf(alias) === undefined ? undefined : alias),
      ownerOf: (tokenId) => {
        const pointer = this.holderOf(tokenId);
        return pointer === undefined ? undefined : senderOf(pointer);
      },
      tokens: mapTokens(state.objects),
      map,
      walls: sceneWalls(levelObjects(view).walls, isLit(view), map),
    };
  }

  private letGo(pointer: number): void {
    this.holds.delete(pointer);
    // The store may have told of the drag's last write before the drag was over
    this.showRulers();
    if (this.holds.size === 0) this.cancelBeat();
  }

  private armBeat(): void {
    if (this.beat !== undefined) return;
    this.beat = this.ports.setTimer(() => {
      this.beat = undefined;
      for (const [pointer, hold] of this.holds) {
        if (this.drags.draggerOf(hold.tokenId) === senderOf(pointer)) this.send(pointer, hold);
      }
      if (this.holds.size > 0) this.armBeat();
    }, HEARTBEAT_MS);
  }

  private cancelBeat(): void {
    if (this.beat !== undefined) this.ports.clearTimer(this.beat);
    this.beat = undefined;
  }
}
