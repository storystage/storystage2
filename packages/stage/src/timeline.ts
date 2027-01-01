/**
 * The scene as a pure function of its set-up and the commands so far (spike 1.4). Every stage
 * works the scene out here, so live play, export and tests agree, and equal scenes give equal
 * hashes on every renderer. There are no graphics in this file.
 *
 * What a command means is worked out once, in scene terms, from the scene just before it starts.
 * A rider keeps its pose relative to its vehicle, so it goes where the vehicle goes, even if it
 * boards in the middle of a move. Scale isn't carried, as in Alice.
 *
 * A target may name a marker or one of an object's joints as well as an object. A joint is
 * where it rests in the model, carried by its object; turning the joints above it doesn't move
 * it. The sky, light and fog belong to `SCENE`, and the lens to the camera.
 */
import {
  CAMERA,
  COLOUR_LOOKS,
  SCENE,
  StageError,
  EFFECTS,
  EFFECT_LINGERS,
  STARTING_SIZE,
  WEATHERS,
  ease,
  takesPicture,
  type ColourLook,
  type DrawnPlace,
  type JointName,
  type LightLook,
  type Micros,
  type ObjectId,
  type Orientation,
  type Quat,
  type SceneObjectSetup,
  type SceneSetup,
  type ShotType,
  type Space,
  type StageCommand,
  type StageQuery,
  type StageQueryResult,
  type StandInShape,
  type StoryClass,
  type Target,
  type TrackSetup,
  type Transform,
  type Vec3,
  type WeatherKind,
} from '@storystage/story-api';
import {
  ROOM,
  ROOM_INSIDE,
  isRoom,
  resolveBackdrop,
  resolveBackdropKnown,
  type Colour,
} from './backdrops.ts';
import type { Missing, ObjectChange, Speech } from './contract.ts';
import { FlashLimit, type Look, type LookChange, type Looks } from './flashes.ts';
import { filmColours, type ColourLookOn, type FilmColours, type Focus } from './film-looks.ts';
import type { Box } from './hull.ts';
import { RAILS, railTop } from './rails.ts';
import { trackCurve, type TrackCurve } from './track.ts';
import { trackRun, type Run } from './track-run.ts';
import { CurvedMove, type Turning } from './curved-move.ts';
import { levelAhead } from './slide.ts';
import { gone, pushAfter, STEER_TURN, steered, STEPS_EASE, type Push } from './steering.ts';
import { seatOf, standInSeat, thighsOf, type Seat, type Thighs } from './sitting.ts';
import {
  grownTurned,
  turnedBox,
  type Navigation,
  type NavigationArea,
  type NavigationMaker,
  type Obstacle,
} from './navigation.ts';
import {
  applyAction,
  bodyPose,
  carries,
  freshBody,
  isAction,
  naturalLength,
  steeredSteps,
  steeredWalk,
  steps,
  trackWalk,
  type SteeredWalk,
  type Walking,
  resolveAction,
  type Action,
  type BodyState,
  type Flight,
  type OwnWalk,
  type Shown,
  type World,
  type LeftOut,
} from './actions.ts';
import { Body, type Hand } from './humanoid/body.ts';
import type { HumanLibrary } from './humanoid/library.ts';
import {
  IDENTITY_Q,
  add,
  axisTurns,
  conjugate,
  cross,
  dot,
  heading,
  length,
  lookRotation,
  mul,
  rotate,
  scale,
  sub,
  times,
  toAxisTurns,
  unit,
  v,
} from './math.ts';
import { codedGait, LEG_SHARE, type CodedGait } from './coded-gait.ts';
import { beatAt, heldSpans, isWornPair, type Span, type WingTurn } from './worn-wings.ts';
import type { Gaits } from './gaits.ts';
import { aliceJoints, posedAsAlice, type AliceTurn } from './alice-joints.ts';
import { backNow, jointNow, rodsNow, skinBox, type JointsNow } from './joint-places.ts';
import { hipsApart, movedRest, parentsOf, type Moved } from './moved-joints.ts';
import { between, isHugged, type Hug } from './hug.ts';
import { isCore, type HandSize, type Rod } from './rods.ts';
import {
  SCENE_MOST,
  TICK,
  effectNeeds,
  type EffectOn,
  type Source,
  type WeatherOn,
} from './particles.ts';
import { paintColour } from './paint.ts';
import { LAMPS_MOST, LAMP_BOX, checkLamp, lampOf, type LampOn, type LampState } from './lamps.ts';

/**
 * A flyer's wings spread and folded: each wing joint's turn from rest, as a set-up's own turn
 * would be. "spread wings" and "fold wings" turn the wing joints to one or the other.
 */
export interface Wings {
  readonly spread: ReadonlyMap<JointName, Quat>;
  /**
   * Where they beat from as it flies in code, where that isn't `spread`: wings that rest raised
   * higher than a spread (Alice's dragons', GobKit's seagull's) come down to one.
   */
  readonly flying?: ReadonlyMap<JointName, Quat>;
  readonly folded: ReadonlyMap<JointName, Quat>;
}

/** What the stage knows of an object's model, for sizes and joints as targets. */
export interface Shape {
  /** Its joints, from its Backstage entry. */
  readonly joints: readonly JointName[];
  /** Its box at scale 1, around its own origin. */
  readonly box: Box;
  /**
   * The parts of it that are in somebody's way, in its own space at scale 1, if that isn't its
   * whole box: a door frame's posts, so people walk between them. They turn as it turns.
   */
  readonly solid?: readonly Box[];
  /** Where each joint rests, in the object's own space at scale 1. */
  readonly jointPlaces: ReadonlyMap<JointName, Vec3>;
  /** Which way each joint faces at rest, in the model's axes; as the model faces, if not given. */
  readonly jointTurns?: ReadonlyMap<JointName, Quat>;
  /** Which way each joint points at rest (`jointFronts`); as the model faces, if not given. */
  readonly jointFronts?: ReadonlyMap<JointName, Quat>;
  /** What each joint hangs from; as its class's joints do, if not given. */
  readonly jointParents?: ReadonlyMap<JointName, JointName | null>;
  /** The model's own clips, by name, and how long each is in seconds. */
  readonly clips?: ReadonlyMap<string, number>;
  /** Its own clips for walking, running and standing, if it isn't a humanoid (`gaits.ts`). */
  readonly gaits?: Gaits;
  /** A humanoid's own walk, and run, in place of the shared ones when it goes as usual. */
  readonly ownWalk?: OwnWalk;
  /** A flyer's wings spread and folded, from its clips or raised in code (`wingsOf`). */
  readonly wings?: Wings;
  /** It hops when it walks (its Backstage entry's `gait: 'hop'`), as S4's frog does. */
  readonly hop?: boolean;
  /**
   * For a humanoid: the lowest its arms can hang beside its body, in radians below level, from
   * its mesh (`babylon/arm-room.ts`). Without it, its arms are held as KayKit's clips hold them.
   */
  readonly armHang?: number;
  /**
   * How high the top of it is at each of `seatPlaces` at scale 1, or null for a gap: where its
   * seat is (`sitting.ts`). Worked out when it's first asked for. Without it, sitting on it goes
   * by a guess.
   */
  readonly tops?: () => readonly (number | null)[];
  /**
   * For a humanoid: the points each thigh moves, as it rests at scale 1, for how far their
   * underside is below its hips as it sits. Worked out when it's first asked for. Without it, the
   * middle of its hips goes on the seat.
   */
  readonly thighs?: () => ReadonlyMap<JointName | null, readonly Vec3[]>;
  /**
   * Its body as rods, as it rests at scale 1 (`rods.ts`): what a reaching hand stops at. Worked out
   * when it's first asked for. Without it, a hand goes where it's told.
   */
  readonly rods?: () => readonly Rod[];
  /**
   * A box round the skin each joint moves, as it rests at scale 1: what "place" beside a joint
   * measures from. Worked out when it's first asked for. Without it, a joint is a point.
   */
  readonly jointBoxes?: () => ReadonlyMap<JointName | null, Box>;
  /** For a placed light: what it gives out, before the set-up's own values (`lamps.ts`). */
  readonly light?: LightLook;
}

/** A placed light's shape: the small lamp the set-up draws. */
export const lightShape = (light: LightLook): Shape => ({
  joints: [],
  box: LAMP_BOX,
  jointPlaces: new Map(),
  light,
});

/** A stand-in's block: half a metre square and a metre tall, standing on its origin. */
export const STAND_IN_BOX: Box = { min: v(-0.25, 0, -0.25), max: v(0.25, 1, 0.25) };

/** How thick a disc is, in metres: its height means nothing (`STAND_IN_SHAPES`). */
const FLAT = 0.01;

/**
 * A stand-in's box at scale 1: `size` (`StandIn.size`, in metres), standing on its origin,
 * centred across and front to back, as a model does; without it, `STAND_IN_BOX`. A ball, a ring and
 * a disc have their origin at their centre, as in Alice. Throws `bad_argument` for a size out of
 * range, so a hand-written production can't break a scene.
 */
export function standInBox(size?: Vec3, shape: StandInShape | null = null): Box {
  if (!size) {
    if (!shape) return STAND_IN_BOX;
    size = STARTING_SIZE[shape];
  }
  const fits = (n: number) => Number.isFinite(n) && n > 0 && n <= 1000;
  if (!fits(size.x) || !fits(size.y) || !fits(size.z))
    throw bad('A stand-in’s size is more than 0 and at most 1,000 metres each way.');
  const half = v(size.x / 2, size.y / 2, size.z / 2);
  const centred = shape === 'ball' || shape === 'ring' || shape === 'disc';
  if (!centred) return { min: v(-half.x, 0, -half.z), max: v(half.x, size.y, half.z) };
  const up = shape === 'disc' ? FLAT / 2 : half.y;
  return { min: v(-half.x, -up, -half.z), max: v(half.x, up, half.z) };
}

/** A stand-in's shape. It has no bones, so every joint rests near the top of the block. */
export function standInShape(
  joints: readonly JointName[],
  size?: Vec3,
  shape: StandInShape | null = null,
): Shape {
  const box = standInBox(size, shape);
  // No bones: every joint rests near the top of the block, as on the usual one.
  const rest = v(0, 0.85 * box.max.y, 0);
  return { joints, box, jointPlaces: new Map(joints.map((j) => [j, rest])) };
}

/** A paint part of the way from the last one to the new one. */
export interface Blend {
  /** `null` is the model's own paint. */
  readonly from: string | null;
  /** 0 is all `from`, 1 is all the new paint. */
  readonly amount: number;
}

/** The sky, light and fog. `fog` is 0 to 1, as in `SceneSetup`. */
export interface Sky {
  readonly atmosphere: Colour;
  readonly fromAbove: Colour;
  readonly fromBelow: Colour;
  readonly fog: number;
}

export interface ObjectState {
  /** Relative to `vehicle`, or to the scene if it has none. */
  position: Vec3;
  rotation: Quat;
  scale: Vec3;
  opacity: number;
  paint: string | null;
  paintBlend: Blend | null;
  backPaint: string | null;
  backPaintBlend: Blend | null;
  /** A billboard's pictures, by their ids in the film: null for none, or once a block has painted over it. */
  picture: string | null;
  backPicture: string | null;
  text: string | null;
  speech: Speech | null;
  vehicle: ObjectId | null;
  shot: string | null;
  joints: Map<JointName, Quat>;
  /** Its joints that are out of their usual place, and how far; null for none, as nearly always. */
  moved: Moved | null;
  /** The camera's vertical viewing angle in turns, once a program sets it. */
  lens: number | null;
  /** `SCENE`'s sky, once a program changes it. */
  sky: Sky | null;
  /** `SCENE`'s fade to black, 0 (clear) to 1 (black), once a program fades. */
  fade: number | null;
  /** What a character's body is doing (WP4c), once an action sets it. */
  body: BodyState | null;
  /**
   * The track it last went along, and how far, so it stays on its own line where a track crosses
   * itself (`Runner.was`). Null while it's on its way to one, and before.
   */
  onTrack?: { readonly id: string; readonly along: number } | null;
  /** The effects it's giving out, or whose last particles are drifting on: which, and since when. */
  effects: { readonly seq: number; readonly since: Micros }[] | null;
  /** `SCENE`'s weather, once a program sets it: two kinds while one changes to another. */
  weather: readonly WeatherOn[] | null;
  /** What a placed light is giving out; null for anything else. */
  lamp: LampState | null;
  /** The camera's focus, once a program focuses it. */
  focus: FocusState | null;
  /** The film's colours, once a program changes the camera's: none is natural. */
  colourLook: readonly ColourLookOn[] | null;
  /** How dark the picture's corners are, and how much the lens flares, 0 to 1, once set. */
  darkCorners: number | null;
  sunFlare: number | null;
}

/** What the camera is focused on: two targets while it changes from one to another. */
interface FocusState {
  /** Their amounts add up to 1. */
  readonly on: readonly { readonly target: Target; readonly amount: number }[];
  readonly blur: number;
}

export type SceneState = ReadonlyMap<ObjectId, ObjectState>;

/** Whether two objects touch. Each stage decides how: the fake by distance, the real one by size. */
export type Touching = (a: Placed, b: Placed) => boolean;
export interface Placed {
  readonly id: ObjectId;
  readonly transform: Transform;
}

type SkyPart = 'atmosphere' | 'fromAbove' | 'fromBelow';

/**
 * A smooth path's tangents (Alice's `PathStyle.SMOOTH`): the move follows a cubic Hermite curve
 * that leaves along `start` and arrives along `end`, each as long as the move, in the frame of
 * what carries the object. Without one, a move goes in a straight line.
 */
interface Bend {
  readonly start: Vec3;
  readonly end: Vec3;
}

/** Where a move is at `p` (0 to 1) along its path: a straight line, or a smooth curve. */
function along(delta: Vec3, bend: Bend | undefined, p: number): Vec3 {
  if (!bend) return scale(delta, p);
  const p2 = p * p;
  const p3 = p2 * p;
  return add(
    scale(delta, 3 * p2 - 2 * p3),
    add(scale(bend.start, p3 - 2 * p2 + p), scale(bend.end, p3 - p2)),
  );
}

/** A command reduced to scene terms, worked out once at its start time. */
type Resolved =
  | {
      kind: 'translate';
      delta: Vec3;
      bend?: Bend;
      flies?: boolean;
      /** It goes the way the object faces, so a turn of the object's own bends it (`curved-move.ts`). */
      ahead?: boolean;
    }
  | { kind: 'rotate'; axis: Vec3; turns: number }
  | { kind: 'shift'; delta: Vec3; axis: Vec3; turns: number; bend?: Bend; flies?: boolean }
  | {
      kind: 'goAlong';
      track: string;
      run: Run;
      /** Its pose in the scene as it starts, and which way round what carries it is. */
      here: Pose;
      carrier: Quat;
      /** How fast it goes unless it's told, in metres a second. */
      pace: number;
      /** Its steps, if it walks. */
      steps: Walking | null;
      flies?: boolean;
    }
  /** A push of the joystick, in what carries the object: how fast, how far round, and facing where. */
  | {
      kind: 'steer';
      speed: number;
      turns: number;
      facing: number;
      /** From the scene's axes to those of what carries it. */
      back: Quat;
      steps: SteeredWalk | null;
    }
  | { kind: 'resize'; factor: Vec3 }
  | { kind: 'joints'; turns: readonly { joint: JointName; axis: Vec3; turns: number }[] }
  | {
      kind: 'jointMove';
      joint: JointName;
      /** Which way it goes, in metres of the scene, along the axes that `placed` takes. */
      by: Vec3;
      /**
       * If it goes the way its joint is turned (`curved-move.ts`): how that is as it starts, and how
       * it was before whatever is still turning it then.
       */
      turned: { readonly now: Quat; readonly before: Quat } | null;
      /** From those metres to the ones `ObjectState.moved` has. */
      placed: (by: Vec3) => Vec3;
    }
  | { kind: 'opacity'; from: number; to: number }
  /** `picture` is the one it shows from now on, in place of its paint. */
  | {
      kind: 'paint' | 'backPaint';
      from: string | null;
      to: string | null;
      picture: string | null;
    }
  | { kind: 'text'; text: string }
  | { kind: 'say'; speech: Speech }
  | { kind: 'vehicle'; vehicle: ObjectId | null; shift: Vec3; turn: Quat }
  | {
      kind: 'shot';
      shot: string;
      delta: Vec3;
      axis: Vec3;
      turns: number;
      /** A follow shot ends riding on its target, keeping this pose relative to it. */
      follow: { vehicle: ObjectId; position: Vec3; rotation: Quat } | null;
    }
  | { kind: 'lens'; from: number; to: number }
  | { kind: 'skyColour'; part: SkyPart; base: Sky; from: Colour; to: Colour }
  | { kind: 'fog'; base: Sky; from: number; to: number }
  | { kind: 'fade'; from: number; to: number }
  | { kind: 'effect' }
  /** `to` has only what changes. */
  | { kind: 'lamp'; from: LampState; to: Partial<LampState> }
  | { kind: 'weather'; from: readonly WeatherOn[]; to: WeatherOn | null }
  | { kind: 'focus'; from: FocusState; to: { target: Target | null; blur: number } }
  | { kind: 'colourLook'; from: readonly ColourLookOn[]; to: ColourLook }
  | { kind: 'darkCorners' | 'sunFlare'; from: number; to: number }
  /** A sound changes nothing in the scene: Rehearse's player and the export play it. */
  | { kind: 'sound' }
  | { kind: 'action'; action: Action };

/**
 * The viewer's own moves are numbered from here, far past any program's: two commands with one
 * number would draw a wrong picture with no error (S2).
 */
const OWN_SEQ = 2 ** 52;
type Steer = Extract<Resolved, { kind: 'steer' }>;

/**
 * A push of the joystick among the commands, with where the ones before it had taken its object, so
 * a frame needs only the last of them.
 */
interface Pushed {
  readonly object: ObjectId;
  /** Where it is among the commands. */
  readonly index: number;
  readonly start: Micros;
  /** The same object's push before it, which it ends, and the one that ends it. */
  readonly previous: Pushed | null;
  next: Pushed | null;
  /** Whether nothing else has been told to its object since `previous`. */
  readonly goesOn: boolean;
  /** How far the pushes it goes on from had moved and turned its object, in what carries it. */
  readonly by: Vec3;
  readonly turned: Quat;
  /** For its steps, once it's worked out. */
  steps: Push | null;
}

/** Whether axes are the object's own: "as seen by" itself is the same. */
const isOwn = (space: Space, object: ObjectId): boolean =>
  space === 'self' || (space !== 'scene' && space.asSeenBy === object);

/** What turns an object, or what it's measured by, as a move of its own may be going on. */
const TURNING_KINDS: readonly StageCommand['kind'][] = [
  'rotate',
  'turnToFace',
  'orient',
  'vehicle',
];

/** What a command can do that leaves its object somewhere else, or on something else. */
const PLACING_KINDS: readonly Resolved['kind'][] = [
  'translate',
  'rotate',
  'shift',
  'goAlong',
  'steer',
  'vehicle',
  'shot',
  'action',
];

const ORIGIN: Pose = { position: v(0, 0, 0), rotation: IDENTITY_Q };
interface Pose {
  readonly position: Vec3;
  readonly rotation: Quat;
}

const UP = v(0, 1, 0);
const FORWARD = v(0, 0, 1);
/** Alice's vertical viewing angle, 0.5 radians, in turns. */
const ALICE_LENS = 0.5 / (2 * Math.PI);

/** Which commands are the scene's, and which the camera's. */
const SKY_KINDS: readonly StageCommand['kind'][] = [
  'atmosphere',
  'light',
  'fog',
  'fade',
  'weather',
];
/** Camera looks that change how bright the picture is, and those that are the camera's alone. */
const FILM_KINDS: readonly StageCommand['kind'][] = ['colourLook', 'darkCorners', 'sunFlare'];
const CAMERA_KINDS: readonly StageCommand['kind'][] = [...FILM_KINDS, 'focus'];
/** Which can flash the picture: the scene's own, a placed light's, and the camera's looks. */
const FLASH_KINDS: readonly StageCommand['kind'][] = [...SKY_KINDS, 'lamp', ...FILM_KINDS];

/** A light's looks, as the limit on flashing names them. */
const lampPart = (object: ObjectId, part: keyof LampState) => `lamp ${object} ${part}`;

/** The nearest the camera focuses, in metres: as near as it sees anything. */
const NEAREST_FOCUS = 0.125;

