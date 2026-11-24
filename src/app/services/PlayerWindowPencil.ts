import { setIcon } from 'obsidian';
import { t } from '../i18n';
import { MAP_COLOR_SWATCHES } from '../packages/components/toolbar/mapColorSwatches';
import type { PencilState } from '../tableStream/streamProtocol';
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
  /** Whether the GM offered the pencil when it was last looked at: a change of it is told on. */
  private offered = false;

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
    this.offered = this.inputs.allowed();
    this.root.hidden = !this.offered;
    this.draw(false);
  }

  /** Whether presses on the bare map draw. */
  drawing(): boolean {
    return this.on && this.inputs.allowed();
  }

  /** The ink lines are drawn in. */
  colour(): string {
    return this.ink;
  }

  /** The pencil as another screen that shows it draws it (a stream of the picture has a pencil of its own). */
  state(): PencilState {
    return { allowed: this.inputs.allowed(), on: this.drawing(), ink: this.ink, inks: TABLE_INKS };
  }

  /** Follows the GM's leave: without it the pencil is gone and off. */
  refresh(): void {
    const allowed = this.inputs.allowed();
    const changed = allowed !== this.offered || (!allowed && this.on);
    this.offered = allowed;
    if (!allowed) this.on = false;
    this.root.hidden = !allowed;
    this.draw(false);
    if (changed) this.inputs.changed();
  }

  destroy(): void {
    this.root.remove();
  }

  /** Switches drawing on or off, as a tap on the pencil does; it stays off without the GM's leave. */
  set(on: boolean): void {
    this.on = on && this.inputs.allowed();
    this.draw(this.on);
    this.inputs.changed();
  }

  /** Draws in `ink` from now on, where it is one of the table's inks. */
  pick(ink: string): void {
    if (!TABLE_INKS.includes(ink)) return;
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
