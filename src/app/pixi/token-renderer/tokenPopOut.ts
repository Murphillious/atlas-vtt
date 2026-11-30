import { Mesh, MeshGeometry, type Sprite } from 'pixi.js';
import { readPopOutReach, type PopOut } from '../../tokenRings/popOut';
import type { TokenGroupContainer } from './types';

/** The part of a pop-out token's art drawn over its ring. */
export const TOKEN_POP_OUT_LABEL = 'tokenPopOut';
/** Over the ring (2), under the downed marker (5). */
const POP_OUT_Z = 3;

/** Each token's pop-out layer and what its geometry was built for. */
const layers = new WeakMap<TokenGroupContainer, { mesh: Mesh<MeshGeometry>; side: number; reach: number }>();

/**
 * The top of the token's image as a quad: `side` wide, from its top edge down `reach` of its
 * height. A quad of that part of the texture, never a mask: a mask is a stencil pass that breaks
 * PIXI's batch.
 */
function topGeometry(side: number, reach: number): MeshGeometry {
  const half = side / 2;
  const bottom = side * reach - half;
  const geometry = new MeshGeometry({
    positions: new Float32Array([-half, -half, half, -half, half, bottom, -half, bottom]),
    uvs: new Float32Array([0, 0, 1, 0, 1, reach, 0, reach]),
    indices: new Uint32Array([0, 1, 2, 0, 2, 3]),
  });
  geometry.batchMode = 'batch';
  return geometry;
}

/**
 * Shows, hides or resizes the layer of a token's art that lies over its ring. `artDiameter` is the
 * disc's diameter; the image is `popOut.bleed` times as wide. A token without a pop-out, or without
 * a ring, has none.
 */
export function syncTokenPopOut(container: TokenGroupContainer, sprite: Sprite, popOut: PopOut | undefined, artDiameter: number): void {
  let layer = layers.get(container);
  if (!popOut) {
    if (layer && !layer.mesh.destroyed) layer.mesh.visible = false;
    return;
  }
  const side = artDiameter * popOut.bleed;
  const reach = readPopOutReach(popOut.reach);
  if (!layer || layer.mesh.destroyed) {
    const mesh = new Mesh({ geometry: topGeometry(side, reach), texture: sprite.texture, label: TOKEN_POP_OUT_LABEL, eventMode: 'none', zIndex: POP_OUT_Z });
    container.addChild(mesh);
    layer = { mesh, side, reach };
    layers.set(container, layer);
  } else if (layer.side !== side || layer.reach !== reach) {
    const old = layer.mesh.geometry;
    layer.mesh.geometry = topGeometry(side, reach);
    layer.side = side;
    layer.reach = reach;
    old.destroy();
  }
  layer.mesh.texture = sprite.texture;
  layer.mesh.rotation = sprite.rotation;
  layer.mesh.visible = true;
}
