/**
 * How far a learner is through each guided film (13a's "2 of 5" and "Done"), kept on this device
 * for each learner (or for the device, with no class list). It's a convenience: if the browser
 * keeps nothing, every film just starts again.
 */

export interface FilmProgress {
  /** The step to go on from, from 0. */
  readonly step: number;
  /** Its last step has been checked, at least once. */
  readonly done: boolean;
}

export type Progress = Readonly<Record<string, FilmProgress>>;

const keyOf = (learner: string | null) => `storystage.learn.${learner ?? 'device'}`;

export function readProgress(learner: string | null): Progress {
  try {
    const raw = globalThis.localStorage?.getItem(keyOf(learner));
    const parsed: unknown = raw ? JSON.parse(raw) : {};
    if (typeof parsed !== 'object' || parsed === null) return {};
    const out: Record<string, FilmProgress> = {};
    for (const [id, v] of Object.entries(parsed as Record<string, unknown>)) {
      const p = v as Partial<FilmProgress> | null;
      if (p && Number.isInteger(p.step) && p.step! >= 0)
        out[id] = { step: p.step!, done: p.done === true };
    }
    return out;
  } catch {
    return {};
  }
}

export function writeProgress(learner: string | null, progress: Progress): void {
  try {
    globalThis.localStorage?.setItem(keyOf(learner), JSON.stringify(progress));
  } catch {
    // Kept for this session only.
  }
}