/** How long one puff of an effect gives out particles for. */
const PUFF: Micros = 500_000;

const unknown = (id: ObjectId) =>
  new StageError('unknown_object', `There is nothing called ${id} in this scene.`);
const bad = (message: string) => new StageError('bad_argument', message);
const badPaint = (paint: string) => bad(`There is no paint called ${paint}.`);
/** For what the contract has and this stage doesn't do yet. */
const notYet = (what: string) => bad(`The stage can’t do ${what} yet.`);

/** Where an object is in the scene: its own pose, carried by its vehicles. */
function scenePose(state: SceneState, id: ObjectId): Pose {
  const self = state.get(id)!;
  let { position, rotation } = self;
  for (let ride = self.vehicle; ride !== null; ride = state.get(ride)!.vehicle) {
    const carrier = state.get(ride)!;
    position = add(carrier.position, rotate(carrier.rotation, position));
    rotation = mul(carrier.rotation, rotation);
  }
  return { position, rotation };
}

/** Where something at `pose` from `carrier` is, in whatever `carrier` is in. */
const carriedBy = (carrier: Pose, pose: Pose): Pose => ({
  position: add(carrier.position, rotate(carrier.rotation, pose.position)),
  rotation: mul(carrier.rotation, pose.rotation),
});

/** The pose that puts something at `pose` when it's carried by `carrier`. */
function relativeTo(carrier: Pose, pose: Pose): Pose {
  const back = conjugate(carrier.rotation);
  return {
    position: rotate(back, sub(pose.position, carrier.position)),
    rotation: mul(back, pose.rotation),
  };
}

/** The least an effect is drawn as if its object were, in metres: a coin's sparkles still show. */
const EFFECT_LEAST = 0.12;

const extents = (box: Box) => sub(box.max, box.min);
const centre = (box: Box) => scale(add(box.min, box.max), 0.5);
const lerp = (a: number, b: number, p: number) => a + (b - a) * p;
const lerpColour = (a: Colour, b: Colour, p: number): Colour => ({
  r: lerp(a.r, b.r, p),
  g: lerp(a.g, b.g, p),
  b: lerp(a.b, b.b, p),
});
const hex = ({ r, g, b }: Colour) =>
  `#${[r, g, b]
    .map((x) =>
      Math.round(Math.min(1, Math.max(0, x)) * 255)
        .toString(16)
        .padStart(2, '0'),
    )
    .join('')}`;

/** What the blocks that have ended came to, so a frame needn't go through them again (`moveOn`). */
interface Ended {
  /** Everything as they left it. */
  readonly state: ReadonlyMap<ObjectId, ObjectState>;
  /** When the last of them had ended, and the last command that any of them went by. */
  at: Micros;
  last: number;
  /** The commands that had begun and not ended, in order, and where the ones after them start. */
  going: number[];
  next: number;
}

/**
 * How long ago a block has to have ended, so that a command or a question a little late still comes
 * after it.
 */
const LONG_ENDED = 500_000;

/** Where somebody's joints rest once some have moved, and their body, if they have one. */
interface MovedParts {
  readonly rest: ReadonlyMap<JointName, Vec3>;
  readonly body: Body | null;
}

/** States to change, leaving the ones they're from as they are. */
const copied = (from: SceneState): Map<ObjectId, ObjectState> =>
  new Map(
    [...from].map(([id, s]) => [
      id,
      {
        ...s,
        joints: new Map(s.joints),
        body: s.body && { ...s.body, layers: [...s.body.layers], holding: [...s.body.holding] },
        effects: s.effects && [...s.effects],
      },
    ]),
  );

/**
 * What a command changes: its object, and what it picks up or puts down. Those that change what
 * something rides on are kept in order too, as one may leave no room for another (`carries`).
 */
const changes = (c: StageCommand): readonly (ObjectId | 'rides')[] => {
  if (c.kind === 'pickUp' || c.kind === 'putDown') return [c.object, c.target, 'rides'];
  return c.kind === 'vehicle' || c.kind === 'shot' ? [c.object, 'rides'] : [c.object];
};

/** What somebody's body is doing, but for where it looks, or what it reaches for as well. */
const without = (body: BodyState | null, but: LeftOut): BodyState | null =>
  body && { ...body, look: null, ...(but === 'lookAndReach' ? { reach: null } : {}) };

export class Timeline {
  /** The set-up loaded, as the scene view has changed it since (`setObject`). */
  private setup: SceneSetup | null = null;
  private start = new Map<ObjectId, ObjectState>();
  private markers = new Map<string, Pose>();
  /** Each track's curve, once something goes along it. */
  private readonly curves = new Map<string, TrackCurve>();
  private shapes = new Map<ObjectId, Shape>();
  /** For who goes by Alice's axes: each joint's turn from its model's axes to those (spec 25). */
  private alices: ReadonlyMap<ObjectId, ReadonlyMap<JointName, Quat>> = new Map();
  private classes = new Map<ObjectId, StoryClass>();
  /** Those that can walk, in the set-up's order. */
  private movers: readonly ObjectId[] = [];
  private baseSky: Sky = skyOf({});
  private baseLens = ALICE_LENS;
  /** Whether you can see into the ground, as into the sea, so things may go under it. */
  private clearGround = false;
  /** A room's floor, which its walls stop; null for open ground. */
  private floor: Box | null = null;
  private commands: StageCommand[] = [];
  /** The viewer's own moves among the commands (spec 23), and how many there have been. */
  private readonly placings = new Map<number, Pose>();
  private placed = 0;
  private resolved = new Map<number, Resolved>();
  /** The pushes of the joystick, by where they are among the commands, up to what's been shown. */
  private readonly pushed: (Pushed | null)[] = [];
  /** Each object's last push of those. */
  private readonly lastPushed = new Map<ObjectId, Pushed>();
  /** Where each effect's particles began, by its `seq` and the step of `TICK` (`sourceOf`). */
  private sources = new Map<string, { readonly time: Micros; readonly source: Source }>();
  /** What's drawn of the sky, light, fog and fade; made when first drawn. */
  private flashes: FlashLimit | null = null;
  private now: Micros = 0;
  private state: SceneState = new Map();
  private ended: Ended | null = null;
  /** Where each object's own commands are, of the first `listed` (`ownCommands`). */
  private readonly own = new Map<ObjectId, number[]>();
  private listed = 0;
  /**
   * What turns each object, or what it's measured by, among its own commands, and what turns each of
   * its joints: where they are among them all, and when the last of them so far ends.
   */
  private readonly turning = new Map<
    ObjectId | JointKey,
    { readonly at: number[]; readonly ends: number[] }
  >();
  /**
   * The moves that something turns as they go, by `seq`: where each is among all the commands, and
   * its first turning among its object's, or its joint's (`turning`).
   */
  private readonly curved = new Map<
    number,
    {
      readonly object: ObjectId;
      readonly turning: ObjectId | JointKey;
      readonly index: number;
      readonly first: number;
      readonly move: CurvedMove;
    }
  >();
  /** The effects, and each one's share; made when first drawn. */
  private shared: Map<number, number> | null = null;
  /** The shared humanoid clips and walkable areas, once the stage has loaded them (WP4c). */
  private library: HumanLibrary | null = null;
  private makeNavigation: NavigationMaker | null = null;
  private walkable = new Map<string, Navigation | null>();
  private bodies = new Map<ObjectId, Body | null>();
  private readonly movedParts = new WeakMap<Moved, MovedParts>();
  /** Each thing's seat, and each sitter's thighs, once they've been asked for. */
  private readonly seats = new WeakMap<Shape, Seat | null>();
  private readonly sitters = new WeakMap<Shape, Thighs | null>();
  /** Each animal's walk in code, if it has legs or wings and no walk clip (`coded-gait.ts`). */
  private codedGaits = new Map<ObjectId, CodedGait | null>();
  /** The scene's lights that shine: the first `LAMPS_MOST` in the set-up. */
  private shining: ObjectId[] = [];
  /** Pairs of wings to wear, which beat while whoever they ride on moves (`worn-wings.ts`). */
  private wornPairs: ObjectId[] = [];
  /** How far each worn pair's wearer has moved its back since it was put on (`withBack`). */
  private backs = new WeakMap<SceneState, Map<ObjectId, Pose | null>>();
  private apart = new WeakMap<SceneState, { t: Micros; of: Map<string, JointsNow> }>();
  private hands = new WeakMap<readonly Rod[], Map<Hand, HandSize>>();
  /** How each bird that walks on the ground flies up in the air. */
  private flights = new Map<ObjectId, Flight>();
  /**
   * Those that fly in code when a block of their own moves them, and how long their legs are: the
   * birds that fly up in the air in code, and flyers with wings and no legs, but no pair to wear.
   */
  private lifted = new Map<ObjectId, number>();
  private readonly world: World = this.makeWorld();

  /**
   * Gives the timeline the shared humanoid clips and a maker of walkable areas, which the stage
   * loads for a scene with characters in it. Without them a walk goes straight, and nothing is
   * posed.
   */
  useHumanoids(library: HumanLibrary | null, navigation: NavigationMaker | null): void {
    this.library = library;
    this.makeNavigation = navigation;
    this.walkable.clear();
    this.backs = new WeakMap();
    this.apart = new WeakMap();
  }

  /** What a character shows after the last `seek`: its pose, its own clips and its face. */
  shown(object: ObjectId): Shown {
    const s = this.need(object);
    return bodyPose(this.world, this.state, object, s, this.now);
  }

  private makeWorld(): World {
    // eslint-disable-next-line @typescript-eslint/no-this-alias
    const timeline = this;
    return {
      get library() {
        return timeline.library;
      },
      body: (object, moved) =>
        (moved ? this.withMoved(object, moved).body : this.bodies.get(object)) ?? null,
      scale: (state, object) => (state as SceneState).get(object)?.scale ?? v(1, 1, 1),
      ownClip: (object, clip) => this.shapes.get(object)?.clips?.get(clip) ?? null,
      gait: (object, gait) => this.shapes.get(object)?.gaits?.[gait] ?? null,
      coded: (object) => this.codedGaits.get(object) ?? null,
      ownWalk: (object) => this.shapes.get(object)?.ownWalk ?? null,
      flight: (object) => this.flights.get(object) ?? null,
      hops: (object) => this.shapes.get(object)?.hop === true,
      pose: (state, object) => scenePose(state as SceneState, object),
      targetNow: (state, target, t, but) => this.targetNow(state as SceneState, target, t, but),
      box: (state, target, t) =>
        this.subject(state as SceneState, [target], (of) => {
          const { position } = this.targetNow(state as SceneState, of, t);
          return { ...this.targetPose(state as SceneState, of), position };
        }),
      ownBox: (object) => this.shapes.get(object)?.box ?? null,
      seat: (object) => this.seatIn(object),
      thighs: (object) => this.thighsIn(object),
      lens: (state) => (state as SceneState).get(CAMERA)?.lens ?? this.baseLens,
      classOf: (object) => this.classes.get(object) ?? null,
      obstacles: (state) => this.areaOf(state as SceneState).obstacles,
      navigation: (state, extra) => this.navigationAt(state as SceneState, extra),
      ground: () => (this.floor ? this.floor.max.y : 0),
      rods: (state, target, t, limbs) => this.rodsOf(state as SceneState, target, t, limbs),
      handSize: (object, hand) => this.handSize(object, hand),
      hug: (state, object, target, t) => this.hugOf(state as SceneState, object, target, t),
      isObject: (target) => typeof target === 'string' && this.start.has(target),
      mover: (object) => Math.max(0, this.movers.indexOf(object)),
    };
  }

  /** A thing's seat, in its own axes at scale 1, or null if its top isn't where to sit. */
  private seatIn(object: ObjectId): Seat | null {
    const shape = this.shapes.get(object);
    if (!shape) return null;
    let seat = this.seats.get(shape);
    if (seat === undefined) {
      seat = shape.tops
        ? seatOf(this.classes.get(object)!, shape.box, shape.tops())
        : standInSeat(shape.box);
      this.seats.set(shape, seat);
    }
    return seat;
  }

  /** Where somebody's thighs are as they sit, at scale 1. */
  private thighsIn(object: ObjectId): Thighs | null {
    const shape = this.shapes.get(object);
    const body = this.bodies.get(object);
    const sat = this.library?.get('sitDown')?.keys.at(-1)?.pose;
    if (!shape?.thighs || !body || !sat) return null;
    let thighs = this.sitters.get(shape);
    if (thighs === undefined) {
      thighs = thighsOf(body, sat, shape.jointPlaces, shape.thighs());
      this.sitters.set(shape, thighs);
    }
    return thighs;
  }

  /**
   * The body of the character a target is, or is a joint of, where it is in the scene: its head,
   * neck and trunk, and the joint. As if it weren't reaching itself, or two people reaching for
   * each other would each wait on the other.
   */
  private rodsOf(state: SceneState, target: Target, t: Micros, limbs = false): readonly Rod[] {
    const object = typeof target === 'string' ? target : target.object;
    const s = state.get(object as ObjectId);
    const shape = this.shapes.get(object as ObjectId);
    // A cup or a door is held and pushed, with moving parts or without.
    if (!s || !shape?.rods || !ACTORS.includes(this.classes.get(object as ObjectId)!)) return [];
    const joint = typeof target === 'string' ? null : target.joint;
    const rods = shape.rods().filter((r) => limbs || isCore(r) || r.joint === joint);
    if (rods.length === 0) return [];
    const pose = scenePose(state, object as ObjectId);
    const inScene = (p: Vec3) => add(pose.position, rotate(pose.rotation, times(p, s.scale)));
    const size = Math.cbrt(s.scale.x * s.scale.y * s.scale.z);
    return rodsNow(rods, this.stillNow(state, object as ObjectId, t, 'lookAndReach')).map((r) => ({
      ...{ joint: r.joint, from: inScene(r.from), to: inScene(r.to) },
      ...{ thick: r.thick * size, skin: r.skin * size },
    }));
  }

  /** Who `object` is hugging: who it reaches for, if they reach for it too (`hug.ts`). */
  private hugOf(state: SceneState, object: ObjectId, target: Target, t: Micros): Hug | null {
    const split = (at: Target) =>
      typeof at === 'string'
        ? { who: at as ObjectId, joint: null }
        : { who: at.object as ObjectId, joint: at.joint };
    const { who, joint } = split(target);
    const s = state.get(who);
    const [shape, own] = [this.shapes.get(who), this.shapes.get(object)];
    const back = s?.body?.reach;
    if (who === object || !s || !shape?.rods || !own?.rods || !back || 'x' in Object(back.target))
      return null;
    const theirs = split(back.target as Target);
    if (theirs.who !== object || !isHugged(joint) || !isHugged(theirs.joint)) return null;
    if (!this.bodies.get(who) || !this.bodies.get(object)) return null;
    const [here, there] = [scenePose(state, object), scenePose(state, who)];
    const level = (p: Vec3) => unit(v(p.x, 0, p.z));
    const ahead = level(sub(there.position, here.position));
    const [mine, facing] = [here, there].map((p) => level(rotate(p.rotation, v(0, 0, 1))));
    if (!ahead || !mine || !facing) return null;
    const now = this.stillNow(state, who, t, 'lookAndReach');
    const inScene = (p: Vec3) => add(there.position, rotate(there.rotation, times(p, s.scale)));
    const [chest, neck] = (['chest', 'neck'] as JointName[]).map((j) => {
      const at = jointNow(j, now)?.at;
      return at && inScene(at);
    });
    if (!chest || !neck) return null;
    const upright = (neck.y - chest.y) / Math.max(1e-6, length(sub(neck, chest)));
    // As they rest, so that nobody changes over as they move.
    const tall = (id: ObjectId, of: Shape) =>
      (of.jointPlaces.get('neck' as JointName)?.y ?? 0) * state.get(id)!.scale.y;
    const [high, low] = [tall(object, own), tall(who, shape)];
    const more = high - low;
    const apart = length(
      sub(v(there.position.x, 0, there.position.z), v(here.position.x, 0, here.position.z)),
    );
    const weight =
      back.weight *
      // Each in the other's place, there's no way round.
      between(apart / Math.max(1e-6, Math.min(high, low)), 0.03, 0.17) *
      between(upright, 0.6, 0.85) *
      between(dot(mine, ahead), 0.3, 0.7) *
      between(-dot(facing, ahead), 0.3, 0.7);
    if (weight <= 0) return null;
    return {
      ...{ weight, chest, neck, ahead },
      trunk: this.rodsOf(state, who, t),
      over: Math.abs(more) > 1e-6 ? more > 0 : object < who,
    };
  }

  /**
   * How big a hand is, at scale 1. Its thickness allows for the cuff at its wrist, half way between
   * the hand's own and the arm's, or a coat's sleeve goes in.
   */
  private handSize(object: ObjectId, hand: Hand): HandSize {
    const shape = this.shapes.get(object);
    const wrist = shape?.jointPlaces.get(`${hand}Hand` as JointName);
    if (!wrist || !shape?.rods) return { thick: 0, long: 0 };
    const all = shape.rods();
    let known = this.hands.get(all);
    if (!known) this.hands.set(all, (known = new Map()));
    const before = known.get(hand);
    if (before) return before;
    const thickest = (joint: string) =>
      Math.max(0, ...all.filter((r) => r.joint === joint).map((r) => r.skin));
    const own = new RegExp(`^${hand}(Hand|Thumb|Index|Middle|Ring|Little)`);
    const arm = thickest(`${hand}LowerArm`);
    // Some have only fingers (Bat Pot), and some an arm with no hand drawn (Cool Bee).
    const fingers = all.filter((r) => r.joint !== null && own.test(r.joint)).map((r) => r.skin);
    const palm = thickest(`${hand}Hand`) || Math.max(0, ...fingers) || arm;
    const ends = all
      .filter((r) => r.joint !== null && own.test(r.joint))
      .flatMap((r) => [r.from, r.to].map((p) => length(sub(p, wrist)) + r.thick));
    const size = {
      thick: Math.max(palm, (palm + arm) / 2),
      long: Math.max(0, ...ends),
    };
    known.set(hand, size);
    return size;
  }

  /** How somebody stands, but for where they look or reach, worked out once for a moment. */
  private stillNow(state: SceneState, object: ObjectId, t: Micros, but: LeftOut): JointsNow {
    let known = this.apart.get(state);
    if (known?.t !== t) this.apart.set(state, (known = { t, of: new Map() }));
    const key = `${but} ${object}`;
    let now = known.of.get(key);
    if (!now) {
      const s = state.get(object)!;
      const shown = bodyPose(this.world, state, object, { ...s, body: without(s.body, but) }, t);
      known.of.set(key, (now = this.jointsNow(object, s, shown)));
    }
    return now;
  }

  /** Somebody's joints, and their body, once some of their joints have moved: worked out once. */
  private withMoved(object: ObjectId, moved: Moved): MovedParts {
    const known = this.movedParts.get(moved);
    if (known) return known;
    const { jointPlaces, jointTurns, jointParents, armHang } = this.shapes.get(object)!;
    const parents = parentsOf(this.classes.get(object)!, jointParents);
    const rest = movedRest(jointPlaces, jointTurns ?? new Map(), parents, moved);
    const body = Body.of(jointPlaces, armHang, { rest, hipsApart: hipsApart(parents) });
    const parts = { rest, body };
    this.movedParts.set(moved, parts);
    return parts;
  }

  private jointsNow(object: ObjectId, s: ObjectState, shown: Shown): JointsNow {
    const shape = this.shapes.get(object)!;
    return {
      cls: this.classes.get(object)!,
      ...(s.moved
        ? { rest: this.withMoved(object, s.moved).rest, made: shape.jointPlaces }
        : { rest: shape.jointPlaces }),
      facing: shape.jointTurns ?? new Map(),
      ...(shape.jointParents ? { parents: shape.jointParents } : {}),
      turned: shown.joints ?? s.joints,
      body: this.world.body(object, s.moved),
      shown,
    };
  }

  /**
   * The walkable area round what stays put where it is in `state`, built once for each layout and
   * each `extra`: how many metres more than a person needs are left round everything.
   */
  private navigationAt(state: SceneState, extra: number): Navigation | null {
    if (!this.makeNavigation) return null;
    const area = roomier(this.areaOf(state), extra);
    const key = area.obstacles
      .map((b) =>
        (b.corners ?? [b.min, b.max])
          .flatMap((p) => [p.x, p.y, p.z])
          .map((n) => n.toFixed(2))
          .join(','),
      )
      .join(';');
    if (!this.walkable.has(key)) this.walkable.set(key, this.makeNavigation(area));
    return this.walkable.get(key)!;
  }

