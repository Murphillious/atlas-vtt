import { Application, Container, Graphics, Sprite, Texture } from 'pixi.js';
import { afterEach, describe, expect, it } from 'vitest';
import { page } from 'vitest/browser';
import type { GridSystem } from '../../src/app/grid/GridSystem';
import { copiedPixel } from '../../src/app/pixi/lighting/engine/__tests__/gpuTestUtils';
import { TOKEN_BACKDROP_LABEL } from '../../src/app/pixi/token-renderer/backdropDisc';
import { SpriteFactory } from '../../src/app/pixi/token-renderer/SpriteFactory';
import { TOKEN_POP_OUT_LABEL } from '../../src/app/pixi/token-renderer/tokenPopOut';
import { getTokenRingOuterDiameter, tokenArtBox } from '../../src/app/pixi/token-renderer/tokenRingMetrics';
import { loadTokenRingTexture } from '../../src/app/pixi/token-renderer/tokenRingTexture';
import { computeTokenPixelSize, computeTokenStrokeWidth } from '../../src/app/pixi/token-renderer/tokenSizing';
import type { TokenGroupContainer } from '../../src/app/pixi/token-renderer/types';
import { newPopOut } from '../../src/app/tokenRings/popOut';
import { ringStyleOf, setUserRingStyles } from '../../src/app/tokenRings/ringStyleRegistry';
import { ringArtShare } from '../../src/app/tokenRings/ringStyles';
import type { TokenEntity } from '../../src/app/types';

const SIZE = 320;
const GRID = 70;
const ZOOM = 3;
const CENTRE = SIZE / 2;
const FLOOR = [32, 32, 32];
const ART = [0, 0, 255];
const SHOTS = '__screenshots__/token-framing';

/** A fixed design as a user adds one: a band of its own colour around a round opening. */
function fixedRing(): string {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const context = canvas.getContext('2d')!;
  context.strokeStyle = '#c08020';
  context.lineWidth = 12;
  context.beginPath();
  context.arc(64, 64, 58, 0, Math.PI * 2);
  context.stroke();
  return canvas.toDataURL('image/png');
}

/** A square of one colour, or wholly transparent art without one: a cutout's empty ground. */
function art(colour: string | null): Texture {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  if (colour) {
    const context = canvas.getContext('2d')!;
    context.fillStyle = colour;
    context.fillRect(0, 0, 64, 64);
  }
  return Texture.from(canvas);
}

