import { afterEach, describe, expect, it } from 'vitest';
import { savedBackdrop, popOutField } from '../../../src/app/packages/components/asset-manager/token-creator/saveEditedPreview';
import { backdropCss, backdropGradients, backdropImages, backdropOf, setBackdropImages } from '../../../src/app/tokenRings/backdrop';
import { onRingStylesChange } from '../../../src/app/tokenRings/ringStyleRegistry';

describe('token backdrops', () => {
  afterEach(() => setBackdropImages(new Map()));

  it('reads a colour, a gradient and an image of the vault from what a token stores', () => {
    setBackdropImages(new Map([['Swamp.webp', 'blob:swamp']]));
    expect(backdropOf('#4B598b')).toEqual({ kind: 'color', color: '#4B598b' });
    expect(backdropOf('gradient:plum')).toEqual({ kind: 'gradient', from: '#8a6c7b', to: '#623b56' });
    expect(backdropOf('image:Swamp.webp')).toEqual({ kind: 'image', url: 'blob:swamp' });
  });

  it('draws none for what it cannot resolve', () => {
    expect(backdropOf(undefined)).toBeUndefined();
    expect(backdropOf('blue')).toBeUndefined();
    expect(backdropOf('#12345')).toBeUndefined();
    expect(backdropOf('gradient:gone')).toBeUndefined();
    expect(backdropOf('gradient:constructor')).toBeUndefined();
    expect(backdropOf('image:Removed.webp')).toBeUndefined();
    expect(backdropCss('image:Removed.webp')).toBeUndefined();
  });

  it('offers every gradient it can draw', () => {
    const gradients = backdropGradients();
    expect(gradients).toHaveLength(4);
    for (const gradient of gradients) expect(backdropOf(gradient.value)?.kind).toBe('gradient');
  });

  it('lists the vault\'s images by name and tells whoever draws tokens when they change', () => {
    let told = 0;
    const stop = onRingStylesChange(() => { told++; });
    setBackdropImages(new Map([['Swamp.webp', 'blob:b'], ['Alpine Valley.png', 'blob:a']]));
    stop();
    expect(told).toBe(1);
    expect(backdropImages()).toEqual([{ value: 'image:Alpine Valley.png', name: 'Alpine Valley' }, { value: 'image:Swamp.webp', name: 'Swamp' }]);
  });

  it('fills a portrait\'s disc as the canvas does', () => {
    setBackdropImages(new Map([['Swamp.webp', 'blob:swamp']]));
    expect(backdropCss('#102030')).toBe('#102030');
    expect(backdropCss('gradient:slate-blue')).toBe('linear-gradient(#7788a8, #4b598b)');
    expect(backdropCss('image:Swamp.webp')).toBe('url("blob:swamp") center / cover no-repeat');
  });

  it('saves a backdrop only on a token with a ring', () => {
    expect(savedBackdrop({ showRing: true, backdrop: 'gradient:plum' })).toBe('gradient:plum');
    expect(savedBackdrop({ showRing: false, backdrop: 'gradient:plum' })).toBeUndefined();
    expect(popOutField({ showRing: true, backdrop: '#102030' })).toEqual({ backdrop: '#102030' });
  });
});
