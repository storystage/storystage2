/**
 * WP4's done-when: every procedure and function of the Story API runs on every class it belongs
 * to, against the stage, and the scene ends as it should. The driver here does what the runtime
 * does with a block: schedule each command at the current time, move time on for each wait, and
 * answer each question from the stage.
 */
import {
  CAMERA,
  IDENTITY,
  SCENE,
  STORY_LIBRARY,
  entriesOf,
  jointName,
  micros,
  objectId,
  type ApiClass,
  type DrawnPlace,
  type LampLook,
  type Look,
  type ObjectId,
  type SceneLook,
  type SceneSetup,
  type StageCommand,
  type StoryClass,
  type StoryContext,
  type StoryCall,
  type Transform,
  type Value,
  type Vec3,
} from '@storystage/story-api';
import { describe, expect, it } from 'vitest';
import type { Stage } from './contract.ts';
import { filmColours } from './film-looks.ts';
import { axisTurns, heading, mul, rotate } from './math.ts';
import { FakeStage } from './testing/fake-stage.ts';
import type { Timeline } from './timeline.ts';

const it_ = objectId('it');
const other = objectId('other');
const obj = (id: string): Value => ({ kind: 'object', id, type: null });
const choice = (type: string, value: string): Value => ({ kind: 'enum', type, value });

const setup = (cls: StoryClass): SceneSetup => ({
  backdrop: {},
  objects: [
    { id: it_, model: { standIn: 'it' }, class: cls, transform: IDENTITY },
    // Two metres to the left of `it` (left is +X, spec 02, Directions).
    {
      id: other,
      model: { standIn: 'other' },
      class: 'Prop',
      transform: { ...IDENTITY, position: { x: 2, y: 0, z: 0 } },
    },
  ],
  camera: { transform: { ...IDENTITY, position: { x: 0, y: 1, z: -8 } } },
  markers: [],
  tracks: [
    {
      id: 'line',
      looped: false,
      points: [{ position: { x: 0, y: 0, z: 1 } }, { position: { x: 0, y: 0, z: 4 } }],
    },
  ],
});

/** `seq` is unique and increasing across a run, as the runtime's is. */
let seq = 0;

/** Runs one block as the runtime would, from the stage's time, and leaves the stage at its end. */
function drive(
  stage: Stage,
  name: string,
  /** What the block is called on: an object, or a joint value. */
  target: ObjectId | Value,
  args: Record<string, Value>,
  details: Record<string, Value> = {},
): Value {
  let now = stage.time();
  const context: StoryContext = {
    get now() {
      return now;
    },
    emit: (command) => stage.schedule([{ ...command, seq: seq++, start: now } as StageCommand]),
    random: () => 0,
    // The film's sounds, as the runtime's load gives them: one imported clip, 1.5 s used.
    sounds: { sn1: 1.5 },
  };
  const steps = STORY_LIBRARY[name]!(
    {
      node: 'n' as StoryCall['node'],
      target: typeof target === 'string' ? obj(target) : target,
      name,
      args,
      details,
    },
    context,
  );
  let input: unknown;
  for (;;) {
    const step = steps.next(input);
    if (step.done) {
      stage.seek(now);
      return step.value;
    }
    input = undefined;
    if (step.value.kind === 'sleep') now += step.value.duration;
    else input = stage.answer(step.value.query);
  }
}

const close = (a: number, b: number) => expect(a).toBeCloseTo(b, 5);
const where = (stage: Stage) => stage.transform(it_);
const look = (stage: Stage) =>
  stage.answer({ kind: 'look', object: it_, at: stage.time() }).value as Look;
const lamp = (stage: Stage) =>
  stage.answer({ kind: 'lamp', object: it_, at: stage.time() }).value as LampLook;
/** The camera's looks have no query, so this reads what `FakeStage` keeps to itself. */
const looks = (stage: Stage) => (stage as unknown as { timeline: Timeline }).timeline;
const sky = (stage: Stage) =>
  stage.answer({ kind: 'sceneLook', at: stage.time() }).value as SceneLook;

interface Case {
  readonly args?: Record<string, Value>;
  readonly details?: Record<string, Value>;
  /** What the scene, or the answer, should be at the end. */
  readonly check: (stage: Stage, value: Value) => void;
}

