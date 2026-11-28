import type { DecodedHalf, FramePairs } from './framePairs';
import { framePairs } from './framePairs';
import { decodeStreamFrame, type StreamFrame } from './streamProtocol';
import { showInPlace } from './keyedChildren';
import { decodeShownImage } from './shownImage';

/** What the page is given of this module's own code: it runs in a browser that has none of Atlas. */
interface PageParts {
  framePairs<Half extends DecodedHalf>(show: (n: number, left: Half, right: Half) => void): FramePairs<Half>;
  decodeStreamFrame(message: ArrayBuffer): StreamFrame | null;
  showInPlace(target: Element, fresh: readonly Node[]): void;
  decodeShownImage(message: ArrayBuffer): { mime: string; bytes: Uint8Array } | null;
}

/**
 * The table's page, as it runs in the board's browser: takes the stream's frames from the socket,
 * decodes the two halves with a hardware decoder each and shows them side by side as one picture.
 * Every finger on it is told to Atlas, where it moves a token or draws a line; the players' pencil
 * stands in a corner while the GM offers it. A first touch makes the page full screen. A line of
 * numbers at the top says how the stream fares; a double tap on it hides it.
 *
 * Self-contained: `tablePageHtml` writes this function's own text into the page, so it names
 * nothing outside itself but what it is handed (`parts`) and the browser.
 */
