// @vitest-environment jsdom
import { act, cleanup } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createStore } from 'zustand/vanilla';
import { EventEmitter } from '../../src/app/utils/typedEmitter';
import { PlayerDiceRolls } from '../../src/app/services/PlayerDiceRolls';
import { PlayerWidgetBar } from '../../src/app/services/PlayerWidgetBar';
import { SettingsService } from '../../src/app/services/SettingsService';
import type { PlayerOverlay } from '../../src/app/services/PlayerSceneOverlay';
import type { ViewAtlasState } from '../../src/app/storeFactory';
import type { DiceRollResult } from '../../src/app/types/diceTypes';
import type { CounterWidget } from '../../src/app/types/widgetTypes';
import { HostedOverlay } from '../../src/app/tableStream/hostedOverlay';
import { showInPlace } from '../../src/app/tableStream/keyedChildren';
import { mirroredImageSrc, OverlayMirror, prefixedMasks, VAULT_IMAGE } from '../../src/app/tableStream/overlayMirror';
import { tablePageHtml } from '../../src/app/tableStream/tablePage';
import { createInMemoryApp } from '../mocks/inMemoryVault';

afterEach(() => { cleanup(); document.body.empty(); vi.useRealTimers(); vi.restoreAllMocks(); });

const parsed = (html: string): Node[] => [...new DOMParser().parseFromString(html, 'text/html').body.childNodes];
const card = (id: string, cls = ''): string => `<div class="atlas-dice-toast ${cls}" data-roll="${id}"><span>${id}</span></div>`;

describe('the page keeps a roll\'s card it already shows', () => {
  it('keeps the element, with its new classes, and takes new cards as they come', () => {
    const target = document.body.createDiv();
    showInPlace(target, parsed(`<div class="atlas-dice-rolls">${card('a', 'atlas-dice-toast--entering')}</div>`));
    const first = target.querySelector('[data-roll="a"]');
    showInPlace(target, parsed(`<div class="atlas-dice-rolls">${card('a')}${card('b', 'atlas-dice-toast--entering')}</div>`));
    expect(target.querySelector('[data-roll="a"]')).toBe(first);
    expect(first?.classList.contains('atlas-dice-toast--entering')).toBe(false);
    expect([...target.querySelectorAll('.atlas-dice-toast')].map((each) => each.getAttribute('data-roll'))).toEqual(['a', 'b']);
  });

  it('gives a kept card its new content, and leaves content that is the same alone', () => {
    const target = document.body.createDiv();
    showInPlace(target, parsed(`<div>${card('a')}</div>`));
    const first = target.querySelector('[data-roll="a"]');
    const inner = first?.firstChild;
    showInPlace(target, parsed(`<div>${card('a')}</div>`));
    expect(target.querySelector('[data-roll="a"]')?.firstChild).toBe(inner);
    showInPlace(target, parsed('<div><div class="atlas-dice-toast" data-roll="a"><b>17</b></div></div>'));
    expect(target.querySelector('[data-roll="a"]')).toBe(first);
    expect(first?.innerHTML).toBe('<b>17</b>');
  });

  it('never takes out a card that stays, nor the group they stand in, when another comes or goes', () => {
    const target = document.body.createDiv();
    showInPlace(target, parsed(`<div class="atlas-dice-rolls">${card('a')}${card('b')}</div>`));
    const group = target.firstElementChild;
    const second = target.querySelector('[data-roll="b"]');
    const moved: Node[] = [];
    const watch = new MutationObserver((records) => { for (const record of records) moved.push(...record.removedNodes); });
    watch.observe(target, { subtree: true, childList: true });
    showInPlace(target, parsed(`<div class="atlas-dice-rolls">${card('a')}${card('b')}${card('c')}</div>`));
    showInPlace(target, parsed(`<div class="atlas-dice-rolls">${card('b')}${card('c')}</div>`));
    const removed = [...moved, ...watch.takeRecords().flatMap((record) => [...record.removedNodes])];
    watch.disconnect();
    expect(target.firstElementChild).toBe(group);
    expect(target.querySelector('[data-roll="b"]')).toBe(second);
    // Only the card that left was ever taken out: a card taken out and put back plays its animations anew
    expect(removed.map((node) => (node as Element).getAttribute('data-roll'))).toEqual(['a']);
  });

  it('lets go of a card that is told no more, and of everything when nothing is told', () => {
    const target = document.body.createDiv();
    showInPlace(target, parsed(`<div>${card('a')}${card('b')}</div>`));
    showInPlace(target, parsed(`<div>${card('b')}</div>`));
    expect(target.querySelectorAll('.atlas-dice-toast')).toHaveLength(1);
    showInPlace(target, []);
    expect(target.childNodes).toHaveLength(0);
  });

  it('is written into the page with a place for every part', () => {
    const html = tablePageHtml();
    expect(html).toContain('function showInPlace');
    for (const part of ['widgets', 'initiative', 'dice']) expect(html).toContain(`data-part="${part}"`);
  });
});

