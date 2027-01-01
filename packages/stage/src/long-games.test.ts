/**
 * A long game: blocks that have long ended are kept as one state (`Timeline.moveOn`), so a frame costs
 * the same in the tenth minute as in the first. Nothing may look different for it.
 */
import {
  CAMERA,
  COLOUR_LOOKS,
  EFFECTS,
  IDENTITY,
  SCENE,
  SHOT_TYPES,
  WEATHERS,
  jointName,
  micros,
  objectId,
  type JointName,
  type ObjectId,
  type Orientation,
  type SceneSetup,
  type Space,
  type StageCommand,
  type StageCommandKind,
  type StoryClass,
  type Vec3,
} from '@storystage/story-api';
import { beforeAll, describe, expect, it } from 'vitest';
import { loadHumanLibrary, type HumanLibrary } from './humanoid/library.ts';
import { PLAIN_LIGHT } from './lamps.ts';
import { axisTurns, v } from './math.ts';
import { cmd } from './testing/conformance.ts';
import { STAND_IN_BOX, Timeline, lightShape, type Shape } from './timeline.ts';

let library: HumanLibrary;
beforeAll(async () => {
  library = await loadHumanLibrary();
});

const shape = (places: Readonly<Record<string, readonly [number, number, number]>>): Shape => ({
  joints: Object.keys(places).map(jointName),
  box: { min: v(-0.3, 0, -0.2), max: v(0.3, 1.8, 0.2) },
  jointPlaces: new Map<JointName, Vec3>(
    Object.entries(places).map(([j, [x, y, z]]) => [jointName(j), v(x, y, z)]),
  ),
});
const person = shape({
  ...{ hips: [0, 1, 0], spine: [0, 1.1, 0], chest: [0, 1.3, 0], neck: [0, 1.5, 0] },
  ...{ head: [0, 1.6, 0], leftUpperArm: [0.2, 1.45, 0], leftLowerArm: [0.5, 1.45, 0] },
  ...{ leftHand: [0.75, 1.45, 0], rightUpperArm: [-0.2, 1.45, 0] },
  ...{ rightLowerArm: [-0.5, 1.45, 0], rightHand: [-0.75, 1.45, 0] },
  ...{ leftUpperLeg: [0.1, 0.95, 0], leftLowerLeg: [0.1, 0.5, 0], leftFoot: [0.1, 0.08, 0] },
  ...{ rightUpperLeg: [-0.1, 0.95, 0], rightLowerLeg: [-0.1, 0.5, 0] },
  ...{ rightFoot: [-0.1, 0.08, 0] },
});
const winged = shape({
  ...{ leftWing: [0.1, 0.4, 0], rightWing: [-0.1, 0.4, 0], leftHip: [0.05, 0.2, 0] },
  ...{ leftKnee: [0.05, 0.1, 0], rightHip: [-0.05, 0.2, 0], rightKnee: [-0.05, 0.1, 0] },
});
const wings = shape({
  ...{ spineBase: [0, 0, 0], leftWingShoulder: [0.02, 0, 0], rightWingShoulder: [-0.02, 0, 0] },
});
const block: Shape = { joints: [], box: STAND_IN_BOX, jointPlaces: new Map() };

const [ann, bob, bird, pair, cup, cart, lamp] = [
  'ann',
  'bob',
  'bird',
  'pair',
  'cup',
  'cart',
  'lamp',
].map(objectId) as [ObjectId, ObjectId, ObjectId, ObjectId, ObjectId, ObjectId, ObjectId];
const CAST: readonly (readonly [ObjectId, StoryClass, Shape, Vec3])[] = [
  [ann, 'Biped', person, v(0, 0, 0)],
  [bob, 'Biped', person, v(3, 0, 1)],
  [bird, 'Flyer', winged, v(-2, 2, 0)],
  [pair, 'Flyer', wings, v(0, 1.35, -0.12)],
  [cup, 'Prop', block, v(1, 0, 1)],
  [cart, 'Transport', block, v(0, 0, 5)],
  [lamp, 'Prop', lightShape(PLAIN_LIGHT), v(0, 3, 0)],
];
const setup: SceneSetup = {
  backdrop: {},
  objects: CAST.map(([id, cls, , position]) => ({
    ...{ id, class: cls, model: { standIn: id }, transform: { ...IDENTITY, position } },
    ...(id === pair ? { vehicle: ann } : {}),
  })),
  camera: { transform: { ...IDENTITY, position: v(0, 1.5, -8) } },
  markers: [{ id: 'spot', transform: { ...IDENTITY, position: v(2, 0, 3) } }],
  tracks: [
    { id: 'line', points: [{ position: v(0, 0, 4) }, { position: v(6, 0, 4) }], looped: false },
  ],
};