  /** Replaces the scene and forgets every command. Throws if a vehicle can't be right. */
  load(setup: SceneSetup, shapeFor: (object: SceneObjectSetup) => Shape): void {
    const shapes = new Map(setup.objects.map((o) => [o.id, shapeFor(o)]));
    // A pose's joint the model doesn't have is left out, and the scene plays on (spec 03 1.3).
    this.start = startingState(setup, (id) => shapes.get(id));
    this.shining = setup.objects
      .filter((o) => shapes.get(o.id)!.light)
      .slice(0, LAMPS_MOST)
      .map((o) => o.id);
    this.setup = setup;
    this.curves.clear();
    this.markers = new Map(setup.markers.map((m) => [m.id, m.transform]));
    this.shapes = shapes;
    this.classes = new Map(setup.objects.map((o) => [o.id, o.class]));
    this.alices = new Map(
      setup.objects.flatMap((o) => {
        if (o.jointAxes !== 'alice') return [];
        const { jointPlaces, jointTurns, jointParents } = shapes.get(o.id)!;
        const parents = parentsOf(o.class, jointParents);
        const joints = aliceJoints(jointPlaces, jointTurns ?? new Map(), parents);
        return joints ? [[o.id, joints] as const] : [];
      }),
    );
    this.movers = setup.objects.filter((o) => ACTORS.includes(o.class)).map((o) => o.id);
    this.bodies = new Map(
      [...this.shapes].map(
        ([id, shape]) => [id, Body.of(shape.jointPlaces, shape.armHang)] as const,
      ),
    );
    this.codedGaits = new Map(
      [...this.shapes].map(([id, shape]) => {
        const own = this.bodies.get(id) || shape.gaits?.walk;
        return [id, own ? null : codedGait(shape.joints, shape.jointPlaces, shape.box)] as const;
      }),
    );
    this.flights = new Map(
      setup.objects.flatMap(({ id, class: cls }) => {
        const flight = this.bodies.get(id) ? null : flightOf(this.shapes.get(id)!, cls);
        return flight ? [[id, flight] as const] : [];
      }),
    );
    this.wornPairs = setup.objects
      .filter(
        (o) =>
          o.class === 'Flyer' &&
          isWornPair(this.shapes.get(o.id)!.joints, this.codedGaits.get(o.id) ?? null),
      )
      .map((o) => o.id);
    this.lifted = new Map(
      setup.objects.flatMap(({ id, class: cls }) => {
        const flight = this.flights.get(id);
        if (flight) return flight.own ? [] : [[id, flight.legLength] as const];
        const shape = this.shapes.get(id)!;
        const coded = this.codedGaits.get(id);
        const winged = cls === 'Flyer' && coded && coded.wings.length > 1 && !coded.legs.length;
        if (!winged || shape.gaits?.move || this.wornPairs.includes(id)) return [];
        return [[id, (shape.box.max.y - shape.box.min.y) * LEG_SHARE] as const];
      }),
    );
    this.walkable.clear();
    this.baseSky = skyOf(setup.backdrop);
    this.floor = isRoom(setup.backdrop) ? ROOM_FLOOR : null;
    this.clearGround = (resolveBackdropKnown(setup.backdrop).backdrop.ground?.opacity ?? 1) < 1;
    const degrees = setup.camera.fieldOfViewDegrees;
    this.baseLens = degrees === undefined ? ALICE_LENS : degrees / 360;
    this.reset();
  }

  /**
   * Changes one object's set-up, or the camera's transform, keeping every command (07-ux section
   * 7.2). Throws a `StageError` and changes nothing if the change can't be made.
   */
  setObject(object: ObjectId, change: ObjectChange): void {
    const setup = this.loaded();
    const { transform, opacity, paint, joints, jointPlaces, light } = change;
    if (transform) checkTransform(transform);
    if (opacity !== undefined && !(opacity >= 0 && opacity <= 1))
      throw bad('Opacity goes from 0 to 1.');
    if (joints) {
      const has = this.shapes.get(object)?.joints ?? [];
      for (const [joint, turn] of Object.entries(joints) as [JointName, Quat][]) {
        if (!has.includes(joint))
          throw new StageError('unknown_joint', `${object} has no joint called ${joint}.`);
        poseTurn(turn);
      }
    }
    if (jointPlaces) {
      const has = this.shapes.get(object)?.joints ?? [];
      for (const [joint, by] of Object.entries(jointPlaces) as [JointName, Vec3][]) {
        if (!has.includes(joint))
          throw new StageError('unknown_joint', `${object} has no joint called ${joint}.`);
        jointPlace(by);
      }
    }
    if (light && this.start.has(object) && !this.isLight(object)) throw notLight(object);
    const i = setup.objects.findIndex((o) => o.id === object);
    let next: SceneSetup;
    if (i >= 0) {
      const o = setup.objects[i]!;
      const { paint: painted, ...unpainted } = o;
      const now = paint === undefined ? painted : paint;
      const changed: SceneObjectSetup = {
        ...unpainted,
        ...(transform ? { transform } : {}),
        ...(opacity !== undefined ? { opacity } : {}),
        ...(now != null ? { paint: now } : {}),
        ...(joints ? { joints } : {}),
        ...(jointPlaces ? { jointPlaces } : {}),
        ...(light ? { light: { ...o.light, ...light } } : {}),
      };
      next = { ...setup, objects: setup.objects.map((x, k) => (k === i ? changed : x)) };
    } else if (object === CAMERA) {
      if (opacity !== undefined || paint !== undefined || joints || jointPlaces)
        throw bad('The camera has only a place, a turn and a size.');
      next = transform ? { ...setup, camera: { ...setup.camera, transform } } : setup;
    } else throw unknown(object);
    // Made before anything changes, so a bad paint leaves the scene as it was.
    const start = startingState(next, (id) => this.shapes.get(id));
    this.setup = next;
    this.start = start;
    this.restate();
  }

  /** Where an object's joints rest, in its own axes at scale 1: a moved one, where it is now. */
  private restOf(state: SceneState, object: ObjectId): ReadonlyMap<JointName, Vec3> {
    const moved = state.get(object)?.moved;
    return moved ? this.withMoved(object, moved).rest : this.shapes.get(object)!.jointPlaces;
  }

  /** Where a joint rests in the scene, carried by its object as it is now; null if it hasn't got it. */
  restPlace(object: ObjectId, joint: JointName): Vec3 | null {
    const rest = this.shapes.has(object) ? this.restOf(this.state, object).get(joint) : undefined;
    if (!rest) return null;
    const t = this.transform(object);
    return add(t.position, rotate(t.rotation, times(rest, t.scale)));
  }

  /** An object's pose in the set-up: each posed joint's turn from rest. */
  setupJoints(object: ObjectId): { readonly [joint: JointName]: Quat } {
    return this.loaded().objects.find((o) => o.id === object)?.joints ?? {};
  }

  /** Moves a marker in the set-up, keeping every command. */
  setMarker(id: string, transform: Transform): void {
    const setup = this.loaded();
    if (!this.markers.has(id))
      throw new StageError('unknown_object', `There is no marker called ${id} in this scene.`);
    checkTransform(transform);
    this.setup = {
      ...setup,
      markers: setup.markers.map((m) => (m.id === id ? { ...m, transform } : m)),
    };
    this.markers = new Map(this.setup.markers.map((m) => [m.id, m.transform]));
    this.restate();
  }

  /** The set-up's tracks, as the scene view has changed them (spec 24). */
  tracks(): readonly TrackSetup[] {
    return this.setup?.tracks ?? [];
  }

  /** Changes a track in the set-up. */
  setTrack(id: string, { points, looped, rails }: Omit<TrackSetup, 'id'>): void {
    const setup = this.loaded();
    if (!setup.tracks?.some((k) => k.id === id))
      throw new StageError('unknown_object', `There is no track called ${id} in this scene.`);
    if (!points.every(({ position: p, heading = 0 }) => [p.x, p.y, p.z, heading].every(isFinite)))
      throw bad('A track’s numbers must be finite.');
    if (points.length < (looped ? 3 : 2)) throw bad('A track needs more points.');
    if (rails && !(rails.gauge > 0 && Number.isFinite(rails.gauge)))
      throw bad('Rails are more than 0 m apart.');
    const track: TrackSetup = { id, points, looped, ...(rails ? { rails } : {}) };
    this.setup = { ...setup, tracks: setup.tracks.map((k) => (k.id === id ? track : k)) };
    this.curves.delete(id);
    this.restate();
  }

  /** The markers, where the set-up has them. */
  markerPlaces(): ReadonlyMap<string, { readonly position: Vec3; readonly rotation: Quat }> {
    return this.markers;
  }

  /** An object's box at scale 1, round its own origin. */
  box(object: ObjectId): Box | null {
    return this.shapes.get(object)?.box ?? null;
  }

  /** Where the set-up puts an object, or the camera, as the scene view has changed it. */
  placeInSetUp(object: ObjectId): Transform {
    const setup = this.loaded();
    const o = setup.objects.find((x) => x.id === object);
    if (o) return o.transform;
    if (object === CAMERA) return setup.camera.transform;
    throw unknown(object);
  }

  /** The ground's height: 0, or a room's floor. */
  ground(): number {
    return this.floor ? this.floor.max.y : 0;
  }

  /** Whether things may go under the ground: it's water, ice or a swamp. */
  seeIntoGround(): boolean {
    return this.clearGround;
  }

  /** The inside of a room, or null for open ground. */
  room(): Box | null {
    return this.floor && ROOM_INSIDE;
  }

  private loaded(): SceneSetup {
    if (!this.setup) throw bad('There is no scene loaded yet.');
    return this.setup;
  }

  /** Every command is resolved again from the set-up, and the scene shown at its time. */
  private restate(): void {
    this.resolved.clear();
    this.forgetFrom(0);
    this.sources.clear();
    this.walkable.clear();
    // A light's own values may have changed.
    this.flashes = null;
    this.seek(this.now);
  }

  /** Throws a `StageError` and adds none of them if any one is invalid. */
  schedule(commands: readonly StageCommand[]): void {
    for (const c of commands) this.validate(c);
    // Read now, not in the middle of the film as they first sit down.
    for (const c of commands)
      if (c.kind === 'posture' && c.posture === 'sit' && c.on) {
        if (typeof c.on === 'string') this.seatIn(c.on as ObjectId);
        this.thighsIn(c.object);
      }
    this.add(structuredClone(commands).map((c) => this.inModelAxes(c)));
  }

  /** Each joint's turn from its model's axes to Alice's; null for who doesn't need it (spec 25). */
  turnsToAlices(object: ObjectId): ReadonlyMap<JointName, Quat> | null {
    return this.alices.get(object) ?? null;
  }

  /** `posedAsAlice`, for somebody marked `jointAxes`; null for who doesn't need it (spec 25). */
  posedAsAlice(
    object: ObjectId,
    saved: ReadonlyMap<JointName, AliceTurn>,
    back: ReadonlyMap<JointName, Quat> | null,
  ): ReadonlyMap<JointName, Quat> | null {
    const alices = this.alices.get(object);
    const { jointTurns, jointParents } = this.shapes.get(object) ?? {};
    if (!alices || !jointTurns) return null;
    const parents = parentsOf(this.classes.get(object)!, jointParents);
    return posedAsAlice(saved, alices, jointTurns, parents, back);
  }

  /** A joint's turn, or its move by its own axes, from Alice's axes if its object goes by those. */
  private inModelAxes(c: StageCommand): StageCommand {
    if (c.kind !== 'joint' && c.kind !== 'jointMove') return c;
    const turn = this.alices.get(c.object)?.get(c.joint);
    if (!turn) return c;
    if (c.kind === 'joint') return { ...c, axis: rotate(turn, c.axis) };
    return c.along === 'joint' ? { ...c, by: rotate(turn, c.by) } : c;
  }

  /**
   * The viewer puts an object somewhere in the scene, now (spec 23, section 6): an instant move
   * and turn of the stage's own, after every other command there is at this time. What a block
   * still has to move it carries on from there. It takes over from the viewer's last one, unless
   * something else has started since, which may have used it, so a drag of any length stays small.
   */
  place(object: ObjectId, pose: Pose): void {
    this.need(object);
    const last = this.commands.findLastIndex((c) => c.start <= this.now);
    const { seq, object: whose } = this.commands[last] ?? {};
    if (seq !== undefined && whose === object && this.placings.has(seq)) {
      this.forgetFrom(last);
      this.commands.splice(last, 1);
      this.placings.delete(seq);
      this.resolved.delete(seq);
      this.seek(this.now);
    }
    const own = OWN_SEQ + this.placed++;
    this.placings.set(own, pose);
    this.add([
      {
        seq: own,
        object,
        start: this.now,
        duration: 0 as Micros,
        style: 'beginAndEndAbruptly',
        // What it is without its placing: `resolve` uses that, for the turn as well.
        kind: 'moveTo',
        target: pose.position,
      },
    ]);
  }

  /** How many of the viewer's own moves are kept, for a test. */
  placingsKept(): number {
    return this.placings.size;
  }

  /** Where an object is, relative to what carries it now. */
  ownPose(object: ObjectId): Pose {
    const { position, rotation } = this.need(object);
    return { position, rotation };
  }

  /** The place in the scene of a pose relative to what carries the object now. */
  carriedPose(object: ObjectId, pose: Pose): Pose {
    const { vehicle } = this.need(object);
    if (vehicle === null) return pose;
    const carrier = scenePose(this.state, vehicle);
    return {
      position: add(carrier.position, rotate(carrier.rotation, pose.position)),
      rotation: mul(carrier.rotation, pose.rotation),
    };
  }

  /**
   * Whether a block has moved an object itself, or changed what carries it, after the viewer moved
   * it at `since`: a move of the viewer's comes after everything else at its time.
   */
  movedByBlock(object: ObjectId, since: Micros): boolean {
    this.pushesTo(this.now, this.commands.length);
    return this.commands.some((c, i) => {
      if (c.object !== object || c.start > this.now || this.placings.has(c.seq)) return false;
      const r = this.resolve(i);
      if (r.kind === 'steer')
        return (
          (r.speed !== 0 || r.turns !== 0) &&
          this.pushEnd(this.pushed[i]!, this.now, Infinity) > since &&
          this.now > since
        );
      if (c.duration === 0 ? c.start <= since : c.start + c.duration <= since || this.now <= since)
        return false;
      return PLACING_KINDS.includes(r.kind);
    });
  }

  private add(added: readonly StageCommand[]): void {
    const inOrder = (a: StageCommand, b: StageCommand) => a.start - b.start || a.seq - b.seq;
    let first = this.commands.length;
    this.commands.push(...added);
    // Most come after all the others, as in a game that has gone on for long.
    if (added.some((c, i) => first + i > 0 && inOrder(this.commands[first + i - 1]!, c) > 0)) {
      this.commands.sort(inOrder);
      const fresh = new Set(added);
      first = this.commands.findIndex((c) => fresh.has(c));
    }
    // A command can change how later ones resolve, but never earlier ones, but for a "place" that
    // starts with a turn written after it (`facingThen`).
    const start = this.commands[first]?.start;
    let again = first;
    while (again > 0 && this.commands[again - 1]!.start === start) again--;
    for (let i = again; i < this.commands.length; i++) this.resolved.delete(this.commands[i]!.seq);
    this.forgetFrom(again);
    const from = this.commands[first]?.start ?? Infinity;
    for (const [key, { time }] of this.sources) if (time >= from) this.sources.delete(key);
    if (added.some((c) => FLASH_KINDS.includes(c.kind))) this.flashes?.use(this.lookChanges());
    this.seek(this.now);
  }

  /**
   * The missing sounds the commands scheduled so far name (spec 03 section 1.7), each once, in
   * the order of their first start: the end of the stage's `missing()`.
   */
  missingSounds(): readonly Missing[] {
    const named = new Set<string>();
    for (const c of this.commands) if (c.kind === 'sound' && c.missing) named.add(c.sound);
    return [...named].map((sound) => ({ kind: 'sound', sound }));
  }

  reset(): void {
    this.commands = [];
    this.placings.clear();
    this.resolved.clear();
    this.forgetFrom(0);
    this.sources.clear();
    this.flashes = null;
    this.seek(0);
  }

  seek(t: Micros): void {
    this.now = t;
    this.moveOn(t);
    this.state = this.evaluate(t);
  }

  time(): Micros {
    return this.now;
  }

  /**
   * What the scene's walkable area is built from (5.8): the boxes of everything that stays put,
   * where it starts, and where everyone stands. Characters move, so they aren't in the way.
   */
  navigationArea(): NavigationArea {
    return this.areaOf(this.start);
  }

  /** The same, from where things are in `state`. A thing being carried isn't in the way. */
  private areaOf(state: SceneState): NavigationArea {
    const obstacles: Obstacle[] = [];
    const include: Vec3[] = [];
    for (const [id, cls] of this.classes) {
      const { position, rotation } = scenePose(state, id);
      include.push(position);
      if (ACTORS.includes(cls) || this.isLight(id) || state.get(id)!.vehicle !== null) continue;
      const solid = this.shapes.get(id)?.solid;
      const size = state.get(id)!.scale;
      const inScene = (p: Vec3) => add(position, rotate(rotation, times(p, size)));
      if (solid) obstacles.push(...solid.map((part) => turnedBox(part, inScene)));
      else obstacles.push(this.subject(state, [id]));
    }
    return this.floor ? { obstacles, include, bounds: this.floor } : { obstacles, include };
  }

  /** The objects, the camera included; not `SCENE`. */
  objects(): readonly ObjectId[] {
    return [...this.start.keys()].filter((id) => id !== SCENE);
  }

  joints(object: ObjectId): readonly JointName[] {
    this.need(object);
    return this.shapes.get(object)?.joints ?? [];
  }

  /** The scene after the last `seek`. */
  current(): SceneState {
    return this.state;
  }

  /** How far the picture has faded to black after the last `seek`: 0 clear, 1 black. */
  fade(): number {
    return this.looks().fade;
  }

  /** The sky, light and fog after the last `seek`. */
  sky(): Sky {
    const { atmosphere, fromAbove, fromBelow, fog } = this.looks();
    return { atmosphere, fromAbove, fromBelow, fog };
  }

  /** Whether something is a placed light, which isn't seen in the film. */
  isLight(object: ObjectId): boolean {
    return this.shapes.get(object)?.light !== undefined;
  }

  /** The scene's placed lights that shine, as they're drawn after the last `seek`. */
  lamps(): readonly LampOn[] {
    if (this.shining.length === 0) return [];
    const looks = this.looks();
    return this.shining.map((object) => ({
      object,
      ...scenePose(this.state, object),
      ...this.lampInSetUp(object),
      colour: looks[lampPart(object, 'colour')] as Colour,
      brightness: looks[lampPart(object, 'brightness')] as number,
      reach: (looks[lampPart(object, 'reach')] as { metres: number }).metres,
    }));
  }

  /** What a light gives out as the set-up has it. */
  private lampInSetUp(object: ObjectId) {
    const own = this.loaded().objects.find((o) => o.id === object)?.light;
    return lampOf(this.shapes.get(object)!.light!, own);
  }

  /**
   * The set-up's small lamps, for the scene view: every light, where it is, and whether it's one
   * of those that shine.
   */
  lampsInSetUp(): readonly (LampOn & { readonly shines: boolean })[] {
    return this.objects()
      .filter((id) => this.isLight(id))
      .map((object) => ({
        object,
        ...scenePose(this.state, object),
        ...this.lampInSetUp(object),
        shines: this.shining.includes(object),
      }));
  }

  /** What can flash the picture, to draw: as the program has it, less any flashing (#1172). */
  private looks(): SceneLooks {
    if (!this.flashes) {
      const base: Record<string, Look> = {
        ...this.baseSky,
        fade: 0,
        colourLook: { film: filmColours([]) },
        darkCorners: 0,
        sunFlare: 0,
      };
      for (const id of this.shining) {
        const { colour, brightness, reach } = this.start.get(id)!.lamp!;
        base[lampPart(id, 'colour')] = colour;
        base[lampPart(id, 'brightness')] = brightness;
        base[lampPart(id, 'reach')] = { metres: reach };
      }
      this.flashes = new FlashLimit(base);
      this.flashes.use(this.lookChanges());
    }
    return this.flashes.at(this.now) as SceneLooks;
  }

