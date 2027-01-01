/**
 * WP4.3: the Story API's procedures and functions, one for each block the stage runs (the
 * catalog's `command:` and `query:` entries). A procedure sends one stage command and waits for
 * it to finish, as Alice's do; "do together" is the runtime's. A function asks the stage.
 *
 * Details left out take Alice's defaults (`DETAILS`). Units are spec 02's: metres, turns and
 * seconds. A joint (the runtime's `getJoint`, a `JointValue`) turns, rolls and points with the
 * stage's `joint` command, and can be a target; anything else on a joint is a fault (decision 0051).
 */
import { MOVE_AXES, ROLL_AXES, TURN_AXES } from '../catalog/axes.ts';
import { DETAILS } from '../catalog/details.ts';
import { BODY_MOVES, moveClip } from '../catalog/moves.ts';
import type { ENUMS } from '../catalog/types.ts';
import {
  COLOUR_LOOKS,
  EFFECT_LINGERS,
  EFFECTS,
  WEATHERS,
  type BubbleLook,
  type DrawnPlace,
  type LampLook,
  type Look,
  type SceneLook,
  type SoundPart,
  type StageCommand,
  type StageQuery,
  type StageQueryResult,
  type Target,
} from '../stage-commands.ts';
import {
  CAMERA,
  SCENE,
  inLimb,
  micros,
  type AnimationStyle,
  type JointName,
  type Micros,
  type ObjectId,
  type Quat,
  type Transform,
  type Vec3,
} from '../vocabulary.ts';
import { COLOR_BYTES, colorName, isMixedColour } from './colours.ts';
import { lineDuration } from './line-duration.ts';
import {
  StoryFault,
  type EnumValue,
  type JointValue,
  type ObjectValue,
  type StoryCall,
  type StoryContext,
  type StoryFunction,
  type StoryLibrary,
  type StoryWait,
  type Value,
} from './types.ts';

type EnumName = keyof typeof ENUMS;
type EnumOf<K extends EnumName> = (typeof ENUMS)[K][number];
type WithoutTiming<T> = T extends unknown ? Omit<T, 'seq' | 'start'> : never;
/** A stage command as a block sends it: the runtime adds `seq` and `start`. */
type Command = WithoutTiming<StageCommand>;
type Block = Generator<StoryWait, Value, unknown>;

// ---- Reading a call's values -------------------------------------------------------------

const isObject = (v: Value): v is ObjectValue =>
  typeof v === 'object' && v !== null && 'kind' in v && v.kind === 'object';
const isEnum = (v: Value): v is EnumValue =>
  typeof v === 'object' && v !== null && 'kind' in v && v.kind === 'enum';
const isJoint = (v: Value | undefined): v is JointValue =>
  typeof v === 'object' && v !== null && 'kind' in v && v.kind === 'joint';

function number(v: Value | undefined, what: string): number {
  if (typeof v !== 'number' || !Number.isFinite(v))
    throw new StoryFault(`${what} must be a number.`);
  return v;
}
function positive(v: Value | undefined, what: string): number {
  const n = number(v, what);
  if (!(n > 0)) throw new StoryFault(`${what} must be more than 0.`);
  return n;
}
function portion(v: Value | undefined, what: string): number {
  const n = number(v, what);
  if (!(n >= 0 && n <= 1)) throw new StoryFault(`${what} must be from 0 to 1.`);
  return n;
}
function object(v: Value | undefined, what: string): ObjectId {
  if (isJoint(v)) throw new StoryFault(`${what} is a joint, which can turn, but not do this.`);
  if (v === undefined || !isObject(v)) throw new StoryFault(`${what} must be an object.`);
  return v.id as ObjectId;
}
/** Something to go to, face or measure from: an object, a marker or a joint. */
function thing(v: Value | undefined, what: string): Target {
  if (isJoint(v)) return { object: v.object as ObjectId, joint: v.joint as JointName };
  return object(v, what);
}
function words(v: Value | undefined, what: string): string {
  if (typeof v !== 'string') throw new StoryFault(`${what} must be words.`);
  return v;
}
function choice<K extends EnumName>(type: K, v: Value | undefined, what: string): EnumOf<K> {
  if (v === undefined || !isEnum(v) || v.type !== type)
    throw new StoryFault(`${what} must be a ${type}.`);
  return v.value as EnumOf<K>;
}
/**
 * A `Color`, or a paint given as words (`#rrggbb`, or a Backstage surface); the stage checks it.
 * `ModelPaint.original` is null, which takes the paint off.
 */
function paint(v: Value | undefined, what: string): string | null {
  if (typeof v === 'string') return v;
  if (v !== undefined && isEnum(v) && v.type === 'ModelPaint') return null;
  return choice('Color', v, what);
}

/** A `Color`, or one without a name, as a question can give it (`#rrggbb`). */
function colour(v: Value | undefined, what: string): string {
  return typeof v === 'string' && isMixedColour(v) ? v : choice('Color', v, what);
}

/** A detail, or its default. */
const detail = (call: StoryCall, name: string): Value | undefined =>
  call.details[name] ?? (DETAILS[name]?.default as Value | undefined) ?? undefined;
const enumDetail = <K extends EnumName>(call: StoryCall, name: string, type: K): EnumOf<K> => {
  const v = detail(call, name);
  return typeof v === 'string' ? (v as EnumOf<K>) : choice(type, v, name);
};

/** The object the block is called on: the scene's blocks are on `SCENE`. */
const self = (call: StoryCall) => object(call.target, 'The object');

/**
 * How a `playAudio` block plays a sound of `seconds` (workplan 11.13): the part from `playFrom` to
 * `playTo`, at `volume`, with its fades. Fades longer than the part are both shortened to fit it.
 */