/** A case for every block on a model, with `it` at the origin facing +Z and `other` at its left. */
const MODEL_CASES: Readonly<Record<string, Case>> = {
  // Character actions (WP4c), each at its own pace. On the fake stage everything is a stand-in,
  // with no body to pose, so these check where it goes and what it holds.
  // The other block is 0.25 m wide each side of x = 2; a walker stops a step (0.35 m) short.
  walkTo: {
    args: { target: obj(other) },
    check: (s) => {
      close(where(s).position.x, 1.4);
      close(heading(where(s).rotation), 0.25);
    },
  },
  runTo: { args: { target: obj(other) }, check: (s) => close(where(s).position.x, 1.4) },
  // A block a metre tall is taken to be a chair, with its seat a little under half way up.
  sitOn: { args: { target: obj(other) }, check: (s) => close(where(s).position.y, 0.45) },
  standUp: { check: (s) => close(where(s).position.y, 0) },
  lieDown: { check: (s) => close(where(s).position.x, 0) },
  fall: { check: (s) => close(where(s).position.x, 0) },
  touch: { args: { target: obj(other) }, check: (s) => close(where(s).position.x, 0) },
  reachFor: { args: { target: obj(other) }, check: (s) => close(where(s).position.x, 0) },
  pickUp: {
    args: { target: obj(other) },
    check: (s) =>
      expect(s.answer({ kind: 'vehicle', object: other, at: s.time() }).value).toBe(it_),
  },
  // Putting down what it isn't holding does nothing.
  putDown: { args: { target: obj(other) }, check: (s) => close(s.transform(other).position.x, 2) },
  enterFrom: {
    args: { edge: choice('SceneEdge', 'right') },
    check: (s) => close(where(s).position.x, 0),
  },
  exitTo: {
    args: { edge: choice('SceneEdge', 'left') },
    check: (s) => expect(where(s).position.x).toBeGreaterThan(4),
  },
  // The owner's KayKit moves (17 Dec 2026): a move plays in place.
  doMove: {
    args: { move: choice('BodyMove', 'chop') },
    check: (s) => close(where(s).position.x, 0),
  },
  // Spec 21, 4.1: a puff takes half a second, and what it gave out drifts on after it.
  makeEffect: {
    args: { effect: choice('ParticleEffect', 'smoke') },
    check: (s) => expect(s.time()).toBe(micros(0.5)),
  },
  gesture: {
    args: { gesture: choice('Gesture', 'wave') },
    check: (s) => close(where(s).position.x, 0),
  },
  showExpression: {
    args: { expression: choice('Expression', 'happy') },
    check: (s) => close(where(s).position.x, 0),
  },
  lookAt: { args: { target: obj(other) }, check: (s) => close(heading(where(s).rotation), 0) },
  // A shared clip is a humanoid's; anything else plays only its own clips.
  playAnimation: { args: { clip: 'idle' }, check: (s) => close(where(s).position.x, 0) },
  move: {
    args: { direction: choice('MoveDirection', 'left'), amount: 1 },
    check: (s) => close(where(s).position.x, 1),
  },
  turn: {
    args: { direction: choice('TurnDirection', 'left'), amount: 0.25 },
    check: (s) => close(heading(where(s).rotation), 0.25),
  },
  roll: {
    args: { direction: choice('RollDirection', 'right'), amount: 0.25 },
    check: (s) => close(rotate(where(s).rotation, { x: 0, y: 1, z: 0 }).x, -1),
  },
  turnToFace: {
    args: { target: obj(other) },
    check: (s) => close(heading(where(s).rotation), 0.25),
  },
  orientToUpright: { check: (s) => close(Math.abs(where(s).rotation.w), 1) },
  pointAt: { args: { target: obj(other) }, check: (s) => close(heading(where(s).rotation), 0.25) },
  orientTo: { args: { target: obj(other) }, check: (s) => close(Math.abs(where(s).rotation.w), 1) },
  moveToward: {
    args: { target: obj(other), amount: 1 },
    check: (s) => close(where(s).position.x, 1),
  },
  moveAwayFrom: {
    args: { target: obj(other), amount: 1 },
    check: (s) => close(where(s).position.x, -1),
  },
  moveTo: { args: { target: obj(other) }, check: (s) => close(where(s).position.x, 2) },
  moveAndOrientTo: { args: { target: obj(other) }, check: (s) => close(where(s).position.x, 2) },
  goAlong: { args: { track: obj('line') }, check: (s) => close(where(s).position.z, 4) },
  // Stand-ins are half a metre wide, so side by side their middles are 2.5 m apart.
  place: {
    args: { spatialRelation: choice('SpatialRelation', 'leftOf'), target: obj(other) },
    check: (s) => close(where(s).position.x, 2.5),
  },
  setVehicle: {
    args: { vehicle: obj(other) },
    check: (s) =>
      expect(s.answer({ kind: 'vehicle', object: it_, at: s.time() }).value).toBe(other),
  },
  resize: { args: { factor: 2 }, check: (s) => close(where(s).scale.y, 2) },
  resizeWidth: {
    args: { factor: 2 },
    check: (s) => {
      close(where(s).scale.x, 2);
      close(where(s).scale.y, Math.SQRT1_2);
    },
  },
  resizeHeight: {
    args: { factor: 2 },
    details: { isVolumePreserved: false },
    check: (s) => close(where(s).scale.y, 2),
  },
  resizeDepth: { args: { factor: 2 }, check: (s) => close(where(s).scale.z, 2) },
  setWidth: { args: { width: 1 }, check: (s) => close(where(s).scale.y, 2) },
  setHeight: { args: { height: 2 }, check: (s) => close(where(s).scale.x, 2) },
  setDepth: {
    args: { depth: 1 },
    details: { policy: choice('SetDimensionPolicy', 'preserveNothing') },
    check: (s) => expect(where(s).scale).toEqual({ x: 1, y: 1, z: 2 }),
  },
  getWidth: { check: (_s, v) => expect(v).toBe(0.5) },
  getHeight: { check: (_s, v) => expect(v).toBe(1) },
  getDepth: { check: (_s, v) => expect(v).toBe(0.5) },
  setPaint: {
    args: { paint: choice('Color', 'red') },
    check: (s) => expect(look(s).paint).toBe('red'),
  },
  setOpacity: { args: { opacity: 0.5 }, check: (s) => close(look(s).opacity, 0.5) },
  getPaint: { check: (_s, v) => expect(v).toEqual(choice('ModelPaint', 'original')) },
  getOpacity: { check: (_s, v) => expect(v).toBe(1) },
  say: {
    args: { text: 'Hello' },
    details: { duration: 0 },
    check: (s) => expect(s.speech(it_)).toBeNull(),
  },
  think: {
    args: { text: 'Hmm' },
    // Seen half way through: a bubble shows only while it lasts.
    check: (s) => {
      s.seek(micros(0.5));
      expect(s.speech(it_)).toEqual({ text: 'Hmm', bubble: 'think' });
    },
  },
  // Decision 0076: the block takes its sound's used length, and the stage shows nothing for it.
  playAudio: {
    args: { audioSource: 'sn1' },
    check: (s) => {
      expect(s.time()).toBe(micros(1.5));
      expect(s.speech(it_)).toBeNull();
      expect(s.missing()).toEqual([]);
    },
  },
  speakLine: {
    args: { text: 'Here is the key.' },
    details: { line: 'l7' },
    // Timed by its words (spec 06, 4.2): 2 s, so still showing at 1.5 s, gone after.
    check: (s) => {
      s.seek(micros(1.5));
      expect(s.speech(it_)).toEqual({ text: 'Here is the key.', bubble: 'caption', line: 'l7' });
      s.seek(micros(2.1));
      expect(s.speech(it_)).toBeNull();
    },
  },
  straightenOutJoints: { check: (s) => close(Math.abs(where(s).rotation.w), 1) },
  // The fake's flyer has no wings, so these do nothing to it (wings.test.ts has a flyer with them).
  spreadWings: { check: (s) => close(Math.abs(where(s).rotation.w), 1) },
  foldWings: { check: (s) => close(Math.abs(where(s).rotation.w), 1) },
  isCollidingWith: { args: { other: obj(other) }, check: (_s, v) => expect(v).toBe(false) },
  getDistanceTo: { args: { other: obj(other) }, check: (_s, v) => close(v as number, 2) },
  getVehicle: { check: (_s, v) => expect(v).toEqual(obj(SCENE)) },
  isFacing: { args: { other: obj(other) }, check: (_s, v) => expect(v).toBe(false) },
  getDistanceAbove: { args: { other: obj(other) }, check: (_s, v) => close(v as number, -1) },
  isAbove: { args: { other: obj(other) }, check: (_s, v) => expect(v).toBe(false) },
  getDistanceBelow: { args: { other: obj(other) }, check: (_s, v) => close(v as number, -1) },
  isBelow: { args: { other: obj(other) }, check: (_s, v) => expect(v).toBe(false) },
  // `other` is two metres to the left: their boxes are 1.5 m apart.
  getDistanceToTheRightOf: {
    args: { other: obj(other) },
    check: (_s, v) => close(v as number, 1.5),
  },
  isToTheRightOf: { args: { other: obj(other) }, check: (_s, v) => expect(v).toBe(true) },
  getDistanceToTheLeftOf: {
    args: { other: obj(other) },
    check: (_s, v) => close(v as number, -2.5),
  },
  isToTheLeftOf: { args: { other: obj(other) }, check: (_s, v) => expect(v).toBe(false) },
  getDistanceInFrontOf: { args: { other: obj(other) }, check: (_s, v) => close(v as number, -0.5) },
  isInFrontOf: { args: { other: obj(other) }, check: (_s, v) => expect(v).toBe(false) },
  getDistanceBehind: { args: { other: obj(other) }, check: (_s, v) => close(v as number, -0.5) },
  isBehind: { args: { other: obj(other) }, check: (_s, v) => expect(v).toBe(false) },
  setBackPaint: {
    args: { paint: choice('Color', 'blue') },
    check: (s) => expect(look(s).backPaint).toBe('blue'),
  },
  getBackPaint: { check: (_s, v) => expect(v).toEqual(choice('ModelPaint', 'original')) },
  setValue: { args: { text: 'THE END' }, check: (s) => expect(look(s).text).toBe('THE END') },
  getValue: { check: (_s, v) => expect(v).toBe('') },
};