describe('a token in its frame, as the map draws it', () => {
  const cleanup: (() => void)[] = [];
  afterEach(() => {
    while (cleanup.length) cleanup.pop()!();
  });

  const size = computeTokenPixelSize(GRID, 1);
  const stroke = computeTokenStrokeWidth(GRID);
  /** The ring's outer radius on the map. */
  const outer = getTokenRingOuterDiameter(size, stroke) / 2;

  /** Draws `token` with `texture` as its art, in the layers the map gives a token; answers the pixel `dx`, `dy` map units from its middle. */
  async function draw(token: Partial<TokenEntity>, texture: Texture, shot?: string): Promise<{ group: TokenGroupContainer; at: (dx: number, dy: number) => number[] }> {
    const app = new Application();
    await app.init({ width: SIZE, height: SIZE, preference: 'webgl', antialias: true, autoStart: false, backgroundColor: 0x202020 });
    cleanup.push(() => app.destroy(true, { children: true }));
    document.body.append(app.canvas);
    cleanup.push(() => app.canvas.remove());
    const world = new Container({ sortableChildren: true });
    world.scale.set(ZOOM);
    world.position.set(CENTRE, CENTRE);
    app.stage.addChild(world);
    const entity = { id: 't', kind: 'token', x: 0, y: 0, imagePath: '', ...token } as TokenEntity;
    await loadTokenRingTexture(ringStyleOf(entity.ringStyleId));
    const group = Object.assign(new Container({ sortableChildren: true }), { tokenId: 't', tokenData: entity, tokenSize: size, artPath: '', strokeWidth: stroke }) as TokenGroupContainer;
    group.addChild(new Sprite({ texture, anchor: 0.5, label: 'tokenSprite', zIndex: 0 }));
    world.addChild(group);
    new SpriteFactory({ getOptions: () => ({ size: GRID }) } as unknown as GridSystem).createTokenRing(group, entity.ringColor ?? '#ffffff');
    app.render();
    if (shot) await page.screenshot({ path: `${SHOTS}/${shot}.png`, element: app.canvas });
    return {
      group,
      at: (dx, dy) => {
        // Drawn again for each reading: the drawing buffer does not outlast the frame it was drawn in
        app.render();
        return copiedPixel(app.canvas, Math.round(CENTRE + dx * ZOOM), Math.round(CENTRE + dy * ZOOM));
      },
    };
  }

  const near = (a: number[], b: number[], tolerance = 6): boolean => a.every((value, index) => Math.abs(value - b[index]!) <= tolerance);

  it('draws a token without a style as every token was drawn: its art in the classic disc, the ring in its colour around it', async () => {
    const { group, at } = await draw({ ringColor: '#ff0000' }, art('#0000ff'), 'classic');
    const artRadius = tokenArtBox(size, stroke, true, 64, 64, null).width / 2;
    expect(ringArtShare(ringStyleOf(undefined))).toBeNull();
    expect(near(at(0, 0), ART)).toBe(true);
    // The classic ring's band lies over the outer part of the art's disc: the art shows inside it, the ring over its rim
    expect(near(at(artRadius * 0.6, 0), ART), `inside the ring ${at(artRadius * 0.6, 0)}`).toBe(true);
    const rim = at(artRadius - 2, 0);
    expect(rim[0]! > rim[2]! + 40, `the art's rim ${rim}`).toBe(true);
    // The band takes the ring colour: red, with none of the art's blue
    const band = at(0, -(artRadius + outer) / 2);
    expect(band[0]! > band[1]! + 40 && band[0]! > band[2]! + 40, `band ${band}`).toBe(true);
    expect(near(at(outer + 2, 0), FLOOR)).toBe(true);
    expect(group.getChildByLabel(TOKEN_BACKDROP_LABEL)).toBeNull();
    expect(group.getChildByLabel(TOKEN_POP_OUT_LABEL)).toBeNull();
  });

  it('tints a ring that takes the ring colour, and leaves a fixed design its own colours', async () => {
    const bandOf = async (ringStyleId: string, ringColor: string): Promise<number[]> => {
      const share = ringArtShare(ringStyleOf(ringStyleId))!;
      const { at } = await draw({ ringStyleId, ringColor }, art('#0000ff'));
      return at(0, -outer * (1 + share) / 2);
    };
    const tinted = [await bandOf('builtin:band', '#ff0000'), await bandOf('builtin:band', '#00ff00')];
    expect(tinted[0]![0]! > tinted[0]![1]! + 40, `red band ${tinted[0]}`).toBe(true);
    expect(tinted[1]![1]! > tinted[1]![0]! + 40, `green band ${tinted[1]}`).toBe(true);
    setUserRingStyles([{ id: 'ring-user-1', name: 'Runes', kind: 'fixed', image: fixedRing(), opening: 0.8 }]);
    cleanup.push(() => setUserRingStyles([]));
    const fixed = [await bandOf('ring-user-1', '#ff0000'), await bandOf('ring-user-1', '#00ff00')];
    expect(fixed[0]).toEqual(fixed[1]);
    expect(near(fixed[0]!, FLOOR)).toBe(false);
  });

  it('shrinks the art into the opening of a ring style, its outer edge where every ring lies', async () => {
    const share = ringArtShare(ringStyleOf('builtin:band'))!;
    const { at } = await draw({ ringStyleId: 'builtin:band' }, art('#0000ff'), 'band');
    expect(near(at(outer * share - 3, 0), ART)).toBe(true);
    expect(near(at(outer * (share + 1) / 2, 0), ART)).toBe(false);
    expect(near(at(outer + 2, 0), FLOOR)).toBe(true);
  });

  it('lifts a pop-out\'s art over the top of the ring and keeps it behind the ring below', async () => {
    const share = ringArtShare(ringStyleOf('builtin:band'))!;
    const band = outer * (1 + share) / 2;
    const { at } = await draw({ ringStyleId: 'builtin:band', popOut: newPopOut() }, art('#0000ff'), 'pop-out');
    expect(near(at(0, -band), ART), `top of the ring ${at(0, -band)}`).toBe(true);
    expect(near(at(0, band), ART), `foot of the ring ${at(0, band)}`).toBe(false);
    // Past the ring the art's corners show above, and nothing of it below
    expect(near(at(0, -(outer + 1)), ART)).toBe(true);
    expect(near(at(0, outer + 1), FLOOR)).toBe(true);

    // Lower on the ring, a quarter of the image below the middle: under the ring, unless the art reaches that far
    const side = 2 * outer * share * newPopOut().bleed;
    const dy = side * 0.25;
    const dx = Math.sqrt(band * band - dy * dy);
    expect(near(at(dx, dy), ART)).toBe(false);
    const reaching = await draw({ ringStyleId: 'builtin:band', popOut: newPopOut(0.85) }, art('#0000ff'), 'pop-out-reach');
    expect(near(reaching.at(dx, dy), ART), `with a longer reach ${reaching.at(dx, dy)}`).toBe(true);
    expect(near(reaching.at(0, band), ART)).toBe(false);
  });

  it('fills the disc behind transparent art with the token\'s backdrop, and no further', async () => {
    const share = ringArtShare(ringStyleOf('builtin:band'))!;
    const bare = await draw({ ringStyleId: 'builtin:band' }, art(null));
    expect(near(bare.at(0, 0), FLOOR)).toBe(true);

    const coloured = await draw({ ringStyleId: 'builtin:band', backdrop: '#4b598b' }, art(null), 'backdrop-colour');
    expect(near(coloured.at(0, 0), [0x4b, 0x59, 0x8b])).toBe(true);
    expect(near(coloured.at(outer * share - 3, 0), [0x4b, 0x59, 0x8b])).toBe(true);
    expect(near(coloured.at(outer + 2, 0), FLOOR)).toBe(true);

    // A gradient runs from its top colour to its bottom colour
    const graded = await draw({ ringStyleId: 'builtin:band', backdrop: 'gradient:plum' }, art(null), 'backdrop-gradient');
    const reach = outer * share - 4;
    expect(near(graded.at(0, -reach), [0x8a, 0x6c, 0x7b], 14), `top ${graded.at(0, -reach)}`).toBe(true);
    expect(near(graded.at(0, reach), [0x62, 0x3b, 0x56], 14), `bottom ${graded.at(0, reach)}`).toBe(true);

    // A token without a ring has no disc to fill
    const ringless = await draw({ showRing: false, backdrop: '#4b598b' }, art(null));
    expect(near(ringless.at(0, 0), FLOOR)).toBe(true);
  });
});
