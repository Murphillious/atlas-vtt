import { Application, Container, Sprite, Texture } from 'pixi.js';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { page } from 'vitest/browser';
import type { GridSystem } from '../../src/app/grid/GridSystem';
import { tokenLooks } from '../../src/app/api/extensionPoints';
import { SpriteFactory } from '../../src/app/pixi/token-renderer/SpriteFactory';
import { fitTokenArtwork } from '../../src/app/pixi/token-renderer/tokenArtwork';
import { LOOK_LABEL, LOOK_UNDER_LABEL, TokenOverlays } from '../../src/app/pixi/token-renderer/TokenOverlays';
import { loadTokenRingTexture } from '../../src/app/pixi/token-renderer/tokenRingTexture';
import { computeTokenPixelSize, computeTokenStrokeWidth } from '../../src/app/pixi/token-renderer/tokenSizing';
import type { TokenGroupContainer } from '../../src/app/pixi/token-renderer/types';
import { TOKEN_BACKDROP_LABEL } from '../../src/app/pixi/token-renderer/backdropDisc';
import { setBackdropImages } from '../../src/app/tokenRings/backdrop';
import { newPopOut } from '../../src/app/tokenRings/popOut';
import { ringStyleOf } from '../../src/app/tokenRings/ringStyleRegistry';
import { ringArtShare } from '../../src/app/tokenRings/ringStyles';
import type { TokenEntity } from '../../src/app/types';

// Prototype for Advanced Token Manager (ATM): are a ring, a backdrop and a pop-out that a plugin draws through
// `tokens.addLook` what Atlas draws itself? Both are drawn and compared pixel by pixel. The token the
// plugin draws on names no ring style and no backdrop: Atlas knows nothing of either.

const GRID = 70;
const SHOTS = '__screenshots__/advanced-token-manager';
const ART_SIDE = 640;

/** A cut-out figure on transparent ground whose head and arms reach past the disc, with fine detail to show any shift. */
function figure(): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = ART_SIDE;
  canvas.height = ART_SIDE;
  const c = canvas.getContext('2d')!;
  const body = c.createLinearGradient(0, 0, ART_SIDE, ART_SIDE);
  body.addColorStop(0, '#d94f30');
  body.addColorStop(1, '#2f6fd0');
  c.fillStyle = body;
  c.beginPath();
  c.ellipse(320, 430, 190, 230, 0, 0, Math.PI * 2);
  c.fill();
  c.beginPath();
  c.arc(320, 130, 110, 0, Math.PI * 2);
  c.fill();
  c.fillRect(40, 250, 560, 60);
  c.strokeStyle = '#101010';
  c.lineWidth = 2;
  for (let x = 20; x < ART_SIDE; x += 14) { c.beginPath(); c.moveTo(x, 0); c.lineTo(x + 60, ART_SIDE); c.stroke(); }
  c.globalCompositeOperation = 'destination-in';
  c.beginPath();
  c.ellipse(320, 430, 190, 230, 0, 0, Math.PI * 2);
  c.arc(320, 130, 110, 0, Math.PI * 2);
  c.rect(40, 250, 560, 60);
  c.fill();
  return canvas;
}

/** What the plugin does: the image with everything below the pop-out's reach cleared, as a picture of its own. */
function baked(art: HTMLCanvasElement, reach: number): string {
  const canvas = document.createElement('canvas');
  canvas.width = art.width;
  canvas.height = art.height;
  const c = canvas.getContext('2d')!;
  c.drawImage(art, 0, 0);
  const cut = Math.round(art.height * reach);
  c.clearRect(0, cut, art.width, art.height - cut);
  return canvas.toDataURL('image/png');
}

const DISC_SIDE = 512;
const GRADIENT = { from: '#789388', to: '#2d5155' };

/** What the plugin does for a backdrop: a disc of its own, filled with a colour, a gradient or an image stretched over it. */
function backdropDisc(fill: (c: CanvasRenderingContext2D) => void): string {
  const canvas = document.createElement('canvas');
  canvas.width = DISC_SIDE;
  canvas.height = DISC_SIDE;
  const c = canvas.getContext('2d')!;
  c.beginPath();
  c.arc(DISC_SIDE / 2, DISC_SIDE / 2, DISC_SIDE / 2, 0, Math.PI * 2);
  c.clip();
  fill(c);
  return canvas.toDataURL('image/png');
}

