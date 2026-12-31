/**
 * A track's curve (spec 24): a line through its points that trains, people and cameras go along.
 *
 * Our own code, without Babylon.js, so that the stage, the test stage and the set-up panel can't
 * differ. Nothing here knows about a scene: a track in, numbers out, and the same every time.
 */
import type { TrackPoint, Vec3 } from '@storystage/story-api';
import { add, dot, length, scale, sub, unit, v } from './math.ts';

/** A track as its curve needs it. A point's `heading` is 0 along +Z and 0.25 along +X. */
export interface TrackLine {
  readonly points: readonly TrackPoint[];
  readonly looped: boolean;
}

/** What the studio lets somebody make. A film's file allows a little more (spec 24, section 4). */
export const TRACK_EDIT_LIMITS = {
  /** Points in one track. A loop needs one more than `pointsLeast`. */
  pointsLeast: 2,
  pointsMost: 64,
  /** Metres between neighbours, in a straight line. */
  gap: 0.1,
  /** How steep the curve is anywhere, as metres up for each metre along: 45 degrees. */
  slope: 1,
  /** Metres in all of a scene's tracks together, in straight lines from point to point. */
  metres: 2000,
  /** Tracks in a scene. */
  tracks: 8,
} as const;

/** Which limit stopped a change: `points` is too many of them, or too few left. */
export type TrackStop = 'slope' | 'close' | 'length' | 'points';

export interface TrackChange {
  readonly track: TrackLine;
  /** What stopped it going all the way, or null if nothing did. */
  readonly stopped: TrackStop | null;
}

export interface OnTrack {
  readonly position: Vec3;
  /** Which way the track goes here, up or down its slope too, one metre long. */
  readonly forward: Vec3;
}

export interface TrackCurve {
  /** From start to end, or once round, in metres. */
  readonly length: number;
  /**
   * The place `distance` metres along. A loop goes round again. Past an open track's ends it's
   * straight on, for the front and back of something long.
   */
  at(distance: number): OnTrack;
  /**
   * How far along the nearest place to `p` is, and how far from it `p` is. Where a track crosses
   * itself, it's the line that goes the way `looks` does, or straight back.
   */
  nearest(p: Vec3, looks?: Vec3): { readonly distance: number; readonly away: number };
}

/** From one point to the next: a curve as seen from above, and a height by how far along that. */
interface Side {
  /** The four points of a cubic Bézier curve, as seen from above: their heights are 0. */
  readonly b: readonly [Vec3, Vec3, Vec3, Vec3];
  /** Its length as seen from above. */
  readonly flat: number;
  readonly y0: number;
  readonly y1: number;
  /** How steep it is at each end. */
  s0: number;
  s1: number;
}

const flatten = (p: Vec3) => v(p.x, 0, p.z);
const clamp = (x: number, low: number, high: number) => Math.min(high, Math.max(low, x));

function bezier([a, b, c, d]: Side['b'], u: number): Vec3 {
  const w = 1 - u;
  const [k0, k1, k2, k3] = [w * w * w, 3 * w * w * u, 3 * w * u * u, u * u * u];
  return v(k0 * a.x + k1 * b.x + k2 * c.x + k3 * d.x, 0, k0 * a.z + k1 * b.z + k2 * c.z + k3 * d.z);
}

/** Which way the curve goes at `u`, and how fast. */
function going([a, b, c, d]: Side['b'], u: number): Vec3 {
  const w = 1 - u;
  const [k0, k1, k2] = [3 * w * w, 6 * w * u, 3 * u * u];
  return v(
    k0 * (b.x - a.x) + k1 * (c.x - b.x) + k2 * (d.x - c.x),
    0,
    k0 * (b.z - a.z) + k1 * (c.z - b.z) + k2 * (d.z - c.z),
  );
}

