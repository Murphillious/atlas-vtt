// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { showDiceAtRest } from '../../src/app/tableStream/restingDice';

afterEach(() => { document.body.empty(); vi.restoreAllMocks(); });

/** A roll's panel as Atlas draws it, its stage 200 by 100 with a canvas twice as fine and larger than the stage. */
function panel(host: HTMLElement, id: string, rest: string | null): HTMLCanvasElement {
  const roll = host.createDiv({ cls: 'atlas-dice-roll', attr: { 'data-roll': id } });
  roll.createSpan({ cls: 'atlas-dice-roll__total', text: '17' });
  const stage = roll.createDiv({ cls: 'atlas-dice-roll__stage' });
  if (rest !== null) stage.setAttribute('data-rest', rest);
  const canvas = stage.createEl('canvas', { cls: 'atlas-dice-stage__canvas' });
  canvas.width = 600;
  canvas.height = 400;
  Object.defineProperty(stage, 'clientWidth', { value: 200 });
  Object.defineProperty(stage, 'clientHeight', { value: 100 });
  Object.defineProperty(canvas, 'clientWidth', { value: 300 });
  return canvas;
}

describe('dice rolls as the stream\'s page is sent them', () => {
  it('leave out a roll whose dice still fly, and show one at rest with the picture of its dice', () => {
    const drawImage = vi.fn();
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ drawImage } as unknown as CanvasRenderingContext2D);
    vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockReturnValue('data:image/webp;base64,AAAA');
    const host = document.body.createDiv();
    const lying = panel(host, 'landed', '2');
    panel(host, 'flying', null);
    const copy = host.cloneNode(true) as HTMLElement;
    showDiceAtRest(host, copy);

    expect([...copy.querySelectorAll('.atlas-dice-roll')].map((roll) => roll.getAttribute('data-roll'))).toEqual(['landed']);
    expect(copy.querySelector('canvas')).toBeNull();
    const picture = copy.querySelector('img');
    expect(picture?.getAttribute('src')).toBe('data:image/webp;base64,AAAA');
    expect(picture?.className).toBe('atlas-dice-stage__canvas');
    expect(picture?.style.width).toBe('200px');
    expect(picture?.style.height).toBe('100px');
    // The stage's corner of the canvas, bottom left, in the canvas's own pixels
    expect(drawImage).toHaveBeenCalledWith(lying, 0, 200, 400, 200, 0, 0, 400, 200);
    // The roll's words come as they are
    expect(copy.querySelector('.atlas-dice-roll__total')?.textContent).toBe('17');
    // The elements Atlas itself shows are left as they were
    expect(host.querySelectorAll('canvas')).toHaveLength(2);
  });

  it('draw the picture of one rest once, and again when the dice were painted anew', () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ drawImage: vi.fn() } as unknown as CanvasRenderingContext2D);
    const made = vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockReturnValue('data:image/webp;base64,AAAA');
    const host = document.body.createDiv();
    panel(host, 'landed', '1');
    showDiceAtRest(host, host.cloneNode(true) as HTMLElement);
    showDiceAtRest(host, host.cloneNode(true) as HTMLElement);
    expect(made).toHaveBeenCalledTimes(1);
    host.querySelector('.atlas-dice-roll__stage')?.setAttribute('data-rest', '2');
    showDiceAtRest(host, host.cloneNode(true) as HTMLElement);
    expect(made).toHaveBeenCalledTimes(2);
  });

  it('show a roll without its dice where their picture cannot be made, and result cards as they are', () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    const host = document.body.createDiv();
    panel(host, 'landed', '1');
    host.createDiv({ cls: 'atlas-dice-toast', attr: { 'data-roll': 'card' } });
    const copy = host.cloneNode(true) as HTMLElement;
    showDiceAtRest(host, copy);
    expect(copy.querySelector('.atlas-dice-roll')).not.toBeNull();
    expect(copy.querySelector('canvas, img')).toBeNull();
    expect(copy.querySelector('.atlas-dice-toast')).not.toBeNull();
  });
});