/** A picture with enough detail to show a backdrop image that is shifted or scaled. */
function scenery(): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = 400;
  canvas.height = 400;
  const c = canvas.getContext('2d')!;
  c.fillStyle = '#35506b';
  c.fillRect(0, 0, 400, 400);
  c.fillStyle = '#d8c47a';
  for (let i = 0; i < 8; i++) c.fillRect(i * 50 + 10, 0, 12, 400);
  c.fillStyle = '#7a2d2d';
  c.fillRect(0, 180, 400, 30);
  return canvas;
}

type BackdropCase = 'none' | 'color' | 'gradient' | 'image';
interface Case { name: string; cells: number; zoom: number; turn: number; reach: number; ring: string; popOut: boolean; backdrop: BackdropCase }

function sprites(part: Container | null): number {
  if (!part) return 0;
  return part.children.reduce((sum, child) => sum + (child instanceof Sprite ? 1 : sprites(child)), 0);
}

interface Shot { pixels: Uint8ClampedArray; side: number }

describe('a token framed by a plugin through per-token layers', () => {
  const cleanup: (() => void)[] = [];
  afterEach(() => {
    while (cleanup.length) cleanup.pop()!();
    tokenLooks.clear();
    setBackdropImages(new Map());
  });

  async function draw(how: 'native' | 'layer', each: Case): Promise<Shot> {
    const { cells, zoom, turn, reach } = each;
    const size = computeTokenPixelSize(GRID, cells);
    const stroke = computeTokenStrokeWidth(GRID);
    const side = Math.ceil(size * 1.5 * zoom);
    const app = new Application();
    await app.init({ width: side, height: side, preference: 'webgl', antialias: true, autoStart: false, backgroundColor: 0x202020 });
    cleanup.push(() => app.destroy(true, { children: true }));
    document.body.append(app.canvas);
    cleanup.push(() => app.canvas.remove());
    const world = new Container({ sortableChildren: true });
    world.scale.set(zoom);
    world.position.set(side / 2, side / 2);
    app.stage.addChild(world);
    const art = figure();
    const popOut = each.popOut ? newPopOut(reach) : undefined;
    const style = ringStyleOf(each.ring);
    const scene = scenery();
    const sceneUrl = scene.toDataURL('image/png');
    const native = how === 'native';
    if (native && each.backdrop === 'image') setBackdropImages(new Map([['scene.png', sceneUrl]]));
    const backdrop = { none: undefined, color: '#4b598b', gradient: 'gradient:teal-sage', image: 'image:scene.png' }[each.backdrop];
    const entity = {
      id: 't', kind: 'token', x: 0, y: 0, imagePath: 'figure', ringColor: '#c9a227',
      ...(popOut && { popOut }),
      ...(native && { ringStyleId: each.ring }),
      ...(native && backdrop && { backdrop }),
    } as TokenEntity;
    await loadTokenRingTexture(ringStyleOf(entity.ringStyleId));
    const group = Object.assign(new Container({ sortableChildren: true }), { tokenId: 't', tokenData: entity, tokenSize: size, artPath: '', strokeWidth: stroke }) as TokenGroupContainer;
    const texture = Texture.from(art);
    texture.source.autoGenerateMipmaps = true;
    texture.source.updateMipmaps();
    group.addChild(new Sprite({ texture, anchor: 0.5, label: 'tokenSprite', zIndex: 0 }));
    world.addChild(group);
    const factory = new SpriteFactory({ getOptions: () => ({ size: GRID }) } as unknown as GridSystem);
    const layers: { image: string; span: number; of?: 'ring' | 'art'; tint?: boolean; under?: boolean }[] = [];
    if (!native) {
      layers.push({ image: style.image, span: 1, tint: style.kind === 'tint' });
      if (popOut) layers.push({ image: baked(art, reach), span: popOut.bleed, of: 'art' });
      if (each.backdrop === 'color') layers.push({ image: backdropDisc((c) => { c.fillStyle = '#4b598b'; c.fillRect(0, 0, DISC_SIDE, DISC_SIDE); }), span: 1, of: 'art', under: true });
      if (each.backdrop === 'gradient') layers.push({ image: backdropDisc((c) => { const fill = c.createLinearGradient(0, 0, 0, DISC_SIDE); fill.addColorStop(0, GRADIENT.from); fill.addColorStop(1, GRADIENT.to); c.fillStyle = fill; c.fillRect(0, 0, DISC_SIDE, DISC_SIDE); }), span: 1, of: 'art', under: true });
      if (each.backdrop === 'image') layers.push({ image: backdropDisc((c) => c.drawImage(scene, 0, 0, DISC_SIDE, DISC_SIDE)), span: 1, of: 'art', under: true });
      const artShare = ringArtShare(style);
      tokenLooks.add(() => ({ hideRing: true, replacesPopOut: true, replacesBackdrop: true, layers, ...(artShare !== null && { artShare }) }));
    }
    factory.createTokenRing(group, entity.ringColor ?? '#ffffff');
    fitTokenArtwork(group);
    if (native) {
      if (each.backdrop === 'image') await vi.waitFor(() => expect(group.getChildByLabel(TOKEN_BACKDROP_LABEL)?.visible).toBe(true));
    } else {
      const overlays = new TokenOverlays(() => overlays.update(group));
      overlays.update(group);
      await vi.waitFor(() => expect(sprites(group.getChildByLabel(LOOK_LABEL)) + sprites(group.getChildByLabel(LOOK_UNDER_LABEL))).toBe(layers.length));
      overlays.refresh(group);
      expect(group.getChildByLabel('tokenRing')?.visible).toBe(false);
    }
    factory.updateTokenRotation(group, turn);
    // Atlas' backdrop takes its turn from the art when the artwork is fitted
    fitTokenArtwork(group);
    app.render();
    await page.screenshot({ path: `${SHOTS}/${each.name}-${how}.png`, element: app.canvas });
    app.render();
    const copy = document.createElement('canvas');
    copy.width = side;
    copy.height = side;
    const c = copy.getContext('2d')!;
    c.drawImage(app.canvas, 0, 0);
    return { pixels: c.getImageData(0, 0, side, side).data, side };
  }

  const base = { cells: 1, zoom: 4, turn: 0, reach: 0.5, ring: 'builtin:band', popOut: true, backdrop: 'none' } as const;
  const cases: Case[] = [
    { ...base, name: 'medium-zoom1', zoom: 1 },
    { ...base, name: 'medium-zoom4' },
    { ...base, name: 'medium-zoom4-turned', turn: 37 },
    { ...base, name: 'huge-zoom2-turned', cells: 3, zoom: 2, turn: 200 },
    { ...base, name: 'medium-zoom4-long-reach', reach: 0.85 },
    { ...base, name: 'medium-zoom8', zoom: 8, turn: 15 },
    { ...base, name: 'ring-only-band', popOut: false },
    { ...base, name: 'ring-only-smokey-turned', ring: 'builtin:smokey', popOut: false, turn: 37 },
    { ...base, name: 'ring-only-classic', ring: 'builtin:classic', popOut: false },
    { ...base, name: 'ring-flaming-zoom1', ring: 'builtin:flaming', zoom: 1 },
    { ...base, name: 'backdrop-colour', backdrop: 'color', popOut: false },
    { ...base, name: 'backdrop-gradient-turned', backdrop: 'gradient', turn: 37 },
    { ...base, name: 'backdrop-image-stone-huge', backdrop: 'image', ring: 'builtin:stone', cells: 3, zoom: 2, turn: 200 },
    { ...base, name: 'backdrop-image-classic', backdrop: 'image', ring: 'builtin:classic', popOut: false },
  ];

  for (const each of cases) {
    it(`matches what Atlas draws: ${each.name}`, async () => {
      const native = await draw('native', each);
      const layer = await draw('layer', each);
      let differing = 0;
      let worst = 0;
      for (let i = 0; i < native.pixels.length; i += 4) {
        const d = Math.max(Math.abs(native.pixels[i]! - layer.pixels[i]!), Math.abs(native.pixels[i + 1]! - layer.pixels[i + 1]!), Math.abs(native.pixels[i + 2]! - layer.pixels[i + 2]!));
        if (d > worst) worst = d;
        if (d > 24) differing++;
      }
      const total = native.pixels.length / 4;
      console.log(`[atm] ${each.name}: ${native.side}px, ${differing} of ${total} pixels differ by more than 24 (${(100 * differing / total).toFixed(3)} %), worst ${worst}`);
      expect(differing / total).toBeLessThan(0.005);
    });
  }
});
