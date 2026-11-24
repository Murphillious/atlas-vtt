import type { PlayerFrame, Size } from '../types/playerFrame';
import { unturned } from './imageOverlayControls';

export interface Point {
  x: number;
  y: number;
}

/**
 * The place on the map under a point of the player window: the inverse of how a players' frame
 * reaches the glass. The canvas is centred on `centre` (window pixels) and turned about it by the
 * table TV's `turnDegrees`; its `box` is its size as the players see it, in CSS pixels, which the
 * frame covers (`object-fit: cover`, so a frame of fewer pixels than the window is scaled up); and
 * the frame's camera puts its own centre in the middle, at `frame.scale` points per world pixel
 * (`applyCamera`). Null for a frame or a box without a size.
 */
export function playerWindowWorldPoint(client: Point, centre: Point, box: Size, frame: PlayerFrame, turnDegrees: number): Point | null {
  const points = { width: frame.width / frame.resolution, height: frame.height / frame.resolution };
  if (!(points.width > 0) || !(points.height > 0) || !(box.width > 0) || !(box.height > 0) || !(frame.scale > 0)) return null;
  const cover = Math.max(box.width / points.width, box.height / points.height);
  const offset = unturned(client.x - centre.x, client.y - centre.y, turnDegrees);
  const perWorld = frame.scale * cover;
  return { x: frame.centerX + offset.x / perWorld, y: frame.centerY + offset.y / perWorld };
}
