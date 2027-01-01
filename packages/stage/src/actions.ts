/**
 * WP4c: character actions (4.5) and faces (4.6) on the timeline. Each is worked out once, from
 * the scene as it starts, like every other command (`timeline.ts`), and then applied at any
 * moment. A walk moves the object along its way; a body's clips, reach, look and face are kept
 * in its state, and `bodyPose` turns them into a humanoid pose that both stages show.
 */
import {
  CAMERA,
  ease,
  type JointName,
  type Micros,
  type ObjectId,
  type Quat,
  type StageCommand,
  type StoryClass,
  type Target,
  type Vec3,
} from '@storystage/story-api';
import {
  codedSpeed,
  codedStride,
  codedTurns,
  LEG_SHARE,
  legPace,
  type CodedGait,
  type CodedLayer,
} from './coded-gait.ts';
import type { Gait, GaitName } from './gaits.ts';
import type { Box } from './hull.ts';
import type { Body, Hand } from './humanoid/body.ts';
import type { HumanLibrary } from './humanoid/library.ts';
import { overlay, sample, slerp, type HumanClip, type HumanPose } from './humanoid/pose.ts';
import { standing } from './humanoid/stand.ts';
import type { Moved } from './moved-joints.ts';
import {
  add,
  axisTurns,
  conjugate,
  dot,
  heading,
  IDENTITY_Q,
  length,
  mul,
  rotate,
  scale,
  sub,
  times,
  v,
} from './math.ts';
import { WALKER, type Navigation } from './navigation.ts';
import { armRound, type Hug } from './hug.ts';
import { stopAt, type HandSize, type Rod } from './rods.ts';
import type { Gone } from './steering.ts';
import { forwardOnSeat, guessedSeat, NO_THIGHS, type Seat, type Thighs } from './sitting.ts';
import { GO_ROUND, animalWay, extraRoom, personWay, type Ground } from './walk-way.ts';

const UP = v(0, 1, 0);
const SECOND = 1_000_000;
const ASPECT = 16 / 9;

/** Speeds for a model with no humanoid body, in metres a second. */
const PLAIN_WALK = 1.2;
const PLAIN_RUN = 3;
/**
 * A slower animal's natural walk is raised toward Styloo's dog's, and its run toward that much
 * faster (the owner's choice, 19 Nov): a toy-like model's tiny legs, kept planted, crept at 3 cm a
 * second. Raised, its legs step faster, its feet still planted.
 */
const ANIMAL_WALK_FLOOR = 0.25;
const ANIMAL_RUN_FLOOR = ANIMAL_WALK_FLOOR * (PLAIN_RUN / PLAIN_WALK);
/**
 * But only until its clip plays three times its own pace (the owner's choice, 20 Nov): Stripe the
 * cat's walk at eight times flickered in a 30 fps film, her tail flipping each frame. So she walks
 * at 9 cm a second, and the tiniest animals stay below the floor.
 */
const MAX_SPEED_UP = 3;
/**
 * A hopper's hops (the owner's choice, 20 Nov; S4's frog, whose one clip is a throat swell): how
 * far each goes and how high it rises, in its heights, walking and running. It's in the air for
 * `HOP_AIR` of each, tipping its nose up `HOP_TIP` radians as it leaves and down as it lands, or
 * as far as keeps its tail and its feet off the ground.
 */
const HOP = { walk: { length: 1.5, rise: 0.4 }, run: { length: 3, rise: 0.7 } };
const HOP_AIR = 0.7;
const HOP_TIP = 0.3;
/** How far into a turn a walker goes before it faces its new way, in metres. */
const TURNING = 0.4;
/** How long a clip takes to come in and go out, in seconds. */
const FADE = 0.2;
/** How far back a surprised head tips, in turns: about 9 degrees. */
const SURPRISE_LIFT = 0.025;
/** How far a head turns to look, in turns. */
const LOOK_LIMIT = 0.2;
/** How near its shoulder an arm easily brings its hand, in its lengths. Nearer, it lets go. */
const EASY = 0.35;

export type Rest = 'stand' | 'sit' | 'sitFloor' | 'lie';

/** A clip playing at a moment. `own` is one of the model's own clips, which its view plays. */
export interface Layer {
  readonly clip: string;
  readonly time: number;
  readonly weight: number;
  /** The whole body; a gesture turns only the bones it names. */
  readonly whole: boolean;
  readonly own: boolean;
  /** An animal's walk or run in code (`coded-gait.ts`): `clip` is which, `time` its cycles. */
  readonly coded?: boolean;
}

/** What a character's body is doing at a moment, once an action has set it. */
export interface BodyState {
  rest: Rest;
  restSince: Micros;
  /** On something: its hips are on a seat, not its feet on the ground. */
  seated: boolean;
  /**
   * On something their legs can't hang in front of, such as the middle of a bed: how high above
   * their own origin their feet go, in the scene, and how far they've got there, from 0 to 1.
   */
  footing: { height: number; amount: number } | null;
  layers: Layer[];
  reach: { target: Target | Vec3; hand: Hand | null; weight: number } | null;
  holding: { object: ObjectId; hand: Hand | null }[];
  look: { target: Target; weight: number } | null;
  face: { expression: string; amount: number } | null;
  /** The face before, part way gone, while a new expression comes in. */
  fading: { expression: string; amount: number } | null;
  blink: number;
}

export const freshBody = (): BodyState => ({
  rest: 'stand',
  restSince: 0,
  seated: false,
  footing: null,
  layers: [],
  reach: null,
  holding: [],
  look: null,
  face: null,
  fading: null,
  blink: 0,
});

/**
 * How a bird that walks on the ground flies up in the air (the owner's choice, 25 Dec): with its
 * own `fly`, or in code, its wings spread and beating and its legs trailing.
 */
export type Flight =
  | { readonly own: Gait; readonly legLength: number }
  | {
      readonly own: null;
      readonly legLength: number;
      readonly gait: CodedGait;
      /** Each wing joint's turn from rest with its wings spread (`Shape.wings`). */
      readonly spread: ReadonlyMap<JointName, Quat>;
    };

/** A humanoid's own walk, read from its file, and its own run if it has one. */
export interface OwnWalk {
  readonly walk: HumanClip;
  readonly run: HumanClip | null;
}

interface Pose {
  readonly position: Vec3;
  readonly rotation: Quat;
}

/**
 * What's left out of somebody's pose when somebody else goes by one of their joints, or two people
 * who look at or reach for each other would each wait on the other.
 */
export type LeftOut = 'look' | 'lookAndReach';

/** What the actions need of the timeline and the scene. */
export interface World {
  readonly library: HumanLibrary | null;
  /** A person's body; with any joints that have `moved` where they are. */
  body(object: ObjectId, moved?: Moved | null): Body | null;
  scale(state: ReadonlyMap<ObjectId, { scale: Vec3 }>, object: ObjectId): Vec3;
  ownClip(object: ObjectId, clip: string): number | null;
  /** A model's own clip for walking, running or standing, if it isn't a humanoid. */
  gait(object: ObjectId, gait: GaitName): Gait | null;
  /** An animal's walk in code, if it has legs or wings but no walk clip of its own. */
  coded(object: ObjectId): CodedGait | null;
  /** A humanoid's own walk, if it has one to use (its Backstage entry's `gait: 'own'`). */
  ownWalk(object: ObjectId): OwnWalk | null;
  /** How it flies when it walks up in the air, if it walks on the ground and has wings. */
  flight(object: ObjectId): Flight | null;
  /** Whether it hops when it walks (its Backstage entry's `gait: 'hop'`). */
  hops(object: ObjectId): boolean;
  pose(state: unknown, object: ObjectId): Pose;
  /** Where a target is, and which way it faces. A joint is where it really is at `t` (#1488). */
  targetNow(state: unknown, target: Target, t: Micros, but?: LeftOut): Pose;
  /** The box round a target in the scene's axes. */
  box(state: unknown, target: Target, t: Micros): Box;
  /** Its seat, in its own axes at scale 1, or null if its top isn't where to sit. */
  seat(object: ObjectId): Seat | null;
  /** Where somebody's thighs are as they sit, at scale 1, or null if they've no skin to go by. */
  thighs(object: ObjectId): Thighs | null;
  /** The object's box at scale 1, in its own axes. */
  ownBox(object: ObjectId): Box | null;
  lens(state: unknown): number;
  /** Its class, or null for the camera. */
  classOf(object: ObjectId): StoryClass | null;
  /** The boxes of what stays put, which a walk goes round. */
  obstacles(state: unknown): readonly Box[];
  /** The walkable area, with `extra` metres more round everything than a person needs. */
  navigation(state: unknown, extra: number): Navigation | null;
  ground(): number;
  isObject(target: Target): boolean;
  /**
   * The body of the character a target is, or is a joint of, in the scene, with its arms and
   * legs or without. None for a thing.
   */
  rods(state: unknown, target: Target, t: Micros, limbs?: boolean): readonly Rod[];
  /**
   * Who `object` is hugging, if it reaches for somebody close who reaches for it too (`hug.ts`).
   * Null if it isn't.
   */
  hug(state: unknown, object: ObjectId, target: Target, t: Micros): Hug | null;
  /** How big a character's hand is, at scale 1. Nothing if its model can't say. */
  handSize(object: ObjectId, hand: Hand): HandSize;
  /** An object's place among those of the scene that can walk, in the set-up's order, from 0. */
  mover(object: ObjectId): number;
}

