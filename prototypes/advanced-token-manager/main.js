/*
 * Advanced Token Manager (ATM), prototype. Plain JavaScript, no build step.
 *
 * It answers one question: can a plugin frame a token through Atlas VTT's API alone?
 * For every framed token it draws, from pictures of its own, the ring (from its `rings` folder, or one
 * the user added to the vault), the backdrop behind the art and the part of a cutout that rises over
 * the ring, and hands them to Atlas as layers (`api.tokens.addLook`, API 0.2, which exists only on the
 * branch claude/atlas-vtt-token-plugin-4b0ac4). Atlas then leaves its own ring, backdrop and cutout out.
 * The classic ring stays Atlas' own.
 *
 * A cutout is what Atlas' token data calls a pop-out (`token.popOut`, a stored name that stays): art
 * larger than its disc, part of it over the ring. Atlas knows one such part, the top of the art down
 * to a reach. ATM lets the user draw it instead (`cutoutEditor.js`), keeps the shape in its own data
 * by the art's path, and draws that shape wherever it draws or bakes the token.
 *
 * Commands: switch the plugin's drawing on and off (to compare with Atlas' own), and a proof tint
 * that colours what the plugin draws, since the two are otherwise indistinguishable.
 *
 * A second way, which needs no `addLook`: the bake command draws each framed token of the open map,
 * ring, backdrop and cutout, into one picture and writes it to the vault's `ATM baked` folder. Added in
 * Atlas' token creator, such a picture is a ring-less token. Its file name says how wide it is drawn
 * (`.span1389` is 1.389 times the token), so that its ring fills the cell though art rises past it.
 */
const obsidian = require('obsidian');
const path = require('path');

const { Plugin, Notice, FuzzySuggestModal, arrayBufferToBase64 } = obsidian;

const API = { major: 0, minor: 2 };
const MIN_REACH = 0.25;
const MAX_REACH = 1;
const MAX_BLEED = 3;
/** The art reaches this far under a ring's inner edge. */
const ART_UNDERLAP = 1.03;
const DISC_SIDE = 512;
const RING_FOLDER = 'atlas-vtt/token-rings';
const BACKDROP_FOLDER = 'atlas-vtt/token-backdrops';
const PROOF = 'rgba(255, 0, 200, 0.4)';
const BAKED_FOLDER = 'ATM baked';
/** The classic ring is Atlas' own; in the cutout editor a plain band of about its width stands in for it. */
const CLASSIC_STAND_IN = { picture: null, opening: 0.9 };
const STAND_IN_COLOR = '#8c8c8c';
const HEX = /^#[0-9a-f]{6}$/i;

/** The rings ATM brings, by the id tokens store. */
const RINGS = {
  'builtin:band': { file: 'band.webp', opening: 0.84, tint: true },
  'builtin:metallic': { file: 'metallic.webp', opening: 0.84, tint: true },
  'builtin:wispy': { file: 'wispy.webp', opening: 0.84, tint: true },
  'builtin:smokey': { file: 'smokey.webp', opening: 0.89, tint: true },
  'builtin:stone': { file: 'stone.webp', opening: 0.84, tint: true },
};

const GRADIENTS = {
  'plum': ['#8a6c7b', '#623b56'],
  'teal-sage': ['#789388', '#2d5155'],
  'slate-blue': ['#7788a8', '#4b598b'],
  'ochre-taupe': ['#c6b6a8', '#a68d75'],
};

/** Asks which of several tokens is meant. */
class TokenPicker extends FuzzySuggestModal {
  constructor(app, tokens, pick) {
    super(app);
    this.tokens = tokens;
    this.pick = pick;
    this.setPlaceholder('Which token\'s cutout?');
  }

  getItems() {
    return this.tokens;
  }

  getItemText(token) {
    return `${nameOf(token)}  (${token.imagePath})`;
  }

  onChooseItem(token) {
    this.pick(token);
  }
}

function nameOf(token) {
  return typeof token.name === 'string' && token.name.trim() !== '' ? token.name : 'Token';
}

