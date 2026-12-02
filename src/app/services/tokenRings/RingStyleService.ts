import { normalizePath, TFile, type App, type EventRef } from 'obsidian';
import { t } from '../../i18n';
import { setUserRingStyles } from '../../tokenRings/ringStyleRegistry';
import type { RingKind, RingStyle } from '../../tokenRings/ringStyles';
import { cleanRingName, parseStoredRing, type StoredRing } from '../../tokenRings/storedRing';
import { imageExtension } from '../assetImageFiles';
import { RING_FOLDER } from './framingFolders';
import type { RingFiles } from './RingFiles';

/** What the user gives for a new ring; `image` is the converted picture (`convertRingImage`). */
export interface NewRing {
  name: string;
  kind: RingKind;
  opening: number;
  image: ArrayBuffer;
}

const MIME: Record<string, string> = { png: 'image/png', jpg: 'image/jpeg', webp: 'image/webp' };

/**
 * The rings the user added, kept as vault files (`RingFiles`) and handed to whoever draws tokens
 * (`ringStyleRegistry`). A ring's image is read from the vault once and held as an object URL, which
 * the canvas and the portraits both load; it is read again only when its file changed. One per app.
 */
export class RingStyleService {
  private static readonly instances = new WeakMap<App, RingStyleService>();

  static open(app: App, files: RingFiles): RingStyleService {
    let service = RingStyleService.instances.get(app);
    if (!service) {
      service = new RingStyleService(app, files);
      RingStyleService.instances.set(app, service);
    }
    return service;
  }

  /** The app's ring service once the plugin opened it; undefined before (and in tests that open none). */
  static forApp(app: App | undefined): RingStyleService | undefined {
    return app ? RingStyleService.instances.get(app) : undefined;
  }

  static release(app: App): void {
    RingStyleService.instances.get(app)?.destroy();
    RingStyleService.instances.delete(app);
  }

  /** Object URLs of the images held, by vault path, with the file time each was read at. */
  private readonly images = new Map<string, { url: string; mtime: number }>();
  private readonly stop: () => void;
  private readonly imageArrived: EventRef;
  private refreshing: Promise<void> = Promise.resolve();
  private destroyed = false;

  private constructor(private readonly app: App, private readonly files: RingFiles) {
    this.stop = files.onChange(() => { void this.refresh(); });
    // A ring's image can arrive after its record: at startup the vault lists its files only after
    // the plugin loaded (each as a `create`), and a sync tool brings files in any order.
    this.imageArrived = app.vault.on('create', (file) => {
      if (file.path.startsWith(`${RING_FOLDER}/`) && this.list().some((ring) => ring.imagePath === file.path)) void this.refresh();
    });
  }

  /** The rings as stored, in alphabetical order, each id once. */
  list(): StoredRing[] {
    const seen = new Set<string>();
    return this.files.entries()
      .map(parseStoredRing)
      .filter((ring): ring is StoredRing => ring !== null && !seen.has(ring.id) && Boolean(seen.add(ring.id)))
      .sort((a, b) => a.name.localeCompare(b.name));
  }

  /** Why `name` cannot name a ring, or null when it can. */
  nameError(name: string): string | null {
    const clean = cleanRingName(name);
    if (clean === null) return name.trim() ? t('token.ringNameTooLong') : t('names.enter');
    const key = clean.toLowerCase();
    return this.list().some((ring) => ring.name.toLowerCase() === key) ? t('token.ringNameTaken') : null;
  }

  /** Brings the registry in step with the files; one read at a time, the latest state last. */
  refresh(): Promise<void> {
    this.refreshing = this.refreshing.then(() => this.read()).catch((error: unknown) => {
      console.error('[Atlas] Reading the token rings failed:', error);
    });
    return this.refreshing;
  }

  /** Writes the ring's image beside its record and adds the record; resolves to the new ring's id. */
  async add(ring: NewRing): Promise<string> {
    const error = this.nameError(ring.name);
    if (error) throw new Error(error);
    const name = cleanRingName(ring.name) ?? ring.name;
    const id = `ring-${crypto.randomUUID()}`;
    if (!this.app.vault.getAbstractFileByPath(RING_FOLDER)) await this.app.vault.createFolder(RING_FOLDER);
    const stem = name.replace(/[^a-zA-Z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'ring';
    const imagePath = normalizePath(`${RING_FOLDER}/${stem}-${id.slice(-6)}.${imageExtension(ring.image)}`);
    await this.app.vault.createBinary(imagePath, ring.image);
    this.files.create({ id, name, kind: ring.kind, opening: ring.opening, imagePath });
    await this.refresh();
    return id;
  }

  /** Removes the ring and trashes its image; tokens that wore it show the classic ring. */
  async remove(id: string): Promise<void> {
    const ring = this.list().find((entry) => entry.id === id);
    if (!ring) return;
    this.files.remove(id);
    const file = this.app.vault.getAbstractFileByPath(ring.imagePath);
    if (file instanceof TFile) {
      try { await this.app.fileManager.trashFile(file); } catch { /* The image stays, unlinked. */ }
    }
    await this.refresh();
  }

  private async read(): Promise<void> {
    if (this.destroyed) return;
    const styles: RingStyle[] = [];
    const used = new Set<string>();
    for (const ring of this.list()) {
      const url = await this.imageUrl(ring.imagePath);
      if (this.destroyed) return;
      // A ring whose image has not arrived yet (a sync under way) is left out until it has
      if (url === null) continue;
      used.add(ring.imagePath);
      styles.push({ id: ring.id, name: ring.name, kind: ring.kind, image: url, opening: ring.opening });
    }
    for (const [path, held] of this.images) {
      if (used.has(path)) continue;
      URL.revokeObjectURL(held.url);
      this.images.delete(path);
    }
    setUserRingStyles(styles);
  }

  private async imageUrl(path: string): Promise<string | null> {
    const file = this.app.vault.getAbstractFileByPath(path);
    if (!(file instanceof TFile)) return null;
    const held = this.images.get(path);
    if (held && held.mtime === file.stat.mtime) return held.url;
    try {
      const bytes = await this.app.vault.readBinary(file);
      const url = URL.createObjectURL(new Blob([bytes], { type: MIME[imageExtension(bytes)] ?? 'image/png' }));
      if (held) URL.revokeObjectURL(held.url);
      this.images.set(path, { url, mtime: file.stat.mtime });
      return url;
    } catch (error) {
      console.error(`[Atlas] Could not read the token ring image ${path}:`, error);
      return null;
    }
  }

  private destroy(): void {
    this.destroyed = true;
    this.stop();
    this.app.vault.offref(this.imageArrived);
    for (const held of this.images.values()) URL.revokeObjectURL(held.url);
    this.images.clear();
    setUserRingStyles([]);
  }
}