export type Action =
  | {
      kind: 'walk';
      points: readonly Vec3[];
      /** How far along the way each point is, in metres. */
      along: readonly number[];
      total: number;
      startYaw: number;
      yaws: readonly number[];
      endYaw: number | null;
      enter: boolean;
      walkSpeed: number;
      runSpeed: number;
      gait: 'walk' | 'run';
      /** A humanoid's walk and run from the shared library, by its way of going (`WAYS`). */
      clips: { readonly walk: string; readonly run: string };
      body: boolean;
      /**
       * How far into a walk's steps it begins, from 0 to 0.5, by its place among those that can walk:
       * several who set off together aren't in step (S4, 27 Dec).
       */
      ownStep: number;
      /** How long a clip is, in seconds, to begin part-way through it. */
      lengths: { readonly walk: number; readonly run: number };
      /**
       * An animal's own clips, as it isn't a humanoid; null if it has none. A clip with a speed
       * keeps pace with the ground covered; one without plays at its own pace.
       */
      own: { walk: Gait; run: Gait | null } | null;
      /** A hopper's size, as it hops when it walks; null if it doesn't. */
      hop: Hopper | null;
      /** Its height scale: a clip's own speed at scale 1 times this is the pace it keeps. */
      height: number;
      /** Up in the air and flying in code: the timeline beats its wings (`Timeline.airborne`). */
      flies: boolean;
      /**
       * An animal's walk in code, with no clip of its own, and how far a cycle of its steps goes
       * in the scene (null for wings alone, which beat by the clock).
       */
      coded: {
        gait: CodedGait;
        walkStride: number | null;
        runStride: number | null;
        /** Its own run, if it has one but no walk (S4's elephant): it runs with that. */
        ownRun: Gait | null;
      } | null;
    }
  | {
      kind: 'posture';
      clip: string | null;
      length: number;
      rest: Rest;
      seatedDuring: boolean;
      seatedAfter: boolean;
      /** Where the feet go once seated, if not on the ground (`BodyState.footing`). */
      footing: number | null;
      delta: Vec3;
      turns: number;
    }
  | { kind: 'reach'; target: Target; hand: Hand | null; then: 'touch' | 'stay'; length: number }
  | {
      kind: 'pickUp';
      target: ObjectId;
      hand: Hand | null;
      grab: Pose;
      carry: Pose;
      length: number;
    }
  | {
      kind: 'putDown';
      target: ObjectId;
      held: boolean;
      from: Pose;
      place: Pose;
      placeHeld: Pose;
      length: number;
    }
  | {
      kind: 'clip';
      clip: string;
      own: boolean;
      repeat: boolean;
      /** It starts out of sight (appearing), so it comes in at once, not fading from the last pose. */
      entrance: boolean;
      length: number;
    }
  | { kind: 'gesture'; clip: string; length: number }
  | {
      kind: 'expression';
      expression: string;
      /** The face it changes from, which fades out as the new one comes in. */
      previous: { expression: string; amount: number } | null;
      length: number;
    }
  | { kind: 'lookAt'; target: Target | null; previous: Target | null; length: number };

/** What a walk is, once it's worked out. */
export type Walking = Extract<Action, { kind: 'walk' }>;

/** Those who go somewhere with steps, wingbeats or strokes of their own. */
const WALKERS: readonly StoryClass[] = ['Biped', 'Quadruped', 'Flyer', 'Swimmer', 'Slitherer'];

type ActionCommand = Extract<
  StageCommand,
  {
    kind:
      | 'walk'
      | 'enter'
      | 'posture'
      | 'reach'
      | 'pickUp'
      | 'putDown'
      | 'clip'
      | 'gesture'
      | 'expression'
      | 'lookAt';
  }
>;

export const ACTION_KINDS: readonly ActionCommand['kind'][] = [
  'walk',
  'enter',
  'posture',
  'reach',
  'pickUp',
  'putDown',
  'clip',
  'gesture',
  'expression',
  'lookAt',
];

export const isAction = (c: { kind: string }): c is ActionCommand =>
  (ACTION_KINDS as readonly string[]).includes(c.kind);

const yawTurn = (yaw: number) => axisTurns(UP, yaw);
const shortest = (d: number) => d - Math.round(d);
const flat = (p: Vec3, y: number) => v(p.x, y, p.z);
const centre = (b: Box) => scale(add(b.min, b.max), 0.5);

/** The pose that puts something at `pose` when it's carried by `carrier`. */
function relativeTo(carrier: Pose, pose: Pose): Pose {
  const back = conjugate(carrier.rotation);
  return {
    position: rotate(back, sub(pose.position, carrier.position)),
    rotation: mul(back, pose.rotation),
  };
}

const lerpPose = (a: Pose, b: Pose, p: number): Pose => ({
  position: add(a.position, scale(sub(b.position, a.position), p)),
  rotation: slerp(a.rotation, b.rotation, p),
});

/** A humanoid's clip: its own walk or run, or one from the shared library. */
function humanClip(world: World, object: ObjectId, clip: string): HumanClip | undefined {
  const own = world.ownWalk(object);
  if (own?.walk.name === clip) return own.walk;
  if (own?.run?.name === clip) return own.run;
  return world.library?.get(clip);
}

/** A clip's length in seconds, from the shared library. */
function lengthOf(world: World, clip: string): number {
  return world.library?.get(clip)?.duration ?? 0;
}

/**
 * How long a posture's clip takes to come in, in seconds: from standing, the arms come from beside
 * the body to where the clip begins; from sitting or lying, it begins as they are.
 */
const FROM_STANDING = 0.3;
const FROM_REST = 0.15;
/** How far from a thing's nearest side a person stops, in metres. */
const STEP = 0.35;
/** How far past the picture's edge a walk out of it ends, at least, in metres. */
const PAST_EDGE = 1.5;

/**
 * How far an animal's nose is ahead of its middle, and its tail behind, in metres. A person stands
 * over their middle, so theirs is 0.
 */
function reaches(
  world: World,
  state: unknown,
  object: ObjectId,
): { ahead: number; behind: number } {
  const box = world.body(object) ? null : world.ownBox(object);
  if (!box) return { ahead: 0, behind: 0 };
  const long = Math.abs(world.scale(state as ReadonlyMap<ObjectId, { scale: Vec3 }>, object).z);
  return { ahead: Math.max(0, box.max.z) * long, behind: Math.max(0, -box.min.z) * long };
}

/** Where a walk to `to` stops: in front of a thing, on a marker or a point, or out of the picture. */
function destination(
  world: World,
  state: unknown,
  c: Extract<ActionCommand, { kind: 'walk' }>,
  from: Vec3,
): { to: Vec3; face: Vec3 | null } {
  const to = c.to;
  if (typeof to === 'object' && 'edge' in to)
    return { to: edgePoint(world, state, c.object, to.edge, from), face: null };
  const pose = world.targetNow(state, to, c.start);
  if (typeof to === 'string' && !world.isObject(to))
    return { to: flat(pose.position, from.y), face: null };
  // A thing: the nearest point to the walker of its footprint, a step out from it. A long animal
  // stops further out, its nose just short of the thing.
  const box = world.box(state, to, c.start);
  const { ahead } = reaches(world, state, c.object);
  const step = Math.max(STEP, ahead + Math.min(0.15, ahead / 4));
  const clamp = (x: number, low: number, high: number) =>
    Math.min(Math.max(x, low - step), high + step);
  const at = v(clamp(from.x, box.min.x, box.max.x), from.y, clamp(from.z, box.min.z, box.max.z));
  const middle = flat(centre(box), from.y);
  return {
    to: typeof to === 'string' ? at : beside(world, state, to, c.start, at, middle),
    face: middle,
  };
}

/**
 * Where to stop by a joint without standing in whoever it belongs to: `at`, or else the nearest
 * clear place as far round the joint. So a walk to the head of somebody lying down stops beside
 * them, whichever way it came. If nowhere is clear, `at`.
 */
