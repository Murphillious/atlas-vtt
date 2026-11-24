// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PENCIL_CLASS, PlayerWindowPencil } from '../../src/app/services/PlayerWindowPencil';

interface Made {
  readonly pencil: PlayerWindowPencil;
  readonly root: HTMLElement;
  readonly toggle: HTMLButtonElement;
  readonly inks: HTMLButtonElement[];
  readonly changed: ReturnType<typeof vi.fn>;
  allowed: boolean;
}

function make(allowed = true): Made {
  const changed = vi.fn();
  const made = { allowed } as Made;
  const pencil = new PlayerWindowPencil(document.body, { allowed: () => made.allowed, changed });
  const root = document.body.querySelector<HTMLElement>(`.${PENCIL_CLASS}`)!;
  return Object.assign(made, {
    pencil,
    root,
    toggle: root.querySelector<HTMLButtonElement>(`.${PENCIL_CLASS}__toggle`)!,
    inks: [...root.querySelectorAll<HTMLButtonElement>(`.${PENCIL_CLASS}__ink`)],
    changed,
  });
}

describe('the pencil on the player window', () => {
  afterEach(() => {
    document.body.empty();
  });

  it('is hidden until the GM lets players draw', () => {
    const made = make(false);
    expect(made.root.hidden).toBe(true);
    made.allowed = true;
    made.pencil.refresh();
    expect(made.root.hidden).toBe(false);
    expect(made.pencil.drawing()).toBe(false);
  });

  it('switches drawing on and off with a tap, and shows its inks while on', () => {
    const { pencil, toggle, root, changed } = make();
    const row = root.querySelector<HTMLElement>(`.${PENCIL_CLASS}__inks`)!;
    expect(row.hidden).toBe(true);
    toggle.click();
    expect(pencil.drawing()).toBe(true);
    expect(toggle.getAttribute('aria-pressed')).toBe('true');
    expect(row.hidden).toBe(false);
    toggle.click();
    expect(pencil.drawing()).toBe(false);
    expect(row.hidden).toBe(true);
    expect(changed).toHaveBeenCalledTimes(2);
  });

  it('draws in the ink that was tapped', () => {
    const { pencil, toggle, inks } = make();
    toggle.click();
    expect(inks).toHaveLength(5);
    expect(pencil.colour()).toBe('#ffffff');
    inks[1]?.click();
    expect(pencil.colour()).toBe('#e93147');
    expect(inks.map((ink) => ink.getAttribute('aria-pressed'))).toEqual(['false', 'true', 'false', 'false', 'false']);
    expect(inks.every((ink) => (ink.getAttribute('aria-label') ?? '').startsWith('Draw in '))).toBe(true);
  });

  it('is off and gone again once the GM takes the leave back', () => {
    const made = make();
    made.toggle.click();
    made.changed.mockClear();
    made.allowed = false;
    expect(made.pencil.drawing()).toBe(false);
    made.pencil.refresh();
    expect(made.root.hidden).toBe(true);
    expect(made.changed).toHaveBeenCalledTimes(1);
    made.allowed = true;
    made.pencil.refresh();
    expect(made.pencil.drawing()).toBe(false);
  });
});