export function tablePage(parts: PageParts): void {
  const canvas = document.querySelector('canvas');
  const status = document.querySelector('#status');
  if (!canvas || !status) return;
  const say = (text: string): void => {
    status.textContent = text;
  };
  if (typeof VideoDecoder === 'undefined') {
    say('This browser offers no video decoder to this page. Open it as http://localhost.');
    return;
  }
  /**
   * How the halves reach the screen: played by a video element each (the default: on a Vibe board
   * 30 frames a second, where drawing 4K onto a canvas reached 15), drawn onto one canvas
   * (`?show=canvas`, and wherever a page cannot feed a video element frames), or not at all
   * (`?show=none`, which measures decoding alone). `?run` has frames sent without end, to measure
   * the stream on a picture that stands still.
   */
  const asked = new URLSearchParams(location.search);
  const showing = asked.get('show') ?? 'video';

  type Generator = { readonly writable: WritableStream<VideoFrame> };
  const Track = (window as unknown as { MediaStreamTrackGenerator?: new (init: { kind: 'video' }) => Generator & MediaStreamTrack }).MediaStreamTrackGenerator;
  const writers: WritableStreamDefaultWriter<VideoFrame>[] = [];
  let context: CanvasRenderingContext2D | null = null;
  const videos = [...document.querySelectorAll('video')];
  if (showing === 'video' && Track !== undefined && videos.length === 2) {
    canvas.hidden = true;
    for (const video of videos) {
      const track = new Track({ kind: 'video' });
      video.hidden = false;
      video.srcObject = new MediaStream([track]);
      writers.push(track.writable.getWriter());
    }
  } else if (showing !== 'none') {
    context = canvas.getContext('2d', { alpha: false, desynchronized: true });
  }

  let decoders: VideoDecoder[] = [];
  let config: VideoDecoderConfig | null = null;
  /** No frame can be decoded until a key frame came: after a start, an error or a gap. */
  let needsKey = true;
  let frames = 0;
  let delay = 0;
  let size = '';
  /** When each frame went to the decoders, and what decoding and showing took since the last count, in ms. */
  const sentToDecode = new Map<number, number>();
  let decodeTime = 0;
  let showTime = 0;
  const socket = new WebSocket(`ws://${location.host}/stream`);
  socket.binaryType = 'arraybuffer';
  const tell = (note: object): void => {
    if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify(note));
  };

  const pairs = parts.framePairs<VideoFrame>((n, left, right) => {
    const started = performance.now();
    decodeTime += started - (sentToDecode.get(n) ?? started);
    for (const sent of [...sentToDecode.keys()]) if (sent <= n) sentToDecode.delete(sent);
    const [leftWriter, rightWriter] = writers;
    if (leftWriter !== undefined && rightWriter !== undefined) {
      // A video element lets go of the frame it was given; the pair's own is let go by the pairing
      void leftWriter.write(left.clone());
      void rightWriter.write(right.clone());
    } else if (context !== null) {
      if (canvas.width !== left.displayWidth * 2 || canvas.height !== left.displayHeight) {
        canvas.width = left.displayWidth * 2;
        canvas.height = left.displayHeight;
      }
      context.drawImage(left, 0, 0);
      context.drawImage(right, left.displayWidth, 0);
    }
    showTime += performance.now() - started;
    frames += 1;
    size = `${left.displayWidth * 2} x ${left.displayHeight}`;
    tell({ t: 'shown', n });
  });

  /** The frame each decoder was last given, for an error to name. */
  const given = [0, 0];
  const failed = (error: unknown, side?: string): void => {
    needsKey = true;
    pairs.clear();
    sentToDecode.clear();
    tell({ t: 'error', message: String(error) });
    tell({ t: 'key' });
    say(`Decoder${side === undefined ? '' : ` (${side})`}: ${String(error)} after frames ${given.join(' and ')}`);
    start();
  };

  function start(): void {
    for (const decoder of decoders) if (decoder.state !== 'closed') decoder.close();
    decoders = [];
    if (config === null) return;
    for (const side of ['left', 'right'] as const) {
      const decoder = new VideoDecoder({ output: (frame) => pairs.add(frame.timestamp, side, frame), error: (error) => failed(error, side) });
      decoder.configure(config);
      decoders.push(decoder);
    }
  }

  socket.addEventListener('message', (event: MessageEvent<unknown>) => {
    if (typeof event.data === 'string') {
      const note = JSON.parse(event.data) as { t?: string; codec?: string; width?: number; height?: number; ms?: number; text?: string; allowed?: boolean; on?: boolean; ink?: string; inks?: string[]; css?: string; variables?: string; bodyClass?: string; html?: string; part?: string; facing?: number; scale?: number; turn?: number; id?: string; name?: string; x?: number; y?: number };
      if (note.t === 'config' && note.codec !== undefined && note.width !== undefined && note.height !== undefined) {
        config = { codec: note.codec, codedWidth: note.width, codedHeight: note.height, hardwareAcceleration: 'prefer-hardware', optimizeForLatency: true };
        needsKey = true;
        start();
        if (asked.has('run')) tell({ t: 'run' });
      } else if (note.t === 'delay' && note.ms !== undefined) delay = note.ms;
      else if (note.t === 'status' && note.text !== undefined) say(note.text);
      else if (note.t === 'style') dress(note.css ?? '', note.variables ?? '', note.bodyClass ?? '');
      else if (note.t === 'overlay') layOver(note.part ?? '', note.html ?? '');
      else if (note.t === 'layer') turnLayer(note.facing ?? 0, note.scale ?? 1, note.turn ?? 0);
      else if (note.t === 'image') showImage(null);
      else if (note.t === 'pin' && typeof note.id === 'string' && typeof note.name === 'string') namePin(note.id, note.name, note.x ?? 0.5, note.y ?? 0.5);
      else if (note.t === 'pencil') drawPencil(note.allowed === true, note.on === true, note.ink ?? '', note.inks ?? []);
      return;
    }
    const image = event.data instanceof ArrayBuffer ? parts.decodeShownImage(event.data) : null;
    if (image !== null) return showImage(image);
    const frame = event.data instanceof ArrayBuffer ? parts.decodeStreamFrame(event.data) : null;
    const [left, right] = decoders;
    if (frame === null || left === undefined || right === undefined) return;
    // A key frame is one for both halves; a frame with a half left out is none
    if (needsKey && !(frame.key && frame.left.length > 0 && frame.right.length > 0)) {
      tell({ t: 'key' });
      return;
    }
    needsKey = false;
    const type = frame.key ? 'key' : 'delta';
    try {
      sentToDecode.set(frame.n, performance.now());
      for (const [index, decoder, data] of [[0, left, frame.left], [1, right, frame.right]] as const) {
        if (data.length === 0) continue;
        given[index] = frame.n;
        decoder.decode(new EncodedVideoChunk({ type, timestamp: frame.n, data }));
      }
    } catch (error) {
      failed(error);
    }
  });
  socket.addEventListener('open', () => say('Connected. Waiting for the picture.'));
  /** Gives the hardware decoders back: a board has few, and a page that keeps them leaves the next one none. */
  const letGo = (): void => {
    pairs.clear();
    config = null;
    start();
  };
  socket.addEventListener('close', () => {
    say('The stream ended. Reload the page to connect again.');
    letGo();
  });
  window.addEventListener('pagehide', () => {
    socket.close();
    letGo();
  });

  window.setInterval(() => {
    if (socket.readyState !== WebSocket.OPEN || size === '') return;
    const each = (total: number): string => (frames > 0 ? (total / frames).toFixed(1) : '0');
    say(`${size} · ${frames} frames/s · ${Math.round(delay)} ms from the Mac · decoding ${each(decodeTime)} ms · showing ${each(showTime)} ms (${showing})`);
    frames = 0;
    decodeTime = 0;
    showTime = 0;
  }, 1000);

  // What stands over the map (the initiative list): Atlas' own elements and stylesheet, shown as they come.
  const atlasStyle = document.querySelector('#atlas-style');
  const overlays = document.querySelector<HTMLElement>('#overlays');
  function dress(css: string, variables: string, bodyClass: string): void {
    if (!atlasStyle) return;
    // The classes Atlas' rules for the player window hang on, and the theme's, by which they tell light from dark
    document.body.className = `${bodyClass} atlas-player-window atlas-player-window--live`;
    atlasStyle.textContent = `body { ${variables} }\n${css}`;
  }
  function turnLayer(facing: number, scale: number, turn: number): void {
    // An image shown over the map lies as the map does, and so does the name of a pin on it
    pinNames?.style.setProperty('--pin-turn', `${turn}deg`);
    shown?.style.setProperty('--shown-turn', `${turn}deg`);
    shown?.classList.toggle('sideways', turn === 90 || turn === 270);
    if (!overlays) return;
    // The layer turns to its readers as the player window's turns with a table TV
    document.body.style.setProperty('--atlas-tv-rotation', `${facing}deg`);
    overlays.classList.toggle('atlas-player-overlays--sideways', facing === 90 || facing === 270);
    overlays.style.setProperty('--atlas-player-initiative-scale', String(scale));
    clearDice();
  }
  /**
   * Rolls stand at the top centre of the layer, which is where an initiative list along that edge
   * lies: then they start under the list. Measured here, where the list has its size; and once
   * more when its height has glided to its content's.
   */
  let clearing = 0;
  function clearDice(again = true): void {
    if (!overlays) return;
    const list = overlays.querySelector<HTMLElement>('.atlas-player-initiative');
    const box = list?.getBoundingClientRect();
    const width = overlays.offsetWidth;
    const height = overlays.offsetHeight;
    let under = 0;
    if (box && box.width > 0 && box.height > 0) {
      // The list's box as the layer's readers see it: the screen's, turned back by the layer's turn
      const turn = Number.parseFloat(document.body.style.getPropertyValue('--atlas-tv-rotation')) || 0;
      const local = (x: number, y: number): { x: number; y: number } => {
        const dx = x - window.innerWidth / 2;
        const dy = y - window.innerHeight / 2;
        const turned = turn === 90 ? { x: dy, y: -dx } : turn === 180 ? { x: -dx, y: -dy } : turn === 270 ? { x: -dy, y: dx } : { x: dx, y: dy };
        return { x: turned.x + width / 2, y: turned.y + height / 2 };
      };
      const a = local(box.left, box.top);
      const b = local(box.right, box.bottom);
      const rolls = overlays.querySelector<HTMLElement>('.atlas-dice-rolls');
      const half = (rolls?.offsetWidth ?? 336) / 2;
      const acrossTheMiddle = Math.min(a.x, b.x) < width / 2 + half && Math.max(a.x, b.x) > width / 2 - half;
      if (acrossTheMiddle && Math.min(a.y, b.y) < height / 4) under = Math.max(a.y, b.y);
    }
    if (under > 0) overlays.style.setProperty('--table-rolls-top', `${Math.round(under + 12)}px`);
    else overlays.style.removeProperty('--table-rolls-top');
    if (!again) return;
    window.clearTimeout(clearing);
    clearing = window.setTimeout(() => clearDice(false), 450);
  }
  function layOver(part: string, html: string): void {
    const target = overlays?.querySelector(`[data-part="${part.replace(/[^a-z]/g, '')}"]`);
    if (!overlays || !target) return;
    // Parsed apart from the page, so nothing in it runs: it is elements and their looks
    const fresh = [...new DOMParser().parseFromString(html, 'text/html').body.childNodes];
    // A roll that already stands stays the elements it is: put anew, it would play its entrance again
    if (part === 'dice') parts.showInPlace(target, fresh);
    else target.replaceChildren(...fresh);
    clearDice();
    if (part !== 'widgets') return;
    // Widgets that stand as a column tell the rows of the initiative list the room they take from the edge, as Atlas' own do
    const column = overlays.querySelector<HTMLElement>('.atlas-widget-bar--column:not(.atlas-widget-bar--leaving) .atlas-widget-container');
    const scaled = Number(/scale\(([\d.]+)\)/.exec(column?.style.transform ?? '')?.[1] ?? 1);
    if (column) overlays.style.setProperty('--atlas-player-widgets-room', `${column.offsetWidth * scaled + 20}px`);
    else overlays.style.removeProperty('--atlas-player-widgets-room');
  }

  // A pin a finger tapped: its name beside the finger, lying as the map lies. Tapped again it goes, and by itself after a while.
  const pinNames = document.querySelector<HTMLElement>('#pin-names');
  const pinLabel = document.querySelector<HTMLTemplateElement>('#pin-name');
  const named = new Map<string, { label: HTMLElement; timer: number }>();
  function unnamePin(id: string): void {
    const shownName = named.get(id);
    if (shownName === undefined) return;
    named.delete(id);
    window.clearTimeout(shownName.timer);
    shownName.label.classList.remove('on');
    window.setTimeout(() => shownName.label.remove(), 300);
  }
  function namePin(id: string, name: string, x: number, y: number): void {
    if (!pinNames) return;
    if (named.has(id)) {
      unnamePin(id);
      return;
    }
    if (name === '') return;
    // A copy of the label the page holds ready: this is the board's browser, which has none of Obsidian's element helpers
    const label = pinLabel?.content.firstElementChild?.cloneNode(true);
    if (!(label instanceof HTMLElement)) return;
    label.style.left = `${x * 100}%`;
    label.style.top = `${y * 100}%`;
    // Text, never markup: a name is whatever the GM wrote
    const text = label.querySelector('span');
    if (text) text.textContent = name;
    pinNames.appendChild(label);
    void label.offsetWidth;
    label.classList.add('on');
    named.set(id, { label, timer: window.setTimeout(() => unnamePin(id), 8000) });
  }

  // An image the GM shows the players: over everything, until the GM closes it. It takes every finger and does nothing with it.
  const shown = document.querySelector<HTMLElement>('#shown');
  const shownImage = shown?.querySelector('img') ?? null;
  let shownUrl = '';
  function showImage(image: { mime: string; bytes: Uint8Array } | null): void {
    if (!shown || !shownImage) return;
    const old = shownUrl;
    shownUrl = image === null ? '' : URL.createObjectURL(new Blob([image.bytes as Uint8Array<ArrayBuffer>], { type: image.mime }));
    if (image !== null) {
      shownImage.src = shownUrl;
      // Fingers that were down move nothing under the image: Atlas is told they are lost
      for (const finger of fingers.values()) tell({ t: 'p', k: 'c', id: finger.id, pts: [] });
      fingers.clear();
    }
    shown.classList.toggle('on', image !== null);
    // The image that leaves fades out as the picture it is; its address is given back once it is gone
    if (old !== '') window.setTimeout(() => URL.revokeObjectURL(old), 1000);
  }

  // The pencil: the GM offers it, players tap it on and off and pick its ink. Atlas holds its state and says how to draw it.
  const pencil = document.querySelector<HTMLElement>('#pencil');
  const pen = document.querySelector<HTMLElement>('#pen');
  const inkButtons = [...document.querySelectorAll<HTMLElement>('.ink')];
  let pencilOn = false;
  function drawPencil(allowed: boolean, on: boolean, ink: string, inks: readonly string[]): void {
    if (!pencil || !pen) return;
    pencilOn = on;
    pencil.hidden = !allowed;
    pen.setAttribute('aria-pressed', String(on));
    inkButtons.forEach((button, index) => {
      const own = inks[index];
      button.hidden = !on || own === undefined;
      button.dataset.ink = own ?? '';
      button.style.background = own ?? '';
      button.setAttribute('aria-pressed', String(own === ink));
    });
  }
  pen?.addEventListener('click', () => tell({ t: 'pencil', on: !pencilOn }));
  for (const button of inkButtons) button.addEventListener('click', () => tell({ t: 'ink', ink: button.dataset.ink ?? '' }));

  // The glass as it is: the window's inner size in pixels. A board's browser in full screen may
  // take `vh` for more than the screen shows (measured: a tenth more), which drew the picture taller
  // than the glass and so set every finger lower on the map than it was.
  const fitPage = (): void => {
    document.documentElement.style.setProperty('--page-w', `${window.innerWidth}px`);
    document.documentElement.style.setProperty('--page-h', `${window.innerHeight}px`);
  };
  fitPage();
  window.addEventListener('resize', fitPage);
  document.addEventListener('fullscreenchange', () => {
    fitPage();
    // The inner size may follow the change a moment later
    window.setTimeout(fitPage, 300);
  });

  // Fingers: each is told to Atlas by its place on the picture, as a share of its width and height.
  const glass = document.querySelector<HTMLElement>('#glass');
  /** The fingers that are down, by the browser's id, each with the small number Atlas knows it by and the places it moved through since they were last told. */
  const fingers = new Map<number, { id: number; places: number[] }>();
  const share = (event: PointerEvent): [number, number] => [event.clientX / window.innerWidth, event.clientY / window.innerHeight];
  const round = (places: number[]): number[] => places.map((part) => Math.round(part * 100000) / 100000);
  const flush = (): void => {
    for (const finger of fingers.values()) {
      if (finger.places.length === 0) continue;
      tell({ t: 'p', k: 'm', id: finger.id, pts: round(finger.places.slice(-64)) });
      finger.places = [];
    }
  };
  let flushing = false;
  glass?.addEventListener('pointerdown', (event) => {
    const taken = new Set([...fingers.values()].map((finger) => finger.id));
    let id = 0;
    while (taken.has(id)) id += 1;
    if (id >= 16) return;
    event.preventDefault();
    glass.setPointerCapture(event.pointerId);
    fingers.set(event.pointerId, { id, places: [] });
    tell({ t: 'p', k: 'd', id, pts: round(share(event)) });
  });
  glass?.addEventListener('pointermove', (event) => {
    const finger = fingers.get(event.pointerId);
    if (finger === undefined) return;
    // Every place the browser saw since its last event, so a fast line keeps its curve
    const seen = event.getCoalescedEvents();
    for (const one of seen.length > 0 ? seen : [event]) finger.places.push(...share(one));
    if (flushing) return;
    flushing = true;
    window.requestAnimationFrame(() => {
      flushing = false;
      flush();
    });
  });
  const lift = (event: PointerEvent, kind: 'u' | 'c'): void => {
    const finger = fingers.get(event.pointerId);
    if (finger === undefined) return;
    flush();
    fingers.delete(event.pointerId);
    tell({ t: 'p', k: kind, id: finger.id, pts: kind === 'u' ? round(share(event)) : [] });
  };
  glass?.addEventListener('pointerup', (event) => {
    lift(event, 'u');
    // A browser goes full screen only as a finger lifts, never as it lands
    if (document.fullscreenElement === null) void document.documentElement.requestFullscreen().catch(() => undefined);
  });
  glass?.addEventListener('pointercancel', (event) => lift(event, 'c'));
  status.addEventListener('dblclick', () => status.toggleAttribute('hidden'));
}