/** The length of the curve from `u` to `to`, as seen from above, by Simpson's rule. */
const flatBetween = (b: Side['b'], u: number, to: number) =>
  ((to - u) / 6) *
  (length(going(b, u)) + 4 * length(going(b, (u + to) / 2)) + length(going(b, to)));

/** Which way the track goes at each point, as seen from above. */
function directions({ points, looped }: TrackLine): Vec3[] {
  const n = points.length;
  const flat = points.map((p) => flatten(p.position));
  const known = points.map(({ heading }, i): Vec3 | null => {
    if (heading !== undefined) {
      const a = heading * 2 * Math.PI;
      return v(Math.sin(a), 0, Math.cos(a));
    }
    if (!looped && (i === 0 || i === n - 1)) return null;
    // The circle through this point and its neighbours: the way from each, weighed by how far
    // the other one is.
    const [to, on] = [sub(flat[i]!, flat[(i + n - 1) % n]!), sub(flat[(i + 1) % n]!, flat[i]!)];
    const [a, b] = [unit(to), unit(on)];
    if (!a || !b) return b ?? a ?? v(0, 0, 1);
    // Straight back the way it came: it turns round here, so it goes across.
    return unit(add(scale(a, length(on)), scale(b, length(to)))) ?? v(a.z, 0, -a.x);
  });
  // An open track's ends go on round the circle of the point next to them.
  return known.map((way, i) => {
    if (way) return way;
    const next = i === 0 ? 1 : n - 2;
    const chord =
      unit(i === 0 ? sub(flat[1]!, flat[0]!) : sub(flat[i]!, flat[next]!)) ?? v(0, 0, 1);
    const beside = known[next];
    if (!beside) return chord;
    const k = 2 * (chord.x * beside.x + chord.z * beside.z);
    return unit(sub(scale(chord, k), beside)) ?? chord;
  });
}

const same = (a: Side['b'], b: Side['b']) => a.every((p, i) => p.x === b[i]!.x && p.z === b[i]!.z);

/**
 * The curve from each point to the next. `before` has the same track's sides before one point
 * moved: those that it left alone needn't be measured again, so a drag stays quick.
 */
function sidesOf(track: TrackLine, before: readonly Side[] = []): Side[] {
  const { points, looped } = track;
  const n = points.length;
  const ways = directions(track);
  const sides = points.slice(0, looped ? n : n - 1).map((from, i): Side => {
    const j = (i + 1) % n;
    const [p, q] = [flatten(from.position), flatten(points[j]!.position)];
    const [s, t] = [ways[i]!, ways[j]!];
    // As near to part of a circle as a cubic curve comes, when both ends are on one.
    const turn = Math.acos(clamp(s.x * t.x + s.z * t.z, -1, 1));
    const handle = length(sub(q, p)) / (3 * Math.cos(turn / 4) ** 2);
    const b: Side['b'] = [p, add(p, scale(s, handle)), sub(q, scale(t, handle)), q];
    const known = before[i];
    let flat = 0;
    if (known && same(known.b, b)) flat = known.flat;
    else for (let k = 0; k < 8; k++) flat += flatBetween(b, k / 8, (k + 1) / 8);
    return {
      b,
      // One point over another has no length from above. The file check refuses that.
      flat: Math.max(flat, 1e-6),
      y0: from.position.y,
      y1: points[j]!.position.y,
      s0: 0,
      s1: 0,
    };
  });
  // The height is worked out apart from the bends. As one curve through space, a hairpin that
  // climbs would go nearly straight up. This way it never goes above or below its points.
  const steep = sides.map((s) => (s.y1 - s.y0) / s.flat);
  for (const [i, side] of sides.entries()) {
    const last = sides.length - 1;
    const back = looped ? steep[i === 0 ? last : i - 1]! : (steep[i - 1] ?? steep[i]!);
    const on = looped ? steep[i === last ? 0 : i + 1]! : (steep[i + 1] ?? steep[i]!);
    side.s0 = between(back, steep[i]!);
    side.s1 = between(steep[i]!, on);
  }
  return sides;
}

