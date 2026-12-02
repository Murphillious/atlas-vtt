import { describe, expect, it } from 'vitest';
import { changedFraming } from '../../../src/app/packages/components/asset-manager/token-creator/saveEditedPreview';
import type { EditTokenInput, TokenPreview } from '../../../src/app/packages/components/asset-manager/token-creator/types';

const ART = 'atlas-vtt/assets/Knight.webp';

describe('a library token\'s framing, changed in the token creator', () => {
  const edited: EditTokenInput = { id: 'tok', name: 'Knight', imageUrl: 'app://knight', imagePath: ART, tags: [], showRing: true, ringStyleId: 'builtin:band' };
  const preview = (patch: Partial<TokenPreview>): TokenPreview => ({
    id: 'tok', file: null, previewUrl: 'app://knight', name: 'Knight', imageScale: 1, imagePosition: { x: 0, y: 0 }, isSelected: true, isOptimizing: false,
    showRing: true, ringStyleId: 'builtin:band', ...patch,
  });

  it('hands on only what the edit changed', () => {
    expect(changedFraming(edited, preview({}))).toBeNull();
    expect(changedFraming(edited, preview({ name: 'Sir Knight' }))).toBeNull();
    expect(changedFraming(edited, preview({ backdrop: 'gradient:plum' }))).toEqual({ backdrop: 'gradient:plum' });
    expect(changedFraming(edited, preview({ ringStyleId: undefined }))).toEqual({ ringStyleId: undefined });
    expect(changedFraming(edited, preview({ popOut: true, popOutReach: 0.8 }))).toEqual({ popOut: { zone: 'top-half', bleed: 1.25, reach: 0.8 } });
  });

  it('takes the pop-out and backdrop away with the ring', () => {
    const framed: EditTokenInput = { ...edited, popOut: true, backdrop: '#102030' };
    expect(changedFraming(framed, preview({ showRing: false, popOut: true, backdrop: '#102030' }))).toEqual({ showRing: false, popOut: undefined, backdrop: undefined });
  });
});
