// @vitest-environment jsdom
import React from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { render } from '@testing-library/react';
import { previewFromEdit } from '../../../src/app/packages/components/asset-manager/token-creator/previewItems';
import { popOutField, savedRingColor } from '../../../src/app/packages/components/asset-manager/token-creator/saveEditedPreview';
import { TokenCardRing } from '../../../src/app/packages/components/asset-manager/token-creator/TokenCardRing';
import { buildTokenData } from '../../../src/app/packages/components/asset-manager/utils/tokenSpawnData';
import { RING_COLOR_VARIABLE } from '../../../src/app/packages/components/shared/tokenPortraitRing';
import { ringColors } from '../../../src/app/tokenRings/ringColors';
import { setUserRingStyles } from '../../../src/app/tokenRings/ringStyleRegistry';

const BLUE = '#086ddd';

afterEach(() => setUserRingStyles([]));

describe('a library token\'s ring colour', () => {
  it('is one of the colours a placed token\'s menu offers, the first of which is the ring\'s own', () => {
    const colours = ringColors();
    expect(colours[0]?.value).toBeNull();
    expect(colours.map((colour) => colour.value)).toContain(BLUE);
    expect(new Set(colours.map((colour) => colour.value)).size).toBe(colours.length);
  });

  it('is saved for a framed token alone', () => {
    expect(savedRingColor({ showRing: true, ringColor: BLUE })).toBe(BLUE);
    expect(savedRingColor({ showRing: false, ringColor: BLUE })).toBeUndefined();
    expect(popOutField({ showRing: true, ringColor: BLUE })).toEqual({ ringColor: BLUE });
    expect(popOutField({ showRing: false, ringColor: BLUE })).toEqual({});
  });

  it('comes back into the creator when the token is edited', () => {
    const edit = { id: 'a', name: 'Aboleth', imageUrl: 'a.webp', tags: [] };
    expect(previewFromEdit({ ...edit, ringColor: BLUE }).ringColor).toBe(BLUE);
    expect('ringColor' in previewFromEdit(edit)).toBe(false);
  });

  it('tints the card\'s ring where the ring takes a colour, and leaves a fixed design as it is', () => {
    const tinted = render(<TokenCardRing ringStyleId="builtin:band" ringColor={BLUE} />).container.firstElementChild as HTMLElement;
    expect(tinted.tagName).toBe('DIV');
    expect(tinted.style.getPropertyValue(RING_COLOR_VARIABLE)).toBe(BLUE);
    const classic = render(<TokenCardRing ringStyleId={undefined} ringColor={BLUE} />).container.firstElementChild as HTMLElement;
    expect(classic.style.getPropertyValue(RING_COLOR_VARIABLE)).toBe(BLUE);
    setUserRingStyles([{ id: 'ring-user-1', name: 'Runes', kind: 'fixed', image: 'blob:runes', opening: 0.7 }]);
    expect(render(<TokenCardRing ringStyleId="ring-user-1" ringColor={BLUE} />).container.firstElementChild?.tagName).toBe('IMG');
    expect(render(<TokenCardRing ringStyleId="builtin:band" ringColor={undefined} />).container.firstElementChild?.tagName).toBe('IMG');
  });

  it('goes onto the token placed from it', async () => {
    const rules = { definitions: [], visionDefaults: undefined, hitPointRoll: null };
    const source = { imagePath: 'a.webp', name: 'Aboleth', statblockPath: null, playerCharacter: false };
    const app = {} as Parameters<typeof buildTokenData>[0];
    expect((await buildTokenData(app, { x: 1, y: 2 }, { ...source, ringColor: BLUE }, rules)).data.ringColor).toBe(BLUE);
    expect('ringColor' in (await buildTokenData(app, { x: 1, y: 2 }, source, rules)).data).toBe(false);
  });
});
