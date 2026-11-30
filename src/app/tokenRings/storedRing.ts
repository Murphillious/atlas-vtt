import { isRecord } from '../utils/guards';
import { readRingOpening, type RingKind } from './ringStyles';

/** A ring the user added, as its record file holds it. */
export interface StoredRing {
  id: string;
  name: string;
  kind: RingKind;
  /** Vault path of the ring's image. */
  imagePath: string;
  opening: number;
}

export const MAX_RING_NAME_LENGTH = 60;
/** The opening a new ring starts with: that of a band about an eighth of the ring wide. */
export const DEFAULT_RING_OPENING = 0.78;

/** A ring's name as stored: trimmed, or null when it is none or too long. */
export function cleanRingName(name: string): string | null {
  const clean = name.trim();
  return clean.length > 0 && clean.length <= MAX_RING_NAME_LENGTH ? clean : null;
}

/** The ring a record file holds, or null when it holds none this Atlas can draw. */
export function parseStoredRing(entry: unknown): StoredRing | null {
  if (!isRecord(entry)) return null;
  const { id, name, kind, imagePath, opening } = entry;
  if (typeof id !== 'string' || typeof name !== 'string' || typeof imagePath !== 'string' || !imagePath) return null;
  if (kind !== 'tint' && kind !== 'fixed') return null;
  const clean = cleanRingName(name);
  if (clean === null) return null;
  return { id, name: clean, kind, imagePath, opening: readRingOpening(opening) ?? DEFAULT_RING_OPENING };
}