const SCENE_CASES: Readonly<Record<string, Case>> = {
  // The scene plays sounds too, as Alice's does; one the film hasn't got is missing, at once.
  playAudio: {
    args: { audioSource: 'kenney/gone' },
    check: (s) => {
      expect(s.time()).toBe(0);
      expect(s.missing()).toEqual([{ kind: 'sound', sound: 'kenney/gone' }]);
    },
  },
  setAtmosphereColor: {
    args: { color: choice('Color', 'black') },
    check: (s) => expect(sky(s).atmosphere).toBe('#000000'),
  },
  setFromAboveLightColor: {
    args: { color: choice('Color', 'yellow') },
    check: (s) => expect(sky(s).fromAbove).toBe('#ffff00'),
  },
  setFromBelowLightColor: {
    args: { color: choice('Color', 'red') },
    check: (s) => expect(sky(s).fromBelow).toBe('#ff0000'),
  },
  setFogDensity: { args: { density: 0.5 }, check: (s) => close(sky(s).fog, 0.5) },
  // Spec 21, 4.2: the weather changes over the block's second.
  setWeather: {
    args: { weather: choice('Weather', 'rain') },
    details: { heaviness: 1 },
    check: (s) => expect(s.time()).toBe(micros(1)),
  },
  getAtmosphereColor: { check: (_s, v) => expect(v).toEqual(choice('Color', 'black')) },
  getFromAboveLightColor: { check: (_s, v) => expect(v).toEqual(choice('Color', 'white')) },
  getFromBelowLightColor: { check: (_s, v) => expect(v).toEqual(choice('Color', 'black')) },
  getFogDensity: { check: (_s, v) => expect(v).toBe(0) },
};

