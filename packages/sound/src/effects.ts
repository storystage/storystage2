/**
 * How loud a `playAudio` block's sound is as it plays (workplan 11.13): the block's volume and
 * fades (`SoundPart.level`), on the film's clock. Rehearse's player and the export's mix both play
 * these. Pure.
 */
import { CLICK_FREE_SECONDS } from './plays.ts';

type Points = readonly (readonly [number, number])[];

const MICROS = 1_000_000;

/**
 * A level on straight ramps between `points`: the first holds before them and the last after.
 * At a time two points share, the later one's level. No points is full (1), as S2's `duckOf`
 * gives none when there's no speech (agreed with S2, 27 Nov).
 */
export function levelAt(points: Points, t: number): number {
  if (points.length === 0) return 1;
  if (t < points[0]![0]) return points[0]![1];
  let i = 0;
  while (i + 1 < points.length && points[i + 1]![0] <= t) i++;
  const [t0, v0] = points[i]!;
  const next = points[i + 1];
  if (!next) return v0;
  const [t1, v1] = next;
  return v0 + ((v1 - v0) * (t - t0)) / (t1 - t0);
}

/**
 * The loudness of a sound that plays from `start` to `end` in film seconds, as points to ramp
 * between. `level` is the command's, in microseconds from its start; without it, full. One that
 * isn't silent at its end, as its scene ended or it has no fade out, goes silent over its last
 * `CLICK_FREE_SECONDS`.
 */
export function effectGain(start: number, end: number, level: Points = []): Points {
  const points: Points = level.map(([t, v]) => [start + t / MICROS, v]);
  const first = [start, levelAt(points, start)] as const;
  // Within a microsecond of silence is silent: the clock's arithmetic isn't exact.
  const quiet = levelAt(points, end) < 1e-5;
  const last = quiet ? end : end - CLICK_FREE_SECONDS;
  if (last <= start) return [first];
  return [
    first,
    ...points.filter(([t]) => t > start && t < last),
    [last, quiet ? 0 : levelAt(points, last)],
    ...(quiet ? [] : [[end, 0] as const]),
  ];
}