function playedPart(call: StoryCall, seconds: number): SoundPart & { readonly duration: Micros } {
  const atLeast0 = (name: string) => {
    const n = number(detail(call, name) ?? 0, name);
    if (n < 0) throw new StoryFault(`${name} must be 0 or more.`);
    return n;
  };
  const from = atLeast0('playFrom');
  const to = detail(call, 'playTo');
  const end = Math.min(seconds, to === undefined ? Infinity : positive(to, 'playTo'));
  const volume = portion(detail(call, 'volume') ?? 1, 'volume');
  const fadeIn = atLeast0('fadeIn');
  const fadeOut = atLeast0('fadeOut');
  const plays = Math.max(0, end - from);
  const fit = Math.min(1, plays / (fadeIn + fadeOut || 1));
  // Rounded first: a fade in too short to have a length mustn't leave the sound at 0.
  const [up, down, over] = [fadeIn * fit, plays - fadeOut * fit, plays].map(micros) as [
    Micros,
    Micros,
    Micros,
  ];
  const points: [Micros, number][] = up > 0 ? [[0, 0]] : [];
  points.push([up, volume]);
  if (down < over) points.push([down, volume], [over, 0]);
  return {
    ...(from > 0 ? { playFrom: micros(from) } : {}),
    ...(volume < 1 || points.length > 1
      ? { level: points.filter(([t], i) => i === 0 || t > points[i - 1]![0]) }
      : {}),
    duration: micros(plays),
  };
}

/** A block's timing details: `duration` (seconds, 0 or more) and `animationStyle`. */
function timing(call: StoryCall) {
  const seconds = number(detail(call, 'duration'), 'duration');
  if (seconds < 0) throw new StoryFault('duration must be 0 or more.');
  return {
    duration: micros(seconds),
    style: enumDetail(call, 'animationStyle', 'AnimationStyle') as AnimationStyle,
  };
}

/** `asSeenBy`: another object's axes, or the object's own. */
function space(call: StoryCall) {
  const by = call.details.asSeenBy;
  return by === undefined ? ('self' as const) : { asSeenBy: object(by, 'asSeenBy') };
}

/** How a character walks or runs (`way`), left out of the command when it's the usual way. */
function way(call: StoryCall) {
  const how = enumDetail(call, 'way', 'Way');
  return how === 'usual' ? {} : { way: how };
}

/** The path style details, left out of the command when it's the default straight line. */
function path(call: StoryCall) {
  const style = enumDetail(call, 'pathStyle', 'PathStyle');
  return style === 'beeLine' ? {} : { pathStyle: style };
}

// ---- Running a block -----------------------------------------------------------------------

/** Sends one command and waits for it to finish, as the next statement does in Alice. */
function* perform(context: StoryContext, command: Command): Block {
  context.emit(command);
  if (command.duration > 0) yield { kind: 'sleep', duration: command.duration };
  return null;
}

function* ask(query: StageQuery): Generator<StoryWait, StageQueryResult, unknown> {
  return (yield { kind: 'ask', query }) as StageQueryResult;
}

const objectValue = (id: string): ObjectValue => ({ kind: 'object', id, type: null });
const enumValue = (type: string, value: string): EnumValue => ({ kind: 'enum', type, value });

/** A colour as a program has it: one of Alice's names if it is one, otherwise `#rrggbb`. */
function colourValue(rrggbb: string): Value {
  const name = colorName(rrggbb);
  return name ? enumValue('Color', name) : rrggbb;
}

/** A paint as a program has it. Something nobody has painted has its original colours. */
function paintValue(paint: string | null): Value {
  if (paint === null) return enumValue('ModelPaint', 'original');
  if (paint in COLOR_BYTES) return enumValue('Color', paint);
  return paint.startsWith('#') ? colourValue(paint) : paint;
}

/** A procedure: works out its command, then performs it. */
const procedure =
  (make: (call: StoryCall) => Command): StoryFunction =>
  (call, context) =>
    perform(context, make(call));

/** A command without its timing: what a character action is before the stage says how long. */
type Untimed = Command extends infer C
  ? C extends Command
    ? Omit<C, 'duration' | 'style'>
    : never
  : never;

/**
 * A character action (WP4c): it has no duration detail, so it asks the stage how long it takes
 * at its own pace (`naturalDuration`), then performs it over that time.
 */
const action = (make: (call: StoryCall) => Untimed): StoryFunction =>
  function* (call, context) {
    const untimed = make(call);
    const own = (yield* ask({ kind: 'naturalDuration', action: untimed, at: context.now }))
      .value as number;
    return yield* perform(context, {
      ...untimed,
      duration: own,
      style: 'beginAndEndGently',
    } as Command);
  };

/**
 * `turn` and `roll`: an object turns in the axes `asSeenBy` gives, and a joint turns in its own
 * (the stage's `joint` command), as Alice's joints do.
 */
function turning(call: StoryCall, axis: Vec3): Command {
  const turns = number(call.args.amount, 'amount');
  if (isJoint(call.target))
    return {
      object: call.target.object as ObjectId,
      kind: 'joint',
      joint: call.target.joint as JointName,
      axis,
      turns,
      ...timing(call),
    };
  return { object: self(call), kind: 'rotate', axis, turns, space: space(call), ...timing(call) };
}

// ---- Where things are, for the "is above" family -------------------------------------------

