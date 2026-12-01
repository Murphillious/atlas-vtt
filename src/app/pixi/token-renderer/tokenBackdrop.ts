import { Mesh, type MeshGeometry, type Sprite, Texture } from 'pixi.js';
import { backdropOf, type Backdrop } from '../../tokenRings/backdrop';
import { loadAsset } from '../utils/assetLifecycle';
import { discGeometry } from './discGeometry';
import type { TokenGroupContainer } from './types';

/** What fills a framed token's disc behind its art (`tokenRings/backdrop.ts`). */
export const TOKEN_BACKDROP_LABEL = 'tokenBackdrop';

/** Each token's backdrop disc and the size its geometry was built for. */
const layers = new WeakMap<TokenGroupContainer, { mesh: Mesh<MeshGeometry>; size: number }>();
/** Gradient and image textures, by what they were made from; shared by every token. */
const textures = new Map<string, Texture>();
const loading = new Map<string, Promise<void>>();

/** A gradient as a texture one pixel wide: the disc's texture coordinates stretch it across. */
function gradientTexture(from: string, to: string): Texture {
  const canvas = activeDocument.createElement('canvas');
  canvas.width = 1;
  canvas.height = 256;
  const context = canvas.getContext('2d');
  if (!context) return Texture.WHITE;
  const fill = context.createLinearGradient(0, 0, 0, canvas.height);
  fill.addColorStop(0, from);
  fill.addColorStop(1, to);
  context.fillStyle = fill;
  context.fillRect(0, 0, 1, canvas.height);
  return Texture.from(canvas);
}

function loadImage(url: string): Promise<void> {
  let load = loading.get(url);
  if (!load) {
    load = loadAsset<Texture>({ src: url, parser: 'texture', data: { autoGenerateMipmaps: true, scaleMode: 'linear' } })
      .then((texture) => { if (texture instanceof Texture && texture !== Texture.EMPTY) textures.set(url, texture); })
      .catch((error: unknown) => { console.error('[TokenBackdrop] Failed to load a backdrop image:', error); })
      .finally(() => { loading.delete(url); });
    loading.set(url, load);
  }
  return load;
}

/** The texture a backdrop is drawn with, or null while its image loads. */
function textureOf(backdrop: Backdrop): Texture | null {
  if (backdrop.kind === 'color') return Texture.WHITE;
  if (backdrop.kind === 'image') return textures.get(backdrop.url) ?? null;
  const key = `${backdrop.from}>${backdrop.to}`;
  let texture = textures.get(key);
  if (!texture) {
    texture = gradientTexture(backdrop.from, backdrop.to);
    textures.set(key, texture);
  }
  return texture;
}

/**
 * Shows, hides or resizes the disc behind a token's art. `value` is what the token names as its
 * backdrop; `size` the art disc's diameter. An image still loading shows once it is there.
 */
export function syncTokenBackdrop(container: TokenGroupContainer, sprite: Sprite, value: unknown, size: number): void {
  let layer = layers.get(container);
  const backdrop = backdropOf(value);
  const texture = backdrop ? textureOf(backdrop) : null;
  if (!backdrop || !texture) {
    if (layer && !layer.mesh.destroyed) layer.mesh.visible = false;
    if (backdrop?.kind === 'image') {
      void loadImage(backdrop.url).then(() => {
        if (!container.destroyed && !sprite.destroyed && container.tokenData?.backdrop === value && textures.has(backdrop.url)) syncTokenBackdrop(container, sprite, value, size);
      });
    }
    return;
  }
  if (!layer || layer.mesh.destroyed) {
    const mesh = new Mesh({ geometry: discGeometry(size, 1), texture, label: TOKEN_BACKDROP_LABEL, eventMode: 'none', zIndex: sprite.zIndex - 1 });
    container.addChild(mesh);
    layer = { mesh, size };
    layers.set(container, layer);
  } else if (layer.size !== size) {
    const old = layer.mesh.geometry;
    layer.mesh.geometry = discGeometry(size, 1);
    layer.size = size;
    old.destroy();
  }
  layer.mesh.texture = texture;
  layer.mesh.tint = backdrop.kind === 'color' ? Number.parseInt(backdrop.color.slice(1), 16) : 0xffffff;
  layer.mesh.rotation = sprite.rotation;
  layer.mesh.visible = true;
}
