import { Texture } from 'pixi.js';
import { classicRingStyle, type RingStyle } from '../../tokenRings/ringStyles';
import { loadAsset } from '../utils/assetLifecycle';

// Each ring image is loaded once per app session and shared by every token and preview that draws it.
const loaded = new Map<string, Texture>();
const pending = new Map<string, Promise<Texture | null>>();

/** The texture of a ring style (the classic ring without one), or null until it has loaded. */
export function loadedTokenRingTexture(style: RingStyle = classicRingStyle()): Texture | null {
  return loaded.get(style.image) ?? null;
}

/** Loads a ring style's texture once; resolves to null when it cannot be loaded. */
export function loadTokenRingTexture(style: RingStyle = classicRingStyle()): Promise<Texture | null> {
  const src = style.image;
  const ready = loaded.get(src);
  if (ready) return Promise.resolve(ready);
  const waiting = pending.get(src);
  if (waiting) return waiting;

  const load = (async (): Promise<Texture | null> => {
    try {
      const texture = await loadAsset<Texture>({
        src,
        parser: 'texture',
        data: {
          autoGenerateMipmaps: true,
          scaleMode: 'linear',
        },
      });
      if (texture instanceof Texture && texture !== Texture.EMPTY) {
        loaded.set(src, texture);
        return texture;
      }
      return null;
    } catch (error) {
      console.error(`[TokenRing] Failed to load the ring texture of ${style.id}:`, error);
      return null;
    } finally {
      pending.delete(src);
    }
  })();
  pending.set(src, load);
  return load;
}