const CAMERA_CASES: Readonly<Record<string, Case>> = {
  moveAndOrientToAGoodVantagePointOf: {
    args: { entity: obj(other) },
    check: (s) => {
      const camera = s.transform(CAMERA);
      close(camera.position.x, 2);
      expect(camera.position.z).toBeGreaterThan(0.5);
    },
  },
  setVerticalViewingAngle: {
    args: { angle: 0.1 },
    check: (s) => close(s.answer({ kind: 'lens', at: s.time() }).value as number, 0.1),
  },
  getVerticalViewingAngle: { check: (_s, v) => close(v as number, 0.5 / (2 * Math.PI)) },
  frameShot: {
    args: { shot: choice('ShotType', 'closeUp'), targets: [obj(other)] },
    check: (s) => expect(() => s.stateHash()).not.toThrow(),
  },
  // Spec 21, section 6: what the picture is given at the block's end.
  focusOn: {
    args: { target: obj(other) },
    details: { blur: 0.8 },
    check: (s) => expect(looks(s).focus()?.blur).toBe(0.8),
  },
  focusOnEverything: { check: (s) => expect(looks(s).focus()).toBeNull() },
  setColorLook: {
    args: { look: choice('ColorLook', 'blackAndWhite') },
    check: (s) =>
      expect(looks(s).film().colours).toEqual(filmColours([{ look: 'blackAndWhite', amount: 1 }])),
  },
  setDarkCorners: { args: { amount: 0.4 }, check: (s) => close(looks(s).film().darkCorners, 0.4) },
  setSunFlare: { args: { amount: 0.6 }, check: (s) => close(looks(s).film().sunFlare, 0.6) },
};

