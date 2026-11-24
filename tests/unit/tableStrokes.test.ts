// @vitest-environment jsdom
import { Container } from 'pixi.js';
import { describe, expect, it, vi } from 'vitest';
import type { LiveDrawing } from '../../src/app/annotations/madeDrawing';

// The real stroke fades through a filter, which needs a graphics context
vi.mock('../../src/app/pixi/annotations/LiveStroke', async () => {
  const { Container: View } = await import('pixi.js');
  return {
    LiveStroke: class {
      private readonly view = new View();
      show(layer: InstanceType<typeof View>): void {
        if (this.view.parent !== layer) layer.addChild(this.view);
      }
      destroy(): void {
        this.view.destroy();
      }
    },
  };
});

const { TableStrokes } = await import('../../src/app/pixi/annotations/TableStrokes');

const line = (x: number): LiveDrawing => ({ type: 'pen', points: [{ x, y: 0 }, { x: x + 50, y: 40 }], color: '#ffffff', width: 6, opacity: 1 });

describe('the lines under way on the player window', () => {
  it('show one per pointer in the layer drawings lie in, and go with their pointer', () => {
    const layer = new Container();
    const strokes = new TableStrokes(() => layer, () => 1);
    strokes.show(new Map([[1, line(0)], [2, line(300)]]));
    expect(layer.children).toHaveLength(2);
    strokes.show(new Map([[1, line(0)], [2, line(300)]]));
    expect(layer.children).toHaveLength(2);
    strokes.show(new Map([[2, line(300)]]));
    expect(layer.children).toHaveLength(1);
    strokes.destroy();
    expect(layer.children).toHaveLength(0);
  });
});
