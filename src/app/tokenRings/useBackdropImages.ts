import { useSyncExternalStore } from 'react';
import { backdropImages, type BackdropChoice } from './backdrop';
import { onRingStylesChange } from './ringStyleRegistry';

let snapshot: BackdropChoice[] | null = null;
onRingStylesChange(() => { snapshot = null; });

function current(): BackdropChoice[] {
  snapshot ??= backdropImages();
  return snapshot;
}

/** The backdrop images the user keeps in the vault, following the files added and removed. */
export function useBackdropImages(): BackdropChoice[] {
  return useSyncExternalStore(onRingStylesChange, current, current);
}
