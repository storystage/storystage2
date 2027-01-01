import {
  IDENTITY,
  backstageId,
  jointName,
  micros,
  objectId,
  type JointName,
  type Quat,
  type StoryClass,
} from '@storystage/story-api';
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode.js';
import { describe, expect, it } from 'vitest';
import { axisTurns, conjugate, mul, v } from '../math.ts';
import { SETUP, cmd } from '../testing/conformance.ts';
import { headlessEngine } from './headless.ts';
import { BabylonStage } from './stage.ts';
import { standingTurns, turnsToAlices } from './standing-turns.ts';
import { tinyHumanUrl } from './tiny-model.ts';

/**
 * A pose made in Alice is turned from how its model rests, and a set-up's turn goes on top of how
 * the stage has somebody stand (S6 found it, 31 Dec 2026).
 */
const who = objectId('who');
const seat = objectId('seat');
const id = backstageId('test/Biped/person');
const J = jointName;
const [elbow, arm, hand] = [J('leftLowerArm'), J('leftUpperArm'), J('leftHand')];
const joints = ['Shoulder', 'UpperArm', 'LowerArm', 'Hand', 'UpperLeg', 'LowerLeg', 'Foot']
  .flatMap((part) => ['left', 'right'].map((side) => J(side + part)))
  .concat(['hips', 'spine', 'chest', 'neck', 'head'].map(J));
type Turns = Readonly<Record<JointName, Quat>>;

const bytesOf = (url: string) => new Uint8Array(Buffer.from(url.split(',')[1]!, 'base64'));
/** In degrees. */
const between = (a: Quat, b: Quat) =>
  (Math.acos(Math.min(1, Math.abs(a.x * b.x + a.y * b.y + a.z * b.z + a.w * b.w))) * 360) / Math.PI;

/** How the joints' bones are turned, `at` seconds in, by a model posed with `turns`. */
async function drawn(
  url: string,
  turns: Turns,
  commands: readonly object[] = [],
  at = 0,
  given: { jointAxes?: 'alice' } = {},
) {
  const stage = new BabylonStage(headlessEngine(), {
    models: { find: (m) => (m === id ? { url, joints } : null) },
  });
  await stage.load({
    ...SETUP,
    objects: [
      { id: who, model: id, class: 'Biped', joints: turns, transform: IDENTITY, ...given },
      {
        ...{ id: seat, model: { standIn: 'chair' }, class: 'Prop' },
        transform: { ...IDENTITY, position: v(0, 0, 3), scale: v(0.5, 0.5, 0.5) },
      },
    ],
  });
  stage.schedule(commands.map((c, i) => ({ ...cmd(1, 1, c as never), seq: i + 1 })));
  stage.seek(micros(at));
  const { views } = stage as unknown as {
    views: Map<
      string,
      {
        jointNodes: Map<string, TransformNode>;
        bones: readonly { joint: string; rest: Quat }[];
        inOwnAxes(q: Quat): Quat;
      }
    >;
  };
  const view = views.get(who)!;
  const now = (joint: string): Quat => {
    const { x, y, z, w } = view.jointNodes.get(joint)!.rotationQuaternion!;
    return { x, y, z, w };
  };
  const rest = (joint: string) => view.bones.find((b) => b.joint === joint)!.rest;
  return {
    now,
    /** Where Alice has the joint, turned by this from its rest. */
    inAlice: (joint: string, turn: Quat) => mul(rest(joint), view.inOwnAxes(turn)),
    done: () => stage.dispose(),
  };
}

const BENT = axisTurns(v(0.48, 0.6, 0.64), 0.12);
const LIFTED = axisTurns(v(0.6, 0, 0.8), 0.08);
/** Breathing, and slow turns of the head, go on in anyone who stands: under this, in degrees. */
const BREATH = 1.5;
/** An angle this small is worked out from numbers that differ in the eighth place. */
const ROUNDING = 0.05;