module.exports = class AdvancedTokenManager extends Plugin {
  onload() {
    this.drawing = true;
    this.proof = false;
    /** Pictures by what they were made from: a data URL, 'pending' or 'failed'. */
    this.pictures = new Map();
    /** Rings the user added to the vault, by id. */
    this.userRings = {};
    this.looks = null;
    /** The tokens Atlas asked about, by id: what the bake command draws. */
    this.seen = new Map();
    /** The visible area the user drew for a cutout, by its art's path. */
    this.cutouts = {};
    this.parts = this.loadParts();
    this.status = this.addStatusBarItem();

    this.addCommand({ id: 'toggle-drawing', name: 'Draw rings, backdrops and cutouts (on / off, to compare with Atlas)', callback: () => this.toggle('drawing') });
    this.addCommand({ id: 'bake', name: 'Bake the open map\'s framed tokens into ring-less pictures', callback: () => this.bakeSeen() });
    this.addCommand({ id: 'toggle-proof', name: 'Proof tint on what ATM draws (on / off)', callback: () => this.toggle('proof') });
    this.addCommand({ id: 'edit-cutout', name: 'Edit a token\'s cutout: draw what shows over the ring', callback: () => this.pickCutout() });

    this.registerEvent(this.app.workspace.on('atlas-vtt:api-ready', (api) => this.attach(api)));
    this.registerEvent(this.app.workspace.on('atlas-vtt:api-unload', () => this.detach()));
    const atlas = this.app.plugins.plugins['atlas-vtt'];
    if (atlas && atlas.api) this.attach(atlas.api);
    this.showStatus();
    this.readUserRings();
    this.readCutouts();
  }

  /**
   * ATM's other files. Obsidian loads a plugin's main.js alone, so they come through Node's `require`
   * by their full path (the manifest says desktop only). Without them cutouts are drawn as Atlas knows them.
   */
  loadParts() {
    try {
      const folder = path.join(this.app.vault.adapter.getBasePath(), this.manifest.dir);
      // ATM's files require one another: all of them are read anew when the plugin loads again
      for (const file of Object.keys(window.require.cache)) if (file.startsWith(folder)) delete window.require.cache[file];
      const load = (name) => window.require(path.join(folder, name));
      const shapes = load('cutoutShape.js');
      const CutoutEditor = load('cutoutEditor.js')(obsidian, shapes);
      load('studioPlugin.js')(this, obsidian, CutoutEditor).catch((error) => {
        console.error('[ATM] Could not start the studio', error);
        new Notice('ATM: the token studio could not start, see the console.');
      });
      return { shapes, CutoutEditor };
    } catch (error) {
      console.error('[ATM] Could not load the cutout editor', error);
      new Notice('ATM: the cutout editor could not be loaded, see the console.');
      return null;
    }
  }

  async readCutouts() {
    if (!this.parts) return;
    try {
      const data = await this.loadData();
      for (const [imagePath, value] of Object.entries((data && data.cutouts) || {})) {
        const shape = this.parts.shapes.readShape(value);
        if (shape) this.cutouts[imagePath] = shape;
      }
      if (this.looks) this.looks.refresh();
    } catch (error) {
      console.error('[ATM] Could not read the cutouts', error);
    }
  }

  /** Keeps the area drawn for the art at `imagePath` (null: none, the top of the art again) and draws its tokens anew. */
  async keepCutout(imagePath, shape) {
    if (shape) this.cutouts[imagePath] = shape;
    else delete this.cutouts[imagePath];
    for (const key of [...this.pictures.keys()]) if (key.startsWith(`cutout|${imagePath}|`)) this.pictures.delete(key);
    if (this.looks) this.looks.refresh();
    try {
      await this.saveData({ ...((await this.loadData()) || {}), cutouts: this.cutouts });
    } catch (error) {
      console.error('[ATM] Could not save the cutout', error);
      new Notice('ATM: the cutout could not be saved, see the console.');
    }
  }

  /** Opens the editor for a cutout token Atlas drew on an open map, asking which when there are several. */
  pickCutout() {
    if (!this.parts) {
      new Notice('ATM: the cutout editor could not be loaded, see the console.');
      return;
    }
    const byArt = new Map();
    for (const token of this.seen.values()) if (this.cutoutOf(token)) byArt.set(token.imagePath, token);
    const tokens = [...byArt.values()];
    if (tokens.length === 0) new Notice('ATM: no cutout token on an open map. Switch on "Cutout" for a token in Atlas\' token creator and place it.');
    else if (tokens.length === 1) this.editCutout(tokens[0]);
    else new TokenPicker(this.app, tokens, (token) => this.editCutout(token)).open();
  }

  /** The art and the ring are read once: the editor draws the token anew at every pull on a corner. */
  async editCutout(token) {
    try {
      const cutout = this.cutoutOf(token);
      const ring = this.ringOf(token);
      const art = await this.bitmap(token.imagePath);
      const band = ring ? { picture: await this.tintedRing(ring, token.ringColor), opening: ring.opening } : CLASSIC_STAND_IN;
      const editor = new this.parts.CutoutEditor(this.app, {
        name: nameOf(token),
        artUrl: this.app.vault.adapter.getResourcePath(token.imagePath),
        shape: this.cutouts[token.imagePath] || null,
        reach: cutout.reach,
        disc: 1 / cutout.bleed,
        preview: async (shape) => (await this.composeToken(token, art, band, shape)).canvas,
        save: (shape) => this.keepCutout(token.imagePath, shape),
      });
      const close = editor.onClose.bind(editor);
      editor.onClose = () => { close(); art.close(); };
      editor.open();
    } catch (error) {
      console.error('[ATM] Could not open the cutout editor', error);
      new Notice('ATM: the cutout editor could not open that token\'s art, see the console.');
    }
  }

  onunload() {
    this.detach();
  }

  toggle(what) {
    this[what] = !this[what];
    new Notice(`ATM: ${what === 'drawing' ? 'drawing' : 'proof tint'} ${this[what] ? 'on' : 'off'}`);
    this.showStatus();
    if (this.looks) this.looks.refresh();
  }

  showStatus() {
    const state = !this.looks ? 'studio' : !this.drawing ? 'off (Atlas draws)' : this.proof ? 'drawing, proof tint' : 'drawing';
    this.status.setText(`ATM: ${state}`);
  }

  attach(api) {
    this.detach();
    const version = api && api.apiVersion;
    if (!version || version.major !== API.major || version.minor !== API.minor || !api.tokens || typeof api.tokens.addLook !== 'function') {
      this.showStatus();
      return;
    }
    this.looks = api.tokens.addLook((token) => this.lookOf(token));
    this.showStatus();
  }

  detach() {
    if (this.looks) this.looks.remove();
    this.looks = null;
  }

  /** The rings the user added: one JSON record per ring, its image beside it. */
  async readUserRings() {
    try {
      const adapter = this.app.vault.adapter;
      if (!(await adapter.exists(RING_FOLDER))) return;
      const listed = await adapter.list(RING_FOLDER);
      for (const path of listed.files.filter((file) => file.endsWith('.json'))) {
        const ring = JSON.parse(await adapter.read(path));
        if (!ring || typeof ring.id !== 'string' || typeof ring.imagePath !== 'string') continue;
        const opening = typeof ring.opening === 'number' ? Math.min(0.95, Math.max(0.4, ring.opening)) : 0.78;
        this.userRings[ring.id] = { path: ring.imagePath, opening, tint: ring.kind === 'tint' };
      }
      if (this.looks) this.looks.refresh();
    } catch (error) {
      console.error('[ATM] Could not read the rings in the vault', error);
    }
  }

  /** The picture made by `make`, or null while it is being made (it is started on the first ask). */
  picture(key, make) {
    const held = this.pictures.get(`${key}|${this.proof}`);
    if (held) return held === 'pending' || held === 'failed' ? null : held;
    const full = `${key}|${this.proof}`;
    this.pictures.set(full, 'pending');
    make(this.proof).then(
      (url) => this.pictures.set(full, url),
      (error) => { console.error('[ATM] Could not make', key, error); this.pictures.set(full, 'failed'); },
    ).then(() => { if (this.looks) this.looks.refresh(); });
    return null;
  }

  /**
   * Asked by Atlas for every token it draws; must answer at once. A picture not yet made is started,
   * and until it is there Atlas draws that part itself.
   */
  lookOf(token) {
    if (typeof token.id === 'string') this.seen.set(token.id, token);
    if (!this.drawing || token.showRing === false) return null;
    const look = { layers: [] };
    this.addRing(token, look);
    this.addBackdrop(token, look);
    this.addCutout(token, look);
    return look.layers.length > 0 ? look : null;
  }

  ringOf(token) {
    const id = token.ringStyleId;
    if (typeof id !== 'string') return null;
    return RINGS[id] ? { ...RINGS[id], path: `${this.manifest.dir}/rings/${RINGS[id].file}` } : this.userRings[id] || null;
  }

  addRing(token, look) {
    const ring = this.ringOf(token);
    if (!ring) return;
    const image = this.picture(`ring|${ring.path}`, (proof) => this.ringPicture(ring.path, proof));
    if (!image) return;
    look.hideRing = true;
    look.artShare = Math.min(1, ring.opening * ART_UNDERLAP);
    look.layers.push({ image, span: 1, tint: ring.tint && !this.proof });
  }

  /** Fills a square `side` wide at the context's origin with the backdrop `value` names; null for none. */
  backdropFill(value, side) {
    if (typeof value !== 'string') return null;
    if (HEX.test(value)) {
      return async (context) => { context.fillStyle = value; context.fillRect(0, 0, side, side); };
    }
    if (value.startsWith('gradient:') && GRADIENTS[value.slice(9)]) {
      const [from, to] = GRADIENTS[value.slice(9)];
      return async (context) => {
        const gradient = context.createLinearGradient(0, 0, 0, side);
        gradient.addColorStop(0, from);
        gradient.addColorStop(1, to);
        context.fillStyle = gradient;
        context.fillRect(0, 0, side, side);
      };
    }
    if (value.startsWith('image:')) {
      return async (context) => {
        const bitmap = await this.bitmap(`${BACKDROP_FOLDER}/${value.slice(6)}`);
        context.drawImage(bitmap, 0, 0, side, side);
        bitmap.close();
      };
    }
    return null;
  }

  addBackdrop(token, look) {
    const value = token.backdrop;
    const fill = this.backdropFill(value, DISC_SIDE);
    if (!fill) return;
    const image = this.picture(`backdrop|${value}`, (proof) => this.discPicture(fill, proof));
    if (!image) return;
    look.replacesBackdrop = true;
    look.layers.push({ image, span: 1, of: 'art', under: true });
  }

  /** The token's cutout as `{ bleed, reach }`; null where it has none. */
  cutoutOf(token) {
    const popOut = token.popOut;
    if (!popOut || typeof popOut !== 'object' || popOut.zone !== 'top-half') return null;
    if (typeof token.imagePath !== 'string' || token.imagePath === '') return null;
    const bleed = Number(popOut.bleed);
    if (!Number.isFinite(bleed) || bleed <= 1) return null;
    const reach = typeof popOut.reach === 'number' && Number.isFinite(popOut.reach) ? Math.min(MAX_REACH, Math.max(MIN_REACH, popOut.reach)) : 0.5;
    return { bleed: Math.min(MAX_BLEED, bleed), reach };
  }

  /** The area the user drew for the token's art; null where they drew none. */
  shapeOf(token) {
    return (this.parts && this.cutouts[token.imagePath]) || null;
  }

  addCutout(token, look) {
    const cutout = this.cutoutOf(token);
    if (!cutout) return;
    const shape = this.shapeOf(token);
    const image = this.picture(`cutout|${token.imagePath}|${shape ? JSON.stringify(shape) : cutout.reach}`, (proof) => this.cutoutPicture(token.imagePath, cutout.reach, shape, proof));
    if (!image) return;
    look.replacesPopOut = true;
    look.layers.push({ image, span: cutout.bleed, of: 'art' });
  }

  /** Writes one picture for every differently framed token Atlas asked about, and says where. */
  async bakeSeen() {
    const adapter = this.app.vault.adapter;
    const done = new Set();
    let written = 0;
    try {
      if (!(await adapter.exists(BAKED_FOLDER))) await adapter.mkdir(BAKED_FOLDER);
      for (const token of this.seen.values()) {
        const ring = this.ringOf(token);
        if (!ring || token.showRing === false || typeof token.imagePath !== 'string' || token.imagePath === '') continue;
        const key = JSON.stringify([token.imagePath, token.ringStyleId, token.ringColor, token.popOut, token.backdrop, this.shapeOf(token)]);
        if (done.has(key)) continue;
        done.add(key);
        const { canvas, span } = await this.bakedToken(token, ring);
        const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
        const name = String(token.name || 'token').replace(/[^a-zA-Z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim() || 'token';
        const mark = `.span${String(Math.round(span * 1000)).padStart(4, '0')}`;
        await adapter.writeBinary(`${BAKED_FOLDER}/${name} ${done.size}${mark}.png`, await blob.arrayBuffer());
        const portrait = await this.portrait(token);
        await adapter.writeBinary(`${BAKED_FOLDER}/${name} ${done.size}.portrait.png`, await (await new Promise((resolve) => portrait.toBlob(resolve, 'image/png'))).arrayBuffer());
        written++;
      }
      new Notice(written > 0 ? `ATM: ${written} baked pictures are in "${BAKED_FOLDER}".` : 'ATM: no framed token on an open map to bake.');
    } catch (error) {
      console.error('[ATM] Could not bake', error);
      new Notice('ATM: baking failed, see the console.');
    }
  }

  async bakedToken(token, ring) {
    const art = await this.bitmap(token.imagePath);
    try {
      return await this.composeToken(token, art, { picture: await this.tintedRing(ring, token.ringColor), opening: ring.opening }, this.shapeOf(token));
    } finally {
      art.close();
    }
  }

  /**
   * The whole token as one picture: backdrop and art in the ring's opening, the ring in its colour, and the
   * part of a cutout that lies over the ring: `shape` where the user drew one, else the art's top down to the
   * reach. The art keeps its own pixels, since a second resampling blurs it, and the ring is sized to it.
   * `span` is the picture's width in ring diameters.
   */
  async composeToken(token, art, ring, shape) {
    const cutout = this.cutoutOf(token);
    const artSide = art.width;
    const disc = cutout ? artSide / cutout.bleed : artSide;
    const ringSide = disc / Math.min(1, ring.opening * ART_UNDERLAP);
    // The art lies on whole pixels: the margin around it is even
    const side = artSide + 2 * Math.ceil(Math.max(0, ringSide - artSide) / 2);
    const { canvas, context } = this.canvasOf(side, side);
    context.imageSmoothingQuality = 'high';
    const middle = side / 2;
    const drawArt = () => context.drawImage(art, middle - artSide / 2, middle - artSide / 2, artSide, artSide);

    context.save();
    context.beginPath();
    context.arc(middle, middle, disc / 2, 0, Math.PI * 2);
    context.clip();
    const fill = this.backdropFill(token.backdrop, disc);
    if (fill) {
      context.translate(middle - disc / 2, middle - disc / 2);
      await fill(context);
      context.translate(disc / 2 - middle, disc / 2 - middle);
    }
    drawArt();
    context.restore();

    if (ring.picture) {
      context.drawImage(ring.picture, middle - ringSide / 2, middle - ringSide / 2, ringSide, ringSide);
    } else {
      context.lineWidth = (ringSide - disc) / 2;
      context.strokeStyle = typeof token.ringColor === 'string' && HEX.test(token.ringColor) ? token.ringColor : STAND_IN_COLOR;
      context.beginPath();
      context.arc(middle, middle, (ringSide + disc) / 4, 0, Math.PI * 2);
      context.stroke();
    }

    if (cutout) {
      context.save();
      if (shape) {
        this.parts.shapes.tracePath(context, shape, middle - artSide / 2, middle - artSide / 2, artSide, artSide);
      } else {
        context.beginPath();
        context.rect(0, 0, side, middle - artSide / 2 + artSide * cutout.reach);
      }
      context.clip();
      drawArt();
      context.restore();
    }
    return { canvas, span: side / ringSide };
  }

  /** The token's art on its backdrop, square and without a ring: what Atlas shows on cards. */
  async portrait(token) {
    const art = await this.bitmap(token.imagePath);
    const { canvas, context } = this.canvasOf(art.width, art.height);
    const fill = this.backdropFill(token.backdrop, art.width);
    if (fill) await fill(context);
    context.drawImage(art, 0, 0);
    art.close();
    return canvas;
  }

  /** The ring, each pixel multiplied by the token's ring colour where the ring takes one, as Atlas tints it. */
  async tintedRing(ring, color) {
    const bitmap = await this.bitmap(ring.path);
    const { canvas, context } = this.canvasOf(bitmap.width, bitmap.height);
    context.drawImage(bitmap, 0, 0);
    bitmap.close();
    const hex = ring.tint && typeof color === 'string' && HEX.test(color) ? color : null;
    if (!hex) return canvas;
    const tint = [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16) / 255);
    const pixels = context.getImageData(0, 0, canvas.width, canvas.height);
    for (let i = 0; i < pixels.data.length; i += 4) {
      pixels.data[i] *= tint[0];
      pixels.data[i + 1] *= tint[1];
      pixels.data[i + 2] *= tint[2];
    }
    context.putImageData(pixels, 0, 0);
    return canvas;
  }

  async bitmap(path) {
    return createImageBitmap(new Blob([await this.app.vault.adapter.readBinary(path)]));
  }

  canvasOf(width, height) {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    return { canvas, context: canvas.getContext('2d') };
  }

  proofTint(context, canvas) {
    context.globalCompositeOperation = 'source-atop';
    context.fillStyle = PROOF;
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.globalCompositeOperation = 'source-over';
  }

  /** A ring's own file, untouched; drawn anew only for the proof tint. */
  async ringPicture(path, proof) {
    if (!proof) {
      const type = path.endsWith('.png') ? 'image/png' : 'image/webp';
      return `data:${type};base64,${arrayBufferToBase64(await this.app.vault.adapter.readBinary(path))}`;
    }
    const bitmap = await this.bitmap(path);
    const { canvas, context } = this.canvasOf(bitmap.width, bitmap.height);
    context.drawImage(bitmap, 0, 0);
    bitmap.close();
    this.proofTint(context, canvas);
    return canvas.toDataURL('image/png');
  }

  /** A backdrop: a disc as wide as the art's, filled by `fill`. */
  async discPicture(fill, proof) {
    const { canvas, context } = this.canvasOf(DISC_SIDE, DISC_SIDE);
    context.beginPath();
    context.arc(DISC_SIDE / 2, DISC_SIDE / 2, DISC_SIDE / 2, 0, Math.PI * 2);
    context.clip();
    await fill(context);
    if (proof) this.proofTint(context, canvas);
    return canvas.toDataURL('image/png');
  }

  /**
   * The part of the token's image that lies over the ring: what is inside `shape` where the user drew
   * one, else everything above the cutout's reach.
   */
  async cutoutPicture(imagePath, reach, shape, proof) {
    const bitmap = await this.bitmap(imagePath);
    const { canvas, context } = this.canvasOf(bitmap.width, bitmap.height);
    if (shape) {
      this.parts.shapes.tracePath(context, shape, 0, 0, canvas.width, canvas.height);
      context.clip();
    }
    context.drawImage(bitmap, 0, 0);
    bitmap.close();
    if (proof) this.proofTint(context, canvas);
    if (!shape) {
      const cut = Math.round(canvas.height * reach);
      context.clearRect(0, cut, canvas.width, canvas.height - cut);
    }
    return canvas.toDataURL('image/png');
  }
};
