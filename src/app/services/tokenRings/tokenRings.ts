import type { App } from 'obsidian';
import { releaseRingImages } from '../../tokenRings/ringStyles';
import { RingFiles } from './RingFiles';
import { RingStyleService } from './RingStyleService';

/** Reads the token rings the user added, which tokens are framed in beside Atlas' own, and keeps them current. */
export function openTokenRings(app: App): void {
  const files = RingFiles.open(app);
  const rings = RingStyleService.open(app, files);
  void files.load().then(() => rings.refresh()).catch((error: unknown) => console.error('[Atlas] Reading the token rings failed:', error));
}

/** Gives back what `openTokenRings` holds, when the plugin unloads. */
export function releaseTokenRings(app: App): void {
  RingStyleService.release(app);
  releaseRingImages();
  RingFiles.release(app);
}