  /** The commands that can flash the picture. */
  private lookChanges(): LookChange[] {
    return this.commands.flatMap((c, i): LookChange[] => {
      if (!FLASH_KINDS.includes(c.kind)) return [];
      if (c.kind === 'lamp' && !this.shining.includes(c.object)) return [];
      const r = this.resolve(i);
      const end = c.start + c.duration;
      const p = (t: Micros) => (c.duration === 0 ? 1 : ease(c.style, (t - c.start) / c.duration));
      switch (r.kind) {
        case 'skyColour':
          return [{ part: r.part, start: c.start, end, at: (t) => lerpColour(r.from, r.to, p(t)) }];
        case 'fog':
        case 'fade':
        case 'darkCorners':
        case 'sunFlare':
          return [{ part: r.kind, start: c.start, end, at: (t) => lerp(r.from, r.to, p(t)) }];
        case 'colourLook': {
          const film = (t: Micros) => filmColours(recoloured(r.from, r.to, p(t)));
          return [{ part: r.kind, start: c.start, end, at: (t) => ({ film: film(t) }) }];
        }
        case 'lamp': {
          const { from, to } = r;
          const { colour, brightness, reach } = to;
          const change = (part: keyof LampState, at: LookChange['at']): LookChange => ({
            part: lampPart(c.object, part),
            start: c.start,
            end,
            at,
          });
          return [
            ...(colour ? [change('colour', (t) => lerpColour(from.colour, colour, p(t)))] : []),
            ...(brightness !== undefined
              ? [change('brightness', (t) => lerp(from.brightness, brightness, p(t)))]
              : []),
            ...(reach !== undefined
              ? [change('reach', (t) => ({ metres: lerp(from.reach, reach, p(t)) }))]
              : []),
          ];
        }
        default:
          return [];
      }
    });
  }

  /** Whether anything scheduled so far is a camera look, and whether any is a focus. */
  hasFilmLooks(): boolean {
    return this.commands.some((c) => CAMERA_KINDS.includes(c.kind));
  }
  hasFocus(): boolean {
    return this.commands.some((c) => c.kind === 'focus');
  }

  /** The film's colours, dark corners and flare after the last `seek`. */
  film(): {
    readonly colours: FilmColours;
    readonly darkCorners: number;
    readonly sunFlare: number;
  } {
    const { colourLook, darkCorners, sunFlare } = this.looks();
    return { colours: colourLook.film, darkCorners, sunFlare };
  }

  /**
   * Where the camera's focus is after the last `seek`, or null with everything sharp. All of the
   * target is sharp, its nearest point to its furthest. One that's behind the camera leaves
   * everything blurred, as if the lens were focused on its own glass.
   */
  focus(): Focus | null {
    const focus = this.state.get(CAMERA)!.focus;
    if (!focus || focus.blur <= 0) return null;
    const camera = scenePose(this.state, CAMERA);
    const forward = rotate(camera.rotation, FORWARD);
    // Halfway between two is by how many metres go into one, as a lens works.
    let [near, far] = [0, 0];
    for (const { target, amount } of focus.on) {
      const { min, max } = this.subject(this.state, [target]);
      const away = [min.x, max.x].flatMap((x) =>
        [min.y, max.y].flatMap((y) =>
          [min.z, max.z].map((z) => dot(sub(v(x, y, z), camera.position), forward)),
        ),
      );
      near += amount / Math.max(NEAREST_FOCUS, Math.min(...away));
      far += amount / Math.max(NEAREST_FOCUS, Math.max(...away));
    }
    return { near: 1 / near, far: 1 / far, blur: focus.blur };
  }

  /** The weather after the last `seek`: two kinds while one changes to another. */
  weather(): readonly WeatherOn[] {
    return this.state.get(SCENE)!.weather ?? [];
  }

  /** Whether anything scheduled so far draws particles. */
  hasParticles(): boolean {
    return this.commands.some((c) => c.kind === 'effect' || c.kind === 'weather');
  }

  /** The effects there's anything to see of after the last `seek`, in the order they started. */
  effects(): readonly EffectOn[] {
    const on = [...this.state.values()].flatMap((s) => s.effects ?? []);
    if (on.length === 0) return [];
    const shares = (this.shared ??= this.shares());
    return this.commands.flatMap((c): EffectOn[] => {
      if (c.kind !== 'effect' || !on.some((e) => e.seq === c.seq)) return [];
      return [
        {
          seq: c.seq,
          effect: c.effect,
          elapsed: (this.now - c.start) / 1_000_000,
          duration: c.duration / 1_000_000,
          lingers: EFFECT_LINGERS[c.effect] / 1_000_000,
          repeat: c.repeat === true,
          colour: c.colour === undefined ? null : paintColour(c.colour),
          share: shares.get(c.seq)!,
          source: (tick) => this.sourceOf(c, tick),
        },
      ];
    });
  }

  /**
   * How much of what it needs each effect has, 0 to 1: a scene has room for 2,000 particles, and
   * the earliest effects keep theirs. It's settled as an effect starts, so none it's drawing go.
   */
  private shares(): Map<number, number> {
    const out = new Map<number, number>();
    let given: { readonly until: Micros; readonly count: number }[] = [];
    for (const c of this.commands) {
      if (c.kind !== 'effect') continue;
      const lingers = EFFECT_LINGERS[c.effect];
      given = given.filter((g) => g.until > c.start);
      const taken = given.reduce((sum, g) => sum + g.count, 0);
      const needs = effectNeeds(c.effect, c.repeat === true, lingers / 1_000_000);
      const count = Math.min(needs, Math.max(0, SCENE_MOST - taken));
      given.push({ until: c.start + c.duration + lingers, count });
      out.set(c.seq, count / needs);
    }
    return out;
  }

  /** Where an effect's particles began, `tick` steps after it started. */
  private sourceOf(c: StageCommand & { readonly kind: 'effect' }, tick: number): Source {
    const key = `${c.seq} ${tick}`;
    const known = this.sources.get(key);
    if (known) return known.source;
    const time = c.start + tick * TICK;
    const state = this.evaluate(time);
    const source = this.effectSource(state, c, time);
    this.sources.set(key, { time, source });
    return source;
  }

  private effectSource(
    state: SceneState,
    c: StageCommand & { readonly kind: 'effect' },
    time: Micros,
  ): Source {
    const s = state.get(c.object)!;
    const shape = this.shapes.get(c.object)!;
    const pose = this.drawnPose(state, c.object, time);
    const inScene = (p: Vec3) => add(pose.position, rotate(pose.rotation, times(p, s.scale)));
    const size = times(extents(shape.box), s.scale);
    // What suits the object: the middle of its two longest sides, so a long boat's splash is big
    // and a flat rug's smoke isn't nothing.
    const [, middle, longest] = [size.x, size.y, size.z].sort((a, b) => a - b);
    const suits = Math.max(EFFECT_LEAST, (middle! + longest!) / 2) * c.size;
    if (c.joint !== undefined) {
      const shown = bodyPose(this.world, state, c.object, s, time);
      const at = jointNow(c.joint, this.jointsNow(c.object, s, shown))?.at;
      return { at: inScene(at ?? centre(shape.box)), size: suits, wide: 0, tall: 0 };
    }
    const wide = (size.x + size.z) / 4;
    const tall = size.y / 2;
    if (c.effect !== 'splash') return { at: inScene(centre(shape.box)), size: suits, wide, tall };
    // Its foot: the lowest part of its box, however it's turned.
    const { min, max } = shape.box;
    const corners = [min.x, max.x].flatMap((x) =>
      [min.y, max.y].flatMap((y) => [min.z, max.z].map((z) => inScene(v(x, y, z)))),
    );
    const at = inScene(centre(shape.box));
    return { at: v(at.x, Math.min(...corners.map((p) => p.y)), at.z), size: suits, wide, tall };
  }

  /** The camera's vertical viewing angle in turns after the last `seek`. */
  lens(): number {
    return this.state.get(CAMERA)!.lens ?? this.baseLens;
  }

  /** An object's transform in the scene after the last `seek`. */
  transform(object: ObjectId): Transform {
    return sceneTransform(this.state, this.require(this.state, object));
  }

  /**
   * Where an object is drawn after the last `seek`: its `transform`, but for worn wings, which go
   * with their wearer's back as it bows, sits or breathes (the owner's report, 26 Dec 2026).
   * Distances, touching and blocks go by `transform`, as they always have.
   */
  drawn(object: ObjectId): Transform {
    const pose = this.drawnPose(this.state, this.require(this.state, object), this.now);
    return { ...pose, scale: this.state.get(object)!.scale };
  }

  private drawnPose(
    state: SceneState,
    id: ObjectId,
    t: Micros,
    limit = this.commands.length,
  ): Pose {
    const { position, rotation, vehicle } = state.get(id)!;
    if (vehicle === null) return { position, rotation };
    const back = this.withBack(state, id, t, limit);
    const own = back ? carriedBy(back, { position, rotation }) : { position, rotation };
    return carriedBy(this.drawnPose(state, vehicle, t, limit), own);
  }

  /**
   * How a worn pair's wearer has moved its back since the pair was put on, in the wearer's own
   * axes; null for anything else. So a pair stays just where it was put, on the wearer as it
   * stood at that moment, however the scene is played or sought. The wearer's looking and
   * reaching don't turn its back, so they're left out.
   */
  private withBack(state: SceneState, id: ObjectId, t: Micros, limit: number): Pose | null {
    if (!this.wornPairs.includes(id)) return null;
    let known = this.backs.get(state);
    if (!known) this.backs.set(state, (known = new Map()));
    if (known.has(id)) return known.get(id)!;
    const wearer = state.get(id)!.vehicle!;
    const now = this.back(state, wearer, t);
    const then = now && this.backWhenPutOn(id, wearer, t, limit);
    let moved: Pose | null = null;
    if (now && then) {
      const rotation = mul(now.rotation, conjugate(then.rotation));
      moved = { position: sub(now.position, rotate(rotation, then.position)), rotation };
    }
    known.set(id, moved);
    return moved;
  }

  /** The wearer's back at the moment `id` last got onto it, which may be the scene's start. */
  private backWhenPutOn(id: ObjectId, wearer: ObjectId, t: Micros, limit: number): Pose | null {
    for (let i = limit - 1; i >= 0; i--) {
      const c = this.commands[i]!;
      if (c.start > t || c.object !== id || c.kind !== 'vehicle') continue;
      const r = this.resolve(i);
      // A ride that would loop back changed nothing (`boarding`).
      if (r.kind === 'vehicle' && r.vehicle === c.vehicle)
        return this.back(this.evaluate(c.start, i), wearer, c.start);
    }
    return this.back(this.start, wearer, 0);
  }

  /** Where someone's upper back is from their own place, at their size; null if they've no body. */
  private back(state: SceneState, wearer: ObjectId, t: Micros): Pose | null {
    if (!this.bodies.get(wearer)) return null;
    const s = state.get(wearer)!;
    const back = backNow(this.stillNow(state, wearer, t, 'lookAndReach'));
    return back && { position: times(back.position, s.scale), rotation: back.rotation };
  }

  speech(object: ObjectId): Speech | null {
    return this.need(object).speech;
  }

  answer(query: StageQuery, touching: Touching): StageQueryResult {
    const state = this.evaluate(query.at);
    const place = (id: ObjectId): Placed => ({
      id,
      transform: sceneTransform(state, this.require(state, id)),
    });
    const target = (t: Target) => {
      this.checkTarget(t);
      return this.targetPose(state, t);
    };
    switch (query.kind) {
      case 'transform': {
        const { position, rotation } = target(query.object);
        const object = typeof query.object === 'string' ? query.object : query.object.object;
        const scaled = this.start.has(object) ? state.get(object)!.scale : v(1, 1, 1);
        return { kind: 'transform', value: { position, rotation, scale: scaled } };
      }
      case 'drawn':
        this.checkTarget(query.object);
        return { kind: 'drawn', value: this.drawnPlace(state, query.object, query.at) };
      case 'distance': {
        const [from, to] = [query.from, query.to].map((t) => {
          this.checkTarget(t);
          return this.targetNow(state, t, query.at).position;
        });
        return { kind: 'distance', value: length(sub(from!, to!)) };
      }
      case 'isColliding':
        // A light is only light: nothing bumps into it.
        return {
          kind: 'isColliding',
          value:
            touching(place(query.a), place(query.b)) &&
            !this.isLight(query.a) &&
            !this.isLight(query.b),
        };
      case 'isVisible':
        return {
          kind: 'isVisible',
          value: state.get(this.require(state, query.object))!.opacity > 0,
        };
      case 'size': {
        if (typeof query.object !== 'string') throw notYet('the size of a joint');
        const id = this.require(state, query.object);
        const box = this.shapes.get(id)?.box;
        if (!box) return { kind: 'size', value: v(0, 0, 0), centre: v(0, 0, 0) };
        const { scale } = state.get(id)!;
        const centre = times(times(add(box.min, box.max), v(0.5, 0.5, 0.5)), scale);
        return { kind: 'size', value: times(extents(box), scale), centre };
      }
      case 'look': {
        const s = state.get(this.require(state, query.object))!;
        const value = { paint: s.paint, opacity: s.opacity, backPaint: s.backPaint, text: s.text };
        return { kind: 'look', value };
      }
      case 'vehicle':
        return { kind: 'vehicle', value: state.get(this.require(state, query.object))!.vehicle };
      case 'sceneLook': {
        const sky = state.get(SCENE)!.sky ?? this.baseSky;
        const value = {
          atmosphere: hex(sky.atmosphere),
          fromAbove: hex(sky.fromAbove),
          fromBelow: hex(sky.fromBelow),
          fog: sky.fog,
        };
        return { kind: 'sceneLook', value };
      }
      case 'lamp': {
        const lamp = state.get(this.require(state, query.object))!.lamp;
        if (!lamp) throw notLight(query.object);
        const { brightness, reach } = lamp;
        return { kind: 'lamp', value: { brightness, colour: hex(lamp.colour), reach } };
      }
      case 'lens':
        return { kind: 'lens', value: state.get(CAMERA)!.lens ?? this.baseLens };
      case 'jointChain': {
        // The joint map numbers a chain from its root (`tail`, `tail2`…) and ends a tail at its tip.
        const joints = this.shapes.get(this.require(state, query.object))?.joints ?? [];
        const chain = query.chain === 'neck' ? /^neck\d*$/ : /^tail(\d*|Tip)$/;
        const place = (j: string) =>
          j.endsWith('Tip') ? Infinity : Number(j.replace(/\D/g, '') || 1);
        const value = joints.filter((j) => chain.test(j)).sort((a, b) => place(a) - place(b));
        return { kind: 'jointChain', value };
      }
      case 'naturalDuration': {
        const c = {
          ...query.action,
          seq: -1,
          start: query.at,
          duration: 0,
          style: 'beginAndEndGently',
        } as StageCommand;
        this.validate(c);
        if (c.kind === 'effect') return { kind: 'naturalDuration', value: PUFF };
        if (c.kind === 'goAlong') {
          const { run, pace } = this.alongTrack(state, c);
          const seconds = run.length / (c.speed ?? pace);
          return { kind: 'naturalDuration', value: Math.round(seconds * 1_000_000) };
        }
        if (!isAction(c)) return { kind: 'naturalDuration', value: 0 };
        const here = scenePose(state, c.object);
        const seconds = naturalLength(resolveAction(this.world, c, state, here));
        return { kind: 'naturalDuration', value: Math.round(seconds * 1_000_000) };
      }
    }
  }

  stateHash(): number {
    return hashState(this.state);
  }

  /**
   * What a "paint" does to a side. A colour takes the place of its picture, and "original" brings it
   * back with the colour the scene started with round it. The original of a side with no picture is
   * the model's own.
   */
  private painting(object: ObjectId, side: 'front' | 'back', to: string | null) {
    const start = this.start.get(object)!;
    const front = side === 'front';
    const picture = to === null ? (front ? start.picture : start.backPicture) : null;
    if (picture === null) return { to, picture };
    return { to: front ? start.paint : start.backPaint, picture };
  }

  private need(object: ObjectId): ObjectState {
    return this.state.get(this.require(this.state, object))!;
  }

  /** An object, not `SCENE`. */
  private require(state: SceneState, object: ObjectId): ObjectId {
    if (!state.has(object) || object === SCENE) throw unknown(object);
    return object;
  }

  /** Forgets what was worked out from command `index` and those after it, which have changed. */
  private forgetFrom(index: number): void {
    this.forgetPushes(index);
    this.shared = null;
    if (index < this.listed) {
      for (const own of this.own.values()) while (own.at(-1)! >= index) own.pop();
      for (const { at, ends } of this.turning.values())
        while (at.at(-1)! >= index) {
          at.pop();
          ends.pop();
        }
      this.listed = index;
    }
    // What's new or changed may turn a move that's still going, from when it starts.
    const start = this.commands[index]?.start ?? Infinity;
    if (index === 0) this.curved.clear();
    else if (this.curved.size > 0) {
      const changed = new Set(this.commands.slice(index).map((c) => c.object));
      for (const [seq, { object, turning, index: own, first, move }] of this.curved)
        if (own >= index) this.curved.delete(seq);
        else if (changed.has(object))
          move.forget(this.turning.get(turning)!.at.length - first, start);
    }
    const { ended } = this;
    // From the first on, the set-up may have changed as well.
    // And one that comes late may turn a move that had ended.
    const isLate = start < (ended?.at ?? 0);
    if (!ended || index === 0 || index <= ended.last || isLate) this.ended = null;
    else if (index < ended.next) {
      ended.going = ended.going.filter((i) => i < index);
      ended.next = index;
    }
  }

  /** Where the commands on an object itself are among them all, in order. */
  private ownCommands(id: ObjectId): readonly number[] {
    for (; this.listed < this.commands.length; this.listed++) {
      const c = this.commands[this.listed]!;
      const own = this.own.get(c.object);
      if (own) own.push(this.listed);
      else this.own.set(c.object, [this.listed]);
      if (c.kind === 'joint') this.listTurning(jointKey(c.object, c.joint));
      else if (c.kind === 'pose')
        for (const joint of this.joints(c.object)) this.listTurning(jointKey(c.object, joint));
      // The viewer can turn it too, as they drag it.
      else if (TURNING_KINDS.includes(c.kind) || this.placings.has(c.seq))
        this.listTurning(c.object);
    }
    return this.own.get(id) ?? [];
  }

  /** Adds the command being listed to what turns an object or a joint. */
  private listTurning(of: ObjectId | JointKey): void {
    const { start, duration } = this.commands[this.listed]!;
    let turning = this.turning.get(of);
    if (!turning) this.turning.set(of, (turning = { at: [], ends: [] }));
    turning.at.push(this.listed);
    turning.ends.push(Math.max(turning.ends.at(-1) ?? 0, start + duration));
  }

  /**
   * How far move `i` has come by `t` if a turn of its object's own bends it, or of its `joint`'s, or
   * null if none does.
   */
  private bent(
    i: number,
    delta: Vec3,
    t: Micros,
    own?: { readonly joint: JointName; readonly before: Quat },
  ): Vec3 | null {
    const c = this.commands[i]!;
    if (c.duration === 0) return null;
    // What a "place" waits for is only which way something faces, and its turns may be others.
    if (this.placing) return null;
    const end = c.start + c.duration;
    let curve = this.curved.get(c.seq);
    if (!curve) {
      const turning = own ? jointKey(c.object, own.joint) : c.object;
      const first = this.firstTurning(i, end, turning);
      if (first === null) return null;
      const move = new CurvedMove(c, delta, own?.before);
      curve = { object: c.object, turning, index: i, first, move };
      this.curved.set(c.seq, curve);
    }
    const { first, move } = curve;
    this.ownCommands(c.object);
    const { at } = this.turning.get(curve.turning)!;
    for (let k = first + move.known; k < at.length; k++) {
      if (this.commands[at[k]!]!.start >= end) break;
      move.add(this.turningBy(at[k]!, i, own?.joint));
    }
    return move.at(Math.min(t, end));
  }

  /** The first that turns what move `i` moves as it goes, in `turning`; null if nothing does. */
  private firstTurning(i: number, end: number, of: ObjectId | JointKey): number | null {
    const { object, start } = this.commands[i]!;
    this.ownCommands(object);
    const turning = this.turning.get(of);
    if (!turning) return null;
    const { at, ends } = turning;
    // Past the last that starts before the move ends.
    let [low, past] = [0, at.length];
    while (low < past) {
      const middle = (low + past) >> 1;
      if (this.commands[at[middle]!]!.start < end) low = middle + 1;
      else past = middle;
    }
    let first: number | null = null;
    let bends = false;
    for (let k = past - 1; k >= 0 && (ends[k]! > start || at[k]! > i); k--) {
      const c = this.commands[at[k]!]!;
      if (c.start + c.duration <= start && at[k]! < i) continue;
      first = k;
      if (c.kind !== 'vehicle') bends = true;
    }
    return bends ? first : null;
  }