const sub = (a: Vec3, b: Vec3): Vec3 => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
const add = (a: Vec3, b: Vec3): Vec3 => ({ x: a.x + b.x, y: a.y + b.y, z: a.z + b.z });
function rotate(q: Quat, p: Vec3): Vec3 {
  const ix = q.w * p.x + q.y * p.z - q.z * p.y;
  const iy = q.w * p.y + q.z * p.x - q.x * p.z;
  const iz = q.w * p.z + q.x * p.y - q.y * p.x;
  const iw = -q.x * p.x - q.y * p.y - q.z * p.z;
  return {
    x: ix * q.w + iw * -q.x + iy * -q.z - iz * -q.y,
    y: iy * q.w + iw * -q.y + iz * -q.x - ix * -q.z,
    z: iz * q.w + iw * -q.z + ix * -q.y - iy * -q.x,
  };
}
const back = (q: Quat): Quat => ({ x: -q.x, y: -q.y, z: -q.z, w: q.w });
const UP: Vec3 = { x: 0, y: 1, z: 0 };
const FORWARD: Vec3 = { x: 0, y: 0, z: 1 };
const scale = (a: Vec3, k: number): Vec3 => ({ x: a.x * k, y: a.y * k, z: a.z * k });
const dot = (a: Vec3, b: Vec3) => a.x * b.x + a.y * b.y + a.z * b.z;
const cross = (a: Vec3, b: Vec3): Vec3 => ({
  x: a.y * b.z - a.z * b.y,
  y: a.z * b.x - a.x * b.z,
  z: a.x * b.y - a.y * b.x,
});

/** Where a thing is, and which way it points, as the block starts. */
function* drawn(object: Target, context: StoryContext): Generator<StoryWait, DrawnPlace, unknown> {
  return (yield* ask({ kind: 'drawn', object, at: context.now })).value as DrawnPlace;
}

/** The same as it rests, pointing along +Z of its own axes. */
function* resting(
  object: Target,
  context: StoryContext,
): Generator<StoryWait, DrawnPlace, unknown> {
  const at = (yield* ask({ kind: 'transform', object, at: context.now })).value as Transform;
  return { position: at.position, rotation: at.rotation, axes: at.rotation };
}

/** An imported Alice film's joint, moved out of its place (spec 25, section 2.4). */
const jointMove = (
  call: StoryCall,
  joint: JointValue,
  by: Vec3,
  along: 'joint' | 'straight',
): Command => ({
  object: joint.object as ObjectId,
  kind: 'jointMove',
  joint: joint.joint as JointName,
  by,
  along,
  ...timing(call),
});

/**
 * Towards something, or away from it with a `sign` of -1. The stage works out an object's way. A
 * joint's is worked out here, once, as the block starts, as in Alice; from the same place as the
 * target, it's the scene's own +Z, as Alice has it.
 */
const towards = (sign: 1 | -1): StoryFunction =>
  function* (call, context) {
    const target = thing(call.args.target, 'target');
    const amount = sign * number(call.args.amount, 'amount');
    if (!isJoint(call.target))
      return yield* perform(context, {
        object: self(call),
        kind: 'moveToward',
        target,
        amount,
        ...timing(call),
      });
    const me = yield* drawn(thing(call.target, 'The object'), context);
    const them = yield* drawn(target, context);
    const way = sub(them.position, me.position);
    const far = Math.hypot(way.x, way.y, way.z);
    const by = far > 0 ? scale(way, amount / far) : scale(FORWARD, amount);
    return yield* perform(context, jointMove(call, call.target, by, 'straight'));
  };

// ---- A joint that faces or lines up (spec 02, section 2b, rule 13) ----------------------------
// The stage only turns a joint (decision 0051), so each of these works out one turn for it.

/**
 * Where a thing is, and which way it faces for these blocks. A limb's joint goes by its own axes, as
 * in Alice: turned until its fingers face something, a hand bends further than a wrist can (the
 * owner, 30 Dec, of `pointAt`).
 */
function* facing(object: Target, context: StoryContext): Generator<StoryWait, DrawnPlace, unknown> {
  const it = yield* drawn(object, context);
  return typeof object === 'object' && 'joint' in object && inLimb(object.joint)
    ? { ...it, rotation: it.axes }
    : it;
}

/** A turn about an axis in the scene. */
interface SceneTurn {
  readonly axis: Vec3;
  readonly turns: number;
}

/** Turns a joint about an axis in the scene, whatever axes of its own it was made with. */
function* turnJoint(
  call: StoryCall,
  joint: JointValue,
  context: StoryContext,
  me: DrawnPlace,
  { axis, turns }: SceneTurn,
) {
  return yield* perform(context, {
    object: joint.object as ObjectId,
    kind: 'joint',
    joint: joint.joint as JointName,
    axis: rotate(back(me.axes), axis),
    turns,
    ...timing(call),
  });
}

/** The shortest turn that takes one way of facing to another. */
function turnBetween(from: Quat, to: Quat): SceneTurn {
  const b = back(from);
  const q = {
    x: to.w * b.x + to.x * b.w + to.y * b.z - to.z * b.y,
    y: to.w * b.y - to.x * b.z + to.y * b.w + to.z * b.x,
    z: to.w * b.z + to.x * b.y - to.y * b.x + to.z * b.w,
    w: to.w * b.w - to.x * b.x - to.y * b.y - to.z * b.z,
  };
  const n = Math.hypot(q.x, q.y, q.z);
  if (n < 1e-9) return { axis: UP, turns: 0 };
  const sign = q.w < 0 ? -1 : 1;
  return { axis: scale(q, sign / n), turns: Math.atan2(n, sign * q.w) / Math.PI };
}

/** Which way something goes, seen from above, in turns from +Z; null for straight up or down. */
const level = (d: Vec3): number | null =>
  Math.hypot(d.x, d.z) > 1e-9 ? Math.atan2(d.x, d.z) / (2 * Math.PI) : null;
const wrapTurns = (t: number) => t - Math.round(t);

interface Bounds {
  readonly min: Vec3;
  readonly max: Vec3;
}