/**
 * The page as the stream serves it: one file, with this module's functions written into it by
 * their own text, so the page and Atlas share one frame format and one pairing rule.
 */
export function tablePageHtml(): string {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, user-scalable=no">
<title>Atlas table</title>
<style>
  html, body { margin: 0; height: 100%; background: #000; overflow: hidden; touch-action: none; }
  canvas { position: fixed; left: 0; top: 0; width: var(--page-w, 100vw); height: var(--page-h, 100vh); object-fit: contain; }
  canvas[hidden], video[hidden] { display: none; }
  video { position: fixed; top: 0; width: calc(var(--page-w, 100vw) / 2); height: var(--page-h, 100vh); object-fit: fill; }
  video.left { left: 0; }
  video.right { left: calc(var(--page-w, 100vw) / 2); }
  #status { position: fixed; z-index: 2; top: 8px; left: 8px; padding: 8px; border-radius: 8px; background: rgba(0, 0, 0, 0.6); color: #fff; font: 14px system-ui, sans-serif; }
  #status[hidden], #pencil[hidden], #pencil [hidden] { display: none; }
  #overlays { pointer-events: none; }
  /* The layer is the glass's size as the page measures it (fitPage), not the browser's vw and vh, which a board's browser gets wrong in full screen */
  #overlays.atlas-player-overlays { position: fixed; left: calc(var(--page-w, 100vw) / 2); top: calc(var(--page-h, 100vh) / 2); width: var(--page-w, 100vw); height: var(--page-h, 100vh); }
  #overlays.atlas-player-overlays.atlas-player-overlays--sideways { width: var(--page-h, 100vh); height: var(--page-w, 100vw); }
  /* A part is no box of its own: what it holds lies in the layer as Atlas' rules place it */
  #overlays > [data-part] { display: contents; }
  /* Nothing over the map takes a finger here, so a card's buttons would do nothing; a bar on its way out is gone at once */
  #overlays .atlas-dice-toast__close, #overlays .atlas-dice-roll__close, #overlays .atlas-dice-toast__details-toggle, #overlays .atlas-widget-bar--leaving { display: none; }
  /* Rolls start under an initiative list that lies where they stand (clearDice) */
  #overlays .atlas-dice-rolls { top: var(--table-rolls-top, 1rem); }
  /* The names of tapped pins: over the glass, taking no finger, each turned about the place it names */
  #pin-names { position: fixed; left: 0; top: 0; width: var(--page-w, 100vw); height: var(--page-h, 100vh); z-index: 2; pointer-events: none; }
  .pin-name { position: absolute; width: 0; height: 0; transform: rotate(var(--pin-turn, 0deg)); opacity: 0; transition: opacity 0.2s ease-out; }
  .pin-name.on { opacity: 1; }
  .pin-name span { position: absolute; left: 0; bottom: 44px; transform: translateX(-50%); max-width: calc(var(--page-w, 100vw) * 0.4); padding: 16px; border-radius: 16px; border: 1px solid rgba(255, 255, 255, 0.25); background: rgba(20, 20, 20, 0.92); color: #fff; font: 600 28px system-ui, sans-serif; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; box-shadow: 0 4px 16px rgba(0, 0, 0, 0.5); }
  #glass { position: fixed; left: 0; top: 0; width: var(--page-w, 100vw); height: var(--page-h, 100vh); z-index: 1; touch-action: none; }
  /* An image the GM shows: over the map and all that stands on it, turned as the map is */
  #shown { position: fixed; left: 0; top: 0; width: var(--page-w, 100vw); height: var(--page-h, 100vh); z-index: 3; touch-action: none; background: rgba(0, 0, 0, 0.88); opacity: 0; visibility: hidden; transition: opacity 0.25s ease-out, visibility 0s 0.25s; }
  #shown.on { opacity: 1; visibility: visible; transition: opacity 0.25s ease-out; }
  #shown img { position: absolute; left: 50%; top: 50%; width: var(--page-w, 100vw); height: var(--page-h, 100vh); object-fit: contain; transform: translate(-50%, -50%) rotate(var(--shown-turn, 0deg)); }
  #shown.sideways img { width: var(--page-h, 100vh); height: var(--page-w, 100vw); }
  #pencil { position: fixed; z-index: 2; left: 16px; bottom: 16px; display: flex; gap: 8px; padding: 8px; border-radius: 16px; border: 1px solid rgba(255, 255, 255, 0.2); background: #1e1e1e; box-shadow: 0 4px 16px rgba(0, 0, 0, 0.5); }
  #pencil button { width: 44px; height: 44px; padding: 0; border-radius: 8px; border: 1px solid rgba(255, 255, 255, 0.35); touch-action: manipulation; }
  #pen { display: flex; align-items: center; justify-content: center; background: transparent; color: #bbb; border-color: transparent; }
  #pen svg { width: 22px; height: 22px; }
  #pen[aria-pressed="true"] { background: #6c4fd3; color: #fff; }
  .ink[aria-pressed="true"] { outline: 2px solid #8f73f0; outline-offset: 1px; }
</style>
<style id="atlas-style"></style>
</head>
<body>
<canvas width="16" height="9"></canvas>
<video class="left" muted autoplay playsinline hidden></video>
<video class="right" muted autoplay playsinline hidden></video>
<div id="overlays" class="atlas-player-overlays"><div data-part="widgets"></div><div data-part="initiative"></div><div data-part="dice"></div></div>
<div id="glass"></div>
<div id="pin-names"></div>
<template id="pin-name"><div class="pin-name"><span></span></div></template>
<div id="shown"><img alt=""></div>
<div id="pencil" hidden>
  <button id="pen" type="button" aria-label="Draw on the map" aria-pressed="false"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z"/><path d="m15 5 4 4"/></svg></button>
  <button class="ink" type="button" aria-label="Ink" hidden></button>
  <button class="ink" type="button" aria-label="Ink" hidden></button>
  <button class="ink" type="button" aria-label="Ink" hidden></button>
  <button class="ink" type="button" aria-label="Ink" hidden></button>
  <button class="ink" type="button" aria-label="Ink" hidden></button>
</div>
<div id="status">Connecting</div>
<script>
(${tablePage.toString()})({ framePairs: ${framePairs.toString()}, decodeStreamFrame: ${decodeStreamFrame.toString()}, showInPlace: ${showInPlace.toString()}, decodeShownImage: ${decodeShownImage.toString()} });
</script>
</body>
</html>`;
}
