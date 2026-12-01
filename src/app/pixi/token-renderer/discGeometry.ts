import { buildCircle, Circle, MeshGeometry } from 'pixi.js';

/**
 * The token's circle, as `Graphics.circle` builds it (`buildCircle`), so its edge is the one a mask
 * of the circle cut, with the framed art's texture laid over the `size` × `size` art box. Batched:
 * a mask is a stencil pass that breaks PIXI's batch, four draw calls per token. A pop-out token's
 * image is `bleed` times as wide as the disc, which shows its middle.
 */
export function discGeometry(size: number, bleed: number): MeshGeometry {
  const ring: number[] = [];
  buildCircle.build(new Circle(0, 0, size / 2), ring);
  const count = ring.length / 2;
  const positions = new Float32Array(ring.length + 2);
  positions.set(ring, 2);
  const uvs = positions.map((value) => value / (size * bleed) + 0.5);
  const indices = new Uint32Array(count * 3);
  for (let i = 0; i < count; i++) indices.set([0, i + 1, ((i + 1) % count) + 1], i * 3);
  const geometry = new MeshGeometry({ positions, uvs, indices });
  geometry.batchMode = 'batch';
  return geometry;
}