/** A light's own blocks (spec 21, section 5). It starts as `LIT`. */
const LIT = { brightness: 0.4, colour: 'red', reach: 3 } as const;
const nextTo = (metres: number): Case => ({
  args: { other: obj(other) },
  check: (_s, v) => close(v as number, metres),
});
const LIGHT_CASES: Readonly<Record<string, Case>> = {
  setBrightness: {
    args: { brightness: 0.9 },
    check: (s) => expect(lamp(s)).toEqual({ brightness: 0.9, colour: '#ff0000', reach: 3 }),
  },
  setColor: {
    args: { color: choice('Color', 'blue') },
    check: (s) => expect(lamp(s)).toEqual({ brightness: 0.4, colour: '#0000ff', reach: 3 }),
  },
  setReach: {
    args: { reach: 8 },
    check: (s) => expect(lamp(s)).toEqual({ brightness: 0.4, colour: '#ff0000', reach: 8 }),
  },
  getBrightness: { check: (_s, v) => close(v as number, 0.4) },
  getColor: { check: (_s, v) => expect(v).toEqual(choice('Color', 'red')) },
  getReach: { check: (_s, v) => close(v as number, 3) },
  // A light counts as 20 cm across, where the other stand-ins are half a metre.
  place: { ...MODEL_CASES.place!, check: (s) => close(where(s).position.x, 2.35) },
  getDistanceToTheRightOf: nextTo(1.65),
  getDistanceToTheLeftOf: nextTo(-2.35),
  getDistanceInFrontOf: nextTo(-0.35),
  getDistanceBehind: nextTo(-0.35),
  // Its origin is its middle, where a stand-in's is its foot.
  getDistanceAbove: nextTo(-1.1),
  getDistanceBelow: nextTo(-0.1),
};

/** The blocks a class has that the stage runs. */
const staged = (cls: ApiClass) =>
  entriesOf(cls)
    .filter((e) => /^(command|query):/.test(e.runs))
    .map((e) => e.name);

const MODEL_CLASSES: readonly StoryClass[] = [
  'Biped',
  'Quadruped',
  'Flyer',
  'Swimmer',
  'Slitherer',
  'Prop',
  'Transport',
  'Billboard',
  'Text',
];

const ran = new Set<string>();