describe('a copy of an overlay for the stream\'s page', () => {
  it('draws every scene\'s overlay into the same host, so its watcher is never left with an empty one', () => {
    const host = createDiv();
    const overlay = (text: string): PlayerOverlay => ({
      mount: (parent) => void parent.createDiv({ text }),
      present: () => undefined,
      hold: () => undefined,
      destroy: () => undefined,
    });
    const first = new HostedOverlay(overlay('first scene'), host);
    first.mount();
    expect(host.textContent).toBe('first scene');
    // Another scene is presented: the old overlay goes, the new one draws where the old one did
    first.destroy();
    expect(host.childNodes).toHaveLength(0);
    new HostedOverlay(overlay('second scene'), host).mount();
    expect(host.textContent).toBe('second scene');
  });

  it('tells a part again only when its elements changed', async () => {
    vi.useFakeTimers();
    const host = createDiv();
    const changed = vi.fn();
    const mirror = new OverlayMirror(host, {
      readImage: () => Promise.resolve(null),
      changed,
      setTimer: (run, ms) => window.setTimeout(run, ms),
      clearTimer: (timer) => window.clearTimeout(timer),
    });
    await vi.advanceTimersByTimeAsync(100);
    expect(changed).toHaveBeenCalledTimes(1);
    const text = host.createSpan({ text: '05:00' });
    await vi.advanceTimersByTimeAsync(100);
    expect(changed).toHaveBeenLastCalledWith('<span>05:00</span>');
    // Written anew with what it held: nothing to tell
    text.setText('05:00');
    await vi.advanceTimersByTimeAsync(100);
    expect(changed).toHaveBeenCalledTimes(2);
    mirror.stop();
  });

  it('spells a mask the way a board\'s older browser reads it, inside a media rule too', () => {
    const style = (declared: Record<string, string>): unknown => ({
      getPropertyValue: (name: string) => declared[name] ?? '',
      [Symbol.iterator]: () => Object.keys(declared)[Symbol.iterator](),
    });
    const ring = { selectorText: '.ring', style: style({ mask: 'var(--image) center / 100% no-repeat' }), cssText: '' } as unknown as CSSRule;
    const parts = { selectorText: '.icon', style: style({ 'mask-image': 'url(a.svg)', color: 'red' }), cssText: '' } as unknown as CSSRule;
    const plain = { selectorText: '.plain', style: style({ color: 'red' }), cssText: '' } as unknown as CSSRule;
    expect(prefixedMasks(ring)).toBe('.ring { -webkit-mask: var(--image) center / 100% no-repeat; }');
    expect(prefixedMasks(parts)).toBe('.icon { -webkit-mask-image: url(a.svg); }');
    expect(prefixedMasks(plain)).toBe('');
    const media = { cssRules: [plain, ring], cssText: '@media (min-width: 1px) { .ring { } }' } as unknown as CSSRule;
    expect(prefixedMasks(media)).toBe('@media (min-width: 1px) { .ring { -webkit-mask: var(--image) center / 100% no-repeat; } }');
  });

  it('names a vault image so that the mirror puts the image itself in its place', () => {
    expect(mirroredImageSrc('tokens/goblin.webp')).toBe(`${VAULT_IMAGE}tokens/goblin.webp`);
    expect(mirroredImageSrc('https://example.com/a.png')).toBe('https://example.com/a.png');
    expect(mirroredImageSrc('')).toBeNull();
  });
});

describe('widgets on the stream\'s page', () => {
  const counter: CounterWidget = { id: 'hope', type: 'counter', label: 'Hope', icon: 'star', visible: true, visibleToPlayers: true, value: 3, order: 0 } as CounterWidget;
  const scene = { widgetSettings: { widgets: { hope: counter }, globalVisible: true, position: 'top', scale: 1 }, widgetValues: {}, isMapLoading: false };

  it('stand as the board\'s own initiative list has them, whatever the window\'s list does', () => {
    const settings = {
      getLocalPlayerViewSettings: () => ({ showWidgets: true }),
      // The window's list runs down an edge: its widgets are a row
      initiativeLayout: () => ({ fromTurn: true, dock: 'right', edges: ['right'], facesPlayers: false }),
      onChange: () => () => undefined,
    } as unknown as SettingsService;
    const store = createStore(() => scene);
    const host = document.body.createDiv();
    // The board's list lies across an edge: its widgets are a column
    const bar = new PlayerWidgetBar(settings, () => ({ fromTurn: true, dock: 'top', edges: ['top'], facesPlayers: false }));
    const hosted = new HostedOverlay(bar, host);
    hosted.mount();
    hosted.present(store as never);
    expect(host.querySelector('.atlas-widget-bar--column')).not.toBeNull();
    expect(host.querySelector('.atlas-widget-value')?.textContent).toBe('3');
    hosted.destroy();
  });
});

describe('dice rolls on the stream\'s page', () => {
  const roll = { id: 'roll-1', formula: '1d20', total: 12, rolls: [{ sides: 20, value: 12 }], timestamp: 0 } as unknown as DiceRollResult;

  it('are cards, whatever the settings throw, each named by its roll', () => {
    const { app } = createInMemoryApp();
    const settings = new SettingsService(app);
    settings.setDiceDisplay('full');
    settings.setLocalPlayerViewSettings({ showDiceRolls: true });
    const context = vi.spyOn(HTMLCanvasElement.prototype, 'getContext');
    const host = document.body.createDiv();
    const rolls = new HostedOverlay(new PlayerDiceRolls(app, settings, { display: 'card', imageSrc: mirroredImageSrc }), host);
    const bus = new EventEmitter();
    const store = createStore(() => ({}) as ViewAtlasState);
    act(() => {
      rolls.mount();
      rolls.present(store, bus);
    });
    act(() => { bus.emit('dice-rolled', roll); });
    expect(host.querySelector('.atlas-dice-toast')?.getAttribute('data-roll')).toBe('roll-1');
    // No dice are thrown for this copy: no stage is built and no graphics context asked for
    expect(host.querySelector('canvas')).toBeNull();
    expect(context).not.toHaveBeenCalled();
    act(() => { rolls.destroy(); });
  });
});
