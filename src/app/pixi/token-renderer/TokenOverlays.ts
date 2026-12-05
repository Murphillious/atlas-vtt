import { Container, Sprite, Texture } from 'pixi.js';
import type { TokenLayer } from '../../api/apiTypes';
import { tokenLooks, tokenOverlays } from '../../api/extensionPoints';
import type { TokenEntity } from '../../types';
import { loadAsset } from '../utils/assetLifecycle';
import { destroyTree } from '../utils/destroyTree';
import { getTokenRingOuterDiameter } from './tokenRingMetrics';
import type { TokenGroupContainer } from './types';

export const OVERLAYS_LABEL = 'tokenOverlays';
/** What one plugin draws on one token (`AtlasApi.tokens.addLook`): where the ring lies, and under the art. Both grey with a downed token. */
export const LOOK_LABEL = 'tokenLook';
export const LOOK_UNDER_LABEL = 'tokenLookUnder';
/** Inside a layer: the pictures sized by the art's disc, not by the ring. */
const ART_UNIT_LABEL = 'artUnit';
/** Over Atlas' ring (2) and under its pop-out (3). */
const LOOK_Z_INDEX = 2.5;
/** Under the art (0), where Atlas' backdrop lies. */
const LOOK_UNDER_Z_INDEX = -1;
const MIN_ART_SHARE = 0.3;

/** What other plugins draw on one token (`AtlasApi.tokens.addLook`). */
export interface ResolvedLook {
  readonly over: readonly TokenLayer[];
  readonly under: readonly TokenLayer[];
  readonly hideRing: boolean;
  readonly artShare: number | null;
  readonly replacesPopOut: boolean;
  readonly replacesBackdrop: boolean;
}

const NO_LOOK: ResolvedLook = Object.freeze({ over: Object.freeze([]), under: Object.freeze([]), hideRing: false, artShare: null, replacesPopOut: false, replacesBackdrop: false });

function readLayer(value: unknown): TokenLayer | null {
  if (typeof value !== 'object' || value === null) return null;
  const image: unknown = Reflect.get(value, 'image');
  const span: unknown = Reflect.get(value, 'span');
  if (typeof image !== 'string' || image === '' || typeof span !== 'number' || !Number.isFinite(span) || span <= 0) return null;
  return { image, span, of: Reflect.get(value, 'of') === 'art' ? 'art' : 'ring', tint: Reflect.get(value, 'tint') === true, under: Reflect.get(value, 'under') === true };
}

/** Every plugin's answer for `token`, checked; a source that throws or answers nonsense adds nothing. */
export function tokenLookOf(token: TokenEntity | undefined): ResolvedLook {
  const sources = tokenLooks.list();
  if (sources.length === 0 || !token) return NO_LOOK;
  const over: TokenLayer[] = [];
  const under: TokenLayer[] = [];
  let hideRing = false;
  let artShare: number | null = null;
  let replacesPopOut = false;
  let replacesBackdrop = false;
  const copy = Object.freeze({ ...token });
  for (const source of sources) {
    try {
      const look: unknown = source(copy);
      if (typeof look !== 'object' || look === null) continue;
      const given: unknown = Reflect.get(look, 'layers');
      if (Array.isArray(given)) for (const each of given.slice(0, 8)) { const layer = readLayer(each); if (layer) (layer.under ? under : over).push(layer); }
      const share: unknown = Reflect.get(look, 'artShare');
      if (typeof share === 'number' && Number.isFinite(share)) artShare = Math.min(1, Math.max(MIN_ART_SHARE, share));
      hideRing ||= Reflect.get(look, 'hideRing') === true;
      replacesPopOut ||= Reflect.get(look, 'replacesPopOut') === true;
      replacesBackdrop ||= Reflect.get(look, 'replacesBackdrop') === true;
    } catch (error: unknown) {
      console.error('[TokenOverlays] A plugin failed to say how a token looks:', error);
    }
  }
  return { over, under, hideRing, artShare, replacesPopOut, replacesBackdrop };
}
/** Above the art, ring and glass, below the downed skull and the hidden-token marker. */
const OVERLAYS_Z_INDEX = 4;

// Loaded once per picture and shared by every token, like the ring's texture. A picture that failed stays out.
const textures = new Map<string, Texture | 'failed'>();
const loading = new Map<string, Promise<void>>();

function loadTexture(image: string): Promise<void> {
  let load = loading.get(image);
  if (load) return load;
  load = loadAsset<Texture>({ src: image, parser: 'texture', data: { autoGenerateMipmaps: true, scaleMode: 'linear' } })
    .then((texture) => { textures.set(image, texture instanceof Texture && texture !== Texture.EMPTY ? texture : 'failed'); })
    .catch((error: unknown) => {
      console.error('[TokenOverlays] Failed to load an overlay picture:', error);
      textures.set(image, 'failed');
    })
    .finally(() => loading.delete(image));
  loading.set(image, load);
  return load;
}

