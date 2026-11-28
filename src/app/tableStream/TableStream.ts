import type { Screen } from '../types/playerFrame';
import { HalfEncoders, halvesEncodable } from './halfEncoders';
import type { StreamHttpModule } from './nodeModules';
import { OverlayMirror, type OverlayStyles } from './overlayMirror';
import { encodeShownImage, type BoardImage } from './shownImage';
import { streamScreenFor, type TableStreamLayout } from './streamLayout';
import { encodeStreamFrame, OVERLAY_PARTS, parsePageNote, STREAM_CODEC, STREAM_HALF, type OverlayPart, type PencilState, type PicturePoint, type StreamNote } from './streamProtocol';
import { showDiceAtRest } from './restingDice';
import { tablePageHtml } from './tablePage';
import { TableStreamServer, type StreamClient, type StreamClientHandler } from './TableStreamServer';

/** Bytes that may wait to leave this computer before frames are left out: about a tenth of a second of stream. */
const MAX_BACKLOG = 1_000_000;
/**
 * Frames that may be on their way at once: sent and not yet shown by the page. The page shows a
 * frame as fast as its decoders allow, which may be slower than this computer draws; without the
 * limit the frames between would wait in line and the picture fall seconds behind.
 */
const MAX_IN_FLIGHT = 3;
/** A page that showed nothing for this long has lost the frames in flight: the stream starts over with a key frame. */
const STALLED_MS = 1500;
/** How soon a frame that was left out is asked for again. */
const RETRY_MS = 30;
/** How often the page is told the delay it shows. */
const DELAY_EVERY = 20;
/** While a page waits and no player window is open, how often one is looked for. */
const WINDOW_RETRY_MS = 1000;

/** The player window, as far as the stream draws on it: its picture, at the stream's size. */
export interface StreamedWindow {
  /** Has the players' picture drawn for `screen` whatever the window's own size, to be shown turned `turn` degrees; null gives the window its own back. */
  setStreamScreen(screen: Screen | null, turn?: number): void;
  /** The elements shown over the map on the page, one per part, the same ones whatever scene is presented. */
  streamOverlayParts(): Record<OverlayPart, HTMLElement>;
  /** What dresses those elements. */
  streamStyles(): OverlayStyles | null;
  readStreamImage(path: string): Promise<ArrayBuffer | null>;
  streamInitiativeScale(): number;
  /** Hears of every frame that was brought onto the players' canvas, with that canvas. */
  onMirrored(listener: (canvas: HTMLCanvasElement) => void): () => void;
  /** Has the picture brought onto the canvas again, though nothing in it changed. */
  requestStreamFrame(): void;
  /** A finger on the page's picture, its places as shares of the picture. */
  streamPointer(kind: 'down' | 'move' | 'up' | 'cancel', id: number, places: readonly PicturePoint[]): { readonly id: string; readonly name: string } | null;
  /** The page is gone: its fingers are lost. */
  cancelStreamPointers(): void;
  /** The players' pencil, which the page shows too; null while the window has none. */
  pencilState(): PencilState | null;
  onPencilChange(listener: () => void): () => void;
  setPencil(on: boolean): void;
  pickPencilInk(ink: string): void;
}

export interface TableStreamDeps {
  readonly http: StreamHttpModule;
  readonly sha1Base64: (text: string) => string;
  readonly port: number;
  /** The open player window, or null while there is none. */
  window(): StreamedWindow | null;
  /** The image players are shown over the map (Display Image on Player View); null while none is. */
  image(): Blob | null;
  onImageChange(listener: () => void): () => void;
  /** An image as a board is sent it; null for one that cannot be drawn. */
  boardImage(blob: Blob): Promise<BoardImage | null>;
  /** How the picture lies on the board. */
  layout(): TableStreamLayout;
  now(): number;
  setTimer(run: () => void, ms: number): number;
  clearTimer(timer: number): void;
  onListenError(error: unknown): void;
  /** This computer cannot encode the stream; told once per page. */
  onCannotEncode(): void;
}

/**
 * The players' picture streamed to a page (a touch board's browser): while a page is connected
 * the player window draws at the stream's size, and every frame it shows is encoded as two halves
 * and sent. A frame is left out, never queued, while the encoders or the connection are behind,
 * and asked for again a moment later, so the page always ends on the picture as it is.
 */