function beside(
  world: World,
  state: unknown,
  target: Target,
  t: Micros,
  at: Vec3,
  middle: Vec3,
): Vec3 {
  const rods = world.rods(state, target, t, true);
  const level = (p: Vec3) => flat(p, 0);
  const clear = (p: Vec3) =>
    rods.every((r) => {
      const [a, b] = [level(r.from), level(r.to)];
      const along = sub(b, a);
      const k = dot(sub(level(p), a), along) / Math.max(1e-9, dot(along, along));
      const near = add(a, scale(along, Math.max(0, Math.min(1, k))));
      return length(sub(level(p), near)) >= r.skin + 0.8 * WALKER.radius;
    });
  const out = sub(at, middle);
  const round = (n: number) => add(middle, rotate(axisTurns(v(0, 1, 0), n / 24), out));
  for (let n = 0; n <= 12; n++)
    for (const p of [round(n), round(-n)]) if (clear(p)) return n === 0 ? at : p;
  return at;
}

/**
 * A point on the ground out of the picture past one of its edges, as the camera sees it now: far
 * enough past for the whole of a long animal, whichever way it faces.
 */
function edgePoint(world: World, state: unknown, object: ObjectId, edge: string, from: Vec3): Vec3 {
  const { ahead: nose, behind: tail } = reaches(world, state, object);
  const past = Math.max(PAST_EDGE, Math.max(nose, tail) + 0.3);
  const camera = world.pose(state, CAMERA);
  const forward = flat(rotate(camera.rotation, v(0, 0, 1)), 0);
  const n = Math.hypot(forward.x, forward.z) || 1;
  const ahead = v(forward.x / n, 0, forward.z / n);
  // +X is the picture's left (spec 02, Directions).
  const left = v(ahead.z, 0, -ahead.x);
  const d = Math.max(
    1,
    (from.x - camera.position.x) * ahead.x + (from.z - camera.position.z) * ahead.z,
  );
  const half = Math.tan(Math.PI * world.lens(state)) * d * ASPECT;
  const base = add(flat(camera.position, from.y), scale(ahead, d));
  switch (edge) {
    case 'left':
      return add(base, scale(left, half + past));
    case 'right':
      return add(base, scale(left, -(half + past)));
    case 'back':
      return add(base, scale(ahead, 15));
    default:
      // Towards the camera and past it.
      return add(flat(camera.position, from.y), scale(ahead, -past));
  }
}

/** The way from `from` to `to`, on the level it starts on (`walk-way.ts`). */
function walkWay(world: World, state: unknown, object: ObjectId, from: Vec3, to: Vec3): Vec3[] {
  const ground: Ground = {
    obstacles: () => world.obstacles(state),
    navigation: (extra) => world.navigation(state, extra),
  };
  const cls = world.classOf(object);
  if (cls === null || cls === 'Biped') return personWay(ground, from, to);
  const size = world.scale(state as ReadonlyMap<ObjectId, { scale: Vec3 }>, object);
  if (!GO_ROUND.includes(cls) || inTheAir(world, object, cls, from, size.y))
    return [from, flat(to, from.y)];
  return animalWay(ground, from, to, extraRoom(world.ownBox(object), size));
}

/** Whether a bird, or a dragon, at `at` is up in the air, so it goes over things. */
function inTheAir(world: World, object: ObjectId, cls: StoryClass, at: Vec3, height: number) {
  if (world.hops(object)) return false;
  const up = at.y - world.ground();
  const flight = world.flight(object);
  // One whose wings beat wherever it goes has no flight of its own: off the ground, it's flying.
  return flight ? up > flight.legLength * height : cls === 'Flyer' && up > WALKER.climb;
}

function speeds(
  world: World,
  object: ObjectId,
  body: Body | null,
  height: number,
  clips: { readonly walk: string; readonly run: string } = WAYS.usual,
) {
  if (!body) {
    // An animal walks as fast as its own clip carries it, if that can be told.
    const walk = world.gait(object, 'walk');
    const run = world.gait(object, 'run');
    // With no walk of its own, one in code goes as fast as its legs are long.
    const coded = walk ? null : world.coded(object);
    const codedWalk = coded ? codedSpeed(coded, 'walk') : null;
    // Up to the floor, but the clip that plays no faster than MAX_SPEED_UP times its own pace.
    const raised = (natural: number, clip: number, floor: number) =>
      Math.max(natural, Math.min(floor, MAX_SPEED_UP * clip));
    const floored = (walkSpeed: number, runSpeed: number, runClip: number) => ({
      walkSpeed: raised(walkSpeed, walkSpeed, ANIMAL_WALK_FLOOR),
      runSpeed: raised(runSpeed, runClip, ANIMAL_RUN_FLOOR),
    });
    if (coded && codedWalk) {
      const runSpeed = (run?.speed ?? codedSpeed(coded, 'run')!) * height;
      return floored(codedWalk * height, runSpeed, runSpeed);
    }
    if (!walk && !world.hops(object)) return { walkSpeed: PLAIN_WALK, runSpeed: PLAIN_RUN };
    if (!walk?.speed) {
      // Its stride can't be measured (prop only), its clip is a waddle (`WADDLE`, the owner's
      // choice, 4 Dec) or it hops: a pace for legs half its height (the owner's choice, 20 Nov),
      // not a person's. Its clip plays at its own pace, so no cap.
      const box = world.ownBox(object);
      const legs = box ? (box.max.y - box.min.y) * LEG_SHARE : 0;
      if (!(legs > 0)) return { walkSpeed: PLAIN_WALK, runSpeed: PLAIN_RUN };
      return {
        walkSpeed: Math.max(ANIMAL_WALK_FLOOR, legPace(legs, 'walk') * height),
        runSpeed: Math.max(
          ANIMAL_RUN_FLOOR,
          run?.speed ? run.speed * height : legPace(legs, 'run') * height,
        ),
      };
    }
    const walkSpeed = walk.speed * height;
    // Without a run of its own, it runs with its walk's clip, faster.
    return run?.speed
      ? floored(walkSpeed, run.speed * height, run.speed * height)
      : floored(walkSpeed, walkSpeed * (PLAIN_RUN / PLAIN_WALK), walkSpeed);
  }
  const walk = humanClip(world, object, clips.walk)?.speed;
  const run = humanClip(world, object, clips.run)?.speed;
  if (!body || !walk || !run) return { walkSpeed: PLAIN_WALK, runSpeed: PLAIN_RUN };
  const h = body.hipsHeight * height;
  // A walk of its own could outpace the shared run, and a run must be the faster.
  const own = clips.walk === world.ownWalk(object)?.walk.name;
  return { walkSpeed: walk * h, runSpeed: (own ? Math.max(run, walk * 1.2) : run) * h };
}

function walkAction(
  world: World,
  state: unknown,
  object: ObjectId,
  here: Pose,
  points: Vec3[],
  face: Vec3 | null,
  gait: 'walk' | 'run',
  enter: boolean,
  way: Way = 'usual',
): Walking {
  const body = world.body(object);
  // Only a person has the shared library's ways of going; anything else goes as it usually does.
  const own = body && way === 'usual' ? world.ownWalk(object) : null;
  const how = own
    ? { ...WAYS.usual, walk: own.walk.name, run: own.run?.name ?? WAYS.usual.run }
    : body
      ? WAYS[way]
      : WAYS.usual;
  const along = [0];
  const yaws: number[] = [];
  for (let i = 1; i < points.length; i++) {
    const d = sub(points[i]!, points[i - 1]!);
    along.push(along[i - 1]! + Math.hypot(d.x, d.z));
    yaws.push(Math.atan2(d.x, d.z) / (2 * Math.PI) + how.facing);
  }
  const total = along[along.length - 1]!;
  const end = points[points.length - 1]!;
  const endYaw = face ? Math.atan2(face.x - end.x, face.z - end.z) / (2 * Math.PI) : null;
  const height = world.scale(state as ReadonlyMap<ObjectId, { scale: Vec3 }>, object).y;
  // Higher above the ground than its legs are long, a bird flies there instead of walking.
  const wings = body || world.hops(object) ? null : world.flight(object);
  const flight =
    wings && here.position.y - world.ground() > wings.legLength * height ? wings : null;
  const ownWalk = body ? null : world.gait(object, 'walk');
  const ownRun = body ? null : world.gait(object, 'run');
  const length = (clip: string) =>
    (body ? humanClip(world, object, clip)?.duration : world.ownClip(object, clip)) ?? 0;
  const coded = body || ownWalk ? null : world.coded(object);
  const stride = (gait: 'walk' | 'run') => {
    const s = coded && codedStride(coded, gait);
    return s ? s * height : null;
  };
  const pace = speeds(world, object, body, height, how);
  return {
    kind: 'walk',
    points,
    along,
    total,
    startYaw: heading(here.rotation),
    yaws,
    endYaw,
    enter,
    gait,
    clips: { walk: how.walk, run: how.run },
    body: body !== null,
    ownStep: ownStep(world.mover(object)),
    lengths: {
      walk: length(ownWalk?.clip ?? how.walk),
      run: length((ownRun ?? ownWalk)?.clip ?? how.run),
    },
    own: ownWalk ? { walk: ownWalk, run: ownRun } : null,
    hop: hopSize(world, state, object, body, height),
    coded: coded
      ? {
          gait: coded,
          walkStride: stride('walk'),
          runStride: stride('run'),
          ownRun,
        }
      : null,
    height,
    flies: flight?.own === null,
    ...(flight ? flying(flight, pace) : pace),
  };
}

