import { setIcon } from 'obsidian';
import { t } from '../i18n';
import { MAP_COLOR_SWATCHES } from '../packages/components/toolbar/mapColorSwatches';
import { animatePanelIn } from '../ui/panelMotion';

/** The inks the table draws in, of the Draw tool's own swatches: ones that read on most maps and tell players apart. */
const TABLE_INKS: readonly string[] = ['#ffffff', '#e93147', '#086ddd', '#08b94e', '#e0ac00'];

export const PENCIL_CLASS = 'atlas-player-pencil';

export interface PlayerWindowPencilInputs {
  /** Whether the GM lets players draw on the window now. */
  allowed(): boolean;
  /** The pencil was switched, or lost its leave: what follows it looks again. */
  changed(): void;
}

/**
 * The pencil on the player window: a button players tap to draw on the map with a finger, and to
 * stop. While it is on, a row of inks stands beside it. It shows only while the GM allows drawing
 * (`refresh` asks), and is off again whenever that ends.
 */
export class PlayerWindowPencil {
  private readonly root: HTMLElement;
  private readonly toggle: HTMLButtonElement;
  private readonly inks: HTMLElement;
  private readonly dots = new Map<string, HTMLButtonElement>();
  private on = false;
  private ink = TABLE_INKS[0] ?? '#ffffff';

  constructor(layer: HTMLElement, private readonly inputs: PlayerWindowPencilInputs) {
    this.root = layer.createDiv({ cls: PENCIL_CLASS });
    this.toggle = this.root.createEl('button', { cls: `${PENCIL_CLASS}__toggle`, attr: { type: 'button', 'aria-label': t('player.pencil') } });
    setIcon(this.toggle, 'pencil');
    this.toggle.addEventListener('click', () => this.set(!this.on));
    this.inks = this.root.createDiv({ cls: `${PENCIL_CLASS}__inks`, attr: { role: 'group' } });
    for (const ink of TABLE_INKS) {
      const name = MAP_COLOR_SWATCHES.find(({ value }) => value === ink)?.label ?? ink;
      const dot = this.inks.createEl('button', { cls: `${PENCIL_CLASS}__ink`, attr: { type: 'button', 'aria-label': t('player.pencilColour', { colour: name }) } });
      dot.style.setProperty('--atlas-player-pencil-ink', ink);
      dot.addEventListener('click', () => this.pick(ink));
      this.dots.set(ink, dot);
    }
    this.refresh();
  }

  /** Whether presses on the bare map draw. */
  drawing(): boolean {
    return this.on && this.inputs.allowed();
  }

  /** The ink lines are drawn in. */
  colour(): string {
    return this.ink;
  }

  /** Follows the GM's leave: without it the pencil is gone and off. */
  refresh(): void {
    const allowed = this.inputs.allowed();
    if (!allowed && this.on) {
      this.on = false;
      this.inputs.changed();
    }
    this.root.hidden = !allowed;
    this.draw(false);
  }

  destroy(): void {
    this.root.remove();
  }

  private set(on: boolean): void {
    this.on = on && this.inputs.allowed();
    this.draw(this.on);
    this.inputs.changed();
  }

  private pick(ink: string): void {
    this.ink = ink;
    this.draw(false);
    this.inputs.changed();
  }

  private draw(opened: boolean): void {
    this.toggle.setAttribute('aria-pressed', String(this.on));
    this.root.classList.toggle(`${PENCIL_CLASS}--on`, this.on);
    this.inks.hidden = !this.on;
    for (const [ink, dot] of this.dots) dot.setAttribute('aria-pressed', String(ink === this.ink));
    if (opened) animatePanelIn(this.inks);
  }
}