/**
 * An object's box in another object's axes (`frame`), from its position, turn and size, and where
 * the box sits about its origin: most models stand on theirs, and a light's is its middle.
 */
function* boundsIn(
  id: ObjectId,
  frame: Transform,
  now: number,
): Generator<StoryWait, Bounds, unknown> {
  const where = (yield* ask({ kind: 'transform', object: id, at: now })).value as Transform;
  const { value: size, centre } = (yield* ask({
    kind: 'size',
    object: id,
    at: now,
  })) as Extract<StageQueryResult, { kind: 'size' }>;
  const corners: Vec3[] = [];
  for (const x of [-size.x / 2, size.x / 2])
    for (const y of [-size.y / 2, size.y / 2])
      for (const z of [-size.z / 2, size.z / 2]) {
        const inScene = add(where.position, rotate(where.rotation, add(centre, { x, y, z })));
        corners.push(rotate(back(frame.rotation), sub(inScene, frame.position)));
      }
  const min = (axis: keyof Vec3) => Math.min(...corners.map((c) => c[axis]));
  const max = (axis: keyof Vec3) => Math.max(...corners.map((c) => c[axis]));
  return {
    min: { x: min('x'), y: min('y'), z: min('z') },
    max: { x: max('x'), y: max('y'), z: max('z') },
  };
}

const SCENE_FRAME: Transform = {
  position: { x: 0, y: 0, z: 0 },
  rotation: { x: 0, y: 0, z: 0, w: 1 },
  scale: { x: 1, y: 1, z: 1 },
};

/** How far the gap is from one box to the other along a side; Alice counts under 1 cm as 0. */
type Side = (mine: Bounds, theirs: Bounds) => number;
const SIDES: Readonly<Record<string, { side: Side; frame: 'scene' | 'other' }>> = {
  Above: { side: (m, t) => m.min.y - t.max.y, frame: 'scene' },
  Below: { side: (m, t) => t.min.y - m.max.y, frame: 'scene' },
  // Left is +X and forward +Z here (spec 02, Directions).
  ToTheLeftOf: { side: (m, t) => m.min.x - t.max.x, frame: 'other' },
  ToTheRightOf: { side: (m, t) => t.min.x - m.max.x, frame: 'other' },
  InFrontOf: { side: (m, t) => m.min.z - t.max.z, frame: 'other' },
  Behind: { side: (m, t) => t.min.z - m.max.z, frame: 'other' },
};

function* gap(
  call: StoryCall,
  context: StoryContext,
  which: string,
): Generator<StoryWait, number, unknown> {
  const { side, frame } = SIDES[which]!;
  const mine = self(call);
  const other = object(call.args.other, 'other');
  const by = call.details.asSeenBy;
  const frameId = by !== undefined ? object(by, 'asSeenBy') : frame === 'other' ? other : null;
  const axes = frameId
    ? ((yield* ask({ kind: 'transform', object: frameId, at: context.now })).value as Transform)
    : SCENE_FRAME;
  const distance = side(
    yield* boundsIn(mine, axes, context.now),
    yield* boundsIn(other, axes, context.now),
  );
  return Math.abs(distance) < 0.01 ? 0 : distance;
}

/** `getDistanceAbove` and `isAbove`, and the rest of the family. */
function sideBlocks(): Record<string, StoryFunction> {
  const out: Record<string, StoryFunction> = {};
  for (const which of Object.keys(SIDES)) {
    out[`getDistance${which}`] = function* (call, context) {
      return yield* gap(call, context, which);
    };
    out[`is${which}`] = function* (call, context) {
      return (yield* gap(call, context, which)) > 0;
    };
  }
  return out;
}

// ---- The blocks ----------------------------------------------------------------------------

const dimensions = ['Width', 'Height', 'Depth'] as const;
const AXIS = { Width: 'x', Height: 'y', Depth: 'z' } as const;

function resizeFactor(call: StoryCall, dimension: (typeof dimensions)[number]): Vec3 {
  const f = positive(call.args.factor, 'factor');
  const keep = detail(call, 'isVolumePreserved');
  const others = keep === false ? 1 : 1 / Math.sqrt(f);
  return { x: others, y: others, z: others, [AXIS[dimension]]: f } as Vec3;
}

function bubble(call: StoryCall): BubbleLook {
  return {
    position: enumDetail(call, 'bubblePosition', 'BubblePosition'),
    textScale: positive(detail(call, 'textScale'), 'textScale'),
    textStyle: enumDetail(call, 'textStyle', 'TextStyle'),
    font: enumDetail(call, 'fontType', 'TextFont'),
    textColour: enumDetail(call, 'fontColor', 'Color'),
    fillColour: enumDetail(call, 'bubbleFillColor', 'Color'),
    outlineColour: enumDetail(call, 'bubbleOutlineColor', 'Color'),
  };
}

const say = (bubbleKind: 'say' | 'think') =>
  procedure((call) => ({
    object: self(call),
    kind: 'say',
    text: words(call.args.text, 'text'),
    bubble: bubbleKind,
    look: bubble(call),
    node: call.node,
    ...timing(call),
  }));

const up = (call: StoryCall) => {
  const by = call.details.upAsSeenBy;
  return by === undefined ? {} : { up: object(by, 'upAsSeenBy') as Target };
};

const sceneColour = (part: 'atmosphere' | 'above' | 'below') =>
  procedure((call) => {
    const to = colour(call.args.color, 'color');
    const common = { object: SCENE, ...timing(call) };
    return part === 'atmosphere'
      ? { ...common, kind: 'atmosphere', colour: to }
      : { ...common, kind: 'light', from: part, colour: to };
  });