  /** What command `k` does to turn move `i`, of a whole object or one `joint`. */
  private turningBy(k: number, i: number, joint?: JointName): Turning {
    const c = this.commands[k]!;
    const boards = c.kind === 'vehicle';
    return {
      ...{ start: c.start, end: boards ? c.start : c.start + c.duration },
      ...{ isLater: k > i, boards },
      by: (t) => {
        const r = this.resolve(k);
        if (r.kind === 'vehicle') return r.turn;
        const p = c.duration === 0 ? 1 : ease(c.style, (t - c.start) / c.duration);
        if (r.kind === 'joints') {
          const own = r.turns.filter((j) => j.joint === joint);
          return own.reduce((sum, j) => mul(sum, axisTurns(j.axis, j.turns * p)), IDENTITY_Q);
        }
        if (r.kind !== 'rotate' && r.kind !== 'shift') return IDENTITY_Q;
        return axisTurns(r.axis, r.turns * p);
      },
    };
  }

  /** Does what command `i` has done by `t`. */
  private applyBy(s: ObjectState, i: number, p: number, t: Micros, state: SceneState): Resolved {
    const c = this.commands[i]!;
    const r = this.resolve(i);
    if (r.kind === 'jointMove') {
      const { joint, turned } = r;
      const by =
        (turned && this.bent(i, r.by, t, { joint, before: turned.before })) ??
        scale(turned ? rotate(turned.now, r.by) : r.by, p);
      s.moved = movedOn(s.moved, joint, r.placed(by));
      return r;
    }
    const by = r.kind === 'translate' && r.ahead ? this.bent(i, r.delta, t) : null;
    if (by) s.position = add(s.position, by);
    else apply(s, r, p, t, c, state);
    return r;
  }

  /**
   * Gets ready to show `t`: adds what has long ended to `ended`. A game goes on for minutes, with
   * dozens of blocks a second, and each frame would otherwise go through them all. An ended block
   * does the same at any later time, and the sums are the same ones in the same order, so nothing
   * looks different. Going back to before it all starts again from the set-up.
   */
  private moveOn(t: Micros): void {
    if (this.ended && t < this.ended.at) this.ended = null;
    const ended = (this.ended ??= {
      ...{ state: copied(this.start), at: 0, last: -1, going: [], next: 0 },
    });
    while (ended.next < this.commands.length && this.commands[ended.next]!.start <= t) {
      const i = ended.next;
      // First, so working out what a command means needn't go through them either.
      this.addEnded(ended, this.commands[i]!.start - LONG_ENDED);
      this.resolve(i);
      ended.going.push(i);
      ended.next++;
    }
    this.addEnded(ended, t - LONG_ENDED);
  }

  private addEnded(ended: Ended, by: Micros): void {
    if (ended.going.length === 0) return;
    this.pushesTo(by, ended.next);
    // What's still going keeps the later ones that change the same things, as their order counts.
    const waiting = new Set<ObjectId | 'rides'>();
    ended.going = ended.going.filter((i, k, going) => {
      const c = this.commands[i]!;
      const { ends, last } = this.endOf(i, going.slice(k + 1));
      if (ends > by || changes(c).some((id) => waiting.has(id))) {
        for (const id of changes(c)) waiting.add(id);
        return true;
      }
      const s = ended.state.get(c.object)!;
      const push = c.kind === 'steer' ? this.pushed[i]! : null;
      if (!push) {
        this.applyBy(s, i, 1, ends, ended.state);
        this.curved.delete(c.seq);
      } else if (!push.next?.goesOn) pushed(s, push, this.steer(push), ends);
      ended.at = Math.max(ended.at, ends);
      ended.last = Math.max(ended.last, last);
      return false;
    });
  }

  /**
   * When what a command does stops changing with time, or `Infinity` if that isn't known yet, and
   * the last command that goes by.
   */
  private endOf(i: number, later: readonly number[]): { ends: Micros; last: number } {
    const c = this.commands[i]!;
    const end = c.start + c.duration;
    if (c.kind === 'effect') return { ends: end + EFFECT_LINGERS[c.effect], last: i };
    if (c.kind !== 'steer') return { ends: end, last: i };
    const push = this.pushed[i];
    if (!push) return { ends: Infinity, last: i };
    if (push.next) return { ends: push.next.start, last: push.next.index };
    // Let go of, it stays where it is once its steps are done. No later push goes on from it if
    // something else has been told to it since (`pushAt`).
    const { speed, turns } = this.steer(push);
    const since = later.find(
      (k) => this.commands[k]!.kind !== 'steer' && changes(this.commands[k]!).includes(c.object),
    );
    return speed === 0 && turns === 0 && since !== undefined
      ? { ends: c.start + STEPS_EASE, last: since }
      : { ends: Infinity, last: i };
  }

  /** What has ended, for the scene at `t`; null if something in it hadn't yet, or doesn't count. */
  private endedBy(t: Micros, limit: number): Ended | null {
    const { ended } = this;
    const counted = Math.min(limit, this.placing?.at ?? limit);
    return ended && t >= ended.at && ended.last < counted ? ended : null;
  }

  /** A "place" that `facingThen` is looking past, and the turns that start with it. */
  private placing: {
    readonly at: number;
    readonly turns: ReadonlySet<number>;
    /** The turns as they are without the "place", kept for this look only. */
    readonly resolved: Map<number, Resolved>;
  } | null = null;

  /**
   * How what "place" moves (command `i`) will face, once it and any turn of its own that starts at
   * the same moment are done, whichever was written first. "Point at" and "turn to face" written
   * after it don't count: they go by where it will be, so each would wait on the other.
   */
  private facingThen(i: number, carrier: Quat): Quat {
    const c = this.commands[i]!;
    const turns = this.commands.flatMap((o, k) => {
      if (k <= i || o.start !== c.start || o.object !== c.object) return [];
      const turn = o.kind === 'rotate' || (o.kind === 'orient' && !isPointAt(o.to));
      return turn ? [k] : [];
    });
    const own = this.commands.filter((o) => o.start === c.start && o.object === c.object);
    const end = Math.max(...own.map((o) => o.start + o.duration)) as Micros;
    const was = this.placing;
    this.placing = { at: i, turns: new Set(turns), resolved: new Map() };
    try {
      const then = this.evaluate(end, Math.max(i, ...turns) + 1);
      return mul(carrier, then.get(c.object)!.rotation);
    } finally {
      this.placing = was;
    }
  }

  /** The scene at `t`, counting commands before index `limit` (in start, seq order) only. */
  private evaluate(t: Micros, limit = this.commands.length): SceneState {
    this.pushesTo(t, limit);
    // Asked for after the pushes, as listing them can work some out.
    const ended = this.endedBy(t, limit);
    const state = copied(ended?.state ?? this.start);
    const steering = new Map<
      ObjectId,
      { readonly steps: SteeredWalk | null; readonly push: Push }
    >();
    const does = (i: number) => {
      const c = this.commands[i]!;
      if (this.placing && i >= this.placing.at && !this.placing.turns.has(i)) return;
      if (c.kind === 'steer') {
        const push = this.pushed[i]!;
        // The one that goes on from it has what it came to.
        const { next } = push;
        if (next?.goesOn && next.index < (this.placing?.at ?? limit) && this.counts(next, t, limit))
          return;
        const r = this.steer(push);
        pushed(state.get(c.object)!, push, r, Math.min(t, this.pushEnd(push, t, limit)));
        steering.set(c.object, { steps: r.steps, push: this.stepsOf(push) });
        return;
      }
      const p = c.duration === 0 ? 1 : ease(c.style, (t - c.start) / c.duration);
      const r = this.applyBy(state.get(c.object)!, i, p, t, state);
      this.flying(state.get(c.object)!, r, t, c);
    };
    const counts = (i: number) => i < limit && this.commands[i]!.start <= t;
    for (const i of ended?.going ?? []) if (counts(i)) does(i);
    for (let i = ended?.next ?? 0; counts(i); i++) does(i);
    // Wings turn nothing round, and they'd ask where the "place" goes.
    if (this.placing) return state;
    for (const [id, { steps, push }] of steering) {
      if (!steps) continue;
      const went = gone(push, t / 1_000_000);
      const tall = steps.walk.height;
      steeredSteps(state.get(id)!, steps, {
        ahead: went.ahead * tall,
        back: went.back * tall,
        lately: (of) => went.lately((speed) => of(speed * tall)),
        moving: went.moving,
      });
    }
    for (const id of this.wornPairs) this.beating(state.get(id)!, id, t, limit);
    for (const id of this.lifted.keys()) this.airborne(state.get(id)!, id, t, limit);
    return state;
  }

  /** Lists the pushes among the first `limit` commands that have begun by `t`. */
  private pushesTo(t: Micros, limit: number): void {
    // Those after a "place" are worked out from where it puts things, so not while it's left out.
    const stop = Math.min(limit, this.placing?.at ?? limit);
    for (let i = this.pushed.length; i < stop && this.commands[i]!.start <= t; i++) {
      const c = this.commands[i]!;
      this.pushed.push(c.kind === 'steer' ? this.pushAt(i, c) : null);
    }
  }

  private pushAt(index: number, { object, start }: StageCommand): Pushed {
    const previous = this.lastPushed.get(object) ?? null;
    let goesOn = previous !== null;
    for (let i = index - 1; goesOn && i > previous!.index; i--) {
      const c = this.commands[i]!;
      // Somebody who picks it up or puts it down moves it too.
      goesOn = c.object !== object && c.kind !== 'pickUp' && c.kind !== 'putDown';
    }
    const push: Pushed = {
      ...{ object, index, start, previous, next: null, goesOn, steps: null },
      ...(goesOn
        ? afterPush(previous!, this.steer(previous!), start)
        : { by: v(0, 0, 0), turned: IDENTITY_Q }),
    };
    if (previous) previous.next = push;
    this.lastPushed.set(object, push);
    return push;
  }

  /** Forgets the pushes from command `index` on: those, or what comes before them, have changed. */
  private forgetPushes(index: number): void {
    while (this.pushed.length > index) {
      const push = this.pushed.pop();
      if (!push) continue;
      if (push.previous) {
        push.previous.next = null;
        this.lastPushed.set(push.object, push.previous);
      } else this.lastPushed.delete(push.object);
    }
  }

  private steer({ index }: Pushed): Steer {
    return this.resolve(index) as Steer;
  }

  /**
   * A push and those before it, as its object's steps count them: by its height, so its steps don't
   * skip while it grows.
   */
  private stepsOf(push: Pushed): Push {
    if (push.steps) return push.steps;
    const { speed, steps } = this.steer(push);
    return (push.steps = pushAfter(
      push.previous && this.stepsOf(push.previous),
      push.start / 1_000_000,
      speed / (steps?.walk.height ?? 1),
    ));
  }

  /** Whether a push is among the first `limit` commands and has begun by `t`, so nothing looks ahead. */
  private counts({ index, start }: Pushed, t: Micros, limit: number): boolean {
    return index < limit && start <= t;
  }

  /** Until when a push holds: the same object's next one, of those that count, or for ever. */
  private pushEnd(push: Pushed, t: Micros, limit: number): Micros {
    if (push.next) return this.counts(push.next, t, limit) ? push.next.start : Infinity;
    if (!this.placing) return Infinity;
    // `pushesTo` hasn't listed those after the "place".
    for (let i = this.pushed.length; i < limit && this.commands[i]!.start <= t; i++) {
      const c = this.commands[i]!;
      if (c.kind === 'steer' && c.object === push.object) return c.start;
    }
    return Infinity;
  }

  /**
   * Worn wings beat while whoever wears them moves through the scene: walks, runs or is moved by a
   * block of its own. Someone carried (in a boat, say) isn't moving, nor is someone turning on the
   * spot. The learner's own spread, fold or turn of a wing wins (`worn-wings.ts`).
   */
  private beating(s: ObjectState, id: ObjectId, t: Micros, limit: number): void {
    // Walking somewhere themselves, they beat already.
    if (s.body?.layers.some((l) => l.coded)) return;
    const seconds = (at: Micros) => at / 1_000_000;
    const rides: { on: ObjectId | null; from: Micros }[] = [
      { on: this.start.get(id)!.vehicle, from: 0 },
    ];
    const moves: { object: ObjectId; start: Micros; end: Micros }[] = [];
    const pushing = new Map<ObjectId, { end: Micros }>();
    const begun = (i: number) => i < limit && this.commands[i]!.start <= t;
    for (const i of this.ownCommands(id).filter(begun)) {
      const { start } = this.commands[i]!;
      const r = this.resolve(i);
      if (r.kind === 'vehicle') rides.push({ on: r.vehicle, from: start });
    }
    const wearers = new Set(rides.flatMap(({ on }) => (on === null || on === id ? [] : [on])));
    for (const i of [...wearers].flatMap((on) => this.ownCommands(on).filter(begun))) {
      const c = this.commands[i]!;
      if (c.kind === 'steer') {
        const push = this.pushed[i]!;
        if (this.steer(push).speed === 0) continue;
        // One after another is one move.
        const end = this.pushEnd(push, t, limit);
        const last = pushing.get(c.object);
        if (last?.end === c.start) last.end = end;
        else if (end > c.start) {
          const move = { object: c.object, start: c.start, end };
          moves.push(move);
          pushing.set(c.object, move);
        }
        continue;
      }
      const end = c.start + c.duration;
      if (end > c.start && travels(this.resolve(i)))
        moves.push({ object: c.object, start: c.start, end });
    }
    const worn = rides.flatMap(({ on, from }, i) => {
      const until = rides[i + 1]?.from ?? Infinity;
      return moves
        .filter((m) => m.object === on && m.start < until && m.end > from)
        .map((m) => ({
          start: seconds(Math.max(m.start, from)),
          end: seconds(Math.min(m.end, until)),
        }));
    });
    if (worn.length === 0) return;
    const now = seconds(t);
    const beat = beatAt(worn, this.heldWings(id, t, limit), now);
    if (!beat) return;
    (s.body ??= freshBody()).layers.push({
      clip: 'walk',
      time: beat.elapsed * this.codedGaits.get(id)!.beat,
      weight: beat.weight,
      whole: true,
      own: false,
      coded: true,
    });
  }

  /** When the learner's own spread, fold or turn has an object's wings, up to `t`. */
  private heldWings(id: ObjectId, t: Micros, limit: number): Span[] {
    const turns: WingTurn[] = [];
    for (const i of this.ownCommands(id)) {
      const c = this.commands[i]!;
      if (i >= limit || c.start > t) break;
      if (c.kind === 'steer') continue;
      const r = this.resolve(i);
      if (r.kind !== 'joints') continue;
      turns.push({
        ...(c.kind === 'pose' ? { holds: c.pose !== 'straight' } : {}),
        start: c.start / 1_000_000,
        end: (c.start + c.duration) / 1_000_000,
        turns: r.turns.map((j) => ({ joint: j.joint, by: axisTurns(j.axis, j.turns) })),
      });
    }
    return heldSpans(turns, this.start.get(id)!.joints, t / 1_000_000);
  }

  /**
   * A bird walking, running, coming on or going off up in the air flies in code (the owner's
   * choice, 25 Dec): its legs trail, and its wings spread and beat, unless the learner's own
   * spread, fold or turn has them, as with worn wings. So does one that a move takes through the
   * air (`fliesBy`, issue 1477). One after another is one flight.
   */
  private airborne(s: ObjectState, id: ObjectId, t: Micros, limit: number): void {
    const flights: { start: number; end: number }[] = [];
    let steering: { end: number } | null = null;
    for (const i of this.ownCommands(id)) {
      const c = this.commands[i]!;
      if (i >= limit || c.start > t) break;
      if (c.kind === 'steer') {
        const push = this.pushed[i]!;
        const { speed, steps } = this.steer(push);
        const end = this.pushEnd(push, t, limit);
        if (!steps?.walk.flies || speed === 0 || end === c.start) continue;
        const span = { start: c.start / 1_000_000, end: end / 1_000_000 };
        // One after another is one flight.
        if (steering?.end === span.start) steering.end = span.end;
        else flights.push((steering = span));
        continue;
      }
      const end = c.start + c.duration;
      if (end === c.start) continue;
      const r = this.resolve(i);
      const flies =
        r.kind === 'translate' || r.kind === 'shift' || r.kind === 'goAlong'
          ? r.flies
          : r.kind === 'action' && r.action.kind === 'walk' && r.action.flies && r.action.total > 0;
      if (flies) flights.push({ start: c.start / 1_000_000, end: end / 1_000_000 });
    }
    if (flights.length === 0) return;
    const flight = this.flights.get(id);
    // With no legs, its wings beat from where they rest, as they do on a `walk`: once if on both.
    const { gait } = flight?.own === null ? flight : { gait: this.codedGaits.get(id)! };
    if (!flight && s.body?.layers.some((l) => l.coded)) return;
    const now = t / 1_000_000;
    const layers = (s.body ??= freshBody()).layers;
    const add = (clip: 'fly' | 'trail' | 'walk', beat: ReturnType<typeof beatAt>) => {
      if (beat)
        layers.push({
          clip,
          time: beat.elapsed * gait.beat,
          weight: beat.weight,
          whole: true,
          own: false,
          coded: true,
        });
    };
    if (flight) add('trail', beatAt(flights, [], now));
    add(flight ? 'fly' : 'walk', beatAt(flights, this.heldWings(id, t, limit), now));
  }

  /**
   * Whether a move has a bird fly (issue 1477): one that starts up in the air, higher above the
   * ground than its legs are long, or takes it up or down by more than that. So a nudge on the
   * ground is no flight, nor is being carried, which is no move of its own.
   */
  private fliesBy(id: ObjectId, tall: number, from: Pose, move: Vec3): boolean {
    const legs = this.lifted.get(id);
    if (legs === undefined || length(move) < 1e-6) return false;
    const ground = this.floor ? this.floor.max.y : 0;
    return Math.max(from.position.y - ground, Math.abs(move.y)) > legs * tall;
  }

  /**
   * A flyer with its own `fly`, or a swimmer with its own `swim`, plays it on any move, at its
   * own pace, coming in and going over a fifth of a second (the owner's choice, 19 Nov).
   */
  private flying(s: ObjectState, r: Resolved, t: Micros, c: StageCommand): void {
    if (r.kind !== 'translate' && r.kind !== 'shift' && r.kind !== 'goAlong') return;
    const end = c.start + c.duration;
    if (t >= end || !travels(r) || (r.kind === 'goAlong' && r.steps)) return;
    const move = this.shapes.get(c.object)?.gaits?.move;
    if (!move) return;
    const elapsed = (t - c.start) / 1_000_000;
    const weight = Math.min(1, elapsed / FLY_EASE, (end - t) / 1_000_000 / FLY_EASE);
    const layers = (s.body ??= freshBody()).layers;
    // Two moves at once (a do together) fly once, by the clock of the one that started first,
    // as strongly as the stronger (S4's review).
    const flying = layers.findIndex((l) => l.own && l.clip === move.clip);
    if (flying >= 0) {
      const first = layers[flying]!;
      layers[flying] = { ...first, weight: Math.max(first.weight, weight) };
      return;
    }
    layers.push({ clip: move.clip, time: elapsed, weight, whole: true, own: true });
  }

  /**
   * Where a target is at `t`, as it's drawn: what blocks go by (#1488). A joint is where the
   * object's pose has put it, turned as every joint above it has turned it. An animal's own clips
   * aren't counted, as for particles (`joint-places.ts`).
   */
  private targetNow(state: SceneState, target: Target, t: Micros, but?: LeftOut): Pose {
    if (typeof target === 'string') return this.targetPose(state, target);
    const { object, joint } = target;
    const s = state.get(object)!;
    const joints = () =>
      but
        ? this.stillNow(state, object, t, but)
        : this.jointsNow(object, s, bodyPose(this.world, state, object, s, t));
    const now = this.shapes.has(object) ? jointNow(joint, joints()) : null;
    if (!now) return this.targetPose(state, target);
    const pose = scenePose(state, object);
    return {
      position: add(pose.position, rotate(pose.rotation, times(now.at, s.scale))),
      rotation: mul(pose.rotation, now.turn),
    };
  }