/**
 * The pictures other plugins draw over every token (`AtlasApi.tokens.addOverlay`). One layer per token over its ring,
 * scaled by the ring and turned with the art as the ring is (`SpriteFactory.updateTokenRotation`); a child of the
 * token's group, so it moves, hides and goes with its token, in the player window too.
 */
export class TokenOverlays {
  /** What each layer was built from, once every picture of it had loaded. */
  private readonly built = new WeakMap<Container, unknown>();
  /** Pictures this renderer waits for, so it redraws once per picture, not once per token. */
  private readonly awaiting = new Set<string>();

  /** `redrawAll` must update every token and draw a frame: a picture arriving after its tokens is invisible to the render scheduler. */
  constructor(private readonly redrawAll: () => void) {}

  /** Gives `tokenGroup` the layers of what plugins draw on it now, or takes off those nothing draws on. */
  public update(tokenGroup: TokenGroupContainer): void {
    const overlays = tokenOverlays.list();
    const look = tokenLookOf(tokenGroup.tokenData);
    const ringColor = tokenGroup.tokenData?.ringColor ?? '#ffffff';
    this.sync(tokenGroup, OVERLAYS_LABEL, OVERLAYS_Z_INDEX, overlays, overlays, ringColor);
    this.sync(tokenGroup, LOOK_LABEL, LOOK_Z_INDEX, look.over, JSON.stringify([look.over, ringColor]), ringColor);
    this.sync(tokenGroup, LOOK_UNDER_LABEL, LOOK_UNDER_Z_INDEX, look.under, JSON.stringify([look.under, ringColor]), ringColor);
    this.refresh(tokenGroup);
  }

  /** One layer of pictures, built anew when `key` is not what it was built from. */
  private sync(tokenGroup: TokenGroupContainer, label: string, zIndex: number, pictures: readonly TokenLayer[], key: unknown, ringColor: string): void {
    const existing = tokenGroup.getChildByLabel(label);
    if (existing && this.built.get(existing) === key) return;
    if (existing) destroyTree(existing);
    if (pictures.length === 0) return;
    const layer = new Container({ label, zIndex, eventMode: 'none' });
    const artUnit = new Container({ label: ART_UNIT_LABEL });
    let complete = true;
    for (const each of pictures) {
      const texture = textures.get(each.image);
      if (texture === 'failed') continue;
      if (!texture) {
        complete = false;
        this.await(each.image);
        continue;
      }
      // Sized for a ring, or an art disc, one unit across; `refresh` scales it to the token's.
      const sprite = new Sprite({ texture, anchor: 0.5, scale: each.span / texture.width });
      if (each.tint) sprite.tint = ringColor;
      (each.of === 'art' ? artUnit : layer).addChild(sprite);
    }
    if (artUnit.children.length > 0) layer.addChild(artUnit);
    if (complete) this.built.set(layer, key);
    tokenGroup.addChild(layer);
    tokenGroup.sortChildren();
  }

  private await(image: string): void {
    if (this.awaiting.has(image)) return;
    this.awaiting.add(image);
    void loadTexture(image).then(() => {
      this.awaiting.delete(image);
      this.redrawAll();
    });
  }

  /** Sizes and turns the layers again with the ring, after the ring was rebuilt. */
  public refresh(tokenGroup: TokenGroupContainer): void {
    const ring: Container | null = tokenGroup.getChildByLabel('tokenRing');
    if (ring) ring.visible = !tokenLookOf(tokenGroup.tokenData).hideRing;
    const diameter = ringDiameter(tokenGroup);
    const art: Container | null = tokenGroup.getChildByLabel('tokenSprite');
    for (const label of [OVERLAYS_LABEL, LOOK_LABEL, LOOK_UNDER_LABEL]) {
      const layer = tokenGroup.getChildByLabel(label);
      if (!layer) continue;
      layer.scale.set(diameter);
      layer.rotation = art?.rotation ?? 0;
      // Framed art's sprite is as wide as its disc (`syncTokenArtwork`)
      const artUnit = layer.getChildByLabel(ART_UNIT_LABEL);
      if (artUnit && art && art.width > 0) artUnit.scale.set(art.width / diameter);
    }
  }
}

/** The ring's outer diameter, or where it would be on a token without one. */
function ringDiameter(tokenGroup: TokenGroupContainer): number {
  const ring: Container | null = tokenGroup.getChildByLabel('tokenRing');
  return ring && ring.width > 0 ? ring.width : getTokenRingOuterDiameter(tokenGroup.tokenSize, tokenGroup.strokeWidth);
}