/** How steep it is at a point, from how steep it is on each side: level at the top of a hill. */
const between = (a: number, b: number) => (a * b <= 0 ? 0 : (2 * a * b) / (a + b));

/** The height, and how steep it is, a part of the way along a side as seen from above. */
function heightAt(s: Side, t: number): { y: number; slope: number } {
  const rise = s.y1 - s.y0;
  const [a, b] = [s.s0 * s.flat, s.s1 * s.flat];
  const y = s.y0 + t * (a + t * (3 * rise - 2 * a - b + t * (a + b - 2 * rise)));
  const slope = (a + t * (2 * (3 * rise - 2 * a - b) + t * 3 * (a + b - 2 * rise))) / s.flat;
  return { y, slope };
}

/** How steep a side is at its steepest. */
function steepest(s: Side): number {
  const rise = (s.y1 - s.y0) / s.flat;
  const bend = 6 * (s.s0 + s.s1 - 2 * rise);
  const t = bend === 0 ? 0 : (-2 * (3 * rise - 2 * s.s0 - s.s1)) / bend;
  const middle = t > 0 && t < 1 ? Math.abs(heightAt(s, t).slope) : 0;
  return Math.max(Math.abs(s.s0), Math.abs(s.s1), middle);
}

/** The curve through a track's points. */
export function trackCurve(track: TrackLine): TrackCurve {
  const sides = sidesOf(track);
  /** Short steps: which side and part of it each starts at, and how far along the track. */
  const steps: { side: Side; u: number; to: number; flat: number; flatTo: number }[] = [];
  const starts: number[] = [];
  const places: Vec3[] = [];
  let total = 0;
  let longest = 0;
  for (const side of sides) {
    const n = clamp(Math.ceil(side.flat / 0.25), 32, 512);
    let flat = 0;
    let was = side.y0;
    for (let k = 0; k < n; k++) {
      const [u, to] = [k / n, (k + 1) / n];
      const flatTo = k === n - 1 ? side.flat : flat + flatBetween(side.b, u, to);
      const { y } = heightAt(side, flatTo / side.flat);
      steps.push({ side, u, to, flat, flatTo });
      starts.push(total);
      places.push({ ...bezier(side.b, u), y: was });
      const long = Math.hypot(flatTo - flat, y - was);
      longest = Math.max(longest, long);
      total += long;
      [flat, was] = [flatTo, y];
    }
  }
  const whole = total;
  const onCurve = (distance: number): OnTrack => {
    let [low, high] = [0, steps.length - 1];
    while (low < high) {
      const mid = (low + high + 1) >> 1;
      if (starts[mid]! <= distance) low = mid;
      else high = mid - 1;
    }
    const step = steps[low]!;
    const long = (starts[low + 1] ?? whole) - starts[low]!;
    const part = long > 0 ? clamp((distance - starts[low]!) / long, 0, 1) : 0;
    const u = step.u + part * (step.to - step.u);
    const { y, slope } = heightAt(
      step.side,
      (step.flat + part * (step.flatTo - step.flat)) / step.side.flat,
    );
    const way = unit(going(step.side.b, u)) ?? v(0, 0, 1);
    return {
      position: { ...bezier(step.side.b, u), y },
      forward: unit({ ...way, y: slope }) ?? way,
    };
  };
  const at = (distance: number): OnTrack => {
    if (track.looped && whole > 0) return onCurve(((distance % whole) + whole) % whole);
    const inside = clamp(distance, 0, whole);
    const end = onCurve(inside);
    const past = distance - inside;
    return past === 0 ? end : { ...end, position: add(end.position, scale(end.forward, past)) };
  };
  return {
    length: whole,
    at,
    nearest(p, looks) {
      const away = (d: number) => length(sub(at(d).position, p));
      let best = track.looped ? 0 : whole;
      let least = away(best);
      let choice = Infinity;
      for (const [i, place] of places.entries()) {
        const here = length(sub(place, p));
        const across = looks && here < 1 ? 1 - Math.abs(dot(at(starts[i]!).forward, looks)) : 1;
        if (here + across / 2 < choice)
          [choice, best, least] = [here + across / 2, starts[i]!, here];
      }
      // It's within a step of there, on one side or the other.
      let step = longest;
      while (step > 1e-5) {
        const [back, on] = [best - step, best + step].map((d) =>
          track.looped ? d : clamp(d, 0, whole),
        ) as [number, number];
        const [a, b] = [away(back), away(on)];
        if (a < least && a <= b) [best, least] = [back, a];
        else if (b < least) [best, least] = [on, b];
        else step /= 2;
      }
      const round = track.looped && whole > 0 ? ((best % whole) + whole) % whole : best;
      return { distance: round, away: least };
    },
  };
}

