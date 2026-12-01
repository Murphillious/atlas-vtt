/**
 * The ring styles this window knows: Atlas' own and those the user added to the vault.
 * Renderers ask here by id, synchronously; `RingStyleService` keeps the user's rings current.
 */

import { builtInRingStyles, classicRingStyle, type RingStyle } from './ringStyles';

let userStyles: readonly RingStyle[] = [];
const listeners = new Set<() => void>();

/** Every style a token can be given, built-in ones first. */
export function ringStyles(): RingStyle[] {
  return [...builtInRingStyles(), ...userStyles];
}

/** The style a token is drawn in: its own, or the classic ring when it names none or one that is gone. */
export function ringStyleOf(id: string | undefined): RingStyle {
  if (id === undefined) return classicRingStyle();
  return ringStyles().find((style) => style.id === id) ?? classicRingStyle();
}

/** Replaces the user's rings and tells whoever draws tokens. */
export function setUserRingStyles(styles: readonly RingStyle[]): void {
  userStyles = styles;
  announceFramingChange();
}

/** Tells whoever draws tokens that what frames them changed: the user's rings, or their backdrop images (`backdrop.ts`). */
export function announceFramingChange(): void {
  for (const listener of [...listeners]) listener();
}

/** Calls `listener` when the user's rings or backdrop images change; returns the unsubscribe. */
export function onRingStylesChange(listener: () => void): () => void {
  listeners.add(listener);
  return (): void => { listeners.delete(listener); };
}