describe('every Story API block, against the stage', () => {
  for (const cls of MODEL_CLASSES)
    describe(cls, () => {
      for (const name of staged(cls))
        it(name, async () => {
          const stage = new FakeStage();
          await stage.load(setup(cls));
          ran.add(name);
          if (name === 'playAnimation' && cls !== 'Biped') {
            expect(() => drive(stage, name, it_, { clip: 'idle' })).toThrow(/no clip/);
            return;
          }
          const c = MODEL_CASES[name];
          if (!c) throw new Error(`No case for ${name}.`);
          c.check(stage, drive(stage, name, it_, c.args ?? {}, c.details ?? {}));
        });
    });

  for (const [cls, target, cases] of [
    ['Scene', SCENE, SCENE_CASES],
    ['Camera', CAMERA, CAMERA_CASES],
  ] as const)
    describe(cls, () => {
      for (const name of staged(cls).filter((n) => n in cases || !(n in MODEL_CASES)))
        it(name, async () => {
          const stage = new FakeStage();
          await stage.load(setup('Prop'));
          ran.add(name);
          const c = cases[name as keyof typeof cases] as Case | undefined;
          if (!c) throw new Error(`No case for ${name}.`);
          // A scene's getters read what the scene's setters before them in this table left.
          if (name.startsWith('get') && cls === 'Scene')
            drive(stage, 'setAtmosphereColor', SCENE, { color: choice('Color', 'black') });
          if (name === 'focusOnEverything') {
            drive(stage, 'focusOn', CAMERA, { target: obj(other) });
            expect(looks(stage).focus()).not.toBeNull();
          }
          c.check(stage, drive(stage, name, target, c.args ?? {}, c.details ?? {}));
        });
    });

  // A light moves and turns as a model does, besides its own blocks.
  describe('Light', () => {
    for (const name of staged('Light'))
      it(name, async () => {
        const stage = new FakeStage();
        const scene = setup('Light');
        await stage.load({
          ...scene,
          objects: scene.objects.map((o) => (o.id === it_ ? { ...o, light: LIT } : o)),
        });
        ran.add(name);
        const c = LIGHT_CASES[name] ?? MODEL_CASES[name];
        if (!c) throw new Error(`No case for ${name}.`);
        c.check(stage, drive(stage, name, it_, c.args ?? {}, c.details ?? {}));
      });
  });

  it('ran every block in the library', () => {
    expect([...ran].sort()).toEqual(Object.keys(STORY_LIBRARY).sort());
  });
});