export class TableStream {
  private readonly server: TableStreamServer;
  private client: StreamClient | null = null;
  private encoders: HalfEncoders | null = null;
  /** The window the encoders were made in: the player window's, which is another once the GM opened it anew. */
  private encodersWindow: Window | null = null;
  private watchTimer: number | undefined;
  private stopImages: (() => void) | null = null;
  /** Counts what the page was told of the shown image: an image that took long to draw never follows a later one. */
  private imageTold = 0;
  /** Each shown image as the board gets it, drawn once: a page that connects again gets the same. */
  private readonly boardImages = new WeakMap<Blob, Promise<BoardImage | null>>();
  /** Whether encoding was looked into for this page: once, since the answer is the computer's. */
  private encoding: 'unknown' | 'asking' | 'yes' | 'no' = 'unknown';
  private stopHearing: (() => void) | null = null;
  private streamed: StreamedWindow | null = null;
  private timer: number | undefined;
  private n = 0;
  private needsKey = true;
  private mirrors: OverlayMirror[] = [];
  /** What the page was last told of the layer the overlays stand in. */
  private layerTold = '';
  /** The document whose stylesheet the page was last sent: the player window's, which is another after it was closed and opened. */
  private styledFor: Document | null = null;
  private readonly sentAt = new Map<number, number>();
  private shown = 0;
  /** The newest frame the page said it showed, and when it said so. */
  private lastShown = 0;
  private lastShownAt = 0;
  /** Whether the page measures the stream, and so wants frames without end. */
  private running = false;
  /** Whether a frame was left out because the page was behind: it is asked for again the moment the page catches up. */
  private owed = false;

  constructor(private readonly deps: TableStreamDeps) {
    this.server = new TableStreamServer({
      http: deps.http,
      sha1Base64: deps.sha1Base64,
      port: deps.port,
      page: tablePageHtml,
      connected: (client) => this.connected(client),
      onListenError: (error) => deps.onListenError(error),
    });
  }

  start(): void {
    this.server.start();
    this.stopImages ??= this.deps.onImageChange(() => this.tellImage());
  }

  stop(): void {
    this.stopImages?.();
    this.stopImages = null;
    this.server.stop();
    this.release();
  }

  /** The board's layout or the list's size may have changed: the picture and the list lie as they say now. */
  layoutChanged(): void {
    if (this.streamed === null) return;
    const { rotation } = this.deps.layout();
    this.streamed.setStreamScreen(streamScreenFor(rotation), rotation);
    this.tellLayer();
  }

  private connected(client: StreamClient): StreamClientHandler {
    this.release();
    this.client = client;
    this.running = false;
    this.owed = false;
    this.encoding = 'unknown';
    this.startOver();
    this.tell({ t: 'config', codec: STREAM_CODEC, width: STREAM_HALF.width, height: STREAM_HALF.height });
    this.attach();
    this.tellImage();
    return {
      text: (text) => this.heard(client, text),
      closed: () => {
        if (this.client === client) this.release();
      },
    };
  }

  /** Takes the player window for the stream; while none is open, looks again soon. */
  private attach(): void {
    if (this.client === null || this.streamed !== null) return;
    const streamed = this.deps.window();
    if (streamed === null) {
      this.tell({ t: 'status', text: 'Open the player window in Atlas to see the map here.' });
      this.later(() => this.attach(), WINDOW_RETRY_MS);
      return;
    }
    this.streamed = streamed;
    const { rotation } = this.deps.layout();
    streamed.setStreamScreen(streamScreenFor(rotation), rotation);
    this.styledFor = null;
    this.layerTold = '';
    this.tellLayer();
    const parts = streamed.streamOverlayParts();
    // One mirror per part: a timer that counts each second tells its widgets again, never the list or a roll beside it
    this.mirrors = OVERLAY_PARTS.map((part) => new OverlayMirror(parts[part], {
      readImage: (path) => streamed.readStreamImage(path),
      // Dice are no elements: a roll thrown as dice is told once they lie, with their picture
      ...(part === 'dice' && { prepare: showDiceAtRest }),
      changed: (html) => this.tell({ t: 'overlay', part, html }),
      setTimer: (run, ms) => this.deps.setTimer(run, ms),
      clearTimer: (timer) => this.deps.clearTimer(timer),
    }));
    this.tell({ t: 'status', text: 'The player window is open. Waiting for its first picture.' });
    const stopFrames = streamed.onMirrored((canvas) => this.frame(canvas));
    const stopPencil = streamed.onPencilChange(() => this.tellPencil());
    this.stopHearing = () => {
      stopFrames();
      stopPencil();
    };
    this.tellPencil();
    streamed.requestStreamFrame();
    this.watch();
  }

