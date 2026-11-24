/** A decoded half that must be let go once it is drawn or dropped (a `VideoFrame`). */
export interface DecodedHalf {
  close(): void;
}

export interface FramePairs<Half extends DecodedHalf> {
  /** A half of frame `n` was decoded. */
  add(n: number, side: 'left' | 'right', half: Half): void;
  /** Lets go of every half that waits. */
  clear(): void;
}

/**
 * Brings the two halves of a frame together: `show` gets a frame's halves only once both are
 * decoded, so the picture never shows one half of one moment beside the other half of another.
 * Frames are shown in order; a half whose partner never came, or that belongs to a frame older
 * than one already shown, is let go. `show` closes nothing: the halves are closed here after it.
 *
 * Self-contained: the page runs this very function (`tablePageHtml`), so it names nothing outside itself.
 */
export function framePairs<Half extends DecodedHalf>(show: (n: number, left: Half, right: Half) => void): FramePairs<Half> {
  const waiting = new Map<number, { left?: Half; right?: Half }>();
  let shown = -1;
  const drop = (n: number): void => {
    const pair = waiting.get(n);
    pair?.left?.close();
    pair?.right?.close();
    waiting.delete(n);
  };
  return {
    add(n, side, half): void {
      if (n <= shown) {
        half.close();
        return;
      }
      const pair = waiting.get(n) ?? {};
      pair[side]?.close();
      pair[side] = half;
      waiting.set(n, pair);
      if (pair.left === undefined || pair.right === undefined) return;
      // Whatever waited for a partner before this frame waits in vain: this frame is newer
      for (const older of [...waiting.keys()]) if (older < n) drop(older);
      shown = n;
      try {
        show(n, pair.left, pair.right);
      } finally {
        drop(n);
      }
    },
    clear(): void {
      for (const n of [...waiting.keys()]) drop(n);
    },
  };
}
