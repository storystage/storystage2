/**
 * Where somebody sits on a thing: how high its seat is, and how far below the middle of their hips
 * the underside of their thighs is, so that they sit on the seat and not in it (issue 1520).
 *
 * Plain arithmetic: `babylon/tops.ts` reads the thing, and `babylon/rods.ts` the person.
 */
import type { JointName, StoryClass, Vec3 } from '@storystage/story-api';
import type { Box } from './hull.ts';
import type { Body } from './humanoid/body.ts';
import { modelTurns, type HumanPose } from './humanoid/pose.ts';
import { restCorrections } from './humanoid/rest.ts';
import { IDENTITY_Q, add, mul, rotate, sub, v } from './math.ts';

const J = (name: string) => name as JointName;

/** The highest a thing's top can be and still be a seat, in metres: not a tent's or a tree's. */
const HIGHEST = 1.4;
/** What somebody rides in has a lower limit, as a car's roof isn't its seat. */
const HIGHEST_RIDE = 1.2;
const ANIMALS: readonly StoryClass[] = ['Quadruped', 'Flyer', 'Swimmer', 'Slitherer'];

/** How many of `seatPlaces` say how high the seat is; the rest look for its front edge. */
const NINE = 9;
const AHEAD = 24;
/** How far the seat can dip or rise and still be the same seat, and what's in the way, in metres. */
const EVEN = 0.08;
const IN_THE_WAY = 0.25;
/** How far above a boat's floor the guess can be and still be about where its benches are. */
const BENCH = 0.7;

/** A thing's seat, in its own axes at scale 1. */
export interface Seat {
  readonly height: number;
  /**
   * How far in front of the thing's middle the seat ends, where legs can hang down: at once, on an
   * animal. Null if something's in the way there, as in a boat.
   */
  readonly edge: number | null;
}

/**
 * Where to look down on a thing for its seat: nine places in its middle and just in front of it,
 * about as wide as somebody's thighs, and nearer together on something small. Then a line of them
 * from its middle to its front, for where the seat ends.
 */
export function seatPlaces({ min, max }: Box): Vec3[] {
  const across = Math.min(0.12, 0.15 * (max.x - min.x));
  const ahead = Math.min(0.1, 0.12 * (max.z - min.z));
  const middle = v((min.x + max.x) / 2, 0, (min.z + max.z) / 2);
  const place = (x: number, z: number) => add(middle, v(x, 0, z));
  const step = (max.z - middle.z) / AHEAD;
  return [
    ...[0, 1, 2].flatMap((z) => [-1, 0, 1].map((x) => place(x * across, z * ahead))),
    ...Array.from({ length: AHEAD }, (_, i) => place(0, (i + 0.5) * step)),
  ];
}

/**
 * A thing's seat, from what's on top at each of `seatPlaces` (null for a gap). It's as high as the
 * middle one of the nine, so a cup or the edge of a cushion doesn't count. Null if its top isn't
 * where to sit: on a person, in a car or a rowing boat, or in a tree. There, the middle of the hips
 * goes at a guess (`guessedSeat`).
 */
export function seatOf(cls: StoryClass, box: Box, tops: readonly (number | null)[]): Seat | null {
  if (cls === 'Biped') return null;
  const found = tops
    .slice(0, NINE)
    .filter((y): y is number => y !== null)
    .sort((a, b) => a - b);
  if (found.length * 3 < NINE) return null;
  const height = found[Math.floor(found.length / 2)]!;
  const animal = ANIMALS.includes(cls);
  const guess = guessedSeat(box);
  const highest = box.min.y + (cls === 'Transport' ? HIGHEST_RIDE : HIGHEST);
  if (!animal && height > Math.max(guess, highest)) return null;
  const line = tops.slice(NINE);
  if (animal) return { height, edge: 0 };
  if (line.some((y) => y !== null && y > height + IN_THE_WAY))
    return guess - height <= BENCH ? null : { height, edge: null };
  // The furthest forward that's still the seat: there may be gaps on the way, between slats.
  const last = line.findLastIndex((y) => y !== null && Math.abs(y - height) <= EVEN);
  return { height, edge: ((last + 1) / AHEAD) * ((box.max.z - box.min.z) / 2) };
}

/** A stand-in's seat: it's a solid block, so its top, or inside it as high as a chair's. */
export function standInSeat(box: Box): Seat {
  const height = guessedSeat(box);
  return { height, edge: height < box.max.y ? 0 : (box.max.z - box.min.z) / 2 };
}