  /**
   * Looks now and then whether the player window is still the one streamed. Presenting from a
   * closed window opens another, whose frames nobody here hears of: the page then takes that one.
   */
  private watch(): void {
    if (this.watchTimer !== undefined) this.deps.clearTimer(this.watchTimer);
    this.watchTimer = this.deps.setTimer(() => {
      this.watchTimer = undefined;
      if (this.client === null || this.streamed === null) return;
      if (this.deps.window() === this.streamed) return this.watch();
      this.letGo();
      this.attach();
    }, WINDOW_RETRY_MS);
  }

  /** Lets go of the player window and all that was made for it; the page stays connected. */
  private letGo(): void {
    if (this.watchTimer !== undefined) this.deps.clearTimer(this.watchTimer);
    this.watchTimer = undefined;
    this.stopHearing?.();
    this.stopHearing = null;
    for (const mirror of this.mirrors) mirror.stop();
    this.mirrors = [];
    this.streamed?.cancelStreamPointers();
    this.streamed?.setStreamScreen(null);
    this.streamed = null;
    this.closeEncoders();
    this.startOver();
  }

  private closeEncoders(): void {
    this.encoders?.close();
    this.encoders = null;
    this.encodersWindow = null;
  }

  private release(): void {
    if (this.timer !== undefined) this.deps.clearTimer(this.timer);
    this.timer = undefined;
    this.letGo();
    const client = this.client;
    this.client = null;
    client?.close();
  }

  private heard(client: StreamClient, text: string): void {
    if (this.client !== client) return;
    const note = parsePageNote(text);
    if (note === null) return;
    if (note.t === 'key') {
      this.startOver();
      this.streamed?.requestStreamFrame();
    } else if (note.t === 'run') {
      this.running = true;
      this.streamed?.requestStreamFrame();
    } else if (note.t === 'pointer') {
      const pin = this.streamed?.streamPointer(note.kind, note.id, note.places) ?? null;
      const at = note.places[note.places.length - 1];
      // A tapped pin is named where the finger was: its name alone, never its note
      if (pin !== null && at !== undefined) this.tell({ t: 'pin', id: pin.id, name: pin.name, x: at.x, y: at.y });
    } else if (note.t === 'pencil') {
      this.streamed?.setPencil(note.on);
    } else if (note.t === 'ink') {
      this.streamed?.pickPencilInk(note.ink);
    } else if (note.t === 'error') {
      console.warn('[Atlas] The table page could not decode the stream:', note.message);
    } else {
      const sent = this.sentAt.get(note.n);
      for (const n of this.sentAt.keys()) if (n <= note.n) this.sentAt.delete(n);
      this.shown += 1;
      this.lastShown = Math.max(this.lastShown, note.n);
      this.lastShownAt = this.deps.now();
      if (this.running || this.owed) this.streamed?.requestStreamFrame();
      if (sent !== undefined && this.shown % DELAY_EVERY === 0) this.tell({ t: 'delay', ms: this.deps.now() - sent });
    }
  }

  /** A frame is on the players' canvas: it goes to the page, unless the page is still behind on the ones before. */
  private frame(canvas: HTMLCanvasElement): void {
    const client = this.client;
    if (client === null) return;
    this.dressFor(canvas.ownerDocument);
    const encoders = this.encodersFor(canvas);
    if (encoders === null) return;
    const now = this.deps.now();
    if (this.n - this.lastShown >= MAX_IN_FLIGHT && now - this.lastShownAt > STALLED_MS) this.startOver();
    if (encoders.busy || client.backlog > MAX_BACKLOG || this.n - this.lastShown >= MAX_IN_FLIGHT) {
      this.owed = true;
      this.later(() => this.streamed?.requestStreamFrame(), RETRY_MS);
      return;
    }
    this.owed = false;
    // A page that measures the stream gets the next frame at once, as a panned map would bring it
    if (this.running) this.later(() => this.streamed?.requestStreamFrame(), 0);
    this.n += 1;
    this.sentAt.set(this.n, now);
    try {
      encoders.encode(canvas, this.n, this.needsKey, this.deps.layout().rotation);
      this.needsKey = false;
    } catch (error) {
      console.error('[Atlas] The table stream could not take a frame', error);
      this.tell({ t: 'status', text: `Atlas could not take the picture: ${String(error)}` });
    }
  }

