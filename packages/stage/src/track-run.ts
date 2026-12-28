/**
 * Going along a track (spec 24, section 3): where something is, and which way it faces, for any
 * distance it has gone. Getting to the track is part of it, so the length is known beforehand.
 */
import type { Quat, Vec3 } from '@storystage/story-api';
import type { Pose } from './editing.ts';
import {
  add,
  axisTurns,
  conjugate,
  dot,
  heading,
  length,
  lookRotation,
  mul,
  rotate,
  scale,
  sub,
  toAxisTurns,
  unit,
  v,
} from './math.ts';
import type { TrackCurve } from './track.ts';

const UP = v(0, 1, 0);
const FORWARD = v(0, 0, 1);
/** Within this many metres of its place on the track, it's on it already and carries on. */
const ON_TRACK = 0.1;
/** How far somebody goes while they turn, in metres. */
const TURNING = 0.6;

export interface Runner {
  /** Where it is as it starts, in the scene. */
  readonly here: Pose;
  /**
   * People and animals on foot stay upright, and face the way they go to the track. Things tip
   * with the slope, and turn as they go to it. The camera keeps its height above the track.
   */
  readonly as: 'walker' | 'thing' | 'camera';
  /** How far in front of its origin the middle of its box is, in metres. */
  readonly middle: number;
  /** How far in front of its middle, and behind, it follows the track. 0 for one point. */
  readonly reach: number;
  /** How far above the line its origin goes. The camera works out its own. */
  readonly lift: number;
  /**
   * How far along this same track it was when it last went along it (`Run.along`). If it's still
   * there, that says which line it's on where the track crosses itself. Without it, the way it
   * faces says, which can't be right for something that doesn't face along.
   */
  readonly was?: number;
}

export interface RunOptions {
  readonly backwards: boolean;
  /** Times round a loop. An open track is always gone along once, to its end. */
  readonly laps: number;
  readonly faceAlong: boolean;
}

export interface Run {
  /** Everything it goes, the way to the track included, in metres. */
  readonly length: number;
  /** How much of that is the way to the track. */
  readonly approach: number;
  at(distance: number): Pose;
  /** How far along the track it is, for the next run's `was`. Null on the way to the track. */
  along(distance: number): number | null;
}

interface Turning {
  readonly from: number;
  readonly to: number;
  readonly start: Quat;
  readonly end: Quat;
}

const smooth = (p: number) => p * p * (3 - 2 * p);
const flat = (a: Vec3) => unit(v(a.x, 0, a.z));
const yaw = (q: Quat) => axisTurns(UP, heading(q));

/** Part of the way from one rotation to another, the short way round. */
function turned({ from, to, start, end }: Turning, distance: number): Quat {
  const { axis, turns } = toAxisTurns(mul(end, conjugate(start)));
  const p = to > from ? Math.min(1, Math.max(0, (distance - from) / (to - from))) : 1;
  return mul(axisTurns(axis, turns * smooth(p)), start);
}

