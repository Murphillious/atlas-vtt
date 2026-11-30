import { useSyncExternalStore } from 'react';
import { onRingStylesChange, ringStyles } from './ringStyleRegistry';
import type { RingStyle } from './ringStyles';

let snapshot: RingStyle[] | null = null;
onRingStylesChange(() => { snapshot = null; });

function current(): RingStyle[] {
  snapshot ??= ringStyles();
  return snapshot;
}

/** Every ring style a token can be given, following the rings the user adds and removes. */
export function useRingStyles(): RingStyle[] {
  return useSyncExternalStore(onRingStylesChange, current, current);
}
