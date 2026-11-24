/**
 * The drawings under way on the player window, one per pointer: each grows in the layer finished
 * drawings lie in, so the GM's canvas and the players' frame show it as they will show it made.
 */

import type { Container } from 'pixi.js';
import type { LiveDrawing } from '../../annotations/madeDrawing';
import { LiveStroke } from './LiveStroke';

export class TableStrokes {
  private readonly shown = new Map<number, LiveStroke>();

  constructor(private readonly layer: () => Container, private readonly zoom: () => number) {}

  /** The strokes under way, by pointer; one that is missing from them is taken off the map. */
  show(strokes: ReadonlyMap<number, LiveDrawing>): void {
    for (const [pointer, stroke] of this.shown) {
      if (strokes.has(pointer)) continue;
      stroke.destroy();
      this.shown.delete(pointer);
    }
    for (const [pointer, drawing] of strokes) {
      let stroke = this.shown.get(pointer);
      if (!stroke) {
        stroke = new LiveStroke();
        this.shown.set(pointer, stroke);
      }
      stroke.show(this.layer(), drawing, this.zoom());
    }
  }

  destroy(): void {
    for (const stroke of this.shown.values()) stroke.destroy();
    this.shown.clear();
  }
}