  /** Where a target is as it's drawn, the way it points, and the axes a joint turns in. */
  private drawnPlace(state: SceneState, target: Target, t: Micros): DrawnPlace {
    const { position, rotation } = this.targetNow(state, target, t);
    if (typeof target === 'string') return { position, rotation, axes: rotation };
    const { object, joint } = target;
    const { jointFronts, jointTurns } = this.shapes.get(object) ?? {};
    const own = jointTurns?.get(joint) ?? IDENTITY_Q;
    const alice = this.alices.get(object)?.get(joint);
    return {
      position,
      rotation: mul(rotation, jointFronts?.get(joint) ?? IDENTITY_Q),
      axes: mul(rotation, alice ? mul(own, alice) : own),
    };
  }

  /**
   * Where a target rests: what the camera and most questions go by. A joint is where the model has
   * it, carried by its object.
   */
  private targetPose(state: SceneState, target: Target): Pose {
    if (typeof target === 'string')
      return state.has(target) ? scenePose(state, target) : this.markers.get(target)!;
    const self = state.get(target.object)!;
    const pose = scenePose(state, target.object);
    const known = this.shapes.has(target.object) ? this.restOf(state, target.object) : null;
    const rest = known?.get(target.joint) ?? v(0, 0, 0);
    return {
      position: add(pose.position, rotate(pose.rotation, times(rest, self.scale))),
      rotation: mul(pose.rotation, self.joints.get(target.joint) ?? IDENTITY_Q),
    };
  }

  /** The middle of a target and its height, for framing it. */
  private framing(state: SceneState, target: Target): { middle: Vec3; size: number } {
    const pose = this.targetPose(state, target);
    const box = typeof target === 'string' ? this.shapes.get(target)?.box : undefined;
    if (!box) return { middle: pose.position, size: 0.5 };
    const scaled = state.get(target as ObjectId)!.scale;
    const middle = add(pose.position, rotate(pose.rotation, times(centre(box), scaled)));
    const size = extents(box);
    return { middle, size: Math.max(size.x * scaled.x, size.y * scaled.y, size.z * scaled.z) };
  }

  /**
   * What carries an object as it's drawn, so that worn wings taken off or handed to someone else
   * in the middle of a bow stay where they are.
   */
  private carrierDrawn(before: SceneState, c: StageCommand, i: number): Pose {
    const { vehicle } = before.get(c.object)!;
    if (vehicle === null) return ORIGIN;
    const back = this.withBack(before, c.object, c.start, i);
    const carrier = scenePose(before, vehicle);
    return back ? carriedBy(carrier, back) : carrier;
  }

  /**
   * From metres in the scene to those of `ObjectState.moved`, as its object is at `t`: along the
   * joint's own axes at rest as they're now carried, or along the scene's.
   */
  private jointMetres(
    state: SceneState,
    object: ObjectId,
    joint: JointName,
    t: Micros,
    isOwnWay: boolean,
  ): (by: Vec3) => Vec3 {
    const s = state.get(object)!;
    const { x, y, z } = s.scale;
    // As big one way as another, it's the same whichever way it goes.
    if (isOwnWay && Math.abs(x - y) < 1e-9 && Math.abs(y - z) < 1e-9)
      return (by) => scale(by, 1 / x);
    // Which way each of its axes goes in the model, from where the pose would have the joint: a
    // person's hips can hang from a bone that has no name here.
    const shown = bodyPose(this.world, state, object, s, t);
    const from = (by: Vec3) =>
      jointNow(joint, this.jointsNow(object, { ...s, moved: movedOn(s.moved, joint, by) }, shown))
        ?.at ?? by;
    const here = from(v(0, 0, 0));
    const [a, b, c] = [v(1, 0, 0), v(0, 1, 0), v(0, 0, 1)].map((by) => sub(from(by), here)) as [
      Vec3,
      Vec3,
      Vec3,
    ];
    const back = conjugate(scenePose(state, object).rotation);
    return (by) => {
      const way = isOwnWay
        ? add(add(scale(a, by.x), scale(b, by.y)), scale(c, by.z))
        : rotate(back, by);
      const inModel = v(way.x / x, way.y / y, way.z / z);
      return v(dot(a, inModel), dot(b, inModel), dot(c, inModel));
    };
  }

  /** Works out what command `i` means in scene terms, from the scene just before it starts. */
  private resolve(i: number): Resolved {
    const c = this.commands[i]!;
    const cached = this.resolved.get(c.seq) ?? this.placing?.resolved.get(c.seq);
    if (cached) return cached;
    const before = this.evaluate(c.start, i);
    const self = before.get(c.object)!;
    const here = c.object === SCENE ? ORIGIN : scenePose(before, c.object);
    const carrier = self.vehicle === null ? ORIGIN : scenePose(before, self.vehicle);
    // Commands reason in scene terms; the object's own pose is relative to what carries it.
    const carried = (direction: Vec3) => rotate(conjugate(carrier.rotation), direction);
    const at = (target: Target) => this.targetNow(before, target, c.start);
    const axes = (space: Space): Quat =>
      space === 'scene'
        ? IDENTITY_Q
        : space === 'self'
          ? here.rotation
          : at(space.asSeenBy).rotation;
    /**
     * A smooth path leaves the way the object faces and arrives along `arrive` (the way it will
     * face, for a move that lines it up; otherwise the way it travels), as Alice's does.
     */
    const bendOf = (delta: Vec3, arrive?: Quat): { bend?: Bend } => {
      const pathStyle = 'pathStyle' in c ? c.pathStyle : undefined;
      const far = length(delta);
      if (pathStyle !== 'smooth' || far < 1e-9) return {};
      const facing = (q: Quat) => scale(rotate(q, FORWARD), far);
      return {
        bend: {
          start: carried(facing(here.rotation)),
          end: carried(arrive ? facing(arrive) : delta),
        },
      };
    };
    const moveBy = (delta: Vec3): Resolved => ({
      kind: 'translate',
      delta: carried(delta),
      ...bendOf(delta),
    });
    /** A turn from where it faces now to `to`, as an additive rotation. */
    const turnTo = (to: Quat | null) => {
      const { axis, turns } = toAxisTurns(mul(to ?? here.rotation, conjugate(here.rotation)));
      return { axis: carried(axis), turns };
    };
    const sky = before.get(SCENE)!.sky ?? this.baseSky;
    const resolved = (): Resolved => {
      switch (c.kind) {
        case 'translate':
          return {
            ...moveBy(rotate(axes(c.space), c.by)),
            ...(isOwn(c.space, c.object) && { ahead: true }),
          };
        case 'moveTo': {
          const placed = this.placings.get(c.seq);
          if (placed)
            return {
              kind: 'shift',
              delta: carried(sub(placed.position, here.position)),
              ...turnTo(placed.rotation),
            };
          const target = isPoint(c.target) ? c.target : at(c.target).position;
          return moveBy(sub(target, here.position));
        }
        case 'moveToward': {
          const way = unit(sub(at(c.target).position, here.position));
          return moveBy(way ? scale(way, c.amount) : v(0, 0, 0));
        }
        case 'moveAndOrientTo': {
          const goal = c.goodView ? this.goodView(before, c.target) : at(c.target);
          const delta = sub(goal.position, here.position);
          return {
            kind: 'shift',
            delta: carried(delta),
            ...turnTo(goal.rotation),
            ...bendOf(delta, goal.rotation),
          };
        }
        case 'place':
          return moveBy(
            sub(this.placement(before, c, this.facingThen(i, carrier.rotation)), here.position),
          );
        case 'goAlong':
          return this.alongTrack(before, c);
        case 'steer': {
          const steps = steeredWalk(this.world, before, c.object, here);
          const ahead = levelAhead(here.rotation);
          return {
            kind: 'steer',
            speed: c.forwards * (c.speed ?? steps?.walk.walkSpeed ?? THING_SPEED),
            // To its right, which is from +Z towards -X.
            turns: -STEER_TURN * c.across,
            facing: Math.atan2(ahead.x, ahead.z) / (2 * Math.PI),
            back: conjugate(carrier.rotation),
            steps,
          };
        }
        case 'rotate':
          return { kind: 'rotate', axis: carried(rotate(axes(c.space), c.axis)), turns: c.turns };
        case 'turnToFace': {
          const d = sub(at(c.target).position, here.position);
          const want = Math.atan2(d.x, d.z) / (2 * Math.PI);
          let turns = want - heading(here.rotation);
          turns -= Math.round(turns); // the short way round
          return { kind: 'rotate', axis: carried(UP), turns };
        }
        case 'orient':
          return {
            kind: 'rotate',
            ...turnTo(this.orientation(here, c.to, at, c.up, this.isLight(c.object))),
          };
        case 'resize':
          return { kind: 'resize', factor: c.factor };
        case 'setSize':
          return {
            kind: 'resize',
            factor: this.sizeFactor(self, c.object, c.dimension, c.to, c.policy),
          };
        case 'joint':
          return { kind: 'joints', turns: [{ joint: c.joint, axis: c.axis, turns: c.turns }] };
        case 'jointMove': {
          const { joint, by } = c;
          const placed = this.jointMetres(before, c.object, joint, c.start, c.along === 'joint');
          if (c.along === 'straight') return { kind: 'jointMove', joint, by, placed, turned: null };
          const now = self.joints.get(joint) ?? IDENTITY_Q;
          const key = jointKey(c.object, joint);
          const first = this.firstTurning(i, c.start + c.duration, key);
          const still = first === null ? i : this.turning.get(key)!.at[first]!;
          const was = still < i ? this.evaluate(c.start, still).get(c.object)!.joints : null;
          const turned = { now, before: was ? (was.get(joint) ?? IDENTITY_Q) : now };
          return { kind: 'jointMove', joint, by, placed, turned };
        }
        case 'pose': {
          // Straightening undoes each joint's turn so far.
          if (c.pose === 'straight')
            return {
              kind: 'joints',
              turns: [...self.joints].map(([joint, q]) => ({
                joint,
                ...toAxisTurns(conjugate(q)),
              })),
            };
          // Spreading or folding turns each wing joint from where it is to the wings' pose. A
          // flyer without wing joints, or whose wing joints move none of its mesh, keeps
          // still for the block's time.
          const wings = this.shapes.get(c.object)?.wings;
          const pose = c.pose === 'wingsSpread' ? wings?.spread : wings?.folded;
          return {
            kind: 'joints',
            turns: [...(pose ?? [])].map(([joint, to]) => ({
              joint,
              ...toAxisTurns(mul(conjugate(self.joints.get(joint) ?? IDENTITY_Q), to)),
            })),
          };
        }
        case 'opacity':
          return { kind: 'opacity', from: self.opacity, to: c.to };
        case 'paint':
          return { kind: 'paint', from: self.paint, ...this.painting(c.object, 'front', c.paint) };
        case 'backPaint':
          return {
            ...{ kind: 'backPaint', from: self.backPaint },
            ...this.painting(c.object, 'back', c.paint),
          };
        case 'text':
          return { kind: 'text', text: c.text };
        case 'say':
          return {
            kind: 'say',
            speech: {
              text: c.text,
              bubble: c.bubble,
              ...(c.line === undefined ? {} : { line: c.line }),
            },
          };
        case 'vehicle':
          return boarding(before, c.object, c.vehicle, this.carrierDrawn(before, c, i));
        case 'shot': {
          const lens = self.lens ?? this.baseLens;
          const { pose, follow } = this.shotPose(before, here, c.shot, c.targets, lens);
          const riding = follow ? relativeTo(scenePose(before, follow), pose) : null;
          return {
            kind: 'shot',
            shot: `${c.shot}:${c.targets.map(targetName).join(',')}`,
            delta: carried(sub(pose.position, here.position)),
            ...turnTo(pose.rotation),
            follow: follow && riding ? { vehicle: follow, ...riding } : null,
          };
        }
        case 'lens':
          return { kind: 'lens', from: self.lens ?? this.baseLens, to: c.verticalAngle };
        case 'atmosphere':
          return skyColour(sky, 'atmosphere', c.colour);
        case 'light':
          return skyColour(sky, c.from === 'above' ? 'fromAbove' : 'fromBelow', c.colour);
        case 'fog':
          return { kind: 'fog', base: sky, from: sky.fog, to: c.density };
        case 'fade':
          return { kind: 'fade', from: self.fade ?? 0, to: c.to };
        case 'effect':
          return { kind: 'effect' };
        case 'lamp': {
          const { brightness, reach } = c;
          const to = {
            ...(c.colour !== undefined ? { colour: paintColour(c.colour)! } : {}),
            ...(brightness !== undefined ? { brightness } : {}),
            ...(reach !== undefined ? { reach } : {}),
          };
          return { kind: 'lamp', from: self.lamp!, to };
        }
        case 'weather':
          return {
            kind: 'weather',
            from: before.get(SCENE)!.weather ?? [],
            to: c.weather === 'clear' ? null : { weather: c.weather, amount: c.heaviness },
          };
        case 'focus':
          return {
            kind: 'focus',
            from: self.focus ?? { on: [], blur: 0 },
            to: { target: c.target, blur: c.blur },
          };
        case 'colourLook':
          return { kind: 'colourLook', from: self.colourLook ?? [], to: c.look };
        case 'darkCorners':
        case 'sunFlare':
          return { kind: c.kind, from: self[c.kind] ?? 0, to: c.amount };
        case 'sound':
          return { kind: 'sound' };
      }
      // Only the character actions are left (WP4c).
      return { kind: 'action', action: resolveAction(this.world, c, before, here) };
    };
    let r = resolved();
    if (
      (r.kind === 'translate' || r.kind === 'shift') &&
      this.fliesBy(c.object, self.scale.y, here, rotate(carrier.rotation, r.delta))
    )
      r = { ...r, flies: true };
    // What `facingThen` works out leaves a "place" out, so it's kept only until that's done.
    (this.placing?.resolved ?? this.resolved).set(c.seq, r);
    return r;
  }

  /** Going along a track (spec 24, section 3), worked out from the scene as it starts. */
  private alongTrack(
    state: SceneState,
    c: Extract<StageCommand, { kind: 'goAlong' }>,
  ): Extract<Resolved, { kind: 'goAlong' }> {
    const { id, looped, rails, ...track } = this.setup!.tracks!.find((k) => k.id === c.track)!;
    let curve = this.curves.get(id);
    if (!curve) this.curves.set(id, (curve = trackCurve({ ...track, looped })));
    const self = state.get(c.object)!;
    const here = scenePose(state, c.object);
    const size = self.scale;
    const shape = this.shapes.get(c.object);
    const gauge = rails?.gauge ?? 0;
    const walk = trackWalk(this.world, state, c.object, here, 1);
    // A fish, or a bird on a line that goes higher than its legs are long, isn't on its feet: it
    // follows the line and tips with it.
    const cls = this.classes.get(c.object);
    const legs =
      this.lifted.get(c.object) ??
      this.flights.get(c.object)?.legLength ??
      (shape ? (shape.box.max.y - shape.box.min.y) * LEG_SHARE : 0);
    const above = Math.max(...track.points.map((k) => k.position.y)) - this.world.ground();
    const flies = cls === 'Flyer' && above > legs * size.y;
    const floats = flies || cls === 'Swimmer';
    // Its own clip of flying or swimming (`flying`), or its wings beating in code (`airborne`),
    // is all it does. Any other moves as it does on a walk.
    const beats = floats && (shape?.gaits?.move || (flies && this.lifted.has(c.object)));
    const box = shape && !shape.light && !walk ? shape.box : null;
    const run = trackRun(
      curve,
      looped,
      {
        here,
        as: c.object === CAMERA ? 'camera' : walk && !floats ? 'walker' : 'thing',
        // A thing follows at two points, in front of its middle and behind, so a long one stays on.
        middle: box ? ((box.min.z + box.max.z) / 2) * size.z : 0,
        reach: box ? (box.max.z - box.min.z) * size.z * FOLLOWS_AT : 0,
        // On top of the rails, or of the sleepers for feet.
        lift: box ? railTop(gauge) - box.min.y * size.y : floats ? 0 : RAILS.sleeperHigh * gauge,
        ...(self.onTrack?.id === id ? { was: self.onTrack.along } : {}),
      },
      { backwards: c.backwards ?? false, laps: c.laps ?? 1, faceAlong: c.faceAlong ?? true },
    );
    return {
      kind: 'goAlong',
      track: id,
      run,
      here,
      carrier: self.vehicle === null ? IDENTITY_Q : scenePose(state, self.vehicle).rotation,
      pace: walk?.walkSpeed ?? THING_SPEED,
      steps: walk && !beats ? trackWalk(this.world, state, c.object, here, run.length) : null,
      ...(flies && this.lifted.has(c.object) ? { flies } : {}),
    };
  }

  /** The box round some targets, in the scene's axes. A marker or a joint is a 30 cm cube. */
  private subject(
    state: SceneState,
    targets: readonly Target[],
    at = (target: Target) => this.targetPose(state, target),
  ): Box {
    const corners: Vec3[] = [];
    for (const target of targets) {
      const pose = at(target);
      const box = typeof target === 'string' ? this.shapes.get(target)?.box : undefined;
      const s = box ? state.get(target as ObjectId)!.scale : v(1, 1, 1);
      const { min, max } = box ?? { min: v(-0.15, -0.15, -0.15), max: v(0.15, 0.15, 0.15) };
      for (const x of [min.x, max.x])
        for (const y of [min.y, max.y])
          for (const z of [min.z, max.z])
            corners.push(add(pose.position, rotate(pose.rotation, times(v(x, y, z), s))));
    }
    const low = (k: keyof Vec3) => Math.min(...corners.map((p) => p[k]));
    const high = (k: keyof Vec3) => Math.max(...corners.map((p) => p[k]));
    return { min: v(low('x'), low('y'), low('z')), max: v(high('x'), high('y'), high('z')) };
  }

  /**
   * Where the camera goes for a shot (4.10), worked out when it starts. Every shot but
   * over-the-shoulder looks level at the front of its subject: the box round its targets. With
   * one target, the front is the way it faces; with more, it is across the line between the
   * first two, on the side they face, or the camera's side if they face each other.
   * How much of the subject fills the picture's height is the shot's (`SHOTS`); a wide shot and
   * a two-shot also make room for the subject's width, in a 16:9 picture.
   */
  private shotPose(
    state: SceneState,
    here: Pose,
    shot: ShotType,
    targets: readonly Target[],
    lens: number,
  ): { pose: Pose; follow: ObjectId | null } {
    const tan = Math.tan(lens * Math.PI);
    const level = (a: Vec3) => unit(v(a.x, 0, a.z));
    const at = (t: Target) => this.targetPose(state, t);
    const facing = (t: Target) => level(rotate(at(t).rotation, FORWARD));
    const box = this.subject(state, targets);
    const height = Math.max(box.max.y - box.min.y, 0.1);
    const middle = centre(box);
    if (shot === 'overTheShoulder') {
      // Behind the first target's shoulder, looking at the second's face.
      const [a, b] = [this.subject(state, [targets[0]!]), this.subject(state, [targets[1]!])];
      const ahead = level(sub(centre(b), centre(a))) ?? FORWARD;
      const tall = a.max.y - a.min.y;
      const shoulder = v(centre(a).x, a.max.y - 0.1 * tall, centre(a).z);
      const side = unit(cross(UP, ahead)) ?? v(1, 0, 0);
      // Far enough back and to the side to see past them, as a person would be.
      const position = add(shoulder, add(scale(ahead, -0.6 * tall), scale(side, 0.5 * tall)));
      const face = v(centre(b).x, b.max.y - 0.15 * (b.max.y - b.min.y), centre(b).z);
      return {
        pose: { position, rotation: lookRotation(sub(face, position), UP) ?? here.rotation },
        follow: null,
      };
    }
    // Which way from the subject the camera is.
    let toward = facing(targets[0]!) ?? level(rotate(here.rotation, v(0, 0, -1))) ?? FORWARD;
    // A shot of more than one sees them side by side, as a two-shot does.
    if (targets.length > 1) {
      const across = level(sub(at(targets[1]!).position, at(targets[0]!).position));
      const side = across ? unit(cross(UP, across)) : null;
      if (side) {
        const both = add(facing(targets[0]!) ?? v(0, 0, 0), facing(targets[1]!) ?? v(0, 0, 0));
        const front = length(both) > 1e-6 ? dot(side, both) : dot(side, sub(here.position, middle));
        toward = front >= 0 ? side : scale(side, -1);
      }
    }
    if (shot === 'follow') toward = scale(toward, -1);
    const { fill, aim, wide } = SHOTS[shot];
    const across = unit(cross(UP, toward)) ?? v(1, 0, 0);
    /** How far the subject's footprint reaches along a level direction. */
    const spread = (k: Vec3) => {
      const values = [box.min.x, box.max.x].flatMap((x) =>
        [box.min.z, box.max.z].map((z) => dot(v(x, 0, z), k)),
      );
      return Math.max(...values) - Math.min(...values);
    };
    let distance = (height * fill) / 2 / tan;
    if (wide) distance = Math.max(distance, (spread(across) * wide) / 2 / (tan * ASPECT));
    distance = Math.max(distance, 0.5) + spread(toward) / 2;
    const target = v(middle.x, box.max.y - aim * height, middle.z);
    const lift = shot === 'follow' ? height * 0.4 : 0;
    const position = add(add(target, scale(toward, distance)), v(0, lift, 0));
    const rotation = lookRotation(sub(target, position), UP) ?? here.rotation;
    const first = targets[0]!;
    const follow =
      shot !== 'follow'
        ? null
        : typeof first === 'string'
          ? this.start.has(first)
            ? first
            : null
          : first.object;
    return { pose: { position, rotation }, follow };
  }

