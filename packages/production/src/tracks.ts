/**
 * A scene's tracks in the film's file (format 1.21.0; spec 24, section 4). Each is a field of the
 * scene's type, of type `Track`, with the track's name, as a marker is.
 */
import type { FieldDecl, TypeRef } from '@storystage/ast';
import type { TrackSetup, Vec3 } from '@storystage/story-api';

/** A track's type in the code. */
export const TRACK_TYPE: TypeRef = { kind: 'story', name: 'Track' };

/** Whether a scene's field is one of its tracks. */
export const isTrackField = (field: FieldDecl): boolean =>
  field.initial === null && field.type.kind === 'story' && field.type.name === 'Track';

/**
 * What the file check allows. It only keeps out what can't be drawn, so it's looser than the
 * studio's own limits (45 degrees, and 10 cm): a rounding slip never makes a film "damaged".
 */
export const TRACK_LIMITS = {
  /** Tracks in one scene. */
  tracks: 8,
  points: 64,
  /** Metres between neighbours, in a straight line. */
  apart: 0.01,
  /** Degrees of a straight line between neighbours. */
  slope: 60,
  /**
   * Metres of all a scene's tracks together, in straight lines between their points. The studio
   * stops at 2,000: a track stretched as far as it goes can round to a hair over (S3).
   */
  length: 2001,
  /** Metres between the rails. */
  gauge: { min: 0.1, max: 5 },
} as const;

const dist = (a: Vec3, b: Vec3) => Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);

/** Each point with the one after it; in a loop, the last with the first too. */
const neighbours = ({ points, looped }: TrackSetup): (readonly [Vec3, Vec3, number])[] =>
  points.flatMap((p, i) => {
    const next = points[i + 1] ?? (looped ? points[0] : undefined);
    return next ? [[p.position, next.position, i] as const] : [];
  });

/** A track's length in metres, in straight lines between its points: its curve is a bit longer. */
export const straightLength = (track: TrackSetup): number =>
  neighbours(track).reduce((sum, [a, b]) => sum + dist(a, b), 0);

/** Why a scene's tracks can't be drawn, each with its place in the set-up. None is good. */
export function trackProblems(tracks: readonly TrackSetup[]): { at: string; problem: string }[] {
  const problems: { at: string; problem: string }[] = [];
  const fail = (at: string, problem: string) => problems.push({ at, problem });
  const { apart, slope, length, gauge } = TRACK_LIMITS;
  if (tracks.length > TRACK_LIMITS.tracks) fail('', `has more than ${TRACK_LIMITS.tracks} tracks`);
  tracks.forEach((track, i) => {
    const { points, looped, rails } = track;
    const fewest = looped ? 3 : 2;
    if (points.length < fewest) fail(`[${i}].points`, `has fewer than ${fewest} points`);
    if (points.length > TRACK_LIMITS.points)
      fail(`[${i}].points`, `has more than ${TRACK_LIMITS.points} points`);
    for (const [a, b, at] of neighbours(track)) {
      if (dist(a, b) < apart)
        fail(`[${i}].points[${at}]`, `is less than ${apart} m from the next point`);
      else if (Math.abs(b.y - a.y) > Math.sin((slope * Math.PI) / 180) * dist(a, b) + 1e-9)
        fail(`[${i}].points[${at}]`, `has a slope over ${slope} degrees after it`);
    }
    if (rails && (rails.gauge < gauge.min || rails.gauge > gauge.max))
      fail(`[${i}].rails.gauge`, `should be from ${gauge.min} to ${gauge.max}`);
  });
  if (tracks.reduce((sum, t) => sum + straightLength(t), 0) > length)
    fail('', `has more than ${length} m of track`);
  return problems;
}
