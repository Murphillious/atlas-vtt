import type { App } from 'obsidian';
import { BUILT_IN_RING_PREFIX } from '../../tokenRings/ringStyles';
import { ATLAS_VTT_DIR } from '../assetPaths';
import { RecordFolderFiles } from '../vaultRecords/RecordFolderFiles';
import type { RecordFolderSpec } from '../vaultRecords/recordFolder';

/** One JSON file per ring the user added, named after it, with its image beside it; the id inside is the ring's identity. */
export const RING_FOLDER = `${ATLAS_VTT_DIR}/token-rings`;
export const RING_FORMAT = 1;

export const RING_FOLDER_SPEC: RecordFolderSpec = {
  folder: RING_FOLDER,
  format: RING_FORMAT,
  fallbackName: 'Token ring',
  reservedIdPrefix: BUILT_IN_RING_PREFIX,
  noun: 'token ring',
};

/**
 * The vault's own token rings as files, one record per ring, followed as every library folder
 * is (`RecordFolderFiles`), so they sync with the vault. One per app, opened by the plugin and
 * released when it unloads.
 */
export class RingFiles extends RecordFolderFiles {
  private static readonly instances = new WeakMap<App, RingFiles>();

  static open(app: App): RingFiles {
    let files = RingFiles.instances.get(app);
    if (!files) {
      files = new RingFiles(app);
      RingFiles.instances.set(app, files);
    }
    return files;
  }

  /** The app's rings once the plugin opened them; undefined before (and in tests that open none). */
  static forApp(app: App | undefined): RingFiles | undefined {
    return app ? RingFiles.instances.get(app) : undefined;
  }

  static release(app: App): void {
    RingFiles.instances.get(app)?.destroy();
    RingFiles.instances.delete(app);
  }

  private constructor(app: App) {
    super(app, RING_FOLDER_SPEC);
  }
}