  /** Where the camera sees a target well: in front of it, a little above, looking at its middle. */
  private goodView(state: SceneState, target: Target): Pose {
    const pose = this.targetPose(state, target);
    const { middle, size } = this.framing(state, target);
    const distance = Math.max(size, 0.3) * 2.5;
    const position = add(middle, rotate(pose.rotation, v(0, size * 0.25, distance)));
    return { position, rotation: lookRotation(sub(middle, position), UP) ?? pose.rotation };
  }

  /**
   * Where a "place" puts its object: beside its target, their outsides `gap` apart, in the target's
   * axes. The object's outside is its box's as it will be `facing`. A joint's is the skin it moves,
   * and the two line up middle to middle; it goes by the way its object faces, but for a head, which
   * has a front of its own.
   */
  private placement(
    state: SceneState,
    c: Extract<StageCommand, { kind: 'place' }>,
    facing: Quat,
  ): Vec3 {
    const { target, gap } = c;
    const [axis, sign] = RELATIONS[c.relation];
    const along = { x: 0, y: 0, z: 0, [axis]: sign } as Vec3;
    /** From an origin to the middle of its box, and to three of its faces from there. */
    const turned = (box: Box, size: Vec3, by: Quat) => {
      const { x, y, z } = scale(times(extents(box), size), 0.5);
      const halves = [v(x, 0, 0), v(0, y, 0), v(0, 0, z)].map((half) => rotate(by, half));
      return { middle: rotate(by, times(centre(box), size)), halves };
    };
    const reach = (halves: readonly Vec3[], way: Vec3) =>
      halves.reduce((sum, half) => sum + Math.abs(dot(half, way)), 0);
    const none: Box = { min: v(0, 0, 0), max: v(0, 0, 0) };
    const mine = turned(this.shapes.get(c.object)?.box ?? none, state.get(c.object)!.scale, facing);
    if (typeof target === 'string') {
      const { position, rotation } = this.targetPose(state, target);
      const way = rotate(rotation, along);
      const box = this.shapes.get(target)?.box;
      const size = state.get(target)?.scale ?? v(1, 1, 1);
      const edge = box ? sign * box[sign > 0 ? 'max' : 'min'][axis] * size[axis] : 0;
      const far = edge + gap + reach(mine.halves, way) - dot(mine.middle, way);
      return add(position, scale(way, far));
    }
    const { position, rotation } = this.targetNow(state, target, c.start);
    const shape = this.shapes.get(target.object);
    const way = rotate(
      target.joint === 'head' ? rotation : scenePose(state, target.object).rotation,
      along,
    );
    const rest = shape?.jointPlaces.get(target.joint) ?? v(0, 0, 0);
    const box = skinBox(target.joint, shape?.jointBoxes?.()) ?? { min: rest, max: rest };
    // From the joint, as the model rests.
    const skin = turned(
      { min: sub(box.min, rest), max: sub(box.max, rest) },
      state.get(target.object)!.scale,
      rotation,
    );
    const far = reach(skin.halves, way) + gap + reach(mine.halves, way);
    return sub(add(add(position, skin.middle), scale(way, far)), mine.middle);
  }

  private orientation(
    here: Pose,
    to: Orientation,
    at: (target: Target) => Pose,
    upTarget?: Target,
    light = false,
  ): Quat | null {
    const up = upTarget ? rotate(at(upTarget).rotation, UP) : UP;
    if (to === 'upright') {
      // Keep the way it faces, as far as it can with its top up.
      const facing = rotate(here.rotation, FORWARD);
      const level = sub(facing, scale(up, dot(facing, up)));
      return lookRotation(unit(level) ? level : rotate(here.rotation, v(0, -1, 0)), up);
    }
    if ('pointAt' in to) {
      const way = sub(at(to.pointAt).position, here.position);
      // Straight up or down, nothing says which way round to be, and an object stays as it is. A
      // light is the same whichever way round, and one above somebody has to point down at them.
      return lookRotation(way, up) ?? (light ? lookRotation(way, FORWARD) : null);
    }
    return at(to.lineUpWith).rotation;
  }

  /** The `resize` factors that make one dimension `to` metres, keeping what `policy` says. */
  private sizeFactor(
    self: ObjectState,
    object: ObjectId,
    dimension: 'width' | 'height' | 'depth',
    to: number,
    policy: Extract<StageCommand, { kind: 'setSize' }>['policy'],
  ): Vec3 {
    const axis = ({ width: 'x', height: 'y', depth: 'z' } as const)[dimension];
    const box = this.shapes.get(object)?.box;
    const now = box ? extents(box)[axis] * self.scale[axis] : 0;
    if (now <= 0) throw bad(`${object} has no ${dimension} to change.`);
    const f = to / now;
    if (policy === 'preserveAspectRatio') return v(f, f, f);
    const others = policy === 'preserveVolume' ? 1 / Math.sqrt(f) : 1;
    return { x: others, y: others, z: others, [axis]: f } as Vec3;
  }

  /** A target names an object, a marker, or a joint the object has. */
  private checkTarget(target: Target): void {
    if (typeof target === 'string') {
      if (!this.markers.has(target)) this.require(this.start, target);
      return;
    }
    this.require(this.start, target.object);
    if (!(this.shapes.get(target.object)?.joints ?? []).includes(target.joint))
      throw new StageError(
        'unknown_joint',
        `${target.object} has no joint called ${target.joint}.`,
      );
  }

  private validate(c: StageCommand): void {
    const exists = (id: ObjectId) => {
      this.require(this.start, id);
    };
    if (!(c.seq < OWN_SEQ)) throw bad('That number is kept for the stage’s own moves.');
    const inSpace = (space: Space) => {
      if (typeof space === 'object') this.checkTarget(space.asSeenBy);
    };
    const isSky = SKY_KINDS.includes(c.kind);
    // Anything can play a sound, the scene too, as in Alice (`playAudio` is on `SThing`).
    const sceneToo = c.kind === 'sound' && c.object === SCENE;
    if (!sceneToo && (isSky ? c.object !== SCENE : c.object === SCENE))
      throw bad(isSky ? 'Only the scene has a sky, light and fog.' : `The scene can’t do that.`);
    if (!isSky && !sceneToo) exists(c.object);
    if (c.kind === 'effect' && c.object === CAMERA) throw bad('The camera can’t do that.');
    if (c.kind === 'lens' && c.object !== CAMERA) throw bad('Only the camera has a lens.');
    if (CAMERA_KINDS.includes(c.kind) && c.object !== CAMERA)
      throw bad('Only the camera can do that.');
    if (
      !Number.isInteger(c.start) ||
      c.start < 0 ||
      !Number.isInteger(c.duration) ||
      c.duration < 0
    )
      throw bad('Start and duration must be whole, non-negative microseconds.');
    const finite = (...n: number[]) => {
      if (!n.every(Number.isFinite)) throw bad('Every number must be finite.');
    };
    const path = (pathStyle: string | undefined) => {
      if (pathStyle !== undefined && pathStyle !== 'beeLine' && pathStyle !== 'smooth')
        throw bad(`There’s no path called ${pathStyle}.`);
    };
    const colour = (paint: string) => {
      if (!paintColour(paint)) throw badPaint(paint);
    };
    const classIs = (cls: StoryClass, what: string) => {
      if (this.classes.get(c.object) !== cls) throw bad(`Only ${what} has that.`);
    };
    if (isAction(c)) {
      if (c.object === CAMERA) throw bad('The camera can’t do that.');
      switch (c.kind) {
        case 'walk':
          if (typeof c.to !== 'object' || !('edge' in c.to)) this.checkTarget(c.to);
          break;
        case 'posture':
          if (c.on !== undefined) this.checkTarget(c.on);
          break;
        case 'reach':
          this.checkTarget(c.target);
          break;
        case 'pickUp':
        case 'putDown':
          exists(c.target);
          if (c.target === c.object || c.target === CAMERA) throw bad('It can’t hold that.');
          break;
        case 'clip':
          // The shared clips are humanoid ones; anything else plays only its own.
          if (
            !this.shapes.get(c.object)?.clips?.has(c.clip) &&
            !(this.classes.get(c.object) === 'Biped' && this.library?.has(c.clip))
          )
            throw bad(`${c.object} has no clip called ${c.clip}.`);
          break;
        case 'lookAt':
          if (c.target !== null) this.checkTarget(c.target);
          break;
      }
      return;
    }
    switch (c.kind) {
      case 'translate':
        finite(c.by.x, c.by.y, c.by.z);
        inSpace(c.space);
        break;
      case 'rotate':
        finite(c.axis.x, c.axis.y, c.axis.z, c.turns);
        if (length(c.axis) === 0) throw bad('A turn needs an axis.');
        inSpace(c.space);
        break;
      case 'goAlong':
        if (!this.setup?.tracks?.some((k) => k.id === c.track))
          throw bad(`There’s no track called ${c.track}.`);
        finite(c.laps ?? 1, c.speed ?? 1);
        if (!((c.laps ?? 1) > 0)) throw bad('Laps are more than 0.');
        if (!((c.speed ?? 1) > 0)) throw bad('A speed is more than 0.');
        break;
      case 'steer':
        if (!(Math.abs(c.forwards) <= 1 && Math.abs(c.across) <= 1))
          throw bad('A joystick goes from -1 to 1 each way.');
        finite(c.speed ?? 1);
        if (!((c.speed ?? 1) > 0)) throw bad('A speed is more than 0.');
        if (c.duration !== 0) throw bad('A push of the joystick holds until the next one.');
        break;
      case 'moveTo':
        path(c.pathStyle);
        if (isPoint(c.target)) finite(c.target.x, c.target.y, c.target.z);
        else this.checkTarget(c.target);
        break;
      case 'moveToward':
        finite(c.amount);
        this.checkTarget(c.target);
        break;
      case 'moveAndOrientTo':
        path(c.pathStyle);
        this.checkTarget(c.target);
        break;
      case 'place':
        path(c.pathStyle);
        finite(c.gap);
        this.checkTarget(c.target);
        break;
      case 'turnToFace':
        this.checkTarget(c.target);
        break;
      case 'orient':
        if (typeof c.to === 'object')
          this.checkTarget('pointAt' in c.to ? c.to.pointAt : c.to.lineUpWith);
        if (c.up) this.checkTarget(c.up);
        break;
      case 'resize':
        finite(c.factor.x, c.factor.y, c.factor.z);
        break;
      case 'setSize':
        finite(c.to);
        if (!(c.to > 0)) throw bad('A size must be more than nothing.');
        break;
      case 'joint':
        finite(c.axis.x, c.axis.y, c.axis.z, c.turns);
        if (!this.joints(c.object).includes(c.joint))
          throw new StageError('unknown_joint', `${c.object} has no joint called ${c.joint}.`);
        break;
      case 'jointMove':
        finite(c.by.x, c.by.y, c.by.z);
        if (!this.joints(c.object).includes(c.joint))
          throw new StageError('unknown_joint', `${c.object} has no joint called ${c.joint}.`);
        break;
      case 'pose':
        if (!['straight', 'wingsSpread', 'wingsFolded'].includes(c.pose))
          throw bad(`There’s no pose called ${c.pose}.`);
        break;
      case 'opacity':
        if (!(c.to >= 0 && c.to <= 1)) throw bad('Opacity goes from 0 to 1.');
        break;
      case 'vehicle':
        if (c.vehicle !== null) {
          exists(c.vehicle);
          if (c.vehicle === c.object) throw bad(`${c.object} can’t ride on itself.`);
        }
        break;
      case 'shot': {
        if (c.object !== CAMERA) throw bad('Only the camera frames a shot.');
        const needs = c.shot === 'twoShot' || c.shot === 'overTheShoulder' ? 2 : 1;
        if (c.targets.length < needs)
          throw bad(`That shot needs ${needs === 2 ? 'two things' : 'something'} to frame.`);
        c.targets.forEach((t) => this.checkTarget(t));
        break;
      }
      case 'paint':
        if (c.paint !== null) colour(c.paint);
        break;
      case 'backPaint':
        classIs('Billboard', 'a billboard');
        if (c.paint !== null) colour(c.paint);
        break;
      case 'text':
        classIs('Text', '3D text');
        break;
      case 'say':
        break;
      case 'lens':
        finite(c.verticalAngle);
        if (!(c.verticalAngle > 0 && c.verticalAngle < 0.5))
          throw bad('A viewing angle is more than nothing and less than half a turn.');
        break;
      case 'atmosphere':
      case 'light':
        colour(c.colour);
        break;
      case 'fog':
        if (!(c.density >= 0 && c.density <= 1)) throw bad('Fog goes from 0 to 1.');
        break;
      case 'fade':
        if (!(c.to >= 0 && c.to <= 1)) throw bad('A fade goes from 0 to 1.');
        break;
      case 'effect':
        if (!EFFECTS.includes(c.effect)) throw bad(`There’s no effect called ${c.effect}.`);
        if (c.joint !== undefined) this.checkTarget({ object: c.object, joint: c.joint });
        if (!(Number.isFinite(c.size) && c.size > 0)) throw bad('An effect’s size is above 0.');
        if (c.colour !== undefined) colour(c.colour);
        break;
      case 'lamp':
        if (!this.isLight(c.object)) throw notLight(c.object);
        checkLamp(c);
        break;
      case 'weather':
        if (!WEATHERS.includes(c.weather)) throw bad(`There’s no weather called ${c.weather}.`);
        if (!(c.heaviness >= 0 && c.heaviness <= 1)) throw bad('Weather goes from 0 to 1.');
        break;
      case 'focus':
        if (c.target !== null) this.checkTarget(c.target);
        if (c.target === CAMERA) throw bad('The camera can’t focus on itself.');
        if (!(c.blur >= 0 && c.blur <= 1)) throw bad('A blur goes from 0 to 1.');
        break;
      case 'colourLook':
        if (!COLOUR_LOOKS.includes(c.look)) throw bad(`There’s no colour look called ${c.look}.`);
        break;
      case 'darkCorners':
      case 'sunFlare':
        if (!(c.amount >= 0 && c.amount <= 1)) throw bad('An amount goes from 0 to 1.');
        break;
      case 'sound':
        if (typeof c.sound !== 'string' || c.sound === '') throw bad('A sound needs its name.');
        if (c.missing && c.duration !== 0) throw bad('A missing sound takes no time.');
        break;
    }
  }
}

/** What can flash the picture, as `Timeline.looks` has it: the lights' are by `lampPart`. */
type SceneLooks = Sky & {
  readonly fade: number;
  readonly colourLook: { readonly film: FilmColours };
  readonly darkCorners: number;
  readonly sunFlare: number;
} & Looks;

const notLight = (object: ObjectId) => bad(`${object} isn’t a light.`);

/** The area with everything in the way, and a room's walls, `extra` metres nearer. */
function roomier(area: NavigationArea, extra: number): NavigationArea {
  if (extra === 0) return area;
  const grown = ({ min, max }: Box, by: number): Box => ({
    min: v(min.x - by, min.y, min.z - by),
    max: v(max.x + by, max.y, max.z + by),
  });
  return {
    ...area,
    obstacles: area.obstacles.map((b) =>
      b.corners ? grownTurned(b.corners, extra) : grown(b, extra),
    ),
    ...(area.bounds ? { bounds: grown(area.bounds, -extra) } : {}),
  };
}

/** Classes that act, and so move about: a walking character isn't in another's way. */
export const ACTORS: readonly StoryClass[] = [
  'Biped',
  'Quadruped',
  'Flyer',
  'Swimmer',
  'Slitherer',
];

const ROOM_FLOOR: Box = {
  min: v(-ROOM.width / 2, -0.05, -ROOM.depth / 2),
  max: v(ROOM.width / 2, 0, ROOM.depth / 2),
};

/** The picture's width over its height, for fitting a subject's width: the export's 16:9. */
const ASPECT = 16 / 9;

/**
 * How each shot frames its subject (4.10). `fill` is how much of the subject's height the
 * picture's height takes in; `aim` is how far down from the top of the subject the camera
 * looks, as a part of its height; `wide`, where set, makes the picture that much wider than
 * the subject. Over-the-shoulder is placed by its own rule.
 */
export const SHOTS: Readonly<Record<ShotType, { fill: number; aim: number; wide?: number }>> = {
  /** All of it, with room round it. */
  wide: { fill: 2.2, aim: 0.5, wide: 1.6 },
  /** From the top down to the waist, with a little room above. */
  medium: { fill: 0.7, aim: 0.3 },
  /** Head and shoulders, with a little room above. */
  closeUp: { fill: 0.38, aim: 0.15 },
  /** Two targets side by side, from the waist up, from the side they face. */
  twoShot: { fill: 0.7, aim: 0.3, wide: 1.3 },
  /** Behind and a little above the target, riding with it. */
  follow: { fill: 1.4, aim: 0.4 },
  overTheShoulder: { fill: 0, aim: 0 },
};

/** Which of the target's axes each relation goes along, and which way (spec 02, Directions). */
const RELATIONS = {
  leftOf: ['x', 1],
  rightOf: ['x', -1],
  above: ['y', 1],
  below: ['y', -1],
  inFrontOf: ['z', 1],
  behind: ['z', -1],
} as const satisfies Record<string, readonly ['x' | 'y' | 'z', 1 | -1]>;

const isPointAt = (to: Orientation): boolean => typeof to === 'object' && 'pointAt' in to;

const isPoint = (target: Target | Vec3): target is Vec3 =>
  typeof target === 'object' && !('joint' in target);

const targetName = (target: Target) =>
  typeof target === 'string' ? target : `${target.object}.${target.joint}`;

/** A scene with a backdrop Babylon.js doesn't know still has a sky: the default one. */
function skyOf(backdrop: SceneSetup['backdrop']): Sky {
  let resolved;
  try {
    resolved = resolveBackdrop(backdrop);
  } catch {
    resolved = resolveBackdrop({});
  }
  return {
    atmosphere: resolved.sky.atmosphere,
    fromAbove: resolved.lighting.above,
    fromBelow: resolved.lighting.below,
    fog: backdrop.fog ?? 0,
  };
}

function skyColour(sky: Sky, part: SkyPart, paint: string): Resolved {
  return { kind: 'skyColour', part, base: sky, from: sky[part], to: paintColour(paint)! };
}

/** The scene's first state: set-up transforms are in the scene, so riders are worked back. */
/** A transform the set-up can hold: finite, a unit rotation and a size above 0. */
function checkTransform({ position, rotation, scale: size }: Transform): void {
  const numbers = [
    position.x,
    position.y,
    position.z,
    rotation.x,
    rotation.y,
    rotation.z,
    rotation.w,
  ];
  if (!numbers.every(Number.isFinite)) throw bad('Every number must be finite.');
  if (Math.abs(Math.hypot(rotation.x, rotation.y, rotation.z, rotation.w) - 1) > 1e-6)
    throw bad('A turn must be a unit quaternion.');
  if (![size.x, size.y, size.z].every((n) => Number.isFinite(n) && n > 0))
    throw bad('A size must be above 0.');
}

/** One joint of an object, for what turns it (`Timeline.turning`). */
type JointKey = `${ObjectId} ${JointName}`;
const jointKey = (object: ObjectId, joint: JointName): JointKey => `${object} ${joint}`;