export function trackRun(
  curve: TrackCurve,
  looped: boolean,
  runner: Runner,
  { backwards, laps, faceAlong }: RunOptions,
): Run {
  const { here, as } = runner;
  const way = backwards ? -1 : 1;
  // Something long on a tiny loop can't reach round to its own tail.
  const reach = looped ? Math.min(runner.reach, curve.length / 6) : runner.reach;
  const middleOf = (pose: Pose) =>
    add(pose.position, rotate(pose.rotation, v(0, 0, runner.middle)));
  const looks = rotate(here.rotation, FORWARD);
  const known = runner.was !== undefined && stillAt(runner.was) ? runner.was : null;
  const near = known ?? curve.nearest(middleOf(here), looks).distance;
  const lift = as === 'camera' ? here.position.y - curve.at(near).position.y : runner.lift;

  /** Its pose on the track: `along` metres from the track's start, facing one way or the other. */
  const riding = (along: number, facing: number): Pose => {
    const [front, back] = [curve.at(along + reach), curve.at(along - reach)];
    const line = scale(add(front.position, back.position), 0.5);
    const ahead = reach > 0 ? unit(sub(front.position, back.position)) : null;
    const goes = scale(ahead ?? curve.at(along).forward, facing);
    const level = as === 'walker' ? flat(goes) : goes;
    const rotation = faceAlong
      ? (lookRotation(level ?? FORWARD, UP) ?? here.rotation)
      : here.rotation;
    const up = as === 'thing' && faceAlong ? rotate(rotation, v(0, lift, 0)) : v(0, lift, 0);
    const forward = rotate(rotation, v(0, 0, runner.middle));
    return { position: sub(add(line, up), forward), rotation };
  };

  // Which way it would face if it's on the track already. A train backs up, but a person turns.
  const faces = dot(looks, curve.at(near).forward) < 0 ? -1 : 1;
  const already = as === 'walker' ? way : faces;
  // On a bend the middle of something long is off the line, so it's looked for where it'd ride.
  const found = known === null ? place(near) : { along: known, away: 0 };
  const left = looped ? laps * curve.length : way > 0 ? curve.length - found.along : found.along;
  // At the end of an open track there's nowhere left to go, so it goes back to the start.
  const on = found.away <= ON_TRACK && left > ON_TRACK;
  const facing = on ? already : way;
  const begins = on ? found.along : way > 0 ? 0 : curve.length;
  const first = riding(begins, facing);
  const to = sub(first.position, here.position);
  const approach = on ? 0 : length(to);
  const onTrack = on ? left : looped ? laps * curve.length : curve.length;
  const whole = approach + onTrack;

  const onIt = (distance: number) => riding(begins + way * (distance - approach), facing);
  const turning = Math.min(Math.max(TURNING, reach), onTrack / 2);
  const turnings: Turning[] = [];
  if (faceAlong) {
    const settled = { to: approach + turning, end: onIt(approach + turning).rotation };
    const travels = as === 'walker' && approach > ON_TRACK ? flat(to) : null;
    if (travels) {
      const end = lookRotation(travels, UP) ?? here.rotation;
      turnings.push(
        { from: 0, to: Math.min(TURNING, approach / 2), start: yaw(here.rotation), end },
        { from: approach, ...settled, start: end },
      );
    } else if (approach > ON_TRACK) {
      turnings.push({ from: 0, to: approach, start: here.rotation, end: first.rotation });
    } else turnings.push({ from: 0, ...settled, start: here.rotation });
  }

  return {
    length: whole,
    approach,
    at(distance) {
      const d = Math.min(whole, Math.max(0, distance));
      const pose = onIt(Math.max(d, approach));
      const position =
        d < approach ? add(here.position, scale(to, d / approach)) : offBy(pose.position, d);
      const turning = turnings.findLast((t) => d >= t.from);
      if (!turning) return { position, rotation: pose.rotation };
      // Between two turns, and on the track once it has turned.
      const rotation = d < turning.to || d < approach ? turned(turning, d) : pose.rotation;
      return { position, rotation };
    },
    along(distance) {
      const d = Math.min(whole, Math.max(0, distance));
      if (d < approach) return null;
      const along = begins + way * (d - approach);
      return looped ? ((along % curve.length) + curve.length) % curve.length : along;
    },
  };

  /** Whether its middle is where it would be `along` the track, whichever way it faces now. */
  function stillAt(along: number): boolean {
    // How high the camera goes is its own to choose, so only the place under it counts.
    const line = scale(
      add(curve.at(along + reach).position, curve.at(along - reach).position),
      0.5,
    );
    const off = sub(middleOf(here), line);
    if (as === 'camera') return Math.hypot(off.x, off.z) <= ON_TRACK;
    // It stood straight up from the track if it wasn't facing along, and tipped with it if it was.
    const ups = [v(0, runner.lift, 0), rotate(here.rotation, v(0, runner.lift, 0))];
    return ups.some((up) => length(sub(off, up)) <= ON_TRACK);
  }

  /**
   * Already on the track, it may be a little off its place, or its origin may be, if it turns to
   * face along it: it closes that as it turns.
   */
  function offBy(position: Vec3, d: number): Vec3 {
    if (!on) return position;
    const p = Math.min(1, d / turning);
    return add(position, scale(to, smooth(p) - 1));
  }

  function place(start: number): { along: number; away: number } {
    const away = (along: number) => length(sub(riding(along, already).position, here.position));
    let [along, least] = [start, away(start)];
    for (let step = Math.max(reach, 0.1); step > 1e-5;) {
      const next = [along - step, along + step]
        .map((a) => (looped ? a : Math.min(curve.length, Math.max(0, a))))
        .map((a) => ({ a, far: away(a) }))
        .sort((x, y) => x.far - y.far)[0]!;
      if (next.far < least) [along, least] = [next.a, next.far];
      else step /= 2;
    }
    return { along, away: least };
  }
}