/** The straight lines from each point to its neighbour, in metres. */
function gaps({ points, looped }: TrackLine): number[] {
  const n = points.length;
  return points
    .slice(0, looped ? n : n - 1)
    .map((p, i) => length(sub(points[(i + 1) % n]!.position, p.position)));
}

/** A track's length in straight lines from point to point: what a scene's 2,000 m counts. */
export const trackMetres = (track: TrackLine) => gaps(track).reduce((a, b) => a + b, 0);

interface Measured {
  readonly slope: number;
  readonly gap: number;
  readonly metres: number;
}

const measure = (track: TrackLine, before?: readonly Side[]): Measured => ({
  slope: Math.max(...sidesOf(track, before).map(steepest)),
  gap: Math.min(...gaps(track)),
  metres: trackMetres(track),
});

/**
 * The limit that a change breaks, or null. A track that was past one already, from a film made
 * by hand, may stay so, but it can't get worse: otherwise nobody could mend it.
 */
function broken(was: Measured, now: Measured, others: number): TrackStop | null {
  const { slope, gap, metres } = TRACK_EDIT_LIMITS;
  const hair = 1e-9;
  if (now.gap < Math.min(gap, was.gap) - hair) return 'close';
  if (now.slope > Math.max(slope, was.slope) + hair) return 'slope';
  if (now.metres > Math.max(metres - others, was.metres) + hair) return 'length';
  return null;
}

const withPoint = (track: TrackLine, index: number, position: Vec3): TrackLine => ({
  ...track,
  points: track.points.map((p, i) => (i === index ? { ...p, position } : p)),
});

/**
 * Moves a point as far towards `to` as the limits let it, in a straight line, and says which
 * limit stopped it. `others` is the `trackMetres` of the scene's other tracks.
 */
export function moveTrackPoint(track: TrackLine, index: number, to: Vec3, others = 0): TrackChange {
  const from = track.points[index]?.position;
  if (!from || ![to.x, to.y, to.z].every(Number.isFinite)) return { track, stopped: null };
  const sides = sidesOf(track);
  const was = measure(track, sides);
  const on = (part: number) => withPoint(track, index, add(from, scale(sub(to, from), part)));
  const stops = (part: number) => broken(was, measure(on(part), sides), others);
  let stopped = stops(1);
  // The place itself, whatever is on the way there.
  if (!stopped) return { track: withPoint(track, index, to), stopped: null };
  const tries = 32;
  let [good, bad] = [0, 1];
  for (let k = tries - 1; k > 0; k--) {
    const why = stops(k / tries);
    if (!why) {
      good = k / tries;
      break;
    }
    [bad, stopped] = [k / tries, why];
  }
  for (let k = 0; k < 14; k++) {
    const middle = (good + bad) / 2;
    const why = stops(middle);
    if (why) [bad, stopped] = [middle, why];
    else good = middle;
  }
  return { track: good === 0 ? track : on(good), stopped };
}