  /** The encoders, made with the first frame, in the window the canvas belongs to; null while this computer's answer is out, or is no. */
  private encodersFor(canvas: HTMLCanvasElement): HalfEncoders | null {
    const win = canvas.ownerDocument.defaultView;
    // Encoders of a window that is gone take frames and give none back: the picture stood still for good
    if (this.encoders !== null && win !== this.encodersWindow) {
      this.closeEncoders();
      this.startOver();
    }
    if (this.encoders !== null) return this.encoders;
    if (win === null || this.encoding === 'asking' || this.encoding === 'no') return null;
    if (this.encoding === 'unknown') {
      this.encoding = 'asking';
      const client = this.client;
      void halvesEncodable(win).then((able) => {
        if (this.client !== client) return;
        this.encoding = able ? 'yes' : 'no';
        if (able) this.streamed?.requestStreamFrame();
        else {
          this.tell({ t: 'status', text: 'The computer running Atlas cannot encode this stream (no H.265 video encoder).' });
          this.deps.onCannotEncode();
        }
      });
      return null;
    }
    const { VideoEncoder: Encoder, VideoFrame: Frame, OffscreenCanvas: Offscreen } = win as Window & { VideoEncoder?: typeof VideoEncoder; VideoFrame?: typeof VideoFrame; OffscreenCanvas?: typeof OffscreenCanvas };
    if (Encoder === undefined || Frame === undefined || Offscreen === undefined) return null;
    this.encodersWindow = win;
    this.encoders = new HalfEncoders(
      Object.assign(win, { VideoEncoder: Encoder, VideoFrame: Frame, OffscreenCanvas: Offscreen }),
      (frame) => this.client?.send(encodeStreamFrame(frame)),
      (error) => {
        console.error('[Atlas] The table stream could not encode a frame', error);
        this.tell({ t: 'status', text: `Atlas could not encode the picture: ${String(error)}` });
        // Encoders that failed are closed: the next frame makes new ones, which start with a key frame
        this.closeEncoders();
        this.startOver();
      },
    );
    return this.encoders;
  }

  /** Nothing is on its way any more: the next frame is a key frame, and the first of a new count. */
  private startOver(): void {
    this.needsKey = true;
    this.lastShown = this.n;
    this.lastShownAt = this.deps.now();
    this.sentAt.clear();
  }

  private tellLayer(): void {
    if (this.streamed === null) return;
    const { trackerFacing, rotation } = this.deps.layout();
    const note: StreamNote = { t: 'layer', facing: trackerFacing, scale: this.streamed.streamInitiativeScale(), turn: rotation };
    const told = JSON.stringify(note);
    if (told === this.layerTold) return;
    this.layerTold = told;
    this.tell(note);
  }

  /** The page is dressed by the stylesheet of the document the picture comes from, sent once per document. */
  private dressFor(doc: Document): void {
    if (doc === this.styledFor) return;
    const styles = this.streamed?.streamStyles();
    if (!styles) return;
    this.styledFor = doc;
    this.tell({ t: 'style', ...styles });
  }

  /** Tells the page the image players are shown, or that none is: the image itself, once, never as video. */
  private tellImage(): void {
    const client = this.client;
    if (client === null) return;
    const told = ++this.imageTold;
    const blob = this.deps.image();
    if (blob === null) return this.tell({ t: 'image', shown: false });
    let drawn = this.boardImages.get(blob);
    if (drawn === undefined) {
      drawn = this.deps.boardImage(blob).catch(() => null);
      this.boardImages.set(blob, drawn);
    }
    void drawn.then((image) => {
      if (this.client !== client || told !== this.imageTold) return;
      if (image === null) this.tell({ t: 'image', shown: false });
      else client.send(encodeShownImage(image));
    });
  }

  private tellPencil(): void {
    const state = this.streamed?.pencilState();
    if (state) this.tell({ t: 'pencil', ...state });
  }

  private tell(note: StreamNote): void {
    this.client?.send(JSON.stringify(note));
  }

  private later(run: () => void, ms: number): void {
    if (this.timer !== undefined) return;
    this.timer = this.deps.setTimer(() => {
      this.timer = undefined;
      run();
    }, ms);
  }
}