/** `keeps` off goes through every block each time, as the stage did before. */
function timeline(keeps = true): Timeline {
  const t = new Timeline();
  if (!keeps) Object.assign(t, { moveOn: () => undefined });
  t.load(setup, (o) => CAST.find(([id]) => id === o.id)![2]);
  t.useHumanoids(library, null);
  return t;
}

/** What it keeps of the blocks that have ended. */
const kept = (t: Timeline) =>
  (t as unknown as { ended: { going: number[]; last: number } | null }).ended;

type Random = () => number;
const random = (seed: number): Random => {
  let r = seed;
  return () => (r = (r * 16807) % 2147483647) / 2147483647;
};
type Kind = StageCommandKind;
type Block<K extends Kind = Kind> = K extends Kind
  ? Omit<Extract<StageCommand, { kind: K }>, 'seq' | 'start' | 'duration' | 'style' | 'object'>
  : never;
/** What a game with a joystick is mostly made of. */
const GAME: readonly Kind[] = ['steer', 'steer', 'steer', 'translate', 'pickUp', 'vehicle'];
/** One of any kind of command, or of `from`: a new kind has to be added here too. */
function anyBlock(r: Random, from?: readonly Kind[]) {
  const one = <T>(from: readonly T[]): T => from[Math.floor(r() * from.length)]!;
  const all = [ann, bob, bird, pair, cup, cart];
  const people = [ann, bob];
  const object = one(all);
  const target = one(all.filter((id) => id !== object));
  const [up, turns, spot] = [v(0, 1, 0), r() - 0.5, objectId('spot')];
  const by = v(turns, (r() - 0.5) / 4, r() - 0.5);
  const kinds: { [K in Kind]: () => Omit<Block<K>, 'kind'> & { object?: ObjectId } } = {
    translate: () => ({ by, space: one<Space>(['self', 'scene']) }),
    rotate: () => ({ axis: up, turns, space: 'self' }),
    resize: () => ({ factor: v(1.1, 0.95, 1.02) }),
    setSize: () => ({ dimension: 'height', to: 1 + r(), policy: 'preserveAspectRatio' }),
    moveTo: () => ({ target: one([target, spot, by]), pathStyle: one(['smooth', 'beeLine']) }),
    moveToward: () => ({ target, amount: turns }),
    moveAndOrientTo: () => ({ target }),
    place: () => ({ relation: one(['above', 'leftOf', 'behind']), target, gap: 0.1 }),
    goAlong: () => ({ object: one([cart, ann]), track: objectId('line') }),
    steer: () => ({
      object: one([cart, ann, bob]),
      forwards: one([0, 1, -1]),
      across: one([0, by.x]),
    }),
    turnToFace: () => ({ target }),
    orient: () => ({ to: one<Orientation>(['upright', { pointAt: target }]) }),
    joint: () => ({
      ...one([
        { object: one(people), joint: jointName('spine') },
        { object: bird, joint: jointName('leftWing') },
        { object: pair, joint: jointName('leftWingShoulder') },
      ]),
      ...{ axis: up, turns },
    }),
    jointMove: () => ({
      ...one([
        { object: one(people), joint: jointName(one(['spine', 'leftUpperArm', 'leftFoot'])) },
        { object: bird, joint: jointName('leftWing') },
      ]),
      ...{ by, along: one(['joint', 'straight']) },
    }),
    pose: () => ({ object: one([ann, bob, bird]), pose: 'straight' }),
    opacity: () => ({ to: r() }),
    paint: () => ({ paint: one(['red', 'blue', null]) }),
    backPaint: () => ({ paint: one(['red', 'blue', null]) }),
    text: () => ({ text: one(['a', 'b']) }),
    say: () => ({ text: 'Hi', bubble: one(['say', 'think']) }),
    vehicle: () => ({ vehicle: one([target, null]) }),
    shot: () => ({ object: CAMERA, shot: one(SHOT_TYPES), targets: [one(people)] }),
    lens: () => ({ object: CAMERA, verticalAngle: 0.05 + r() / 10 }),
    atmosphere: () => ({ object: SCENE, colour: one(['red', 'blue']) }),
    light: () => ({ object: SCENE, from: one(['above', 'below']), colour: one(['red', 'blue']) }),
    fog: () => ({ object: SCENE, density: r() }),
    fade: () => ({ object: SCENE, to: r() }),
    effect: () => ({ effect: one(EFFECTS), size: 1, lingers: micros(2), repeat: r() < 0.5 }),
    weather: () => ({ object: SCENE, weather: one(WEATHERS), heaviness: r() }),
    lamp: () => ({ object: lamp, brightness: r(), colour: one(['red', 'blue']) }),
    focus: () => ({ object: CAMERA, target: one([target, null]), blur: r() }),
    colourLook: () => ({ object: CAMERA, look: one(COLOUR_LOOKS) }),
    darkCorners: () => ({ object: CAMERA, amount: r() }),
    sunFlare: () => ({ object: CAMERA, amount: r() }),
    walk: () => ({
      object: one([ann, bob, bird]),
      to: one([cart, spot]),
      gait: one(['walk', 'run']),
    }),
    enter: () => ({ object: one(people), from: one(['left', 'back']), gait: 'walk' }),
    posture: () => ({
      ...{ object: one(people), posture: one(['sit', 'stand', 'lie', 'fall']) },
      ...(r() < 0.3 ? { on: cart } : {}),
    }),
    reach: () => ({ object: one(people), target: one([cup, cart]), then: one(['touch', 'stay']) }),
    pickUp: () => ({ object: one(people), target: cup }),
    putDown: () => ({ object: one(people), target: cup }),
    clip: () => ({ object: one(people), clip: 'dance', repeat: r() < 0.5 }),
    gesture: () => ({ object: one(people), gesture: one(['wave', 'nod', 'point']) }),
    expression: () => ({ object: one(people), expression: one(['happy', 'sad', 'blink']) }),
    lookAt: () => ({ object: one(people), target: one([target, null]) }),
    sound: () => ({ sound: 'sn1' }),
  };
  const kind = one(from ?? (Object.keys(kinds) as Kind[]));
  return { object, ...kinds[kind](), kind } as Parameters<typeof cmd>[2];
}