/** The whole of a change, or none of it if it breaks a limit. */
function allOrNothing(track: TrackLine, next: TrackLine, others: number): TrackChange {
  const stopped = broken(measure(track), measure(next), others);
  return stopped ? { track, stopped } : { track: next, stopped: null };
}

/**
 * Gives a point a direction of its own, in turns, or with `undefined` the one worked out again.
 * One that would make the track too steep is refused, as part of the way to a number somebody
 * typed would look like a mistake.
 */
export function turnTrackPoint(
  track: TrackLine,
  index: number,
  heading: number | undefined,
): TrackChange {
  const point = track.points[index];
  if (!point || (heading !== undefined && !Number.isFinite(heading)))
    return { track, stopped: null };
  const { position } = point;
  const turned = heading === undefined ? { position } : { position, heading: aTurn(heading) };
  const points = track.points.map((p, i) => (i === index ? turned : p));
  return allOrNothing(track, { ...track, points }, 0);
}

/** Between 0 and 1, however many times round. */
const aTurn = (turns: number): number => {
  const part = turns - Math.floor(turns);
  // A hair under a whole number of turns can round up to a whole one.
  return part === 1 ? 0 : part;
};

/** Which way the track goes at a point, in turns: its own `heading`, or the one worked out. */
export function trackDirection(track: TrackLine, index: number): number {
  const own = track.points[index]?.heading;
  if (own !== undefined) return own;
  const way = directions(track)[index] ?? v(0, 0, 1);
  const turns = aTurn(Math.atan2(way.x, way.z) / (2 * Math.PI));
  // To a thousandth, as a panel shows it, a hair under 0 would be a whole turn.
  return turns >= 0.9995 ? 0 : turns;
}

/**
 * Where a new point after this one goes: half-way to the next, on the curve. After an open
 * track's last point, it's straight on, as far again as the last two are apart.
 */
export function placeAfter(track: TrackLine, index: number): Vec3 {
  const side = sidesOf(track)[index];
  if (!side) {
    const curve = trackCurve(track);
    return curve.at(curve.length + gaps(track).at(-1)!).position;
  }
  // By length as seen from above, which is near enough half-way on a slope.
  let [low, high] = [0, 1];
  const along = (u: number) => {
    let flat = 0;
    for (let k = 0; k < 8; k++) flat += flatBetween(side.b, (u * k) / 8, (u * (k + 1)) / 8);
    return flat;
  };
  for (let k = 0; k < 40; k++) {
    const u = (low + high) / 2;
    if (along(u) < side.flat / 2) low = u;
    else high = u;
  }
  return { ...bezier(side.b, low), y: heightAt(side, 0.5).y };
}

/**
 * Adds a point at `placeAfter`. If there's no room for one, or the track would be too steep, it
 * comes back as it was. A point on the curve can do that: it changes how steep its neighbours are.
 */
export function addTrackPoint(track: TrackLine, index: number, others = 0): TrackChange {
  if (track.points.length >= TRACK_EDIT_LIMITS.pointsMost) return { track, stopped: 'points' };
  const point: TrackPoint = { position: placeAfter(track, index) };
  const points = [...track.points.slice(0, index + 1), point, ...track.points.slice(index + 1)];
  return allOrNothing(track, { ...track, points }, others);
}

const fewest = (looped: boolean) => TRACK_EDIT_LIMITS.pointsLeast + (looped ? 1 : 0);

/** Takes a point out, unless too few would be left, or the track would be too steep or too long. */
export function removeTrackPoint(track: TrackLine, index: number, others = 0): TrackChange {
  if (!track.points[index]) return { track, stopped: null };
  if (track.points.length <= fewest(track.looped)) return { track, stopped: 'points' };
  const points = track.points.filter((_, i) => i !== index);
  return allOrNothing(track, { ...track, points }, others);
}

/** Joins an open track's ends into a loop, or opens a loop, if the limits let it. */
export function loopTrack(track: TrackLine, looped: boolean, others = 0): TrackChange {
  if (looped === track.looped) return { track, stopped: null };
  if (track.points.length < fewest(looped)) return { track, stopped: 'points' };
  return allOrNothing(track, { ...track, looped }, others);
}

