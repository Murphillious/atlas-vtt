import { TFile, type App } from 'obsidian';
import { BACKDROP_IMAGE_PREFIX } from '../../tokenRings/backdrop';
import { BUILT_IN_RING_PREFIX } from '../../tokenRings/ringStyles';
import { parseStoredRing } from '../../tokenRings/storedRing';
import type { CollectionSettings } from '../../types/collectionSettingsTypes';
import { isRecord } from '../../utils/guards';
import type { Asset } from '../AssetService';
import { BACKDROP_FOLDER, isFramingPath, RING_FOLDER } from '../tokenRings/framingFolders';
import { RING_FOLDER_SPEC, RingFiles } from '../tokenRings/RingFiles';
import { readRecordText } from '../vaultRecords/recordFolder';
import { FRAMING_ROLE, SNAPSHOT_FILE_ROLES, type BundleFile } from './bundleFormat';

/** What a token says of its frame, wherever it is stored: on a library token or on one placed on a map. */
interface Framing {
  rings: Set<string>;
  backdrops: Set<string>;
}

/** Adds every ring and backdrop named anywhere in `value`: a token keeps them as `ringStyleId` and `backdrop`, on whatever level it stands. */
function noteFraming(value: unknown, into: Framing): void {
  if (Array.isArray(value)) {
    for (const entry of value) noteFraming(entry, into);
    return;
  }
  if (!isRecord(value)) return;
  if (typeof value.ringStyleId === 'string') into.rings.add(value.ringStyleId);
  if (typeof value.backdrop === 'string') into.backdrops.add(value.backdrop);
  for (const entry of Object.values(value)) noteFraming(entry, into);
}

async function readJson(app: App, path: string): Promise<unknown> {
  const file = app.vault.getAbstractFileByPath(path);
  if (!(file instanceof TFile)) return null;
  try {
    return JSON.parse(await app.vault.read(file));
  } catch {
    return null;
  }
}

/** The vault's own rings by id: the path of each one's record and of its image. Read from the files, so it holds before the plugin opened them. */
async function vaultRings(app: App): Promise<Map<string, string[]>> {
  await RingFiles.forApp(app)?.flush();
  const rings = new Map<string, string[]>();
  for (const file of app.vault.getFiles()) {
    if (!isFramingPath(file.path) || !file.path.startsWith(`${RING_FOLDER}/`) || !file.path.toLowerCase().endsWith('.json')) continue;
    let entry: ReturnType<typeof readRecordText> = null;
    try {
      entry = readRecordText(RING_FOLDER_SPEC, await app.vault.read(file));
    } catch {
      entry = null;
    }
    const ring = parseStoredRing(entry);
    if (ring && !rings.has(ring.id)) rings.set(ring.id, [file.path, ring.imagePath]);
  }
  return rings;
}

/**
 * `files` with the rings and backdrop images the collection's tokens wear: its library tokens, the tokens placed
 * on its scenes and in their snapshots, and the ring its settings give new tokens. Each lists the assets that
 * name it, so it stays behind with them; the settings' ring travels with the collection. Atlas' own rings and
 * gradients never travel: every Atlas has them. One the vault lacks stays behind too: its tokens draw without it,
 * as they do here.
 */
export async function withFramingFiles(app: App, files: readonly BundleFile[], assets: readonly Asset[], settings: CollectionSettings): Promise<BundleFile[]> {
  // What each asset names: a library token itself, a scene the tokens placed on its map and in its snapshots
  const namedBy = new Map<string, Framing>();
  const note = (owner: string, value: unknown): void => {
    const framing = namedBy.get(owner) ?? { rings: new Set<string>(), backdrops: new Set<string>() };
    noteFraming(value, framing);
    namedBy.set(owner, framing);
  };
  for (const asset of assets) {
    if (asset.type === 'token') note(asset.id, asset);
  }
  for (const file of files) {
    if (file.role !== 'scene-map' && !(SNAPSHOT_FILE_ROLES.has(file.role) && file.vaultPath.toLowerCase().endsWith('.json'))) continue;
    const content = await readJson(app, file.vaultPath);
    for (const owner of file.owners ?? []) note(owner, content);
  }
  const collectionRing = settings.defaultRingStyleId;
  const named = [...namedBy.values()];
  const wearsUserRing = collectionRing !== undefined || named.some(({ rings }) => [...rings].some((id) => !id.startsWith(BUILT_IN_RING_PREFIX)));
  const rings = wearsUserRing ? await vaultRings(app) : new Map<string, string[]>();

  const next = [...files];
  const add = (path: string, owners: string[] | null): void => {
    if (!isFramingPath(path) || !(app.vault.getAbstractFileByPath(path) instanceof TFile)) return;
    const known = next.find((file) => file.vaultPath === path);
    if (!known) next.push({ vaultPath: path, role: FRAMING_ROLE, ...(owners && { owners: [...owners] }) });
    // A file the collection names travels with it, whichever assets name it too
    else if (known.role === FRAMING_ROLE && known.owners) {
      if (owners) known.owners = [...new Set([...known.owners, ...owners])];
      else delete known.owners;
    }
  };
  for (const path of rings.get(collectionRing ?? '') ?? []) add(path, null);
  for (const [owner, framing] of namedBy) {
    for (const id of framing.rings) {
      for (const path of rings.get(id) ?? []) add(path, [owner]);
    }
    for (const backdrop of framing.backdrops) {
      if (backdrop.startsWith(BACKDROP_IMAGE_PREFIX)) add(`${BACKDROP_FOLDER}/${backdrop.slice(BACKDROP_IMAGE_PREFIX.length)}`, [owner]);
    }
  }
  return next;
}