/** A guess at how high a seat is: the top of something low, or as high as a tall chair's seat. */
export function guessedSeat({ min, max }: Box): number {
  const tall = max.y - min.y;
  return min.y + (tall > 0.7 ? 0.45 * tall : tall);
}

/** Fewer points than this can't say how thick a thigh is. */
const FEWEST = 8;
/** How far towards the knee a thigh rests on a seat. */
const RESTS = 0.6;
/** What's left out: one point in ten, such as a hem or a buckle. */
const LEFT_OUT = 0.1;
/** Cloth, not a leg, hangs more than this many times as far below the bone as it's thick above. */
const CLOTH = 1.25;
/** The least a leg is thick, in hips' heights, whatever a loose dress says. */
const FLESH = 0.08;

const at = (sorted: readonly number[], share: number) =>
  sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * share))]!;

/** Where somebody's thighs are as they sit, from the middle of their hips. */
export interface Thighs {
  /** How far below it their underside is. */
  readonly under: number;
  /** How far in front of it the backs of the knees are. */
  readonly thigh: number;
}
/** For a body with no skin to go by: the middle of its hips goes on the seat. */
export const NO_THIGHS: Thighs = { under: 0, thigh: Infinity };

/**
 * Where somebody's thighs are in `pose`, at scale 1, or null for a body with no skin to go by.
 * `places` is where their joints rest, and `skin` the points each thigh moves, as the model rests.
 */
export function thighsOf(
  body: Body,
  pose: HumanPose,
  places: ReadonlyMap<JointName, Vec3>,
  skin: ReadonlyMap<JointName | null, readonly Vec3[]>,
): Thighs | null {
  const now = body.ownPlaces(pose);
  const turns = modelTurns(pose);
  const straight = restCorrections(places);
  const hips = now.get(J('hips'))!;
  const under: number[] = [];
  const knees: number[] = [];
  for (const side of ['left', 'right']) {
    const upper = J(`${side}UpperLeg`);
    const [hip, knee, rest] = [now.get(upper), now.get(J(`${side}LowerLeg`)), places.get(upper)];
    const points = skin.get(upper) ?? [];
    if (!hip || !knee || !rest || points.length < FEWEST || !(knee.z > hip.z)) continue;
    const turn = mul(turns.get(upper) ?? IDENTITY_Q, straight.get(upper) ?? IDENTITY_Q);
    // Each point: how far along the thigh it is, where the bone is there, and how far above it.
    const seen = points.map((p) => {
      const { y, z } = add(hip, rotate(turn, sub(p, rest)));
      const along = (z - hip.z) / (knee.z - hip.z);
      const bone = hip.y + along * (knee.y - hip.y);
      return { along, bone, above: y - bone };
    });
    const middle = seen.filter((p) => p.along > 0.2 && p.along < 0.8).map((p) => p.above);
    const above =
      middle.length < FEWEST
        ? Infinity
        : at(
            middle.sort((a, b) => a - b),
            0.97,
          );
    const lowest = -CLOTH * Math.max(FLESH * body.hipsHeight, above);
    // A model of few points may have them all near the knee, which still say how thick it is.
    const near = seen.filter((p) => p.along < RESTS);
    const resting = (near.length < FEWEST ? seen.map((p) => ({ ...p, bone: hip.y })) : near)
      .map((p) => p.bone + Math.max(p.above, lowest))
      .sort((a, b) => a - b);
    const thickness = knee.y - at(resting, LEFT_OUT);
    under.push(hips.y - at(resting, LEFT_OUT));
    // A calf is about as thick behind the knee as the thigh is under it.
    knees.push(knee.z - hips.z - Math.max(0, thickness));
  }
  return under.length > 0 ? { under: Math.max(...under), thigh: Math.min(...knees) } : null;
}

/** The furthest somebody sits forward of a seat's middle, in metres. */
const FORWARD = 0.5;

/**
 * How far forward of a seat's middle somebody sits so that their legs go down in front of it, and
 * not through it: a child on a chair, or anybody on a table. 0 if they needn't. Null if they can't,
 * in a boat or in the middle of a bed: their feet go on it instead. `edge` is how far in front of
 * its middle the seat ends, and `thigh` how far in front of their hips the backs of their knees are.
 */
export function forwardOnSeat(edge: number | null, thigh: number): number | null {
  if (edge === null) return null;
  const by = Math.max(0, edge - thigh);
  return by <= FORWARD ? by : null;
}