/**
 * How somebody walks `total` metres along a track: at their own pace, and running if they're taken
 * faster than that. Null for what doesn't walk: a thing, a light or the camera.
 */
export function trackWalk(
  world: World,
  state: ReadonlyMap<ObjectId, { scale: Vec3 }>,
  object: ObjectId,
  here: Pose,
  total: number,
): Walking | null {
  const cls = world.classOf(object);
  if (cls === null || !(WALKERS as readonly string[]).includes(cls)) return null;
  const end = add(here.position, v(0, 0, total));
  return walkAction(world, state, object, here, [here.position, end], null, 'run', false);
}

/** Somebody's steps while they're steered: a walk's, and for a person a walk backwards. */
export interface SteeredWalk {
  readonly walk: Walking;
  readonly back: { readonly clip: string; readonly speed: number; readonly length: number } | null;
}

/** How somebody steps when they're steered (spec 22, section 5.2). Null for what doesn't walk. */
export function steeredWalk(
  world: World,
  state: ReadonlyMap<ObjectId, { scale: Vec3 }>,
  object: ObjectId,
  here: Pose,
): SteeredWalk | null {
  const walk = trackWalk(world, state, object, here, 1);
  if (!walk) return null;
  const body = world.body(object);
  if (!body) {
    // A fish, or a bird higher up than its legs are long, swims or flies with its own clip of it.
    const move = world.gait(object, 'move');
    const box = world.ownBox(object);
    const legs = world.flight(object)?.legLength ?? (box ? (box.max.y - box.min.y) * LEG_SHARE : 0);
    const high = here.position.y - world.ground() > legs * walk.height;
    if (!move || !(world.classOf(object) === 'Swimmer' || high)) return { walk, back: null };
    const lengths = { ...walk.lengths, walk: world.ownClip(object, move.clip) ?? 0 };
    return { walk: { ...walk, own: { walk: move, run: null }, hop: null, lengths }, back: null };
  }
  const clip = WAYS.backwards.walk;
  const speed = speeds(world, object, body, walk.height, WAYS.backwards).walkSpeed;
  return { walk, back: { clip, speed, length: humanClip(world, object, clip)?.duration ?? 0 } };
}

/** Works an action out from the scene as it starts. `here` is the object's pose in the scene. */
export function resolveAction(
  world: World,
  c: ActionCommand,
  state: ReadonlyMap<
    ObjectId,
    { body: BodyState | null; vehicle: ObjectId | null; scale: Vec3; moved: Moved | null }
  >,
  here: Pose,
): Action {
  const self = state.get(c.object)!;
  const was = self.body ?? freshBody();
  const body = world.body(c.object, self.moved);
  const size = self.scale;
  const ground = world.ground();
  switch (c.kind) {
    case 'walk': {
      const { to, face } = destination(world, state, c, here.position);
      return walkAction(
        world,
        state,
        c.object,
        here,
        walkWay(world, state, c.object, here.position, to),
        face,
        c.gait,
        false,
        wayOf(c),
      );
    }
    case 'enter': {
      const start = edgePoint(world, state, c.object, c.from, here.position);
      return walkAction(
        world,
        state,
        c.object,
        here,
        walkWay(world, state, c.object, start, here.position),
        null,
        c.gait,
        true,
        wayOf(c),
      );
    }
    case 'posture':
      return postureAction(world, c, state, here, was, body, size, ground);
    case 'reach': {
      const near = body
        ? body.nearerHand(
            toModel(here, size, pointOf(world, state, c.target, here.position, c.start)),
          )
        : null;
      // With its free hand, or what it holds would be left in the air.
      const full = (h: Hand) => was.holding.some((held) => (held.hand ?? 'right') === h);
      const other = near === 'left' ? 'right' : 'left';
      const hand = near && full(near) && !full(other) ? other : near;
      return {
        kind: 'reach',
        target: c.target,
        hand,
        then: c.then,
        length: c.then === 'touch' ? 1.2 : 0.8,
      };
    }
    case 'pickUp': {
      const target = world.pose(state, c.target);
      const hand = body ? body.nearerHand(toModel(here, size, target.position)) : null;
      const grab = relativeTo(here, target);
      return {
        kind: 'pickUp',
        target: c.target,
        hand,
        grab,
        carry: carryPose(
          world,
          c.object,
          c.target,
          body,
          size,
          hand,
          grab.rotation,
          world.scale(state, c.target),
        ),
        length: lengthOf(world, 'pickUp') || 1.3,
      };
    }
    case 'putDown': {
      const thing = state.get(c.target)!;
      const target = world.pose(state, c.target);
      const held = thing.vehicle === c.object;
      const front = (body ? body.hipsHeight * 1.1 : 0.5) * size.z;
      const spot = add(here.position, rotate(here.rotation, v(0, 0, front)));
      const own = world.ownBox(c.target);
      const lift = own ? -own.min.y * thing.scale.y : 0;
      const place = { position: v(spot.x, ground + lift, spot.z), rotation: target.rotation };
      return {
        kind: 'putDown',
        target: c.target,
        held,
        from: relativeTo(here, target),
        place,
        placeHeld: relativeTo(here, place),
        length: lengthOf(world, 'pickUp') || 1.3,
      };
    }
    case 'clip': {
      const own = world.ownClip(c.object, c.clip);
      // Repeating, a loop goes round at its own pace for the command's time (S6's `repeat`).
      const repeat = c.repeat === true;
      if (own !== null)
        return { kind: 'clip', clip: c.clip, own: true, repeat, entrance: false, length: own };
      const entrance = world.library?.get(c.clip)?.entrance === true;
      return {
        kind: 'clip',
        clip: c.clip,
        own: false,
        repeat,
        entrance,
        length: lengthOf(world, c.clip),
      };
    }
    case 'gesture':
      return { kind: 'gesture', clip: c.gesture, length: lengthOf(world, c.gesture) };
    case 'expression':
      return {
        kind: 'expression',
        expression: c.expression,
        previous: was.face,
        length: c.expression === 'blink' ? 0.25 : 0.3,
      };
    case 'lookAt':
      return { kind: 'lookAt', target: c.target, previous: was.look?.target ?? null, length: 0.5 };
  }
}

/** Where a target is to reach for: the nearest point of a thing, or a marker's or joint's place. */
function pointOf(world: World, state: unknown, target: Target | Vec3, near: Vec3, t: Micros): Vec3 {
  if (typeof target === 'object' && 'x' in target) return target;
  if (typeof target === 'string' && world.isObject(target)) {
    const box = world.box(state, target, t);
    const clamp = (x: number, low: number, high: number) => Math.min(Math.max(x, low), high);
    return v(
      clamp(near.x, box.min.x, box.max.x),
      clamp(near.y, box.min.y, box.max.y),
      clamp(near.z, box.min.z, box.max.z),
    );
  }
  return world.targetNow(state, target, t, 'lookAndReach').position;
}

const toModel = (pose: Pose, size: Vec3, p: Vec3): Vec3 => {
  const local = rotate(conjugate(pose.rotation), sub(p, pose.position));
  return v(local.x / size.x, local.y / size.y, local.z / size.z);
};

/** Where a held thing goes, relative to its holder: in front of its chest, on the hand's side. */
function carryPose(
  world: World,
  holder: ObjectId,
  thing: ObjectId,
  body: Body | null,
  size: Vec3,
  hand: Hand | null,
  turn: Quat,
  thingSize: Vec3,
): Pose {
  const own = world.ownBox(thing);
  const middle = own ? centre(own) : v(0, 0, 0);
  const holderBox = world.ownBox(holder);
  const h = body ? body.hipsHeight : holderBox ? (holderBox.max.y - holderBox.min.y) * 0.5 : 0.5;
  const side = hand === 'right' ? -1 : 1;
  const at = v(side * 0.2 * h * size.x, 1.25 * h * size.y, 0.6 * h * size.z);
  const offset = rotate(
    turn,
    v(middle.x * thingSize.x, middle.y * thingSize.y, middle.z * thingSize.z),
  );
  return { position: sub(at, offset), rotation: turn };
}