/** Does the same to both, which may refuse it. Whether they did. */
function both(pair: readonly [Timeline, Timeline], what: (t: Timeline) => void): boolean {
  const refused = pair.map((t) => {
    try {
      what(t);
      return null;
    } catch (e) {
      return String(e);
    }
  });
  expect(refused[0]).toBe(refused[1]);
  return refused[0] === null;
}

const showing = (t: Timeline) => ({
  state: t.current(),
  bodies: [ann, bob, bird, pair].map((id) => t.shown(id)),
  effects: t.effects().map(({ source: _, ...e }) => e),
});

describe('a long game', () => {
  it.each([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12])(
    'looks the same as with every block gone through again (%i)',
    (seed) => {
      const r = random(seed * 1009);
      const joystick = seed % 2 === 0;
      const [quick, full] = [timeline(), timeline(false)];
      const same = (at: number) => {
        both([quick, full], (t) => t.seek(micros(at)));
        expect(showing(quick)).toStrictEqual(showing(full));
        // A game asks where things are, and just now were.
        const past = micros(Math.max(0, at - r() * 2));
        const [one, other] = [quick, full].map((t) =>
          [ann, bob, cart, cup].map((object) =>
            t.answer({ kind: 'transform', object, at: past }, () => false),
          ),
        );
        expect(one).toStrictEqual(other);
      };
      const done = new Set<string>();
      let now = 0;
      for (let step = 0; step < 75; step++) {
        // One at a time, as one may be refused, such as a ride that goes round in a circle.
        for (let n = Math.floor(r() * 5); n > 0; n--) {
          // Some come a little late, some are instant, and a few go on for long.
          const start = Math.max(0, now + (r() < 0.2 ? r() * 2 - 1.5 : 0));
          const long = r() < 0.2 ? 0 : r() * (r() < 0.05 ? 15 : 1.5);
          const block = anyBlock(r, joystick && r() < 0.9 ? GAME : undefined);
          const c = cmd(start, block.kind === 'steer' ? 0 : long, block);
          if (both([quick, full], (t) => t.schedule([c]))) done.add(c.kind);
        }
        const pose = { position: v(r() * 3, 0, r() * 3), rotation: axisTurns(v(0, 1, 0), r()) };
        if (r() < 0.05) both([quick, full], (t) => t.place(cart, pose));
        if (r() < 0.01)
          both([quick, full], (t) => t.setObject(cup, { transform: { ...IDENTITY, ...pose } }));
        now += r() * 0.4;
        same(now);
        // A look back, a little or a lot, and on from there again.
        if (r() < 0.06) same(now * r());
        if (r() < 0.06) same(Math.max(0, now - r()));
        same(now);
      }
      expect(done.size).toBeGreaterThan(joystick ? 10 : 30);
      expect(kept(quick)!.last).toBeGreaterThan(20);
      expect(kept(full)).toBeNull();
    },
  );

  it('looks the same with arrows held, which turn it as it moves', () => {
    const [quick, full] = [timeline(), timeline(false)];
    const r = random(7);
    let now = 0;
    for (let i = 0; i < 150; i++) {
      const [seconds, late] = [0.1 + r() * 0.3, r() < 0.1 ? r() : 0];
      const start = Math.max(0, now - late);
      const own = { object: r() < 0.8 ? cart : ann, space: 'self' } as const;
      const goes = cmd(start, seconds, { ...own, kind: 'translate', by: v(0, 0, 2.5 * seconds) });
      const by = { axis: v(0, 1, 0), turns: (r() - 0.5) / 4 };
      const turns = cmd(start + r() / 10, seconds, { ...own, kind: 'rotate', ...by });
      const told = r() < 0.5 ? [goes, turns] : [turns, goes];
      if (r() < 0.05) told.push(cmd(start, 0, { object: ann, kind: 'vehicle', vehicle: cart }));
      if (r() < 0.05) told.push(cmd(start, 0, { object: ann, kind: 'vehicle', vehicle: null }));
      for (const t of [quick, full]) for (const c of told) t.schedule([c]);
      now += seconds;
      for (const at of r() < 0.1 ? [now, now * r(), now] : [now]) {
        for (const t of [quick, full]) t.seek(micros(at));
        expect(showing(quick)).toStrictEqual(showing(full));
      }
    }
    expect(kept(quick)!.last).toBeGreaterThan(200);
  });

  it('looks the same with joints that move and turn at once', () => {
    const [quick, full] = [timeline(), timeline(false)];
    const r = random(11);
    let now = 0;
    for (let i = 0; i < 120; i++) {
      const [seconds, late] = [0.1 + r() * 0.3, r() < 0.1 ? r() : 0];
      const start = Math.max(0, now - late);
      const own = { object: ann, joint: jointName(r() < 0.8 ? 'leftUpperArm' : 'spine') };
      const along = r() < 0.8 ? 'joint' : 'straight';
      const goes = cmd(start, seconds, {
        ...own,
        kind: 'jointMove',
        by: v(0.1, 0, r() / 9),
        along,
      });
      const by = { axis: v(0.6, 0, 0.8), turns: (r() - 0.5) / 4 };
      const turns = cmd(start + r() / 10, seconds, { ...own, kind: 'joint', ...by });
      const told = r() < 0.5 ? [goes, turns] : [turns, goes];
      if (r() < 0.1) told.push(cmd(start, 0.2, { object: ann, kind: 'pose', pose: 'straight' }));
      for (const t of [quick, full]) for (const c of told) t.schedule([c]);
      now += seconds;
      for (const at of r() < 0.1 ? [now, now * r(), now] : [now]) {
        for (const t of [quick, full]) t.seek(micros(at));
        expect(showing(quick)).toStrictEqual(showing(full));
      }
    }
    expect(kept(quick)!.last).toBeGreaterThan(160);
  });

  it('goes on from where a joystick was let go, however long ago', () => {
    const [quick, full] = [timeline(), timeline(false)];
    for (let i = 0; i < 40; i++) {
      const push = { object: bob, kind: 'steer', forwards: i % 2 ? 0 : 1, across: 0.3 } as const;
      const c = cmd(i * 1.5, 0, i % 2 ? { ...push, across: 0 } : push);
      for (const t of [quick, full]) t.schedule([c]);
      for (const s of [0.1, 0.8, 1.4]) {
        for (const t of [quick, full]) t.seek(micros(i * 1.5 + s));
        expect(showing(quick)).toStrictEqual(showing(full));
      }
      expect(kept(quick)!.going.length).toBeLessThan(4);
    }
  });

  it('goes on from there too when the push comes late, before a block already played', () => {
    const push = { object: bob, kind: 'steer', across: 0 } as const;
    const [quick, full] = [timeline(), timeline(false)];
    for (const t of [quick, full]) {
      t.schedule([
        cmd(0, 0, { ...push, forwards: 1, across: 0.4 }),
        cmd(1, 0, { ...push, forwards: 0 }),
        cmd(1.6, 9, { object: bob, kind: 'expression', expression: 'happy' }),
      ]);
      t.seek(micros(3));
      t.schedule([cmd(1.4, 0, { ...push, forwards: -1 })]);
    }
    expect(showing(quick)).toStrictEqual(showing(full));
  });

  it.each([
    ['rides on it already', 'vehicle', 'pickUp'],
    ['gets on it at the same time', 'pickUp', 'vehicle'],
  ] as const)('lets nobody hold a thing who %s', (_, first, second) => {
    const does = {
      pickUp: { object: bob, kind: 'pickUp', target: cart },
      vehicle: { object: bob, kind: 'vehicle', vehicle: cart },
    } as const;
    const t = timeline();
    t.schedule([cmd(1, 1, does[first]), cmd(1.1, 1, does[second])]);
    for (const s of [1.2, 1.9, 3]) {
      t.seek(micros(s));
      // This went round for ever.
      expect(Number.isFinite(t.transform(bob).position.x)).toBe(true);
    }
    const rides = [bob, cart].map((id) => t.current().get(id)!.vehicle);
    expect(rides).toEqual(first === 'vehicle' ? [cart, null] : [null, bob]);
  });

  it('stops any circle of three, however it comes about', () => {
    const on = (object: ObjectId, vehicle: ObjectId) =>
      ({ object, kind: 'vehicle', vehicle }) as const;
    const holds = (object: ObjectId, target: ObjectId) =>
      ({ object, kind: 'pickUp', target }) as const;
    // The third would close the circle: Ann, Bob, the cart, and Ann again.
    for (const does of [
      [on(ann, bob), on(bob, cart), on(cart, ann)],
      [holds(ann, cart), on(bob, cart), on(ann, bob)],
      [on(ann, bob), on(bob, cart), holds(ann, cart)],
    ]) {
      const t = timeline();
      t.schedule(does.map((d, i) => cmd(1 + i, 0.5, d)));
      t.seek(micros(5));
      const riding = (id: ObjectId) => t.current().get(id)!.vehicle;
      for (const id of [ann, bob, cart]) {
        const chain = [id];
        for (let next = riding(id); next !== null && chain.length < 5; next = riding(next))
          chain.push(next);
        expect(chain.length).toBeLessThan(4);
        expect(Number.isFinite(t.transform(id).position.x)).toBe(true);
      }
    }
  });

  it('refuses a set-up with a circle, also for something riding on one it isn’t in', () => {
    const rider = (id: string, vehicle: string) => ({
      id: objectId(id),
      model: { standIn: id },
      class: 'Prop' as const,
      transform: IDENTITY,
      vehicle: objectId(vehicle),
    });
    const load = (...objects: ReturnType<typeof rider>[]) =>
      new Timeline().load(
        { backdrop: {}, camera: { transform: IDENTITY }, objects, markers: [] },
        () => block,
      );
    // This went round for ever.
    expect(() => load(rider('a', 'b'), rider('b', 'c'), rider('c', 'b'))).toThrow(
      'b ends up riding on itself.',
    );
    expect(() => load(rider('b', 'c'), rider('c', 'b'))).toThrow('b ends up riding on itself.');
  });

  it('goes through only what’s still going, however long it’s played', () => {
    const t = timeline();
    // Somebody steered and let go, and then moved by blocks: letting go doesn't hold them back.
    t.schedule([
      cmd(0, 0, { object: bob, kind: 'steer', forwards: 1, across: 0 }),
      cmd(0.5, 0, { object: bob, kind: 'steer', forwards: 0, across: 0 }),
      cmd(1, 300, { object: cart, kind: 'rotate', axis: v(0, 1, 0), turns: 30, space: 'self' }),
    ]);
    for (let s = 1; s < 200; s++) {
      t.schedule(
        [ann, bob, bird, cup].map((object) =>
          cmd(s, 0.5, { object, kind: 'translate', by: v(0, 0, 0.1), space: 'self' }),
        ),
      );
      t.seek(micros(s + 0.4));
      expect(kept(t)!.going.length).toBeLessThan(12);
    }
  });
});