describe('a pose from Alice', () => {
  for (const [name, model] of [
    ['a model as Backstage has them', { twisted: true }],
    ['one whose arms rest lower', { twisted: true, arms: 'A' }],
    ['one that was turned round to face the front', { twisted: true, facing: 'back' }],
    ["one with Alice's skeleton", { twisted: true, rooted: 'joint' }],
  ] as const)
    it(`comes out as it was, standing, and after a block turns the same elbow: ${name}`, async () => {
      const url = tinyHumanUrl(model);
      const fix = (await standingTurns(bytesOf(url), 'Biped'))!;
      const turns = {
        [arm]: mul(fix.get(arm)!, LIFTED),
        [elbow]: mul(fix.get(elbow)!, BENT),
        // Nobody posed the hand, but it's part of the arm: at rest, as in Alice.
        [hand]: fix.get(hand)!,
      };
      const still = await drawn(url, turns);
      expect(between(still.now(arm), still.inAlice(arm, LIFTED))).toBeLessThan(BREATH);
      expect(between(still.now(elbow), still.inAlice(elbow, BENT))).toBeLessThan(ROUNDING);
      expect(between(still.now(hand), still.inAlice(hand, IDENTITY.rotation))).toBeLessThan(
        ROUNDING,
      );
      // As it came in before: this far out.
      const before = await drawn(url, { [elbow]: BENT });
      expect(between(before.now(elbow), before.inAlice(elbow, BENT))).toBeGreaterThan(10);

      const block = { object: who, kind: 'joint', joint: elbow, axis: v(0.6, 0.8, 0), turns: 0.1 };
      const after = await drawn(url, turns, [block], 3);
      const both = mul(BENT, axisTurns(v(0.6, 0.8, 0), 0.1));
      expect(between(after.now(elbow), after.inAlice(elbow, both))).toBeLessThan(ROUNDING);
      for (const shown of [still, before, after]) shown.done();
    });

  it("is no further out than before when they sit, and doesn't turn wildly", async () => {
    const url = tinyHumanUrl({ twisted: true, rooted: 'joint' });
    const fix = (await standingTurns(bytesOf(url), 'Biped'))!;
    const sit = [{ object: who, kind: 'posture', posture: 'sit', on: seat }];
    const plain = await drawn(url, {}, sit, 3);
    const now = await drawn(url, { [elbow]: mul(fix.get(elbow)!, BENT) }, sit, 3);
    // It's as far from an unposed sitter's as the turn it was given, whatever they're doing.
    const given = between(mul(fix.get(elbow)!, BENT), IDENTITY.rotation);
    expect(between(now.now(elbow), plain.now(elbow))).toBeCloseTo(given, 1);
    for (const shown of [plain, now]) shown.done();
  });
});

describe('the turns from standing back to rest', () => {
  it('are whole turns, for the joints the model has and no others', async () => {
    const fix = (await standingTurns(bytesOf(tinyHumanUrl({ twisted: true })), 'Biped'))!;
    expect([...fix.keys()]).toEqual(expect.arrayContaining([arm, elbow, hand]));
    expect(fix.has(J('leftThumbProximal'))).toBe(false);
    expect(fix.has(J('tail'))).toBe(false);
    for (const { x, y, z, w } of fix.values()) expect(Math.hypot(x, y, z, w)).toBeCloseTo(1, 6);
  });

  it('are none for an animal, a prop, or a file that is no model', async () => {
    const file = bytesOf(tinyHumanUrl());
    for (const cls of ['Quadruped', 'Flyer', 'Swimmer', 'Slitherer', 'Prop'] as StoryClass[])
      expect(await standingTurns(file, cls), cls).toBeNull();
    expect(await standingTurns(new Uint8Array([1, 2, 3, 4]), 'Biped')).toBeNull();
    expect(await standingTurns(new Uint8Array(), 'Biped')).toBeNull();
  });

  it('leave the file as it was', async () => {
    const file = bytesOf(tinyHumanUrl({ twisted: true }));
    const before = file.slice();
    await standingTurns(file, 'Biped');
    expect(file).toEqual(before);
  });
});

describe('the turns from a model’s axes to Alice’s', () => {
  const MODELS = [
    ['a model as Backstage has them', { twisted: true }],
    ['one whose arms rest lower', { twisted: true, arms: 'A' }],
    ['one that was turned round to face the front', { twisted: true, facing: 'back' }],
  ] as const;
  const TURNS = [
    [J('leftLowerArm'), v(0, 1, 0), 0.25],
    [J('rightUpperArm'), v(1, 0, 0), -0.1],
    [J('leftUpperLeg'), v(1, 0, 0), 0.15],
    [J('neck'), v(0, 0, 1), 0.05],
  ] as const;

  it.each(MODELS)(
    'on %s, say in the model’s axes what a block says in Alice’s',
    async (_, kind) => {
      const url = tinyHumanUrl(kind);
      const to = (await turnsToAlices(bytesOf(url), 'Biped'))!;
      for (const [joint, axis, turns] of TURNS) {
        const block = [{ object: who, kind: 'joint', joint, axis, turns }];
        const marked = await drawn(url, {}, block, 3, { jointAxes: 'alice' });
        const way = to.get(joint)!;
        const posed = mul(mul(way, axisTurns(axis, turns)), conjugate(way));
        const set = await drawn(url, { [joint]: posed }, [], 3);
        expect(between(marked.now(joint), set.now(joint)), joint).toBeLessThan(ROUNDING);
        for (const shown of [marked, set]) shown.done();
      }
    },
  );

  it('are none for an animal, or a file that is no model', async () => {
    expect(await turnsToAlices(bytesOf(tinyHumanUrl()), 'Quadruped')).toBeNull();
    expect(await turnsToAlices(new Uint8Array([1, 2, 3, 4]), 'Biped')).toBeNull();
  });
});