/** The middle of a thing's seat, in the scene, and how far in front of that it ends, if it does. */
function seatFor(world: World, state: Parameters<World['scale']>[0], on: Target, t: Micros) {
  const box = world.box(state, on, t);
  const middle = centre(box);
  const thing = world.isObject(on) ? (on as ObjectId) : null;
  const own = thing && world.ownBox(thing);
  const seat = own && world.seat(thing);
  if (!seat || !own)
    return { at: v(middle.x, guessedSeat(box), middle.z), edge: null, found: false };
  const { position, rotation } = world.pose(state, thing!);
  const size = world.scale(state, thing!);
  const { y } = add(position, rotate(rotation, times({ ...centre(own), y: seat.height }, size)));
  const edge = seat.edge === null ? null : seat.edge * size.z;
  return { at: { ...middle, y }, edge, found: true };
}

function postureAction(
  world: World,
  c: Extract<ActionCommand, { kind: 'posture' }>,
  state: Parameters<World['scale']>[0],
  here: Pose,
  was: BodyState,
  body: Body | null,
  size: Vec3,
  ground: number,
): Action {
  const still = { delta: v(0, 0, 0), turns: 0 };
  const clipped = (
    clip: string | null,
    rest: Rest,
    extra: Partial<Action & { kind: 'posture' }> = {},
  ) =>
    ({
      kind: 'posture',
      clip,
      length: clip ? lengthOf(world, clip) || 1 : 0,
      rest,
      seatedDuring: false,
      seatedAfter: false,
      footing: null,
      ...still,
      ...extra,
    }) as Action;
  switch (c.posture) {
    case 'sit': {
      if (!c.on) return clipped('sitDownOnFloor', 'sitFloor');
      const seat = seatFor(world, state, c.on, c.start);
      const facing = world.isObject(c.on)
        ? heading(world.targetNow(state, c.on, c.start).rotation)
        : heading(here.rotation);
      const turn = yawTurn(facing);
      const end = world.library?.get('sitDown');
      const hips = body && end ? end.keys[end.keys.length - 1]!.pose.hips : v(0, 0, 0);
      const h = body ? body.hipsHeight : 0;
      // The underside of the thighs lands on the seat, with the middle of the hips above it.
      const { under, thigh } = (seat.found && body && world.thighs(c.object)) || NO_THIGHS;
      const inModel = v(
        hips.x * h * size.x,
        (h + hips.y * h - under) * size.y,
        hips.z * h * size.z,
      );
      // Somebody small, or on a table, sits further forward, so their legs hang in front of it: as
      // far as their knees, or for somebody very round, as far as they stick out in front.
      const front = world.ownBox(c.object)?.max.z ?? 0;
      const forward = seat.found ? forwardOnSeat(seat.edge, Math.max(thigh, front) * size.z) : 0;
      const root = add(seat.at, rotate(turn, sub(v(0, 0, forward ?? 0), inModel)));
      return clipped('sitDown', 'sit', {
        delta: sub(root, here.position),
        turns: shortest(facing - heading(here.rotation)),
        seatedDuring: true,
        seatedAfter: true,
        footing: forward === null ? seat.at.y - root.y : null,
      });
    }
    case 'lie':
      return clipped('lieDown', 'lie');
    case 'fall':
      return clipped('fall', 'lie');
    case 'stand': {
      const clip =
        was.rest === 'sit'
          ? 'standUpFromSitting'
          : was.rest === 'sitFloor'
            ? 'standUpFromFloor'
            : was.rest === 'lie'
              ? 'standUpFromLying'
              : null;
      // Off a seat, back down to the ground in front of it.
      const down = was.seated ? v(0, ground - here.position.y, 0) : v(0, 0, 0);
      return clipped(clip, 'stand', { delta: down, seatedDuring: was.seated });
    }
  }
}

/**
 * A walk that's flown: with the bird's own `fly` if it has one, and at least as fast as anything
 * with wings and no legs goes.
 */
const flying = (flight: Flight, pace: { walkSpeed: number; runSpeed: number }) => ({
  own: flight.own ? { walk: flight.own, run: null } : null,
  walkSpeed: Math.max(PLAIN_WALK, pace.walkSpeed),
  runSpeed: Math.max(PLAIN_RUN, pace.runSpeed),
});

/** Where somebody's feet go as they sit down, `amount` of the way there. */
const footing = (a: Action & { kind: 'posture' }, amount: number): BodyState['footing'] =>
  a.footing === null ? null : { height: a.footing, amount };

/** How long an action takes at its own pace, in seconds. */
export function naturalLength(a: Action): number {
  switch (a.kind) {
    case 'walk':
      return a.total / (a.gait === 'run' ? a.runSpeed : a.walkSpeed);
    default:
      return a.length;
  }
}

/** How much of a clip shows near the ends of its command: it comes in and goes out. */
function faded(elapsed: number, duration: number): number {
  if (duration <= 0) return 0;
  return Math.min(1, elapsed / FADE, (duration - elapsed) / FADE);
}

/** A hopper's height, and how far it reaches ahead of its middle and behind, in metres. */
interface Hopper {
  readonly height: number;
  readonly ahead: number;
  readonly behind: number;
}

/** A hopper's size, if it hops when it walks: no humanoid does. */
function hopSize(
  world: World,
  state: unknown,
  object: ObjectId,
  body: Body | null,
  height: number,
): Hopper | null {
  if (body || !world.hops(object)) return null;
  const box = world.ownBox(object);
  const size = box ? (box.max.y - box.min.y) * height : 0;
  return size > 0 ? { height: size, ...reaches(world, state, object) } : null;
}

/**
 * A hopper `d` metres along its walk, `run` of the way to running: up in an arc for `HOP_AIR` of
 * each hop, its nose tipping up as it leaves and down as it lands, then down for the rest.
 * `moving` eases the hops in and out with the walk. Walking and running hops each count from the
 * distance gone, and blend, as the walk in code's steps do, so easing into a run doesn't jump
 * (S4's review of #572). A whole number of each fits the walk's `total`, so it lands as it ends;
 * steered, nobody knows how far it will go (`total` is null), and `moving` brings it down.
 */
function hopAt(
  s: Mutable,
  hopper: Hopper,
  d: number,
  total: number | null,
  run: number,
  moving: number,
): void {
  const size = hopper.height;
  let up = 0;
  let tip = 0;
  for (const [hop, weight] of [
    [HOP.walk, 1 - run],
    [HOP.run, run],
  ] as const) {
    if (weight <= 0) continue;
    const own = hop.length * size;
    const length = total === null ? own : total / Math.max(1, Math.round(total / own));
    const c = d / length;
    const u = (c - Math.floor(c)) / HOP_AIR;
    if (u >= 1) continue;
    up += hop.rise * size * 4 * u * (1 - u) * weight;
    tip += (1 - 2 * u) * weight;
  }
  if (up === 0 && tip === 0) return;
  s.position = add(s.position, v(0, up * moving, 0));
  // About its own across axis: a negative turn about x lifts its nose (+Z) (`math.ts`).
  // No further than its height leaves room for: a long tail, or its feet, would go into the ground.
  const reach = tip > 0 ? hopper.behind : hopper.ahead;
  const room = reach > 0 ? Math.asin(Math.min(1, (up * moving) / reach)) : Infinity;
  const turn = -Math.sign(tip) * Math.min(HOP_TIP * moving * Math.abs(tip), room);
  s.rotation = mul(s.rotation, { x: Math.sin(turn / 2), y: 0, z: 0, w: Math.cos(turn / 2) });
}

/** Where along a walk's way a distance is, and which way the walker faces there. */
function along(a: Extract<Action, { kind: 'walk' }>, d: number): { at: Vec3; yaw: number } {
  const { points, along: at, yaws } = a;
  if (points.length < 2 || a.total <= 0) return { at: points[0]!, yaw: a.startYaw };
  let i = 0;
  while (i < yaws.length - 1 && at[i + 1]! < d) i++;
  const span = at[i + 1]! - at[i]!;
  const into = Math.max(0, d - at[i]!);
  const p = span > 0 ? Math.min(1, into / span) : 1;
  const point = add(points[i]!, scale(sub(points[i + 1]!, points[i]!), p));
  const before = i === 0 ? (a.enter ? yaws[0]! : a.startYaw) : yaws[i - 1]!;
  let yaw =
    before +
    shortest(yaws[i]! - before) * Math.min(1, into / Math.min(TURNING, span / 2 || TURNING));
  if (a.endYaw !== null) {
    const left = a.total - d;
    if (left < TURNING) yaw += shortest(a.endYaw - yaw) * (1 - left / TURNING);
  }
  return { at: point, yaw };
}