function* lookOf(call: StoryCall, context: StoryContext): Generator<StoryWait, Look, unknown> {
  return (yield* ask({ kind: 'look', object: self(call), at: context.now })).value as Look;
}
function* lampOf(call: StoryCall, context: StoryContext): Generator<StoryWait, LampLook, unknown> {
  return (yield* ask({ kind: 'lamp', object: self(call), at: context.now })).value as LampLook;
}
function* skyOf(context: StoryContext): Generator<StoryWait, SceneLook, unknown> {
  return (yield* ask({ kind: 'sceneLook', at: context.now })).value as SceneLook;
}

export const STORY_LIBRARY: StoryLibrary = {
  // Moving and turning
  move: procedure((call) => {
    const way = MOVE_AXES[choice('MoveDirection', call.args.direction, 'direction')];
    const amount = number(call.args.amount, 'amount');
    const by = { x: way.x * amount, y: way.y * amount, z: way.z * amount };
    if (isJoint(call.target)) return jointMove(call, call.target, by, 'joint');
    return { object: self(call), kind: 'translate', by, space: space(call), ...timing(call) };
  }),
  turn: procedure((call) =>
    turning(call, TURN_AXES[choice('TurnDirection', call.args.direction, 'direction')]),
  ),
  roll: procedure((call) =>
    turning(call, ROLL_AXES[choice('RollDirection', call.args.direction, 'direction')]),
  ),
  turnToFace: function* (call, context) {
    const target = thing(call.args.target, 'target');
    if (!isJoint(call.target))
      return yield* perform(context, {
        object: self(call),
        kind: 'turnToFace',
        target,
        ...timing(call),
      });
    // Only left or right, so a head that's nodding still nods: `pointAt` looks up or down as well.
    const me = yield* facing(thing(call.target, 'The object'), context);
    const them = yield* facing(target, context);
    const faces = level(rotate(me.rotation, FORWARD));
    const way = level(sub(them.position, me.position));
    const turns = faces === null || way === null ? 0 : wrapTurns(way - faces);
    return yield* turnJoint(call, call.target, context, me, { axis: UP, turns });
  },
  orientToUpright: function* (call, context) {
    const by = up(call);
    if (!isJoint(call.target))
      return yield* perform(context, {
        object: self(call),
        kind: 'orient',
        to: 'upright',
        ...by,
        ...timing(call),
      });
    const me = yield* facing(thing(call.target, 'The object'), context);
    const upright = by.up ? rotate((yield* facing(by.up, context)).rotation, UP) : UP;
    // The shortest turn that takes its own top to there, or half a turn if it's upside down.
    const top = rotate(me.rotation, UP);
    const about = cross(top, upright);
    const n = Math.hypot(about.x, about.y, about.z);
    const axis = n > 1e-9 ? scale(about, 1 / n) : rotate(me.rotation, FORWARD);
    const turns = Math.atan2(n, dot(top, upright)) / (2 * Math.PI);
    return yield* turnJoint(call, call.target, context, me, { axis, turns });
  },
  pointAt: function* (call, context) {
    if (!isJoint(call.target))
      return yield* perform(context, {
        object: self(call),
        kind: 'orient',
        to: { pointAt: thing(call.args.target, 'target') },
        ...up(call),
        ...timing(call),
      });
    // A joint points by turning, from the way it points now (`DrawnPlace`) to the target.
    const joint = call.target;
    const at = { object: joint.object as ObjectId, joint: joint.joint as JointName };
    // A limb goes as it did before (the owner, 30 Dec): it's to point as a body can, in a later release.
    const limb = inLimb(at.joint);
    const place = limb ? resting : drawn;
    const me = yield* place(at, context);
    const them = yield* place(thing(call.args.target, 'target'), context);
    const way = sub(them.position, me.position);
    const ahead = rotate(me.rotation, FORWARD);
    const n = Math.hypot(way.x, way.y, way.z);
    // About `ahead` × `way`, by the angle between them. Straight behind, it's half a turn about its
    // top, or nothing for a limb.
    const about = cross(ahead, way);
    const a = Math.hypot(about.x, about.y, about.z);
    const axis = a > 1e-9 * n ? scale(about, 1 / a) : rotate(me.rotation, UP);
    const turns =
      n > 1e-9 && (a > 1e-9 * n || !limb) ? Math.atan2(a, dot(ahead, way)) / (2 * Math.PI) : 0;
    return yield* perform(context, {
      object: at.object,
      kind: 'joint',
      joint: at.joint,
      axis: rotate(back(me.axes), axis),
      turns,
      ...timing(call),
    });
  },
  orientTo: function* (call, context) {
    const target = thing(call.args.target, 'target');
    if (!isJoint(call.target))
      return yield* perform(context, {
        object: self(call),
        kind: 'orient',
        to: { lineUpWith: target },
        ...timing(call),
      });
    const me = yield* facing(thing(call.target, 'The object'), context);
    const them = yield* facing(target, context);
    const by = turnBetween(me.rotation, them.rotation);
    return yield* turnJoint(call, call.target, context, me, by);
  },
  moveToward: towards(1),
  moveAwayFrom: towards(-1),
  moveTo: procedure((call) => ({
    object: self(call),
    kind: 'moveTo',
    target: thing(call.args.target, 'target'),
    ...path(call),
    ...timing(call),
  })),
  moveAndOrientTo: procedure((call) => ({
    object: self(call),
    kind: 'moveAndOrientTo',
    target: thing(call.args.target, 'target'),
    ...path(call),
    ...timing(call),
  })),
  moveAndOrientToAGoodVantagePointOf: procedure((call) => ({
    object: self(call),
    kind: 'moveAndOrientTo',
    target: object(call.args.entity, 'entity'),
    goodView: true,
    ...timing(call),
  })),
  place: procedure((call) => ({
    object: self(call),
    kind: 'place',
    relation: choice('SpatialRelation', call.args.spatialRelation, 'spatialRelation'),
    target: thing(call.args.target, 'target'),
    gap: number(detail(call, 'alongAxisOffset'), 'alongAxisOffset'),
    ...path(call),
    ...timing(call),
  })),
  // Spec 24, section 3: over its `duration` if it has one, or at its speed, the way to the track
  // included. It keeps one speed, unless the block says how it starts and stops.
  goAlong: function* (call, context) {
    const { speed, laps, duration, animationStyle } = call.details;
    const untimed = {
      object: self(call),
      kind: 'goAlong' as const,
      track: object(call.args.track, 'track'),
      ...(speed === undefined ? {} : { speed: positive(speed, 'speed') }),
      ...(enumDetail(call, 'trackDirection', 'TrackDirection') === 'backwards'
        ? { backwards: true }
        : {}),
      ...(laps === undefined ? {} : { laps: positive(laps, 'laps') }),
      ...(detail(call, 'faceAlong') === false ? { faceAlong: false } : {}),
    };
    const given = duration === undefined ? null : timing(call).duration;
    return yield* perform(context, {
      ...untimed,
      duration:
        given ??
        ((yield* ask({ kind: 'naturalDuration', action: untimed, at: context.now }))
          .value as number),
      style:
        animationStyle === undefined
          ? 'beginAndEndAbruptly'
          : enumDetail(call, 'animationStyle', 'AnimationStyle'),
    });
  },
  setVehicle: procedure((call) => {
    const vehicle = object(call.args.vehicle, 'vehicle');
    const onto = vehicle === SCENE ? null : vehicle;
    return {
      object: self(call),
      kind: 'vehicle',
      vehicle: onto,
      duration: 0,
      style: 'beginAndEndGently',
    };
  }),

  // Size
  resize: procedure((call) => {
    const f = positive(call.args.factor, 'factor');
    return { object: self(call), kind: 'resize', factor: { x: f, y: f, z: f }, ...timing(call) };
  }),
  ...Object.fromEntries(
    dimensions.flatMap((dimension) => [
      [
        `resize${dimension}`,
        procedure((call) => ({
          object: self(call),
          kind: 'resize',
          factor: resizeFactor(call, dimension),
          ...timing(call),
        })),
      ],
      [
        `set${dimension}`,
        procedure((call) => ({
          object: self(call),
          kind: 'setSize',
          dimension: dimension.toLowerCase() as 'width' | 'height' | 'depth',
          to: positive(call.args[dimension.toLowerCase()], dimension.toLowerCase()),
          policy: enumDetail(call, 'policy', 'SetDimensionPolicy'),
          ...timing(call),
        })),
      ],
      [
        `get${dimension}`,
        function* (call: StoryCall, context: StoryContext): Block {
          const size = yield* ask({ kind: 'size', object: self(call), at: context.now });
          return (size.value as Vec3)[AXIS[dimension]];
        },
      ],
    ]),
  ),

  // Looks
  setPaint: procedure((call) => ({
    object: self(call),
    kind: 'paint',
    paint: paint(call.args.paint, 'paint'),
    ...timing(call),
  })),
  setOpacity: procedure((call) => ({
    object: self(call),
    kind: 'opacity',
    to: portion(call.args.opacity, 'opacity'),
    ...timing(call),
  })),
  setBackPaint: procedure((call) => ({
    object: self(call),
    kind: 'backPaint',
    paint: paint(call.args.paint, 'paint'),
    ...timing(call),
  })),
  setValue: procedure((call) => ({
    object: self(call),
    kind: 'text',
    text: words(call.args.text, 'text'),
    duration: 0,
    style: 'beginAndEndGently',
  })),
  say: say('say'),
  think: say('think'),
  // Decision 0076: a sound plays for the part the film uses, and the block waits for it, as
  // Alice's does. One the film hasn't got is missing: silent, instant, and the stage lists it.
  // A block can play less of it, at its own volume and with fades (workplan 11.13), and then takes
  // only as long as that. With nothing left to play, it's silent and instant, but not missing.
  playAudio: function* (call, context) {
    // A sound nobody has chosen is silent, as one that's missing is (Alice's makers leave it empty
    // for a method that sometimes has one to play).
    if (call.args.audioSource === null) return null;
    const sound = words(call.args.audioSource, 'The sound');
    const seconds = Object.hasOwn(context.sounds ?? {}, sound) ? context.sounds![sound]! : null;
    const found = seconds !== null && Number.isFinite(seconds) && seconds > 0;
    // Read for a missing sound too, so a wrong number is a fault either way.
    const { duration, ...part } = playedPart(call, found ? seconds : 0);
    return yield* perform(context, {
      object: isJoint(call.target) ? (call.target.object as ObjectId) : self(call),
      kind: 'sound',
      sound,
      ...(found ? {} : { missing: true as const }),
      ...(duration > 0 ? part : {}),
      node: call.node,
      duration,
      style: 'beginAndEndGently',
    });
  },
  // Spec 06, 4.2 and 4.7: a caption the studio voices, timed by its words unless `duration` is
  // given. `line` is the script line it came from, if any.
  speakLine: procedure((call) => {
    const text = words(call.args.text, 'text');
    const given = call.details.duration;
    const seconds = given === undefined ? lineDuration(text) : number(given, 'duration');
    if (seconds < 0) throw new StoryFault('duration must be 0 or more.');
    const line = call.details.line;
    return {
      object: self(call),
      kind: 'say',
      text,
      bubble: 'caption',
      ...(line === undefined ? {} : { line: words(line, 'line') }),
      node: call.node,
      duration: micros(seconds),
      // A caption has no motion; the style is `say`'s usual one.
      style: 'beginAndEndGently',
    };
  }),
  straightenOutJoints: procedure((call) => ({
    object: self(call),
    kind: 'pose',
    pose: 'straight',
    ...timing(call),
  })),
  foldWings: procedure((call) => ({
    object: self(call),
    kind: 'pose',
    pose: 'wingsFolded',
    ...timing(call),
  })),
  spreadWings: procedure((call) => ({
    object: self(call),
    kind: 'pose',
    pose: 'wingsSpread',
    ...timing(call),
  })),
  *getPaint(call, context) {
    return paintValue((yield* lookOf(call, context)).paint);
  },
  *getOpacity(call, context) {
    return (yield* lookOf(call, context)).opacity;
  },
  *getBackPaint(call, context) {
    return paintValue((yield* lookOf(call, context)).backPaint);
  },
  *getValue(call, context) {
    return (yield* lookOf(call, context)).text ?? '';
  },

  // The scene
  setAtmosphereColor: sceneColour('atmosphere'),
  setFromAboveLightColor: sceneColour('above'),
  setFromBelowLightColor: sceneColour('below'),
  setFogDensity: procedure((call) => ({
    object: SCENE,
    kind: 'fog',
    density: portion(call.args.density, 'density'),
    ...timing(call),
  })),
  // Spec 21, section 4.2: the weather that was thins out as this one comes in.
  setWeather: procedure((call) => {
    const weather = choice('Weather', call.args.weather, 'weather');
    if (!WEATHERS.includes(weather)) throw new StoryFault('weather must be a Weather.');
    return {
      object: SCENE,
      kind: 'weather',
      weather,
      heaviness: portion(detail(call, 'heaviness'), 'heaviness'),
      ...timing(call),
    };
  }),
  // 4.4. Scene changes (goToScene, crossfade, fadeToBlack) end the scene in the runtime, and the
  // production's player makes the transition (spec 02, section 9, rule 8): none is the stage's.
  *getAtmosphereColor(_call, context) {
    return colourValue((yield* skyOf(context)).atmosphere);
  },
  *getFromAboveLightColor(_call, context) {
    return colourValue((yield* skyOf(context)).fromAbove);
  },
  *getFromBelowLightColor(_call, context) {
    return colourValue((yield* skyOf(context)).fromBelow);
  },
  *getFogDensity(_call, context) {
    return (yield* skyOf(context)).fog;
  },

  // A placed light (spec 21, section 5): each changes one value and leaves the others as they are.
  setBrightness: procedure((call) => ({
    object: self(call),
    kind: 'lamp',
    brightness: portion(call.args.brightness, 'brightness'),
    ...timing(call),
  })),
  setColor: procedure((call) => ({
    object: self(call),
    kind: 'lamp',
    colour: colour(call.args.color, 'color'),
    ...timing(call),
  })),
  setReach: procedure((call) => ({
    object: self(call),
    kind: 'lamp',
    reach: positive(call.args.reach, 'reach'),
    ...timing(call),
  })),
  *getBrightness(call, context) {
    return (yield* lampOf(call, context)).brightness;
  },
  *getColor(call, context) {
    return colourValue((yield* lampOf(call, context)).colour);
  },
  *getReach(call, context) {
    return (yield* lampOf(call, context)).reach;
  },

  // The camera
  // Alice changes the angle at once, and gives it in turns.
  setVerticalViewingAngle: procedure((call) => ({
    object: CAMERA,
    kind: 'lens',
    verticalAngle: positive(call.args.angle, 'angle'),
    duration: 0,
    style: 'beginAndEndGently',
  })),
  *getVerticalViewingAngle(_call, context) {
    return (yield* ask({ kind: 'lens', at: context.now })).value as number;
  },
  frameShot: procedure((call) => {
    const targets = call.args.targets;
    if (!Array.isArray(targets) || targets.length === 0)
      throw new StoryFault('targets must be a list of objects.');
    return {
      object: self(call),
      kind: 'shot',
      shot: choice('ShotType', call.args.shot, 'shot'),
      targets: targets.map((t) => object(t, 'targets')),
      ...timing(call),
    };
  }),
  // Camera looks (spec 21, section 6). To focus doesn't turn the camera.
  focusOn: procedure((call) => {
    const target = thing(call.args.target, 'target');
    if (target === CAMERA) throw new StoryFault('The camera can’t focus on itself.');
    return {
      object: CAMERA,
      kind: 'focus',
      target,
      blur: portion(detail(call, 'blur'), 'blur'),
      ...timing(call),
    };
  }),
  focusOnEverything: procedure((call) => ({
    object: CAMERA,
    kind: 'focus',
    target: null,
    blur: 0,
    ...timing(call),
  })),
  setColorLook: procedure((call) => {
    const look = choice('ColorLook', call.args.look, 'look');
    if (!COLOUR_LOOKS.includes(look)) throw new StoryFault('look must be a ColorLook.');
    return { object: CAMERA, kind: 'colourLook', look, ...timing(call) };
  }),
  setDarkCorners: procedure((call) => ({
    object: CAMERA,
    kind: 'darkCorners',
    amount: portion(call.args.amount, 'amount'),
    ...timing(call),
  })),
  setSunFlare: procedure((call) => ({
    object: CAMERA,
    kind: 'sunFlare',
    amount: portion(call.args.amount, 'amount'),
    ...timing(call),
  })),

  // Spec 21, section 4.1: one puff from a model or a joint, as long as the stage gives it out, or,
  // kept going, a stream for that long. What it gave out drifts on (`lingers`) after the block ends.
  makeEffect: function* (call, context) {
    const effect = choice('ParticleEffect', call.args.effect, 'effect');
    if (!EFFECTS.includes(effect)) throw new StoryFault('effect must be a ParticleEffect.');
    const tint = call.details.effectColor;
    const kept = call.details.keepGoingFor;
    const untimed = {
      ...(isJoint(call.target)
        ? { object: call.target.object as ObjectId, joint: call.target.joint as JointName }
        : { object: self(call) }),
      kind: 'effect' as const,
      effect,
      size: positive(detail(call, 'effectSize'), 'effectSize'),
      ...(tint === undefined ? {} : { colour: colour(tint, 'effectColor') }),
      ...(kept === undefined ? {} : { repeat: true }),
      lingers: EFFECT_LINGERS[effect],
    };
    const duration =
      kept === undefined
        ? ((yield* ask({ kind: 'naturalDuration', action: untimed, at: context.now }))
            .value as number)
        : micros(positive(kept, 'keepGoingFor'));
    return yield* perform(context, { ...untimed, duration, style: 'beginAndEndGently' });
  },

  // Questions
  *isCollidingWith(call, context) {
    const q = {
      kind: 'isColliding',
      a: self(call),
      b: object(call.args.other, 'other'),
      at: context.now,
    } as const;
    return (yield* ask(q)).value as boolean;
  },
  *getDistanceTo(call, context) {
    const q = {
      kind: 'distance',
      from: thing(call.target, 'The object'),
      to: thing(call.args.other, 'other'),
      at: context.now,
    } as const;
    return (yield* ask(q)).value as number;
  },
  *getVehicle(call, context) {
    const vehicle = (yield* ask({ kind: 'vehicle', object: self(call), at: context.now }))
      .value as ObjectId | null;
    return objectValue(vehicle ?? SCENE);
  },
  *isFacing(call, context) {
    const me = yield* facing(thing(call.target, 'The object'), context);
    const them = yield* facing(thing(call.args.other, 'other'), context);
    // In my own axes, is it in front of me? Alice's test, with forward +Z (spec 02, Directions).
    return rotate(back(me.rotation), sub(them.position, me.position)).z > 0;
  },
  ...sideBlocks(),

  // Character actions (4.5) and faces (4.6), each at its own pace.
  playAnimation: action((call) => ({
    object: self(call),
    kind: 'clip',
    clip: words(call.args.clip, 'clip'),
  })),
  walkTo: action((call) => ({
    object: self(call),
    kind: 'walk',
    to: thing(call.args.target, 'target'),
    gait: 'walk',
    ...way(call),
  })),
  runTo: action((call) => ({
    object: self(call),
    kind: 'walk',
    to: thing(call.args.target, 'target'),
    gait: 'run',
    ...way(call),
  })),
  sitOn: action((call) => ({
    object: self(call),
    kind: 'posture',
    posture: 'sit',
    on: thing(call.args.target, 'target'),
  })),
  standUp: action((call) => ({ object: self(call), kind: 'posture', posture: 'stand' })),
  lieDown: action((call) => ({ object: self(call), kind: 'posture', posture: 'lie' })),
  fall: action((call) => ({ object: self(call), kind: 'posture', posture: 'fall' })),
  touch: action((call) => ({
    object: self(call),
    kind: 'reach',
    target: thing(call.args.target, 'target'),
    then: 'touch',
  })),
  reachFor: action((call) => ({
    object: self(call),
    kind: 'reach',
    target: thing(call.args.target, 'target'),
    then: 'stay',
  })),
  pickUp: action((call) => ({
    object: self(call),
    kind: 'pickUp',
    target: object(call.args.target, 'target'),
  })),
  putDown: action((call) => ({
    object: self(call),
    kind: 'putDown',
    target: object(call.args.target, 'target'),
  })),
  enterFrom: action((call) => ({
    object: self(call),
    kind: 'enter',
    from: choice('SceneEdge', call.args.edge, 'edge'),
    gait: 'walk',
    ...way(call),
  })),
  exitTo: action((call) => ({
    object: self(call),
    kind: 'walk',
    to: { edge: choice('SceneEdge', call.args.edge, 'edge') },
    gait: 'walk',
    ...way(call),
  })),
  // The owner's KayKit moves (17 Dec 2026): a move plays once at its own pace, or, kept going,
  // repeats for that long. Appearing turns the character fully visible first.
  doMove: function* (call, context) {
    const move = choice('BodyMove', call.args.move, 'move');
    if (!(move in BODY_MOVES)) throw new StoryFault('move must be a BodyMove.');
    const kept = call.details.keepGoingFor;
    const seconds = kept === undefined ? null : number(kept, 'keepGoingFor');
    if (seconds !== null && !(seconds > 0))
      throw new StoryFault('keepGoingFor must be more than 0.');
    const object = self(call);
    if (BODY_MOVES[move].appears)
      yield* perform(context, {
        object,
        kind: 'opacity',
        to: 1,
        duration: 0,
        style: 'beginAndEndGently',
      });
    const { clip, repeat } = moveClip(move, seconds !== null);
    const untimed = { object, kind: 'clip' as const, clip, ...(repeat ? { repeat } : {}) };
    const duration =
      seconds !== null
        ? micros(seconds)
        : ((yield* ask({ kind: 'naturalDuration', action: untimed, at: context.now }))
            .value as number);
    return yield* perform(context, { ...untimed, duration, style: 'beginAndEndGently' });
  },
  gesture: action((call) => ({
    object: self(call),
    kind: 'gesture',
    gesture: choice('Gesture', call.args.gesture, 'gesture'),
  })),
  showExpression: action((call) => ({
    object: self(call),
    kind: 'expression',
    expression: choice('Expression', call.args.expression, 'expression'),
  })),
  lookAt: action((call) => ({
    object: self(call),
    kind: 'lookAt',
    target: thing(call.args.target, 'target'),
  })),
};