/** The whole track moved by `by`. No limit can stop that. */
export const slideTrack = (track: TrackLine, by: Vec3): TrackLine => ({
  ...track,
  points: track.points.map((p) => ({ ...p, position: add(p.position, by) })),
});

/**
 * Makes the whole track `times` as big, or as near to that as the limits let it. Its middle
 * stays where it is, and so does its lowest point's height. Its slopes don't change.
 */
export function resizeTrack(track: TrackLine, times: number, others = 0): TrackChange {
  if (!Number.isFinite(times)) return { track, stopped: null };
  const { gap, metres } = measure(track);
  const least = Math.min(1, TRACK_EDIT_LIMITS.gap / gap);
  const most = Math.max(1, (TRACK_EDIT_LIMITS.metres - others) / metres);
  const size = clamp(times, least, most);
  const [x, y, z] = (['x', 'y', 'z'] as const).map((axis) => {
    const all = track.points.map((p) => p.position[axis]);
    const low = Math.min(...all);
    return axis === 'y' ? low : (low + Math.max(...all)) / 2;
  }) as [number, number, number];
  const middle = v(x, y, z);
  const points = track.points.map((p) => ({
    ...p,
    position: add(middle, scale(sub(p.position, middle), size)),
  }));
  const stopped = times < size ? 'close' : times > size ? 'length' : null;
  return { track: { ...track, points }, stopped };
}

/** The shapes a new track can have. */
export const TRACK_SHAPES = ['straight', 'circle', 'oval', 'eight'] as const;
export type TrackShape = (typeof TRACK_SHAPES)[number];

/** A shape's points, as x across the view and z away from it, on bends that a train fits. */
const SHAPES: Record<TrackShape, () => { x: number; z: number }[]> = {
  straight: () => [
    { x: -20, z: 0 },
    { x: 20, z: 0 },
  ],
  circle: () => round(4, 19, 19),
  oval: () => round(6, 32, 24),
  // It crosses itself in the middle, on the level.
  eight: () =>
    Array.from({ length: 8 }, (_, i) => {
      const a = (i / 8) * 2 * Math.PI;
      const k = 64 / (1 + Math.sin(a) ** 2);
      return { x: k * Math.cos(a), z: k * Math.sin(a) * Math.cos(a) };
    }),
};

const round = (n: number, across: number, away: number) =>
  Array.from({ length: n }, (_, i) => {
    const a = (i / n) * 2 * Math.PI;
    return { x: across * Math.sin(a), z: -away * Math.cos(a) };
  });

/** A track with no rails starts this much smaller: bends of 3 m, not 19. */
const WITHOUT_RAILS = 3 / 19;

/**
 * A new track, with its nearest side at `at`, where somebody is looking. `facing` is which way
 * they look, in turns. The track lies square to the scene, so its numbers are easy to read.
 */
export function newTrack(
  shape: TrackShape,
  at: Vec3,
  { rails, facing = 0 }: { rails: boolean; facing?: number },
): TrackLine {
  const all = SHAPES[shape]();
  const near = Math.min(...all.map((p) => p.z));
  const size = rails ? 1 : WITHOUT_RAILS;
  const quarter = ((Math.round(facing * 4) % 4) + 4) % 4;
  const [sin, cos] = [
    [0, 1],
    [1, 0],
    [0, -1],
    [-1, 0],
  ][quarter] as [number, number];
  const tidy = (n: number) => Math.round(n * 100) / 100 + 0;
  return {
    looped: shape !== 'straight',
    points: all.map((p) => {
      const [x, z] = [p.x * size, (p.z - near) * size];
      return {
        position: v(tidy(at.x + x * cos + z * sin), tidy(at.y), tidy(at.z - x * sin + z * cos)),
      };
    }),
  };
}
