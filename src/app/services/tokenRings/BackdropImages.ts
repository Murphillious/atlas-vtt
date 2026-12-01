import { normalizePath, TFile, TFolder, type App, type EventRef, type TAbstractFile } from 'obsidian';
import { renderFramedImage } from '../../imageProcessing/imageProcessing';
import { BACKDROP_IMAGE_PREFIX, setBackdropImages } from '../../tokenRings/backdrop';
import { ATLAS_VTT_DIR } from '../assetPaths';
import { imageExtension } from '../assetImageFiles';

/** The images in this folder are the backdrops a token can be given; a token names one by its file name. */
export const BACKDROP_FOLDER = `${ATLAS_VTT_DIR}/token-backdrops`;
const IMAGE_FILE = /\.(png|jpe?g|webp)$/i;
/** A token's disc is small: more pixels than this are never seen. */
const BACKDROP_SIZE = 512;

/**
 * The backdrop images the user keeps in the vault, handed to whoever draws tokens
 * (`tokenRings/backdrop.ts`) as object URLs, which the canvas and the portraits both load.
 * The folder is followed, so an image added, renamed or removed there shows at once. One per app.
 */
export class BackdropImages {
  private static readonly instances = new WeakMap<App, BackdropImages>();

  static open(app: App): BackdropImages {
    let service = BackdropImages.instances.get(app);
    if (!service) {
      service = new BackdropImages(app);
      BackdropImages.instances.set(app, service);
    }
    return service;
  }

  /** The app's backdrop images once the plugin opened them; undefined before (and in tests that open none). */
  static forApp(app: App | undefined): BackdropImages | undefined {
    return app ? BackdropImages.instances.get(app) : undefined;
  }

  static release(app: App): void {
    BackdropImages.instances.get(app)?.destroy();
    BackdropImages.instances.delete(app);
  }

  /** Object URLs of the images held, by vault path, with the file time each was read at. */
  private readonly held = new Map<string, { url: string; mtime: number }>();
  private readonly events: EventRef[];
  private refreshing: Promise<void> = Promise.resolve();
  private destroyed = false;

  private constructor(private readonly app: App) {
    // At startup the vault lists its files only after the plugin loaded, each as a `create`
    const follow = (file: TAbstractFile, oldPath?: string): void => {
      if (file.path.startsWith(`${BACKDROP_FOLDER}/`) || oldPath?.startsWith(`${BACKDROP_FOLDER}/`)) void this.refresh();
    };
    const { vault } = app;
    this.events = [vault.on('create', follow), vault.on('modify', follow), vault.on('delete', follow), vault.on('rename', follow)];
  }

  /** Brings the registry in step with the folder; one read at a time, the latest state last. */
  refresh(): Promise<void> {
    this.refreshing = this.refreshing.then(() => this.read()).catch((error: unknown) => {
      console.error('[Atlas] Reading the token backdrops failed:', error);
    });
    return this.refreshing;
  }

  /** Stores `source` as a backdrop named after `name`, cropped to a square; resolves to what a token stores to name it. */
  async add(name: string, source: Blob): Promise<string> {
    const bitmap = await createImageBitmap(source);
    const ratio = bitmap.width / bitmap.height;
    bitmap.close();
    // The middle square of the picture: a disc's texture is square
    const { image } = await renderFramedImage(source, { centerX: 0.5, centerY: 0.5, width: Math.max(1, ratio) }, { minSize: 256, maxSize: BACKDROP_SIZE, quality: 0.85 });
    const data = await image.arrayBuffer();
    if (!this.app.vault.getAbstractFileByPath(BACKDROP_FOLDER)) await this.app.vault.createFolder(BACKDROP_FOLDER);
    const stem = name.replace(/\.[^.]+$/, '').replace(/[\\/:*?"<>|#^[\]]+/g, ' ').replace(/\s+/g, ' ').trim() || 'Backdrop';
    const extension = imageExtension(data);
    let file = `${stem}.${extension}`;
    for (let copy = 2; this.app.vault.getAbstractFileByPath(normalizePath(`${BACKDROP_FOLDER}/${file}`)); copy++) file = `${stem} ${copy}.${extension}`;
    await this.app.vault.createBinary(normalizePath(`${BACKDROP_FOLDER}/${file}`), data);
    await this.refresh();
    return `${BACKDROP_IMAGE_PREFIX}${file}`;
  }

  private async read(): Promise<void> {
    if (this.destroyed) return;
    const folder = this.app.vault.getAbstractFileByPath(BACKDROP_FOLDER);
    const files = folder instanceof TFolder ? folder.children.filter((child): child is TFile => child instanceof TFile && IMAGE_FILE.test(child.name)) : [];
    const images = new Map<string, string>();
    const used = new Set<string>();
    for (const file of files) {
      const url = await this.urlOf(file);
      if (this.destroyed) return;
      if (url === null) continue;
      used.add(file.path);
      images.set(file.name, url);
    }
    for (const [path, held] of this.held) {
      if (used.has(path)) continue;
      URL.revokeObjectURL(held.url);
      this.held.delete(path);
    }
    setBackdropImages(images);
  }

  private async urlOf(file: TFile): Promise<string | null> {
    const held = this.held.get(file.path);
    if (held && held.mtime === file.stat.mtime) return held.url;
    try {
      const bytes = await this.app.vault.readBinary(file);
      const url = URL.createObjectURL(new Blob([bytes], { type: `image/${imageExtension(bytes) === 'jpg' ? 'jpeg' : imageExtension(bytes)}` }));
      if (held) URL.revokeObjectURL(held.url);
      this.held.set(file.path, { url, mtime: file.stat.mtime });
      return url;
    } catch (error) {
      console.error(`[Atlas] Could not read the token backdrop ${file.path}:`, error);
      return null;
    }
  }

  private destroy(): void {
    this.destroyed = true;
    for (const event of this.events) this.app.vault.offref(event);
    for (const held of this.held.values()) URL.revokeObjectURL(held.url);
    this.held.clear();
    setBackdropImages(new Map());
  }
}
