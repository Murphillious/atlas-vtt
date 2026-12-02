/**
 * A token's framing, changed from outside a map (the statblock's token panel, the token creator's
 * edit): its asset record, every placed token drawn with its art on an open map, and those in the
 * map files no view holds, so the map, the asset card, the initiative lists and the statblock all
 * show the same ring. An open map takes the change untracked: an edit made beside a note is no
 * undo step of a map.
 */

import type { App } from 'obsidian';
import { ATLAS_VIEW_TYPE } from '../atlasViewType';
import { tokenFromFile, tokenToFile } from '../resources/resourceFileFormat';
import { runUntracked } from '../stores/history';
import type { ViewAtlasStore } from '../storeFactory';
import type { TokenUpdates } from '../types/viewState';
import { AssetService, type TokenAsset } from './AssetService';
import { isPersistedMapEnvelope } from './MapPersistence';

/** How placed tokens are framed; only the keys given are changed, and `undefined` takes the field away. */
export type TokenFramingChange = Pick<TokenUpdates, 'showRing' | 'ringStyleId' | 'popOut' | 'backdrop'>;

interface StoredFraming {
  imagePath?: string;
  showRing?: boolean;
  ringStyleId?: string;
  popOut?: unknown;
  backdrop?: string;
}

/** What of `framing` the token does not show yet; null when it shows all of it. A token without the field has its ring. */
function pendingFraming(token: StoredFraming, framing: TokenFramingChange): TokenFramingChange | null {
  const pending: TokenFramingChange = {};
  if (framing.showRing !== undefined && (token.showRing !== false) !== framing.showRing) pending.showRing = framing.showRing;
  if ('ringStyleId' in framing && token.ringStyleId !== framing.ringStyleId) pending.ringStyleId = framing.ringStyleId;
  if ('popOut' in framing && JSON.stringify(token.popOut) !== JSON.stringify(framing.popOut)) pending.popOut = framing.popOut;
  if ('backdrop' in framing && token.backdrop !== framing.backdrop) pending.backdrop = framing.backdrop;
  return Object.keys(pending).length > 0 ? pending : null;
}

/** The game master's map stores of the open views; a player view mirrors one of them. */
function openMapStores(app: App): ViewAtlasStore[] {
  return app.workspace.getLeavesOfType(ATLAS_VIEW_TYPE).flatMap((leaf) => {
    const store = (leaf.view as unknown as { getStore?: () => ViewAtlasStore }).getStore?.();
    return store && !store.getState().isPlayerView ? [store] : [];
  });
}

/** The map file with every token of `imagePath` framed so; null when none of them changes. */
export function mapWithFraming(content: string, imagePath: string, framing: TokenFramingChange): string | null {
  const data: unknown = JSON.parse(content);
  if (!isPersistedMapEnvelope(data)) return null;
  const tokens = data.state?.objects?.tokens as Record<string, StoredFraming> | undefined;
  if (!tokens) return null;
  let changed = false;
  for (const [id, stored] of Object.entries(tokens)) {
    const pending = stored.imagePath === imagePath ? pendingFraming(stored, framing) : null;
    if (!pending) continue;
    tokens[id] = tokenToFile({ ...tokenFromFile(stored), ...pending });
    changed = true;
  }
  return changed ? JSON.stringify(data, null, 2) : null;
}

/** The map file with every token of `imagePath` given the ring; null when none of them changes. */
export function mapWithRing(content: string, imagePath: string, showRing: boolean): string | null {
  return mapWithFraming(content, imagePath, { showRing });
}

/** Frames every token placed with the art so: on the open maps, and in the map files no view holds. */
export async function pushTokenFraming(app: App, imagePath: string, framing: TokenFramingChange): Promise<void> {
  const open = new Set<string>();
  for (const store of openMapStores(app)) {
    const state = store.getState();
    if (state.mapPath) open.add(state.mapPath);
    const entries = Object.values(state.objects.tokens).flatMap((token): { id: string; changes: TokenUpdates }[] => {
      const pending = token.imagePath === imagePath ? pendingFraming(token, framing) : null;
      return pending ? [{ id: token.id, changes: pending }] : [];
    });
    if (entries.length) runUntracked(store, () => state.updateTokens(entries));
  }

  for (const file of app.vault.getFiles()) {
    if (file.extension !== 'atlasmap' || open.has(file.path)) continue;
    try {
      if (mapWithFraming(await app.vault.read(file), imagePath, framing) === null) continue;
      await app.vault.process(file, (latest) => mapWithFraming(latest, imagePath, framing) ?? latest);
    } catch (error) {
      console.error(`[Atlas] Could not frame the tokens in ${file.path}:`, error);
    }
  }
}

/** Gives the token asset, and every token placed with its art, the ring or none. */
export async function setTokenRing(app: App, asset: Pick<TokenAsset, 'id' | 'imagePath'>, showRing: boolean): Promise<void> {
  await AssetService.getInstance(app).updateAsset(asset.id, { showRing });
  await pushTokenFraming(app, asset.imagePath, { showRing });
  app.workspace.trigger('atlas-vtt:refresh-assets');
}