interface Mutable {
  position: Vec3;
  rotation: Quat;
  vehicle: ObjectId | null;
  body: BodyState | null;
}

/**
 * Somebody's steps at a moment of going somewhere, the command `p` of the way done (eased): a walk's,
 * or along a track. They keep pace with the ground covered.
 */
export function steps(s: Mutable, a: Walking, p: number, t: Micros, c: StageCommand): void {
  const duration = c.duration / SECOND;
  if (!(a.body || a.own || a.coded || a.hop) || duration <= 0) return;
  const elapsed = (t - c.start) / SECOND;
  const x = Math.min(1, (t - c.start) / c.duration);
  const d = a.total * p;
  const body = (s.body ??= freshBody());
  // How fast it's going now, from how the command eases.
  const e = 1e-3;
  const slope =
    (ease(c.style, Math.min(1, x + e)) - ease(c.style, Math.max(0, x - e))) /
    (Math.min(1, x + e) - Math.max(0, x - e));
  const speed = (a.total * slope) / duration;
  const run =
    a.gait === 'run'
      ? Math.min(1, Math.max(0, (speed - a.walkSpeed) / (a.runSpeed - a.walkSpeed)))
      : 0;
  const moving = Math.min(1, speed / (0.3 * a.walkSpeed));
  if (a.flies) return;
  if (a.hop) {
    hopAt(s, a.hop, d, a.total, run, moving);
    return;
  }
  if (a.own) {
    ownGaitLayers(body.layers, a.own, { d, elapsed, run, moving }, a);
    return;
  }
  if (a.coded) {
    codedLayers(body.layers, a.coded, { d, elapsed, run, moving }, a);
    return;
  }
  body.layers.push({
    clip: a.clips.walk,
    time: a.ownStep * a.lengths.walk + d / a.walkSpeed,
    weight: moving * (1 - run),
    whole: true,
    own: false,
  });
  if (run > 0)
    body.layers.push({
      clip: a.clips.run,
      time: a.ownStep * a.lengths.run + d / a.runSpeed,
      weight: moving * run,
      whole: true,
      own: false,
    });
}

/**
 * Somebody's steps while they're steered, or as they come to a stop. They go under anything else
 * their body is doing, so a jump still shows. Sitting or lying down, they have none.
 */
export function steeredSteps(s: Mutable, { walk: a, back }: SteeredWalk, went: Gone): void {
  if (!(a.body || a.own || a.coded || a.hop) || a.flies) return;
  // They may go on for long at a speed between the two, where a walk mixed with a run would be out
  // of step. So it's a walk up to halfway, and a run past it.
  const halfway = (a.walkSpeed + a.runSpeed) / 2;
  const steps = (speed: number) => Math.min(1, Math.abs(speed) / (0.3 * a.walkSpeed));
  const moving = Math.min(1, went.lately(steps));
  if (moving < 1e-9) return;
  const body = (s.body ??= freshBody());
  if (body.rest !== 'stand') return;
  // An animal goes backwards with its steps the other way round.
  const d = went.ahead - went.back;
  const run = went.lately((v) => (Math.abs(v) > halfway ? steps(v) : 0)) / moving;
  if (a.hop) {
    hopAt(s, a.hop, d, null, run, moving);
    return;
  }
  if (!a.body) {
    const busy = body.layers.reduce((sum, l) => sum + (l.whole ? l.weight : 0), 0);
    const at = { d, elapsed: went.moving, run, moving: moving * Math.max(0, 1 - busy) };
    if (a.own) ownGaitLayers(body.layers, a.own, at, a);
    else if (a.coded) codedLayers(body.layers, a.coded, at, a);
    return;
  }
  const running = went.lately((v) => (v > halfway ? steps(v) : 0));
  const backing = went.lately((v) => (v < 0 ? steps(v) : 0));
  const time = (length: number, metres: number, speed: number) =>
    a.ownStep * length + metres / speed;
  const shares = [
    {
      clip: a.clips.walk,
      time: time(a.lengths.walk, went.ahead, a.walkSpeed),
      share: moving - running - backing,
    },
    {
      clip: a.clips.run,
      time: time(a.lengths.run, went.ahead, a.runSpeed),
      share: running,
    },
    {
      clip: back?.clip ?? a.clips.walk,
      time: back ? time(back.length, went.back, back.speed) : 0,
      share: backing,
    },
  ];
  // Each goes over the ones before, so a later one's share comes off what they had.
  let left = 1;
  const layers: Layer[] = [];
  for (const { clip, time, share } of shares.reverse()) {
    if (share > 1e-9)
      layers.unshift({ clip, time, weight: Math.min(1, share / left), whole: true, own: false });
    left -= share;
  }
  body.layers.unshift(...layers);
}

/**
 * Whether `vehicle` rides on `object`, itself or on something else, so `object` can't ride on it.
 * What a ride or a hold means is worked out as it starts, and by its end another may have changed that.
 */
export function carries(
  state: ReadonlyMap<ObjectId, { readonly vehicle: ObjectId | null }>,
  object: ObjectId,
  vehicle: ObjectId | null,
): boolean {
  for (let ride = vehicle; ride !== null; ride = state.get(ride)!.vehicle)
    if (ride === object) return true;
  return false;
}

/**
 * Applies an action `t` into the scene, the command `p` of the way done (eased). Picking up and
 * putting down also move the thing held, which rides its holder as on a vehicle.
 */
export function applyAction(
  s: Mutable,
  a: Action,
  p: number,
  t: Micros,
  c: StageCommand,
  others: ReadonlyMap<ObjectId, Mutable>,
): void {
  const elapsed = (t - c.start) / SECOND;
  const duration = c.duration / SECOND;
  const x = c.duration === 0 ? 1 : Math.min(1, (t - c.start) / c.duration);
  const going = t < c.start + c.duration;
  const body = (s.body ??= freshBody());
  switch (a.kind) {
    case 'walk': {
      const d = a.total * p;
      const { at, yaw } = along(a, d);
      const from = a.enter ? a.points[a.points.length - 1]! : a.points[0]!;
      s.position = add(s.position, sub(at, from));
      s.rotation = mul(yawTurn(shortest(yaw - a.startYaw)), s.rotation);
      if (going) steps(s, a, p, t, c);
      return;
    }
    case 'posture': {
      s.position = add(s.position, scale(a.delta, p));
      if (a.turns) s.rotation = mul(yawTurn(a.turns * p), s.rotation);
      body.reach = null;
      if (going) {
        body.seated = a.seatedDuring;
        if (a.seatedAfter) body.footing = footing(a, p);
        else if (body.footing) body.footing = { ...body.footing, amount: 1 - p };
        const fade = body.rest === 'stand' ? FROM_STANDING : FROM_REST;
        if (a.clip)
          body.layers.push({
            clip: a.clip,
            time: x * a.length,
            weight: Math.min(1, elapsed / Math.min(fade, duration / 3)),
            whole: true,
            own: false,
          });
      } else {
        // Standing up when already standing changes nothing, so there's nothing to come in from.
        if (a.clip || body.rest !== a.rest) body.restSince = c.start + c.duration;
        body.rest = a.rest;
        body.seated = a.seatedAfter;
        body.footing = footing(a, 1);
      }
      return;
    }
    case 'reach': {
      const w =
        a.then === 'touch'
          ? x < 0.5
            ? ease('beginAndEndGently', 2 * x)
            : ease('beginAndEndGently', 2 - 2 * x)
          : p;
      body.reach =
        a.then === 'touch' && !going ? null : { target: a.target, hand: a.hand, weight: w };
      return;
    }
    case 'pickUp': {
      const thing = others.get(a.target);
      if (going)
        body.layers.push({
          clip: 'pickUp',
          time: x * a.length,
          weight: faded(elapsed, duration),
          whole: true,
          own: false,
        });
      if (x < 0.5) {
        body.reach = { target: a.target, hand: a.hand, weight: ease('beginAndEndGently', 2 * x) };
        return;
      }
      if (body.reach?.target === a.target) body.reach = null;
      // Nobody can hold what they're riding on.
      if (carries(others, a.target, c.object)) return;
      if (!body.holding.some((h) => h.object === a.target))
        body.holding.push({ object: a.target, hand: a.hand });
      if (thing) {
        const held = lerpPose(
          a.grab,
          a.carry,
          ease('beginAndEndGently', Math.min(1, (x - 0.5) * 2)),
        );
        thing.vehicle = c.object;
        thing.position = held.position;
        thing.rotation = held.rotation;
      }
      return;
    }
    case 'putDown': {
      if (!a.held) return;
      const thing = others.get(a.target);
      if (going)
        body.layers.push({
          clip: 'pickUp',
          time: x * a.length,
          weight: faded(elapsed, duration),
          whole: true,
          own: false,
        });
      if (x < 0.5) {
        if (thing) {
          const held = lerpPose(a.from, a.placeHeld, ease('beginAndEndGently', 2 * x));
          thing.position = held.position;
          thing.rotation = held.rotation;
        }
        return;
      }
      body.holding = body.holding.filter((h) => h.object !== a.target);
      if (going)
        body.reach = {
          target: a.place.position,
          hand: null,
          weight: 1 - ease('beginAndEndGently', 2 * x - 1),
        };
      else if (body.reach && body.reach.target === a.place.position) body.reach = null;
      if (thing && thing.vehicle === c.object) {
        thing.vehicle = null;
        thing.position = a.place.position;
        thing.rotation = a.place.rotation;
      }
      return;
    }
    case 'clip':
    case 'gesture':
      if (going)
        body.layers.push({
          clip: a.clip,
          time: a.kind === 'clip' && a.repeat ? elapsed : x * a.length,
          weight:
            a.kind === 'clip' && a.entrance
              ? Math.min(1, (duration - elapsed) / FADE)
              : faded(elapsed, duration),
          whole: a.kind === 'clip',
          own: a.kind === 'clip' && a.own,
        });
      return;
    case 'expression':
      if (a.expression === 'blink') {
        body.blink = going ? (x < 0.5 ? 2 * x : 2 - 2 * x) : 0;
        return;
      }
      // The old face goes as the new one comes. `neutral` is a plain face: nothing comes.
      body.fading =
        going && a.previous && a.previous.expression !== a.expression
          ? { expression: a.previous.expression, amount: a.previous.amount * (1 - p) }
          : null;
      body.face = a.expression === 'neutral' ? null : { expression: a.expression, amount: p };
      return;
    case 'lookAt':
      if (a.target) body.look = { target: a.target, weight: p };
      else if (a.previous && going) body.look = { target: a.previous, weight: 1 - p };
      else body.look = null;
      return;
  }
}

