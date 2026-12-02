/**
 * A token's framing, changed from outside a map (the statblock's token panel, an
 * edit of the library token): every placed token drawn with its art on an open map,
 * and those in the map files no view holds, so the map, the asset card, the
 * initiative lists and the statblock all show the same ring. An open map takes
 * the change untracked: an edit made beside a note is no undo step of a map.
 */

import type { App } from 'obsidian';
import { ATLAS_VIEW_TYPE } from '../atlasViewType';
import { tokenFromFile, tokenToFile } from '../resources/resourceFileFormat';
import { runUntracked } from '../stores/history';
import type { ViewAtlasStore } from '../storeFactory';
import type { TokenUpdates } from '../types/viewState';
import { readPopOut, samePopOut, type PopOut, type TokenFraming } from '../tokenRings/popOut';
import { AssetService, type TokenAsset } from './AssetService';
import { isPersistedMapEnvelope } from './MapPersistence';

/** What of a token's framing a change reaches: a key that is there is set, to nothing where its value is undefined. */
export interface FramingChanges {
  showRing?: boolean;
  ringStyleId?: string | undefined;
  ringColor?: string | undefined;
  popOut?: PopOut | undefined;
  backdrop?: string | undefined;
}

type StoredFraming = { imagePath?: string; showRing?: boolean } & Pick<TokenFraming, 'ringStyleId' | 'ringColor' | 'popOut' | 'backdrop'>;

/** Whether `stored` is framed otherwise than `changes` asks. */
function framedOtherwise(stored: StoredFraming, changes: FramingChanges): boolean {
  return ('showRing' in changes && (stored.showRing !== false) !== changes.showRing)
    || ('ringStyleId' in changes && stored.ringStyleId !== changes.ringStyleId)
    || ('ringColor' in changes && stored.ringColor !== changes.ringColor)
    || ('backdrop' in changes && stored.backdrop !== changes.backdrop)
    || ('popOut' in changes && !samePopOut(readPopOut(stored.popOut), changes.popOut));
}

/** What differs between a library token's framing before and after an edit: only that reaches its placed tokens, so what a token was given on its map otherwise stays. */
export function framingChanges(before: StoredFraming, after: Required<FramingChanges>): FramingChanges {
  return {
    ...((before.showRing !== false) !== after.showRing && { showRing: after.showRing }),
    ...(before.ringStyleId !== after.ringStyleId && { ringStyleId: after.ringStyleId }),
    ...(before.ringColor !== after.ringColor && { ringColor: after.ringColor }),
    ...(before.backdrop !== after.backdrop && { backdrop: after.backdrop }),
    ...(!samePopOut(readPopOut(before.popOut), after.popOut) && { popOut: after.popOut }),
  };
}

/** The game master's map stores of the open views; a player view mirrors one of them. */
function openMapStores(app: App): ViewAtlasStore[] {
  return app.workspace.getLeavesOfType(ATLAS_VIEW_TYPE).flatMap((leaf) => {
    const store = (leaf.view as unknown as { getStore?: () => ViewAtlasStore }).getStore?.();
    return store && !store.getState().isPlayerView ? [store] : [];
  });
}

/** The map file with every token of `imagePath` framed as `changes` say; null when none of them changes. */
export function mapWithFraming(content: string, imagePath: string, changes: FramingChanges): string | null {
  const data: unknown = JSON.parse(content);
  if (!isPersistedMapEnvelope(data)) return null;
  const tokens = data.state?.objects?.tokens as Record<string, StoredFraming> | undefined;
  if (!tokens) return null;
  let changed = false;
  for (const [id, stored] of Object.entries(tokens)) {
    if (stored.imagePath !== imagePath || !framedOtherwise(stored, changes)) continue;
    tokens[id] = tokenToFile({ ...tokenFromFile(stored), ...changes });
    changed = true;
  }
  return changed ? JSON.stringify(data, null, 2) : null;
}

/** The map file with every token of `imagePath` given the ring; null when none of them changes. */
export function mapWithRing(content: string, imagePath: string, showRing: boolean): string | null {
  return mapWithFraming(content, imagePath, { showRing });
}

/** Gives the token asset, and every token placed with its art, the ring or none. */
export async function setTokenRing(app: App, asset: Pick<TokenAsset, 'id' | 'imagePath'>, showRing: boolean): Promise<void> {
  await AssetService.getInstance(app).updateAsset(asset.id, { showRing });
  await pushTokenFraming(app, asset.imagePath, { showRing });
}

/** Frames every token placed with the art as `changes` say: on the open maps, and in the map files no view holds. */
export async function pushTokenFraming(app: App, imagePath: string, changes: FramingChanges): Promise<void> {
  if (Object.keys(changes).length === 0) return;
  const open = new Set<string>();
  for (const store of openMapStores(app)) {
    const state = store.getState();
    if (state.mapPath) open.add(state.mapPath);
    const entries = Object.values(state.objects.tokens)
      .filter((token) => token.imagePath === imagePath && framedOtherwise(token, changes))
      .map((token): { id: string; changes: TokenUpdates } => ({ id: token.id, changes }));
    if (entries.length) runUntracked(store, () => state.updateTokens(entries));
  }

  for (const file of app.vault.getFiles()) {
    if (file.extension !== 'atlasmap' || open.has(file.path)) continue;
    try {
      if (mapWithFraming(await app.vault.read(file), imagePath, changes) === null) continue;
      await app.vault.process(file, (latest) => mapWithFraming(latest, imagePath, changes) ?? latest);
    } catch (error) {
      console.error(`[Atlas] Could not frame the tokens in ${file.path}:`, error);
    }
  }
  app.workspace.trigger('atlas-vtt:refresh-assets');
}
