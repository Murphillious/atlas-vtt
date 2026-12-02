import { beforeEach, describe, expect, it, vi } from 'vitest';

const assets = vi.hoisted(() => ({ updateAsset: vi.fn(async () => undefined) }));
vi.mock('../../src/app/services/AssetService', () => ({ AssetService: { getInstance: () => assets } }));
const history = vi.hoisted(() => ({ untracked: 0 }));
vi.mock('../../src/app/stores/history', () => ({
  runUntracked: (_store: unknown, fn: () => unknown) => {
    history.untracked += 1;
    return fn();
  },
}));

import { framingChanges, mapWithFraming, mapWithRing, setTokenRing } from '../../src/app/services/tokenRingSync';

const ART = 'atlas-vtt/assets/Aboleth.webp';

function mapFile(tokens: Record<string, Record<string, unknown>>): string {
  return JSON.stringify({ version: 4, state: { objects: { tokens } } });
}

describe('a token\'s ring, switched beside its statblock', () => {
  beforeEach(() => {
    assets.updateAsset.mockClear();
    history.untracked = 0;
  });

  it('frames every token placed with the art in a map file, and leaves the others', () => {
    const written = mapWithRing(mapFile({
      a: { id: 'a', imagePath: ART, showRing: false },
      b: { id: 'b', imagePath: 'other.webp', showRing: false },
    }), ART, true);
    const tokens = JSON.parse(written!).state.objects.tokens;
    expect(tokens.a.showRing).toBe(true);
    expect(tokens.b.showRing).toBe(false);
  });

  it('gives the placed tokens the ring style, pop-out and backdrop a change names, and takes away what it names as none', () => {
    const popOut = { zone: 'top-half' as const, bleed: 1.25, reach: 0.8 };
    const written = mapWithFraming(mapFile({
      a: { id: 'a', imagePath: ART, backdrop: '#102030', ringColor: '#ff0000' },
      b: { id: 'b', imagePath: 'other.webp' },
    }), ART, { ringStyleId: 'builtin:meander', popOut, backdrop: undefined });
    const tokens = JSON.parse(written!).state.objects.tokens;
    expect(tokens.a.ringStyleId).toBe('builtin:meander');
    expect(tokens.a.popOut).toEqual(popOut);
    expect('backdrop' in tokens.a).toBe(false);
    expect(tokens.a.ringColor).toBe('#ff0000');
    expect(tokens.b.ringStyleId).toBeUndefined();
  });

  it('writes no map file for a change its tokens already have, or for none', () => {
    const file = mapFile({ a: { id: 'a', imagePath: ART, ringStyleId: 'builtin:band' } });
    expect(mapWithFraming(file, ART, { ringStyleId: 'builtin:band' })).toBeNull();
    expect(mapWithFraming(file, ART, {})).toBeNull();
  });

  it('pushes only what an edit changed, so what a token was given on its map otherwise stays', () => {
    const before = { showRing: true, ringStyleId: 'builtin:band', backdrop: 'gradient:plum' };
    expect(framingChanges(before, { showRing: true, ringStyleId: 'builtin:band', ringColor: undefined, popOut: undefined, backdrop: 'gradient:plum' })).toEqual({});
    expect(framingChanges(before, { showRing: true, ringStyleId: undefined, ringColor: undefined, popOut: undefined, backdrop: '#102030' })).toEqual({ ringStyleId: undefined, backdrop: '#102030' });
    const popOut = { zone: 'top-half' as const, bleed: 1.25 };
    expect(framingChanges({ popOut }, { showRing: false, ringStyleId: undefined, popOut: { ...popOut, reach: 0.9 }, ringColor: undefined, backdrop: undefined })).toEqual({ showRing: false, popOut: { ...popOut, reach: 0.9 } });
  });

  it('pushes a ring colour only when the library token\'s own changed, so a colour from a token\'s menu stays', () => {
    const framing = { showRing: true, ringStyleId: undefined, popOut: undefined, backdrop: undefined };
    expect(framingChanges({ ringColor: '#086ddd' }, { ...framing, ringColor: '#086ddd' })).toEqual({});
    expect(framingChanges({}, { ...framing, ringColor: '#e93147' })).toEqual({ ringColor: '#e93147' });
    expect(framingChanges({ ringColor: '#086ddd' }, { ...framing, ringColor: undefined })).toEqual({ ringColor: undefined });

    const map = mapFile({ a: { id: 'a', imagePath: ART, ringColor: '#08b94e' }, b: { id: 'b', imagePath: ART } });
    const restyled = JSON.parse(mapWithFraming(map, ART, { ringStyleId: 'builtin:band' }) ?? '{}');
    expect(restyled.state.objects.tokens.a.ringColor).toBe('#08b94e');
    const recoloured = JSON.parse(mapWithFraming(map, ART, { ringColor: '#e93147' }) ?? '{}');
    expect(recoloured.state.objects.tokens.a.ringColor).toBe('#e93147');
    expect(recoloured.state.objects.tokens.b.ringColor).toBe('#e93147');
    expect(mapWithFraming(mapFile({ a: { id: 'a', imagePath: ART, ringColor: '#e93147' } }), ART, { ringColor: '#e93147' })).toBeNull();
  });

  it('writes no map file whose tokens already show it so', () => {
    expect(mapWithRing(mapFile({ a: { id: 'a', imagePath: ART } }), ART, true)).toBeNull();
    expect(mapWithRing(mapFile({ a: { id: 'a', imagePath: ART, showRing: false } }), ART, false)).toBeNull();
  });

  it('changes the asset, an open map untracked, and only the closed map files', async () => {
    const updateTokens = vi.fn();
    const store = { getState: () => ({
      isPlayerView: false,
      mapPath: 'open.atlasmap',
      objects: { tokens: { a: { id: 'a', imagePath: ART, showRing: true }, b: { id: 'b', imagePath: 'x.webp' } } },
      updateTokens,
    }) };
    const files = new Map([
      ['open.atlasmap', mapFile({ a: { id: 'a', imagePath: ART } })],
      ['closed.atlasmap', mapFile({ a: { id: 'a', imagePath: ART } })],
    ]);
    const trigger = vi.fn();
    const app = {
      workspace: { getLeavesOfType: () => [{ view: { getStore: () => store } }], trigger },
      vault: {
        getFiles: () => [...files.keys()].map((path) => ({ path, extension: 'atlasmap' })),
        read: async (file: { path: string }) => files.get(file.path)!,
        process: async (file: { path: string }, fn: (text: string) => string) => { files.set(file.path, fn(files.get(file.path)!)); },
      },
    } as never;

    await setTokenRing(app, { id: 'tok', imagePath: ART }, false);

    expect(assets.updateAsset).toHaveBeenCalledWith('tok', { showRing: false });
    expect(updateTokens).toHaveBeenCalledWith([{ id: 'a', changes: { showRing: false } }]);
    expect(history.untracked).toBe(1);
    expect(JSON.parse(files.get('closed.atlasmap')!).state.objects.tokens.a.showRing).toBe(false);
    // The open map saves its own state: its file is left to it.
    expect(JSON.parse(files.get('open.atlasmap')!).state.objects.tokens.a.showRing).toBeUndefined();
    expect(trigger).toHaveBeenCalledWith('atlas-vtt:refresh-assets');
  });
});
