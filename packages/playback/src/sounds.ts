/**
 * The film's sounds as the runtime's `load` gives them (decision 0076, workplan 11.7): each by
 * the name a `playAudio` block gives it, with the length of the part the film uses, in seconds.
 * An imported clip plays its trim. A shelf sound plays whole, by the `length` Backstage measured
 * when the shelf was built (manifest 2.5.0; spec 17 section 2b, rules 1 and 10). A clip's id and a
 * shelf sound's never meet, so one table holds both. One with no length plays as missing.
 */
import type { Production } from '@storystage/production';

/** What a shelf sound gives the runtime: Backstage's `ShelfSound` has these. */
export interface ShelfLength {
  readonly id: string;
  /** The whole file's seconds. */
  readonly length: number;
}

const timed = (seconds: number) => Number.isFinite(seconds) && seconds > 0;

export function soundLengths(
  production: Production,
  shelf: readonly ShelfLength[] = [],
): Readonly<Record<string, number>> {
  const lengths: Record<string, number> = {};
  for (const sound of shelf) if (timed(sound.length)) lengths[sound.id] = sound.length;
  for (const clip of production.manifest.sounds ?? []) {
    const used = clip.trim.end - clip.trim.start;
    if (timed(used)) lengths[clip.id] = used;
  }
  return lengths;
}
