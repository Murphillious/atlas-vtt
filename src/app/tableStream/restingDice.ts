/**
 * Dice rolls as the stream's page shows them: a roll thrown as 3D dice appears there once its dice
 * lie at rest, as the roll's panel with one still picture of them. Nothing rolls on the page: the
 * dice are drawn by this computer's graphics card onto a canvas, which elements sent as HTML do
 * not carry, so the canvas's picture is sent in its place, and only of dice that have landed.
 */

/** The roll panels, the stages their dice lie on, and the mark a stage carries while its dice rest (`DiceStage`). */
const PANEL = '.atlas-dice-roll';
const STAGE = '.atlas-dice-roll__stage';
const REST = 'data-rest';

/** The picture made of a canvas at one rest, so a roll told again is not drawn again. */
const pictures = new WeakMap<HTMLCanvasElement, { key: string; url: string }>();

/**
 * What a stage shows of its canvas, as a picture: the canvas is at least as large as its stage and
 * drawn into from its bottom left corner, so that corner, of the stage's size, is the dice.
 */
function pictureOf(canvas: HTMLCanvasElement, stage: HTMLElement): string | null {
  const width = stage.clientWidth;
  const height = stage.clientHeight;
  if (!(width > 0) || !(height > 0) || !(canvas.clientWidth > 0)) return null;
  const ratio = canvas.width / canvas.clientWidth;
  const key = `${stage.getAttribute(REST) ?? ''}:${width}x${height}`;
  const made = pictures.get(canvas);
  if (made?.key === key) return made.url;
  const pixels = { width: Math.max(1, Math.round(width * ratio)), height: Math.max(1, Math.round(height * ratio)) };
  const crop = createEl('canvas');
  crop.width = pixels.width;
  crop.height = pixels.height;
  const context = crop.getContext('2d');
  if (context === null) return null;
  context.drawImage(canvas, 0, canvas.height - pixels.height, pixels.width, pixels.height, 0, 0, pixels.width, pixels.height);
  const url = crop.toDataURL('image/webp', 0.9);
  pictures.set(canvas, { key, url });
  return url;
}

/**
 * Makes `copy`, a copy of `host` with the same elements in the same order, what the page is sent:
 * a panel whose dice still fly is left out, and the canvas of one whose dice rest becomes their
 * picture, of the stage's size.
 */
export function showDiceAtRest(host: HTMLElement, copy: HTMLElement): void {
  const panels = [...host.querySelectorAll<HTMLElement>(PANEL)];
  const copies = [...copy.querySelectorAll<HTMLElement>(PANEL)];
  panels.forEach((panel, index) => {
    const shown = copies[index];
    if (shown === undefined) return;
    const stage = panel.querySelector<HTMLElement>(STAGE);
    const canvas = stage?.querySelector('canvas') ?? null;
    const shownCanvas = shown.querySelector(`${STAGE} canvas`);
    if (!stage || !stage.hasAttribute(REST)) {
      shown.remove();
      return;
    }
    let url: string | null = null;
    try {
      url = canvas ? pictureOf(canvas, stage) : null;
    } catch {
      url = null;
    }
    if (shownCanvas === null) return;
    if (url === null) {
      shownCanvas.remove();
      return;
    }
    const picture = createEl('img');
    picture.className = shownCanvas.className;
    picture.alt = '';
    picture.src = url;
    picture.style.width = `${stage.clientWidth}px`;
    picture.style.height = `${stage.clientHeight}px`;
    shownCanvas.replaceWith(picture);
  });
}