/** What a character shows at a moment: its humanoid pose, its own clips, and its face. */
export interface Shown {
  readonly human: HumanPose | null;
  readonly own: readonly { name: string; time: number; weight: number }[];
  /** An animal's walk in code: each joint's turn, in the model's own axes, on top of its pose. */
  readonly turns: ReadonlyMap<JointName, Quat> | null;
  /** Its joints' own turns, in place of its state's, while a bird's wings are spread to fly. */
  readonly joints: ReadonlyMap<JointName, Quat> | null;
  readonly face: { expression: string; amount: number } | null;
  readonly fading: { expression: string; amount: number } | null;
  readonly blink: number;
}

const REST_CLIP: Record<Rest, string> = {
  stand: 'idle',
  sit: 'sitting',
  sitFloor: 'sittingOnFloor',
  lie: 'lying',
};

/** A way of going (Story API 0.14.0, the owner's cards of 17 Dec 2026): absent means `usual`. */
export type Way = NonNullable<Extract<StageCommand, { kind: 'walk' }>['way']>;

/**
 * Each way's walk and run from the shared library, and how far round from the way it goes it
 * faces, in turns. The ways with no run of their own go the same however asked: sideways is
 * KayKit's strafing run. Going to its own left, a person faces a quarter turn to the right of it
 * (+X is its left as it faces +Z).
 */
export const WAYS: Readonly<
  Record<Way, { readonly walk: string; readonly run: string; readonly facing: number }>
> = {
  usual: { walk: 'walk', run: 'run', facing: 0 },
  briskly: { walk: 'walkB', run: 'runB', facing: 0 },
  slowly: { walk: 'walkC', run: 'run', facing: 0 },
  sneaking: { walk: 'sneak', run: 'sneak', facing: 0 },
  crawling: { walk: 'crawl', run: 'crawl', facing: 0 },
  backwards: { walk: 'walkBackwards', run: 'walkBackwards', facing: 0.5 },
  sidewaysLeft: { walk: 'runSidewaysLeft', run: 'runSidewaysLeft', facing: -0.25 },
  sidewaysRight: { walk: 'runSidewaysRight', run: 'runSidewaysRight', facing: 0.25 },
};

/** A command's way of going, if it has one (`way` on `walk` and `enter`). */
const wayOf = (c: { readonly way?: Way }): Way => c.way ?? 'usual';

/**
 * How far through a step somebody begins, from 0 to 0.5, by their place among those in the scene who
 * can walk. Half a step on, the other foot is forward, which looks the same from the side, so
 * they're shared over half of one. Each lands as far as it can from those before, by the golden
 * ratio: chance, by their ids, put two of any four together more often than not (S4, 27 Dec 2026). The
 * first begins at 0, as everybody did, so a film with one walker looks as it did.
 */
export const ownStep = (place: number): number => (place * 0.309017) % 0.5;

type Stepping = Pick<Extract<Action, { kind: 'walk' }>, 'height' | 'ownStep' | 'lengths'>;

/**
 * An animal's own walk, and run, at a moment of a walk: a clip with a speed keeps pace with the
 * ground covered (`d` metres), one without plays at its own pace. Without a run of its own it
 * runs with its walk, which then keeps pace with the faster ground.
 */
function ownGaitLayers(
  layers: Layer[],
  own: { walk: Gait; run: Gait | null },
  at: { d: number; elapsed: number; run: number; moving: number },
  { height, ownStep, lengths }: Stepping,
): void {
  // By the clip's own pace, so the feet stay planted however fast the animal goes.
  const time = (gait: Gait, of: 'walk' | 'run') =>
    ownStep * lengths[of] + (gait.speed ? at.d / (gait.speed * height) : at.elapsed);
  const layer = (gait: Gait, time: number, weight: number) =>
    layers.push({ clip: gait.clip, time, weight, whole: true, own: true });
  if (!own.run) {
    layer(own.walk, time(own.walk, 'walk'), at.moving);
    return;
  }
  layer(own.walk, time(own.walk, 'walk'), at.moving * (1 - at.run));
  if (at.run > 0) layer(own.run, time(own.run, 'run'), at.moving * at.run);
}

/**
 * An animal's walk, and run, in code at a moment of a walk: its legs keep pace with the ground
 * covered (`d` metres), so its feet stay planted; wings alone beat by the clock.
 */
function codedLayers(
  layers: Layer[],
  coded: {
    gait: CodedGait;
    walkStride: number | null;
    runStride: number | null;
    ownRun: Gait | null;
  },
  at: { d: number; elapsed: number; run: number; moving: number },
  { height, ownStep, lengths }: Stepping,
): void {
  const cycles = (stride: number | null) =>
    ownStep + (stride ? at.d / stride : at.elapsed * coded.gait.beat);
  const layer = (moving: 'walk' | 'run', time: number, weight: number) =>
    layers.push({ clip: moving, time, weight, whole: true, own: false, coded: true });
  layer('walk', cycles(coded.walkStride), at.moving * (1 - at.run));
  if (at.run <= 0) return;
  // An animal with a run of its own and no walk runs with its run, at its own pace unless the
  // stage could measure it (S4's elephant).
  const own = coded.ownRun;
  if (own)
    layers.push({
      clip: own.clip,
      time: ownStep * lengths.run + (own.speed ? at.d / (own.speed * height) : at.elapsed),
      weight: at.moving * at.run,
      whole: true,
      own: true,
    });
  else layer('run', cycles(coded.runStride), at.moving * at.run);
}

interface Reaching {
  readonly state: unknown;
  readonly object: ObjectId;
  readonly scale: Vec3;
  readonly shape: Body;
  /** Its pose before it reaches. */
  readonly pose: HumanPose;
  readonly hand: Hand;
  readonly target: Target | Vec3;
  /** Where the target is in the scene. */
  readonly point: Vec3;
  /** From the model's axes to the scene. */
  readonly scene: (p: Vec3) => Vec3;
  readonly t: Micros;
}

/**
 * Where a hand reaching for somebody stops: at their body, instead of going in (the owner's choice,
 * 27 Dec). As they come so near that the arm can't fold up between them, it lets go of its reach.
 */
