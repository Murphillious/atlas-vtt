/*
 * Advanced Token Manager (ATM), prototype. Plain JavaScript, no build step.
 *
 * It answers one question: can a plugin frame a token through Atlas VTT's API alone?
 * For every framed token it draws, from pictures of its own, the ring (from its `rings` folder, or one
 * the user added to the vault), the backdrop behind the art and the part of a pop-out that rises over
 * the ring, and hands them to Atlas as layers (`api.tokens.addLook`, API 0.2, which exists only on the
 * branch claude/atlas-vtt-token-plugin-4b0ac4). Atlas then leaves its own ring, backdrop and pop-out out.
 * The classic ring stays Atlas' own.
 *
 * Commands: switch the plugin's drawing on and off (to compare with Atlas' own), and a proof tint
 * that colours what the plugin draws, since the two are otherwise indistinguishable.
 */
const { Plugin, Notice, arrayBufferToBase64 } = require('obsidian');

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

/** The rings ATM brings, by the id tokens store. */
const RINGS = {
  'builtin:band': { file: 'band.webp', opening: 0.84, tint: true },
  'builtin:metallic': { file: 'metallic.webp', opening: 0.84, tint: true },
  'builtin:flaming': { file: 'flaming.webp', opening: 0.84, tint: true },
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

module.exports = class AdvancedTokenManager extends Plugin {
  onload() {
    this.drawing = true;
    this.proof = false;
    /** Pictures by what they were made from: a data URL, 'pending' or 'failed'. */
    this.pictures = new Map();
    /** Rings the user added to the vault, by id. */
    this.userRings = {};
    this.looks = null;
    this.status = this.addStatusBarItem();

    this.addCommand({ id: 'toggle-drawing', name: 'Draw rings, backdrops and pop-outs (on / off, to compare with Atlas)', callback: () => this.toggle('drawing') });
    this.addCommand({ id: 'toggle-proof', name: 'Proof tint on what ATM draws (on / off)', callback: () => this.toggle('proof') });

    this.registerEvent(this.app.workspace.on('atlas-vtt:api-ready', (api) => this.attach(api)));
    this.registerEvent(this.app.workspace.on('atlas-vtt:api-unload', () => this.detach()));
    const atlas = this.app.plugins.plugins['atlas-vtt'];
    if (atlas && atlas.api) this.attach(atlas.api);
    this.showStatus();
    this.readUserRings();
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
    const state = !this.looks ? 'no Atlas API 0.2' : !this.drawing ? 'off (Atlas draws)' : this.proof ? 'drawing, proof tint' : 'drawing';
    this.status.setText(`ATM: ${state}`);
  }

  attach(api) {
    this.detach();
    const version = api && api.apiVersion;
    if (!version || version.major !== API.major || version.minor !== API.minor || !api.tokens || typeof api.tokens.addLook !== 'function') {
      new Notice(`Advanced Token Manager needs Atlas VTT's plugin API ${API.major}.${API.minor}; this Atlas has ${version ? `${version.major}.${version.minor}` : 'none'}.`);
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
    if (!this.drawing || token.showRing === false) return null;
    const look = { layers: [] };
    this.addRing(token, look);
    this.addBackdrop(token, look);
    this.addPopOut(token, look);
    return look.layers.length > 0 ? look : null;
  }

  addRing(token, look) {
    const id = token.ringStyleId;
    if (typeof id !== 'string') return;
    const ring = RINGS[id] ? { ...RINGS[id], path: `${this.manifest.dir}/rings/${RINGS[id].file}` } : this.userRings[id];
    if (!ring) return;
    const image = this.picture(`ring|${ring.path}`, (proof) => this.ringPicture(ring.path, proof));
    if (!image) return;
    look.hideRing = true;
    look.artShare = Math.min(1, ring.opening * ART_UNDERLAP);
    look.layers.push({ image, span: 1, tint: ring.tint && !this.proof });
  }

  addBackdrop(token, look) {
    const value = token.backdrop;
    if (typeof value !== 'string') return;
    let fill = null;
    if (/^#[0-9a-f]{6}$/i.test(value)) {
      fill = async (context) => { context.fillStyle = value; context.fillRect(0, 0, DISC_SIDE, DISC_SIDE); };
    } else if (value.startsWith('gradient:') && GRADIENTS[value.slice(9)]) {
      const [from, to] = GRADIENTS[value.slice(9)];
      fill = async (context) => {
        const gradient = context.createLinearGradient(0, 0, 0, DISC_SIDE);
        gradient.addColorStop(0, from);
        gradient.addColorStop(1, to);
        context.fillStyle = gradient;
        context.fillRect(0, 0, DISC_SIDE, DISC_SIDE);
      };
    } else if (value.startsWith('image:')) {
      fill = async (context) => {
        const bitmap = await this.bitmap(`${BACKDROP_FOLDER}/${value.slice(6)}`);
        context.drawImage(bitmap, 0, 0, DISC_SIDE, DISC_SIDE);
        bitmap.close();
      };
    }
    if (!fill) return;
    const image = this.picture(`backdrop|${value}`, (proof) => this.discPicture(fill, proof));
    if (!image) return;
    look.replacesBackdrop = true;
    look.layers.push({ image, span: 1, of: 'art', under: true });
  }

  addPopOut(token, look) {
    const popOut = token.popOut;
    if (!popOut || typeof popOut !== 'object' || popOut.zone !== 'top-half') return;
    if (typeof token.imagePath !== 'string' || token.imagePath === '') return;
    const bleed = Number(popOut.bleed);
    if (!Number.isFinite(bleed) || bleed <= 1) return;
    const reach = typeof popOut.reach === 'number' && Number.isFinite(popOut.reach) ? Math.min(MAX_REACH, Math.max(MIN_REACH, popOut.reach)) : 0.5;
    const image = this.picture(`popout|${token.imagePath}|${reach}`, (proof) => this.popOutPicture(token.imagePath, reach, proof));
    if (!image) return;
    look.replacesPopOut = true;
    look.layers.push({ image, span: Math.min(MAX_BLEED, bleed), of: 'art' });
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

  /** The token's image with everything below the pop-out's reach cleared: the part that lies over the ring. */
  async popOutPicture(imagePath, reach, proof) {
    const bitmap = await this.bitmap(imagePath);
    const { canvas, context } = this.canvasOf(bitmap.width, bitmap.height);
    context.drawImage(bitmap, 0, 0);
    bitmap.close();
    if (proof) this.proofTint(context, canvas);
    const cut = Math.round(canvas.height * reach);
    context.clearRect(0, cut, canvas.width, canvas.height - cut);
    return canvas.toDataURL('image/png');
  }
};