describe('joints, as the runtime gives them (getJoint)', () => {
  const head: Value = { kind: 'joint', object: it_, joint: 'head' };
  const headAt = { object: it_, joint: jointName('head') };
  const headTurn = (stage: Stage) =>
    (stage.answer({ kind: 'transform', object: headAt, at: stage.time() }).value as Transform)
      .rotation;
  const loaded = async (options: ConstructorParameters<typeof FakeStage>[0] = {}) => {
    const stage = new FakeStage(options);
    await stage.load(setup('Biped'));
    return stage;
  };
  // As most animals' heads and everybody's hands are: these axes face down, and half way round.
  const tilted = mul(axisTurns({ x: 1, y: 0, z: 0 }, 0.25), axisTurns({ x: 0, y: 0, z: 1 }, 0.4));
  const TILTED = { jointTurns: new Map([[jointName('head'), tilted]]) };

  it('point at a thing whichever way their own axes are tilted', async () => {
    const stage = await loaded(TILTED);
    const drawn = () =>
      stage.answer({ kind: 'drawn', object: headAt, at: stage.time() }).value as DrawnPlace;
    const ahead = () => rotate(drawn().rotation, { x: 0, y: 0, z: 1 });
    close(ahead().z, 1);
    // A nod first, so it doesn't start from rest. `other` is 2 m to its left, and lower than a head.
    drive(stage, 'turn', head, { direction: choice('TurnDirection', 'left'), amount: 0.1 });
    drive(stage, 'pointAt', head, { target: obj(other) });
    const to = stage.transform(other).position;
    const from = drawn().position;
    const way = { x: to.x - from.x, y: to.y - from.y, z: to.z - from.z };
    const far = Math.hypot(way.x, way.y, way.z);
    close((ahead().x * way.x + ahead().y * way.y + ahead().z * way.z) / far, 1);
    close(
      stage.answer({ kind: 'distance', from: headAt, to: other, at: stage.time() }).value as number,
      far,
    );
  });

  it('point at a thing whichever way their own axes are tilted', async () => {
    // As most animals' heads and everybody's hands are: these axes face down, and half way round.
    const tilted = mul(axisTurns({ x: 1, y: 0, z: 0 }, 0.25), axisTurns({ x: 0, y: 0, z: 1 }, 0.4));
    const stage = new FakeStage({ jointTurns: new Map([[jointName('head'), tilted]]) });
    await stage.load(setup('Biped'));
    const drawn = () =>
      stage.answer({ kind: 'drawn', object: headAt, at: stage.time() }).value as DrawnPlace;
    const ahead = () => rotate(drawn().rotation, { x: 0, y: 0, z: 1 });
    close(ahead().z, 1);
    // A nod first, so it doesn't start from rest. `other` is 2 m to its left, and lower than a head.
    drive(stage, 'turn', head, { direction: choice('TurnDirection', 'left'), amount: 0.1 });
    drive(stage, 'pointAt', head, { target: obj(other) });
    const to = stage.transform(other).position;
    const from = drawn().position;
    const way = { x: to.x - from.x, y: to.y - from.y, z: to.z - from.z };
    const far = Math.hypot(way.x, way.y, way.z);
    close((ahead().x * way.x + ahead().y * way.y + ahead().z * way.z) / far, 1);
    close(
      stage.answer({ kind: 'distance', from: headAt, to: other, at: stage.time() }).value as number,
      far,
    );
  });

  it('turn in their own axes, and leave their object where it was', async () => {
    const stage = await loaded();
    drive(stage, 'turn', head, { direction: choice('TurnDirection', 'left'), amount: 0.25 });
    close(heading(headTurn(stage)), 0.25);
    close(heading(where(stage).rotation), 0);
    drive(stage, 'roll', head, { direction: choice('RollDirection', 'right'), amount: 0.25 });
    close(rotate(headTurn(stage), { x: 0, y: 1, z: 0 }).y, 0);
  });

  it('point at a thing by turning, and can be a target themselves', async () => {
    const stage = await loaded();
    // `other` is 2 m to its left (+X), so the head turns a quarter to face it.
    drive(stage, 'pointAt', head, { target: obj(other) });
    close(heading(headTurn(stage)), 0.25);
    close(heading(where(stage).rotation), 0);
    drive(stage, 'turnToFace', other, { target: head });
    close(heading(stage.transform(other).rotation), -0.25);
  });

  describe.each([
    ['with axes that face as it does', {}],
    ['with tilted axes', TILTED],
  ])('%s', (_, options) => {
    const points = (stage: Stage) =>
      (stage.answer({ kind: 'drawn', object: headAt, at: stage.time() }).value as DrawnPlace)
        .rotation;
    /** Turns the head as the whole of a thing would turn, so a nod is a nod whatever its axes. */
    const pose = (stage: FakeStage, axis: Vec3, turns: number) => {
      const { axes } = stage.answer({ kind: 'drawn', object: headAt, at: stage.time() })
        .value as DrawnPlace;
      const own = rotate({ x: -axes.x, y: -axes.y, z: -axes.z, w: axes.w }, axis);
      stage.schedule([
        {
          object: it_,
          kind: 'joint',
          joint: headAt.joint,
          axis: own,
          turns,
          style: 'beginAndEndAbruptly',
          duration: 0,
          seq: seq++,
          start: stage.time(),
        } as StageCommand,
      ]);
      stage.seek(stage.time());
    };
    const NOD = { x: 1, y: 0, z: 0 };
    const LEAN = { x: 0, y: 0, z: 1 };

    it('face a thing by turning left or right only, keeping a nod', async () => {
      const stage = await loaded(options);
      pose(stage, NOD, 0.1);
      const nod = rotate(points(stage), { x: 0, y: 0, z: 1 }).y;
      expect(nod).toBeLessThan(-0.5);
      drive(stage, 'turnToFace', head, { target: obj(other) });
      close(heading(points(stage)), 0.25);
      close(rotate(points(stage), { x: 0, y: 0, z: 1 }).y, nod);
      close(heading(where(stage).rotation), 0);
    });

    it('turn upright, by the shortest way', async () => {
      const stage = await loaded(options);
      const up = () => rotate(points(stage), { x: 0, y: 1, z: 0 }).y;
      for (const axis of [NOD, LEAN]) {
        pose(stage, axis, 0.2);
        expect(up()).toBeLessThan(0.5);
        drive(stage, 'orientToUpright', head, {});
        close(up(), 1);
        close(heading(points(stage)), 0);
      }
      pose(stage, LEAN, 0.5);
      drive(stage, 'orientToUpright', head, {});
      close(up(), 1);
    });

    it('line up with a thing, whichever way each faces', async () => {
      const stage = await loaded(options);
      drive(stage, 'turn', other, { direction: choice('TurnDirection', 'left'), amount: 0.3 });
      drive(stage, 'roll', other, { direction: choice('RollDirection', 'left'), amount: 0.1 });
      pose(stage, NOD, 0.2);
      drive(stage, 'orientTo', head, { target: obj(other) });
      const [mine, theirs] = [points(stage), stage.transform(other).rotation];
      close(
        Math.abs(mine.x * theirs.x + mine.y * theirs.y + mine.z * theirs.z + mine.w * theirs.w),
        1,
      );
      close(heading(where(stage).rotation), 0);
    });
  });

  it('go by their own axes in a limb, as in Alice, so a hand isn’t bent to aim its fingers', async () => {
    const handAt = { object: it_, joint: jointName('leftHand') };
    const hand: Value = { kind: 'joint', object: it_, joint: 'leftHand' };
    const stage = await loaded({
      jointsFor: () => [handAt.joint],
      jointTurns: new Map([[handAt.joint, axisTurns({ x: 1, y: 0, z: 0 }, 0.1)]]),
    });
    const own = () =>
      (stage.answer({ kind: 'drawn', object: handAt, at: stage.time() }).value as DrawnPlace).axes;
    drive(stage, 'turnToFace', hand, { target: obj(other) });
    close(heading(own()), 0.25);
    drive(stage, 'orientToUpright', hand, {});
    close(rotate(own(), { x: 0, y: 1, z: 0 }).y, 1);
    drive(stage, 'orientTo', hand, { target: obj(other) });
    const [mine, theirs] = [own(), stage.transform(other).rotation];
    close(
      Math.abs(mine.x * theirs.x + mine.y * theirs.y + mine.z * theirs.z + mine.w * theirs.w),
      1,
    );
  });

  it('move out of their place in a film from Alice, and nothing else goes (spec 25)', async () => {
    for (const options of [{}, TILTED]) {
      const stage = await loaded(options);
      const at = () =>
        stage.answer({ kind: 'drawn', object: headAt, at: stage.time() }).value as DrawnPlace;
      const went = (name: string, args: Record<string, Value>, by: Vec3) => {
        const [was, body] = [at().position, where(stage)];
        drive(stage, name, head, args);
        const now = at().position;
        for (const k of ['x', 'y', 'z'] as const) close(now[k] - was[k], by[k]);
        expect(where(stage)).toEqual(body);
      };
      // Along its own axes, as the film has turned them.
      const up = { direction: choice('MoveDirection', 'up'), amount: 0.2 };
      went('move', up, rotate(at().axes, { x: 0, y: 0.2, z: 0 }));
      drive(stage, 'turn', head, { direction: choice('TurnDirection', 'left'), amount: 0.1 });
      const forward = { direction: choice('MoveDirection', 'forward'), amount: 0.2 };
      went('move', forward, rotate(at().axes, { x: 0, y: 0, z: 0.2 }));
      // Straight to it, or from it.
      for (const [name, sign] of [
        ['moveToward', 1],
        ['moveAwayFrom', -1],
      ] as const) {
        const [to, from] = [stage.transform(other).position, at().position];
        const way = { x: to.x - from.x, y: to.y - from.y, z: to.z - from.z };
        const share = (sign * 0.2) / Math.hypot(way.x, way.y, way.z);
        const by = { x: way.x * share, y: way.y * share, z: way.z * share };
        went(name, { target: obj(other), amount: 0.2 }, by);
      }
    }
  });

  it("can't go to a thing, which is a fault at the block (decision 0051)", async () => {
    const stage = await loaded();
    expect(() => drive(stage, 'moveTo', head, { target: obj(other) })).toThrow(/joint/);
  });

  it('come in chains, from the root out, as the model has them', async () => {
    const stage = new FakeStage({
      jointsFor: () => ['tailTip', 'tail2', 'neck', 'tail', 'head'].map(jointName),
    });
    await stage.load(setup('Quadruped'));
    const chain = (c: 'neck' | 'tail') =>
      stage.answer({ kind: 'jointChain', object: it_, chain: c, at: 0 }).value;
    expect(chain('tail')).toEqual(['tail', 'tail2', 'tailTip']);
    expect(chain('neck')).toEqual(['neck']);
    const bare = new FakeStage();
    await bare.load(setup('Prop'));
    expect(bare.answer({ kind: 'jointChain', object: it_, chain: 'tail', at: 0 }).value).toEqual(
      [],
    );
  });
});

/** The camera's blocks include a model's (it can move and turn): those run on the camera too. */
describe('the camera moves like a model', () => {
  it('move', async () => {
    const stage = new FakeStage();
    await stage.load(setup('Prop'));
    drive(stage, 'move', CAMERA, { direction: choice('MoveDirection', 'up'), amount: 1 });
    close(stage.transform(CAMERA).position.y, 2);
  });
});