function handTo(
  world: World,
  { state, object, scale: s, shape, pose, hand, target, point, scene, t }: Reaching,
): { point: Vec3; weight: number; on?: { into: Vec3; flat: number } } {
  const aim = { point, weight: 1 };
  if (typeof target === 'object' && 'x' in target) return aim;
  // A hand to one's own face, or back.
  if ((typeof target === 'string' ? target : target.object) === object) return aim;
  const body = world.rods(state, target, t);
  if (body.length === 0) return aim;
  const size = Math.cbrt(s.x * s.y * s.z);
  const from = scene(shape.shoulder(pose, hand));
  const way = sub(point, from);
  const own = world.handSize(object, hand);
  const stop = stopAt(from, point, body, {
    thick: own.thick * size,
    long: own.long * size,
  });
  if (!stop) return aim;
  const { free, flat, into } = stop;
  const room = (free * length(way)) / (shape.armLength(hand) * size);
  const open = Math.min(1, room / EASY);
  const weight = open * open * (3 - 2 * open);
  return { point: add(from, scale(way, free)), weight, on: { into, flat } };
}

/**
 * Somebody's pose with both arms round who they're hugging, or `apart`, reaching with one hand, if
 * they aren't. In between as they come together. A hand that holds something stays with it.
 */
function hugged(
  world: World,
  { state, object, scale: s, shape, pose, scene, t }: Omit<Reaching, 'hand' | 'target' | 'point'>,
  { reach, holding }: BodyState,
  apart: HumanPose,
): HumanPose {
  if (!reach || 'x' in Object(reach.target)) return apart;
  const hug = world.hug(state, object, reach.target as Target, t);
  if (!hug) return apart;
  const here = world.pose(state, object);
  const size = Math.cbrt(s.x * s.y * s.z);
  // Level, and to their left.
  const left = v(hug.ahead.z, 0, -hug.ahead.x);
  const arms = (['left', 'right'] as const)
    .filter((hand) => !holding.some((h) => (h.hand ?? 'right') === hand))
    .map((hand) => {
      const side = hand === 'left' ? 1 : -1;
      const own = world.handSize(object, hand);
      const thick = own.thick * size;
      const round = armRound(hug, {
        shoulder: scene(shape.shoulder(pose, hand)),
        long: shape.armLength(hand) * size,
        hand: { thick, long: own.long * size },
        ...{ out: scale(left, side), lift: side * thick },
      });
      return { hand, round };
    });
  // Both arms or neither: one round and one in front is no hug.
  const weight = reach.weight * hug.weight * Math.min(1, ...arms.map((a) => a.round?.weight ?? 0));
  if (weight <= 0 || arms.length === 0) return apart;
  let round = apart;
  for (const { hand, round: arm } of arms) {
    const { point, into, pole } = arm!.slid(scene(shape.hand(apart, hand)), weight);
    round = shape.reach(round, hand, toModel(here, s, point), 1, {
      into: rotate(conjugate(here.rotation), into),
      ...{ flat: Math.min(1, 2 * weight), pole: toModel(here, s, pole) },
    });
  }
  // The hands are already part way, so the elbows and wrists soon follow.
  return overlay(apart, round, Math.min(1, 3 * weight), true);
}

/** A humanoid's pose at a moment, from what its body is doing. */
export function bodyPose(
  world: World,
  state: unknown,
  object: ObjectId,
  s: {
    body: BodyState | null;
    scale: Vec3;
    joints: ReadonlyMap<JointName, Quat>;
    moved: Moved | null;
  },
  t: Micros,
): Shown {
  const b = s.body ?? freshBody();
  const own = b.layers
    .filter((l) => l.own)
    .map((l) => ({ name: l.clip, time: l.time, weight: l.weight }));
  const shape = world.body(object, s.moved);
  const library = world.library;
  if (!shape) {
    // An animal stands with its own idle, under whatever else it's playing.
    const idle = world.gait(object, 'idle');
    const busy = b.layers.reduce((sum, l) => sum + (l.own || l.coded ? l.weight : 0), 0);
    if (idle && busy < 1) own.unshift({ name: idle.clip, time: t / SECOND, weight: 1 - busy });
  }
  if (!shape || !library) {
    const flight = shape ? null : world.flight(object);
    const coded = shape
      ? null
      : (world.coded(object) ?? (flight?.own === null ? flight.gait : null));
    const steps: CodedLayer[] = b.layers.flatMap((l) =>
      l.coded ? [{ moving: l.clip as CodedLayer['moving'], cycles: l.time, weight: l.weight }] : [],
    );
    const turns = coded && steps.length > 0 ? codedTurns(coded, steps) : null;
    // Its wings open from however they're held, and close to it again.
    const open = steps.find((l) => l.moving === 'fly')?.weight ?? 0;
    let joints: Map<JointName, Quat> | null = null;
    if (flight?.own === null && open > 0) {
      joints = new Map(s.joints);
      for (const [joint, turn] of flight.spread)
        joints.set(joint, slerp(joints.get(joint) ?? IDENTITY_Q, turn, open));
    }
    return { human: null, own, turns, joints, face: b.face, fading: b.fading, blink: b.blink };
  }
  // KayKit's arms, held out for its wide characters, hang as low as this body has room for.
  const posed = (clip: HumanClip, time: number, loop: boolean) => {
    const p = sample(clip, time, loop);
    return clip.armsHeld ? shape.settleArms(p) : p;
  };
  const rest = library.get(REST_CLIP[b.rest])!;
  const rested = (t - b.restSince) / SECOND;
  let pose =
    b.rest === 'stand'
      ? standing(rest, shape, object, t / SECOND, b.restSince === 0 ? Infinity : rested)
      : posed(rest, rested, true);
  for (const layer of b.layers) {
    if (layer.own || layer.coded) continue;
    const clip = humanClip(world, object, layer.clip);
    if (clip) pose = overlay(pose, posed(clip, layer.time, clip.loop), layer.weight, layer.whole);
  }
  // A jump leaves the ground: while one plays, its hips go as the clip has them.
  const airborne = b.layers.some(
    (l) => !l.own && !l.coded && l.weight > 0 && library.get(l.clip)?.airborne,
  );
  if (!b.seated && !airborne) pose = shape.ground(pose);
  const here = world.pose(state, object);
  const model = (p: Vec3) => toModel(here, s.scale, p);
  // On a low seat the knees come up, or the feet would be in the ground. On one a little too high,
  // the shins go down as far as they can.
  if (b.seated) {
    const { height, amount } = b.footing ?? { height: 0, amount: 0 };
    const ground = world.ground();
    const y = ground + (here.position.y + height - ground) * amount;
    const floor = model({ ...here.position, y }).y;
    pose = shape.feetDown(shape.feetUp(pose, floor), floor);
  }
  const scene = (p: Vec3) =>
    add(here.position, rotate(here.rotation, v(p.x * s.scale.x, p.y * s.scale.y, p.z * s.scale.z)));
  const reaching = new Set<Hand>();
  if (b.reach && b.reach.weight > 0) {
    const hand0 = b.reach.hand ?? 'right';
    const point = pointOf(world, state, b.reach.target, scene(shape.hand(pose, hand0)), t);
    const hand = b.reach.hand ?? shape.nearerHand(model(point));
    const to = handTo(world, {
      ...{ state, object, scale: s.scale, shape, pose, hand, point, scene, t },
      target: b.reach.target,
    });
    // A direction, in the model's axes.
    const on = to.on && {
      ...to.on,
      into: rotate(conjugate(here.rotation), to.on.into),
    };
    const apart = shape.reach(pose, hand, model(to.point), b.reach.weight * to.weight, on);
    pose = hugged(world, { state, object, scale: s.scale, shape, pose, scene, t }, b, apart);
    reaching.add(hand);
  }
  for (const held of b.holding) {
    const hand = held.hand ?? 'right';
    if (reaching.has(hand)) continue;
    const box = world.box(state, held.object, t);
    pose = shape.reach(pose, hand, model(centre(box)), 1);
    reaching.add(hand);
  }
  if (b.look && b.look.weight > 0) {
    const box = world.isObject(b.look.target) ? world.box(state, b.look.target, t) : null;
    const point = box
      ? v(
          (box.min.x + box.max.x) / 2,
          box.min.y + 0.85 * (box.max.y - box.min.y),
          (box.min.z + box.max.z) / 2,
        )
      : world.targetNow(state, b.look.target, t, 'look').position;
    pose = shape.look(pose, model(point), b.look.weight, LOOK_LIMIT);
  }
  // Surprised, the head tips back a little, as the face comes and goes, so a surprise reads on
  // 100Avatars' small mouths (S3's decision, as S4 suggested, 19 Nov).
  const surprise =
    (b.face?.expression === 'surprised' ? b.face.amount : 0) +
    (b.fading?.expression === 'surprised' ? b.fading.amount : 0);
  if (surprise > 0) pose = shape.tipBack(pose, SURPRISE_LIFT * Math.min(1, surprise));
  return {
    human: pose,
    own,
    turns: null,
    joints: null,
    face: b.face,
    fading: b.fading,
    blink: b.blink,
  };
}
