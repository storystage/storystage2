import type { TransformNode } from '@babylonjs/core/Meshes/transformNode.js';
import {
  IDENTITY,
  backstageId,
  jointName,
  micros,
  objectId,
  type SceneObjectSetup,
  type SceneSetup,
  type Vec3,
} from '@storystage/story-api';
import { describe, expect, it } from 'vitest';
import { axisTurns, dot, length, rotate, sub, unit, v } from '../math.ts';
import { SETUP, cmd } from '../testing/conformance.ts';
import { headlessEngine } from './headless.ts';
import { BabylonStage } from './stage.ts';
import { tinyHumanUrl } from './tiny-model.ts';

/**
 * In Alice's people the spine is beside the hips, so a turn of the hips takes the legs alone. What
 * goes by where a joint is goes by where it's drawn (the owner's choice of 27 Dec 2026).
 */
const [pat, sam, cup] = ['pat', 'sam', 'cup'].map(objectId) as [
  ReturnType<typeof objectId>,
  ReturnType<typeof objectId>,
  ReturnType<typeof objectId>,
];
const person = backstageId('test/Biped/person');
const hips = jointName('hips');
const JOINTS = [
  ...['hips', 'spine', 'chest', 'neck', 'head'],
  ...['left', 'right'].flatMap((s) =>
    ['UpperArm', 'LowerArm', 'Hand', 'UpperLeg', 'LowerLeg', 'Foot'].map((part) => s + part),
  ),
].map(jointName);
/** A tenth of a turn to one side, forwards too. */
const TURN = axisTurns(v(0.6, 0, 0.8), 0.1);

async function scene(turned: boolean, commands: readonly object[]) {
  const url = tinyHumanUrl({ rooted: 'joint', twisted: true });
  const stage = new BabylonStage(headlessEngine(), {
    models: { find: (id) => (id === person ? { url, joints: JOINTS } : null) },
  });
  const who = (id: typeof pat, at: Vec3, turn: number, joints = {}): SceneObjectSetup => ({
    ...{ id, model: person, class: 'Biped', joints },
    transform: { ...IDENTITY, position: at, rotation: axisTurns(v(0, 1, 0), turn) },
  });
  await stage.load({
    ...SETUP,
    objects: [
      who(pat, v(0, 0, 0), 0, turned ? { [hips]: TURN } : {}),
      who(sam, v(0, 0, 0.55), 0.5),
      {
        ...{ id: cup, model: { standIn: 'cup' }, class: 'Prop' },
        transform: { ...IDENTITY, position: v(0.3, 1.1, 0.35), scale: v(0.1, 0.1, 0.1) },
      },
    ],
  } satisfies SceneSetup);
  stage.schedule(commands.map((c, i) => ({ ...cmd(0, 1, c as never), ...c, seq: i + 1 }) as never));
  stage.seek(micros(3_000_000));
  const { views } = stage as unknown as {
    views: Map<string, { jointPlace(j: string): Vec3; jointNodes: Map<string, TransformNode> }>;
  };
  return {
    stage,
    joint: (id: string, j: string) => views.get(id)!.jointPlace(j),
    faces: (id: string) => {
      const q = stage.answer({
        ...{ kind: 'drawn', object: { object: objectId(id), joint: jointName('head') } },
        at: stage.time(),
      }) as unknown as { value: { rotation: typeof TURN } };
      return rotate(q.value.rotation, v(0, 0, 1));
    },
  };
}
const apart = (a: Vec3, b: Vec3) => length(sub(a, b));

describe("somebody with Alice's skeleton, their hips turned", () => {
  it('has only their legs gone round, in the picture', async () => {
    const [was, now] = [await scene(false, []), await scene(true, [])];
    for (const j of ['chest', 'head', 'leftHand', 'rightHand'])
      expect(apart(now.joint(pat, j), was.joint(pat, j)), j).toBeLessThan(1e-6);
    for (const j of ['leftFoot', 'rightFoot'])
      expect(apart(now.joint(pat, j), was.joint(pat, j)), j).toBeGreaterThan(0.2);
  });

  it('is known to be where they are drawn, as a block turns their hips too', async () => {
    const axis = v(0.6, 0, 0.8);
    const turns = [{ object: pat, kind: 'joint', joint: 'hips', axis, turns: 0.1 }];
    for (const { stage, joint } of [await scene(true, []), await scene(false, turns)])
      for (const j of ['hips', 'head', 'leftHand', 'rightHand', 'leftFoot', 'rightFoot']) {
        const { value } = stage.answer({
          ...{ kind: 'drawn', object: { object: pat, joint: jointName(j) } },
          at: stage.time(),
        } as never) as unknown as { value: { position: Vec3 } };
        expect(apart(value.position, joint(pat, j)), j).toBeLessThan(0.006);
      }
  });

  it('is looked at in the face', async () => {
    const look = { object: sam, kind: 'lookAt', target: { object: pat, joint: 'head' } };
    const { joint, faces } = await scene(true, [look]);
    const way = unit(sub(joint(pat, 'head'), joint(sam, 'head')))!;
    expect(dot(faces(sam), way)).toBeGreaterThan(0.99);
  });

  it('is touched on the hand, and hugged, just as somebody standing straight is', async () => {
    const reach = (object: string, target: object | string) => ({
      ...{ object, kind: 'reach', target, then: 'stay' },
    });
    const both = [
      [reach(sam, { object: pat, joint: 'leftHand' })],
      [reach(sam, pat), reach(pat, sam)],
      [reach(sam, { object: pat, joint: 'chest' }), reach(pat, sam)],
    ];
    for (const commands of both) {
      const [was, now] = [await scene(false, commands), await scene(true, commands)];
      for (const j of ['leftHand', 'rightHand', 'leftLowerArm', 'rightLowerArm'])
        for (const who of [sam, pat])
          expect(apart(now.joint(who, j), was.joint(who, j)), `${who} ${j}`).toBeLessThan(1e-4);
    }
  });

  it('holds a thing where their hand is, and has their back where it is for worn wings', async () => {
    const commands = [{ object: pat, kind: 'pickUp', target: cup }];
    const [was, now] = [await scene(false, commands), await scene(true, commands)];
    const at = (s: typeof was) => s.stage.transform(cup).position;
    expect(apart(at(now), at(was))).toBeLessThan(1e-6);
    const hand = ['leftHand', 'rightHand'].map((j) => apart(now.joint(pat, j), at(now)));
    expect(Math.min(...hand)).toBeLessThan(0.15);
    // What a worn pair of wings is carried by.
    const back = ({ stage }: typeof was) => {
      const { timeline } = stage as unknown as {
        timeline: { state: unknown; back(s: unknown, who: string, t: number): { position: Vec3 } };
      };
      return timeline.back(timeline.state, pat, stage.time());
    };
    expect(back(now)).toEqual(back(was));
    expect(apart(back(now).position, now.joint(pat, 'chest'))).toBeLessThan(0.001);
  });
});