/** The joints that have moved, with one moved on from where it is. The old map may be in use. */
function movedOn(moved: Moved | null, joint: JointName, by: Vec3): Moved | null {
  if (by.x === 0 && by.y === 0 && by.z === 0) return moved;
  return new Map([...(moved ?? []), [joint, add(moved?.get(joint) ?? v(0, 0, 0), by)]]);
}

/** The furthest a joint can be from its usual place along each axis, in metres (spec 25). */
const MOVED_MOST = 10;

/** How far a joint has moved, or it's refused. */
function jointPlace(by: Vec3): Vec3 {
  if (![by.x, by.y, by.z].every((n) => Math.abs(n) <= MOVED_MOST))
    throw bad('A joint moves by three numbers of metres, at most 10 each way.');
  return by;
}

/** The set-up's joints that are out of their usual place, of those the model has; null for none. */
function movedIn(
  given: SceneObjectSetup['jointPlaces'],
  has: readonly JointName[],
): ObjectState['moved'] {
  const moved = (Object.entries(given ?? {}) as [JointName, Vec3][])
    .filter(([joint, { x, y, z }]) => has.includes(joint) && (x !== 0 || y !== 0 || z !== 0))
    .map(([joint, by]) => [joint, jointPlace(by)] as const);
  return moved.length ? new Map(moved) : null;
}

/**
 * A pose's turn as the stage keeps it: a unit quaternion. One a little off (within 1e-3, as the
 * production format allows) is made exact; anything else is refused.
 */
function poseTurn(q: Quat): Quat {
  const n = Math.hypot(q.x, q.y, q.z, q.w);
  if (![q.x, q.y, q.z, q.w].every(Number.isFinite) || !(Math.abs(n - 1) <= 1e-3))
    throw bad('A joint’s turn must be a unit quaternion.');
  return { x: q.x / n, y: q.y / n, z: q.z / n, w: q.w / n };
}

/**
 * How a flyer that walks on the ground, or a four-legged animal with wings (Alice's dragons),
 * flies when it's up in the air: with its own `fly`, or in code. Null without wings to spread, and
 * for one whose wings beat wherever it goes: it walks with its `fly`, or has neither legs nor a
 * walk of its own.
 */
function flightOf(shape: Shape, cls: StoryClass): Flight | null {
  if (cls !== 'Flyer' && cls !== 'Quadruped') return null;
  const { walk, move } = shape.gaits ?? {};
  const gait = codedGait(shape.joints, shape.jointPlaces, shape.box);
  // Legs that can't be found are taken to be half its height, as for its pace.
  const legLength = gait?.legLength || (shape.box.max.y - shape.box.min.y) * LEG_SHARE;
  if (move) return walk && walk.clip !== move.clip ? { own: move, legLength } : null;
  const spread = shape.wings?.flying ?? shape.wings?.spread;
  if (!gait || gait.wings.length < 2 || !spread?.size) return null;
  return walk || gait.legs.length > 0 ? { own: null, legLength, gait, spread } : null;
}

/** The scene's starting state. `shapeOf` gives each object's joints, for its pose, and its light. */
function startingState(
  setup: SceneSetup,
  shapeOf: (object: ObjectId) => Shape | undefined,
): Map<ObjectId, ObjectState> {
  const places = new Map<ObjectId, Transform>(setup.objects.map((o) => [o.id, o.transform]));
  if (!places.has(CAMERA)) places.set(CAMERA, setup.camera.transform);
  const vehicles = new Map(setup.objects.map((o) => [o.id, o.vehicle ?? null]));
  const out = new Map<ObjectId, ObjectState>();
  const blank = (t: Pose & { scale: Vec3 }): ObjectState => ({
    position: t.position,
    rotation: t.rotation,
    scale: t.scale,
    opacity: 1,
    paint: null,
    paintBlend: null,
    backPaint: null,
    backPaintBlend: null,
    picture: null,
    backPicture: null,
    effects: null,
    weather: null,
    text: null,
    speech: null,
    vehicle: null,
    shot: null,
    joints: new Map(),
    moved: null,
    lens: null,
    sky: null,
    fade: null,
    body: null,
    lamp: null,
    focus: null,
    colourLook: null,
    darkCorners: null,
    sunFlare: null,
  });
  const place = (id: ObjectId, o?: SceneObjectSetup) => {
    if (id === SCENE) throw bad('Nothing in a scene can be called scene.');
    const t = places.get(id)!;
    if (o?.paint && !paintColour(o.paint)) throw badPaint(o.paint);
    const given = shapeOf(id)?.light;
    const light = given ? lampOf(given, o?.light) : null;
    const vehicle = o?.vehicle ?? null;
    if (vehicle !== null) {
      if (!places.has(vehicle)) throw bad(`${id} rides on ${vehicle}, which isn’t in the scene.`);
      // Something may ride on a circle it isn't in, which the ones that are in it are refused for.
      const met = new Set<ObjectId>();
      for (
        let ride: ObjectId | null = vehicle;
        ride !== null && !met.has(ride);
        ride = vehicles.get(ride) ?? null
      ) {
        if (ride === id) throw bad(`${id} ends up riding on itself.`);
        met.add(ride);
      }
    }
    out.set(id, {
      ...blank({ ...(vehicle === null ? t : relativeTo(places.get(vehicle)!, t)), scale: t.scale }),
      opacity: o?.opacity ?? 1,
      paint: o?.paint ?? null,
      backPaint: o?.class === 'Billboard' ? (o.backPaint ?? null) : null,
      picture: o && takesPicture(o, 'front') ? (o.frontPicture ?? null) : null,
      backPicture: o && takesPicture(o, 'back') ? (o.backPicture ?? null) : null,
      text: o?.class === 'Text' ? (o.text ?? null) : null,
      vehicle,
      lamp: light
        ? { colour: light.colour, brightness: light.brightness, reach: light.reach }
        : null,
      joints: new Map(
        Object.entries(o?.joints ?? {})
          .filter(([joint]) => shapeOf(id)?.joints.includes(joint as JointName))
          .map(([joint, turn]) => [joint as JointName, poseTurn(turn)]),
      ),
      moved: movedIn(o?.jointPlaces, shapeOf(id)?.joints ?? []),
    });
  };
  for (const o of setup.objects) place(o.id, o);
  if (!out.has(CAMERA)) place(CAMERA);
  out.set(SCENE, blank({ ...ORIGIN, scale: v(1, 1, 1) }));
  return out;
}

/**
 * Changes what carries an object without moving it. The change is a shift and a turn, not a new
 * pose, so a move the object is already making keeps going. A ride that would loop back to the
 * object itself changes nothing.
 */
function boarding(
  before: SceneState,
  object: ObjectId,
  vehicle: ObjectId | null,
  from: Pose,
): Resolved {
  if (carries(before, object, vehicle)) {
    const stay = before.get(object)!.vehicle;
    return { kind: 'vehicle', vehicle: stay, shift: v(0, 0, 0), turn: IDENTITY_Q };
  }
  const onto = vehicle === null ? ORIGIN : scenePose(before, vehicle);
  const { position, rotation } = relativeTo(onto, from);
  return { kind: 'vehicle', vehicle, shift: position, turn: rotation };
}

/** How fast a thing goes along a track, or steered, unless it's told, in metres a second (S1, 28 Dec). */
const THING_SPEED = 2;
/** How far in front of its middle a thing follows a track, and behind, as a part of its length. */
const FOLLOWS_AT = 0.35;

/** How long a flyer's `fly` takes to come in and go as a move starts and ends, in seconds. */
const FLY_EASE = 0.2;

/** A blend that has finished is just the new paint. */
/** Whether a command carries its object through the scene. */
const travels = (r: Resolved): boolean =>
  r.kind === 'translate' || r.kind === 'shift'
    ? length(r.delta) > 1e-6
    : r.kind === 'goAlong'
      ? r.run.length > 1e-6
      : r.kind === 'action' && r.action.kind === 'walk' && r.action.total > 1e-6;

/** Moves and turns an object as a push has by `t`. */
function pushed(s: ObjectState, push: Pushed, r: Steer, t: Micros): void {
  const { by, turned } = afterPush(push, r, t);
  s.position = add(s.position, by);
  s.rotation = mul(turned, s.rotation);
}

/** How far a push and those it goes on from have moved and turned its object by `t`. */
function afterPush(
  { start, by, turned }: Pushed,
  r: Steer,
  t: Micros,
): { readonly by: Vec3; readonly turned: Quat } {
  const went = steered(r, (t - start) / 1_000_000);
  return {
    by: add(by, rotate(r.back, went.by)),
    turned: mul(axisTurns(rotate(r.back, UP), went.turns), turned),
  };
}

const blendOf = (from: string | null, p: number): Blend | null =>
  p >= 1 ? null : { from, amount: p };

function apply(
  s: ObjectState,
  r: Resolved,
  p: number,
  t: Micros,
  c: StageCommand,
  state: ReadonlyMap<ObjectId, ObjectState>,
): void {
  // Straightening up also lets go of a reach and a look (WP4c).
  if (c.kind === 'pose' && s.body && p >= 1) {
    s.body.reach = null;
    s.body.look = null;
  }
  switch (r.kind) {
    case 'action':
      applyAction(s, r.action, p, t, c, state);
      return;
    case 'translate':
      s.position = add(s.position, along(r.delta, r.bend, p));
      return;
    case 'rotate':
      s.rotation = mul(axisTurns(r.axis, r.turns * p), s.rotation);
      return;
    case 'shift':
      s.position = add(s.position, along(r.delta, r.bend, p));
      s.rotation = mul(axisTurns(r.axis, r.turns * p), s.rotation);
      return;
    case 'goAlong': {
      const d = r.run.length * p;
      const pose = r.run.at(d);
      const back = conjugate(r.carrier);
      const turn = mul(pose.rotation, conjugate(r.here.rotation));
      s.position = add(s.position, rotate(back, sub(pose.position, r.here.position)));
      s.rotation = mul(mul(mul(back, turn), r.carrier), s.rotation);
      const along = r.run.along(d);
      s.onTrack = along === null ? null : { id: r.track, along };
      if (r.steps && t < c.start + c.duration) steps(s, r.steps, p, t, c);
      return;
    }
    case 'resize':
      s.scale = v(
        s.scale.x * (1 + (r.factor.x - 1) * p),
        s.scale.y * (1 + (r.factor.y - 1) * p),
        s.scale.z * (1 + (r.factor.z - 1) * p),
      );
      return;
    case 'joints':
      for (const j of r.turns)
        s.joints.set(
          j.joint,
          mul(s.joints.get(j.joint) ?? IDENTITY_Q, axisTurns(j.axis, j.turns * p)),
        );
      return;
    case 'opacity':
      s.opacity = r.from + (r.to - r.from) * p;
      return;
    case 'paint':
      s.paint = r.to;
      // A picture comes and goes at once: there's no colour between it and a paint.
      s.paintBlend = (s.picture ?? r.picture) ? null : blendOf(r.from, p);
      s.picture = r.picture;
      return;
    case 'backPaint':
      s.backPaint = r.to;
      s.backPaintBlend = (s.backPicture ?? r.picture) ? null : blendOf(r.from, p);
      s.backPicture = r.picture;
      return;
    case 'text':
      s.text = r.text;
      return;
    case 'say':
      if (t < c.start + c.duration) s.speech = r.speech;
      return;
    case 'vehicle':
      if (carries(state, c.object, r.vehicle)) return;
      s.position = add(r.shift, rotate(r.turn, s.position));
      s.rotation = mul(r.turn, s.rotation);
      s.vehicle = r.vehicle;
      return;
    case 'shot':
      s.shot = r.shot;
      if (r.follow && p >= 1 && !carries(state, c.object, r.follow.vehicle)) {
        s.vehicle = r.follow.vehicle;
        s.position = r.follow.position;
        s.rotation = r.follow.rotation;
        return;
      }
      s.position = add(s.position, scale(r.delta, p));
      s.rotation = mul(axisTurns(r.axis, r.turns * p), s.rotation);
      return;
    case 'lens':
      s.lens = lerp(r.from, r.to, p);
      return;
    case 'skyColour':
      s.sky = { ...(s.sky ?? r.base), [r.part]: lerpColour(r.from, r.to, p) };
      return;
    case 'fog':
      s.sky = { ...(s.sky ?? r.base), fog: lerp(r.from, r.to, p) };
      return;
    case 'fade':
      s.fade = lerp(r.from, r.to, p);
      return;
    case 'effect':
      if (c.kind === 'effect' && t < c.start + c.duration + EFFECT_LINGERS[c.effect])
        (s.effects ??= []).push({ seq: c.seq, since: c.start });
      return;
    case 'lamp': {
      const { colour, brightness, reach } = r.to;
      s.lamp = {
        ...s.lamp!,
        ...(colour ? { colour: lerpColour(r.from.colour, colour, p) } : {}),
        ...(brightness !== undefined ? { brightness: lerp(r.from.brightness, brightness, p) } : {}),
        ...(reach !== undefined ? { reach: lerp(r.from.reach, reach, p) } : {}),
      };
      return;
    }
    case 'weather':
      s.weather = changing(r.from, r.to, p);
      return;
    case 'focus':
      s.focus = refocused(r.from, r.to, p);
      return;
    case 'colourLook':
      s.colourLook = recoloured(r.from, r.to, p);
      return;
    case 'darkCorners':
    case 'sunFlare':
      s[r.kind] = lerp(r.from, r.to, p);
      return;
    case 'sound':
      return;
  }
}

/** The weather part of the way from what there was to `to`; the same weather only gets heavier. */
function changing(
  from: readonly WeatherOn[],
  to: WeatherOn | null,
  p: number,
): readonly WeatherOn[] {
  const kinds: WeatherKind[] = [...new Set([...from, ...(to ? [to] : [])].map((w) => w.weather))];
  return kinds.flatMap((weather): WeatherOn[] => {
    if (weather === 'clear') return [];
    const was = from.find((w) => w.weather === weather)?.amount ?? 0;
    const amount = lerp(was, to?.weather === weather ? to.amount : 0, p);
    return amount > 0 ? [{ weather, amount }] : [];
  });
}

/** The film's colours part of the way from what they were to `to`. */
function recoloured(
  from: readonly ColourLookOn[],
  to: ColourLook,
  p: number,
): readonly ColourLookOn[] {
  const looks = new Set([...from.map((o) => o.look), ...(to === 'natural' ? [] : [to])]);
  return [...looks].flatMap((look): ColourLookOn[] => {
    const was = from.find((o) => o.look === look)?.amount ?? 0;
    const amount = lerp(was, look === to ? 1 : 0, p);
    return amount > 0 ? [{ look, amount }] : [];
  });
}

/**
 * The focus part of the way from what it was to `to`. From everything sharp, it's on the target at
 * once and only the blur grows; back to that, the blur goes and the focus stays where it was.
 */
function refocused(
  from: FocusState,
  { target, blur }: { readonly target: Target | null; readonly blur: number },
  p: number,
): FocusState {
  if (target === null) return { on: from.on, blur: lerp(from.blur, 0, p) };
  const name = targetName(target);
  if (from.blur <= 0 || from.on.length === 0)
    return { on: [{ target, amount: 1 }], blur: blur * p };
  const others = from.on.filter((o) => targetName(o.target) !== name);
  const was = from.on.find((o) => targetName(o.target) === name)?.amount ?? 0;
  const on = [
    ...others.map((o) => ({ ...o, amount: lerp(o.amount, 0, p) })),
    { target, amount: lerp(was, 1, p) },
  ];
  return { on: on.filter((o) => o.amount > 0), blur: lerp(from.blur, blur, p) };
}

function sceneTransform(state: SceneState, id: ObjectId): Transform {
  return { ...scenePose(state, id), scale: state.get(id)!.scale };
}

/**
 * FNV-1a over everything that makes up the scene, rounded to a micrometre (or a millionth).
 * What only later commands can set is added only once set, so a scene that doesn't use it
 * hashes as it always has.
 */
/** What a body is doing, for `hashState`. */
function bodyHash(b: BodyState, n: (x: number) => string): string {
  const target = (t: Target | Vec3) =>
    typeof t === 'object' && 'x' in t ? `${n(t.x)},${n(t.y)},${n(t.z)}` : targetName(t);
  return [
    b.rest,
    b.restSince,
    b.seated ? 'seated' : '',
    ...(b.footing ? [`feet:${n(b.footing.height)}x${n(b.footing.amount)}`] : []),
    b.layers.map((l) => `${l.clip}@${n(l.time)}x${n(l.weight)}`).join(','),
    b.reach ? `reach:${target(b.reach.target)}:${b.reach.hand ?? ''}:${n(b.reach.weight)}` : '',
    b.holding.map((h) => h.object).join(','),
    b.look ? `look:${targetName(b.look.target)}:${n(b.look.weight)}` : '',
    b.face ? `face:${b.face.expression}:${n(b.face.amount)}` : '',
    b.fading ? `fading:${b.fading.expression}:${n(b.fading.amount)}` : '',
    n(b.blink),
  ].join('/');
}

export function hashState(state: SceneState): number {
  const n = (x: number) => (Math.abs(x) < 5e-7 ? 0 : x).toFixed(6);
  const vec = (a: Vec3) => `${n(a.x)},${n(a.y)},${n(a.z)}`;
  // q and -q are the same rotation: pick the one with w >= 0 so equal scenes hash equally.
  const quat = (q: Quat) => {
    const k = q.w < 0 ? -1 : 1;
    return `${n(q.x * k)},${n(q.y * k)},${n(q.z * k)},${n(q.w * k)}`;
  };
  const colour = (c: Colour) => `${n(c.r)},${n(c.g)},${n(c.b)}`;
  const blend = (b: Blend | null) => (b ? `${b.from ?? ''}>${n(b.amount)}` : null);
  const text = [...state.keys()]
    .sort()
    .flatMap((id) => {
      const s = state.get(id)!;
      if (id === SCENE) {
        const sky = s.sky;
        if (!sky && s.fade === null && s.weather === null) return [];
        const parts = sky ? [sky.atmosphere, sky.fromAbove, sky.fromBelow].map(colour) : [];
        const fade = s.fade === null ? [] : [`fade:${n(s.fade)}`];
        const weather = (s.weather ?? []).map((w) => `${w.weather}:${n(w.amount)}`);
        return [[id, ...parts, ...(sky ? [n(sky.fog)] : []), ...fade, ...weather].join('|')];
      }
      const pose = scenePose(state, id);
      const joints = [...s.joints.entries()]
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([j, q]) => `${j}=${quat(q)}`);
      const moved = [...(s.moved ?? [])]
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([j, by]) => `${j}+${vec(by)}`);
      const later = [
        moved.length ? `moved:${moved.join(',')}` : null,
        blend(s.paintBlend),
        s.backPaint === null ? null : `back:${s.backPaint}`,
        blend(s.backPaintBlend),
        s.picture === null ? null : `picture:${s.picture}`,
        s.backPicture === null ? null : `backPicture:${s.backPicture}`,
        s.text === null ? null : `text:${s.text}`,
        s.lens === null ? null : `lens:${n(s.lens)}`,
        s.body ? `body:${bodyHash(s.body, n)}` : null,
        s.lamp ? `lamp:${colour(s.lamp.colour)},${n(s.lamp.brightness)},${n(s.lamp.reach)}` : null,
        s.focus && s.focus.blur > 0
          ? `focus:${n(s.focus.blur)}:${s.focus.on.map((o) => `${targetName(o.target)}*${n(o.amount)}`).join(',')}`
          : null,
        s.colourLook?.length
          ? `colours:${s.colourLook.map((o) => `${o.look}*${n(o.amount)}`).join(',')}`
          : null,
        s.darkCorners ? `corners:${n(s.darkCorners)}` : null,
        s.sunFlare ? `flare:${n(s.sunFlare)}` : null,
        s.effects ? `effects:${s.effects.map((e) => `${e.seq}@${e.since}`).join(',')}` : null,
      ].filter((x) => x !== null);
      return [
        [
          id,
          vec(pose.position),
          quat(pose.rotation),
          vec(s.scale),
          n(s.opacity),
          s.paint ?? '',
          s.speech
            ? `${s.speech.bubble}:${s.speech.text}${s.speech.line === undefined ? '' : `#${s.speech.line}`}`
            : '',
          s.vehicle ?? '',
          s.shot ?? '',
          joints.join(';'),
          ...later,
        ].join('|'),
      ];
    })
    .join('\n');
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash;
}
