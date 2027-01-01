import { backstageId, type JointName, type Quat, type Vec3 } from '@storystage/story-api';
import { describe, expect, it, vi } from 'vitest';
import type { ImportGap } from './gaps.ts';
import type { ImportResult } from './import.ts';
import { withPoses } from './poses.ts';

// Spec 19, section 4.4, on made-up bones: no model of Alice's is needed.

type Imported = Extract<ImportResult, { ok: true }>;
const WHOLE = { x: 0, y: 0, z: 0, w: 1 };
/** A turn about one axis, in degrees. */
const about = (axis: 'x' | 'y' | 'z', degrees: number): Quat => ({
  ...WHOLE,
  [axis]: Math.sin((degrees * Math.PI) / 360),
  w: Math.cos((degrees * Math.PI) / 360),
});
const mul = (a: Quat, b: Quat): Quat => ({
  x: a.w * b.x + a.x * b.w + a.y * b.z - a.z * b.y,
  y: a.w * b.y - a.x * b.z + a.y * b.w + a.z * b.x,
  z: a.w * b.z + a.x * b.y - a.y * b.x + a.z * b.w,
  w: a.w * b.w - a.x * b.x - a.y * b.y - a.z * b.z,
});

/** A binary glTF with these bones, at rest. */
function glb(
  bones: Record<string, Quat | null>,
  turnedRound = false,
  places: Record<string, Vec3> = {},
): Uint8Array {
  const nodes: object[] = Object.entries(bones).map(([name, q]) => {
    const p = places[name];
    return {
      name,
      ...(q ? { rotation: [q.x, q.y, q.z, q.w] } : {}),
      ...(p ? { translation: [p.x, p.y, p.z] } : {}),
    };
  });
  if (turnedRound) nodes.push({ name: 'storystage-face-plus-z' });
  const json = new TextEncoder().encode(JSON.stringify({ asset: { version: '2.0' }, nodes }));
  const bytes = new Uint8Array(20 + json.length);
  const view = new DataView(bytes.buffer);
  view.setUint32(0, 0x46546c67, true);
  view.setUint32(12, json.length, true);
  view.setUint32(16, 0x4e4f534a, true);
  bytes.set(json, 20);
  return bytes;
}

const gapOf = (what: string): ImportGap => ({ kind: 'setUp', what, where: 'Scene', why: 'Why.' });

/** An imported scene of these models, each posed. */
function imported(
  posed: Record<string, Record<string, Quat>>,
  model = 'alice/Biped/witch',
  places: Record<string, Vec3> = {},
  cls = 'Biped',
  own = true,
) {
  const other = gapOf('the fog');
  const poses = Object.entries(posed).map(([object, turns]) => ({
    object,
    own,
    turns: new Map(Object.entries(turns)),
    gap: Object.keys(turns).length > 0 ? gapOf(`${object}’s pose`) : null,
    places: new Map(Object.entries(places)),
    moved: gapOf(`${object}’s joints`),
  }));
  const objects = Object.keys(posed).map((id) => ({
    id,
    class: cls,
    model: backstageId(model),
  }));
  const gaps = [other, ...poses.flatMap((p) => p.gap ?? [])];
  return {
    ok: true,
    poses,
    report: { gaps, counts: { setUp: gaps.length }, swaps: [] },
    production: { manifest: { models: [] }, scenes: [{ setup: { objects } }] },
    modelFiles: new Map(),
  } as unknown as Imported;
}
const jointsOf = (r: Imported, i = 0): Readonly<Record<string, Quat>> | undefined =>
  r.production.scenes[0]!.setup.objects[i]!.joints;
const near = (a: Quat | undefined, b: Quat) => {
  for (const k of ['x', 'y', 'z', 'w'] as const) expect(a?.[k]).toBeCloseTo(b[k], 6);
};

describe('withPoses', () => {
  it('turns each joint from where it rests to where Alice had it', async () => {
    const rest = about('z', 70);
    const turn = about('x', 40);
    const world = imported({ witch: { LEFT_ELBOW: mul(rest, turn), HEAD: about('y', 0.1) } });
    const file = vi.fn(() => Promise.resolve(glb({ LEFT_ELBOW: rest, HEAD: null })));
    const got = await withPoses(world, file);
    near(jointsOf(got)?.['leftLowerArm'], turn);
    // Nobody turned the head, though Alice wrote it.
    expect(Object.keys(jointsOf(got)!)).toEqual(['leftLowerArm']);
    expect(got.report.gaps.map((g) => g.what)).toEqual(['the fog']);
    expect(got.report.counts.setUp).toBe(1);
    expect(jointsOf(world)).toBeUndefined();
  });

  it('goes by the axes a model has once it’s turned round to face the front (issue 1441)', async () => {
    const rest = about('y', 30);
    const world = imported({ witch: { NECK: mul(rest, about('x', 40)) } });
    const got = await withPoses(world, () => Promise.resolve(glb({ NECK: rest }, true)));
    near(jointsOf(got)?.['neck'], about('x', -40));
  });

  it('reads a model once, and leaves in the report what it can’t bring in', async () => {
    const world = imported({
      one: { NECK: about('x', 20) },
      two: { NECK: about('x', 30), TAIL_9: about('x', 30) },
      three: { TAIL_9: about('x', 30) },
    });
    const file = vi.fn(() => Promise.resolve(glb({ NECK: null })));
    const got = await withPoses(world, file);
    expect(file).toHaveBeenCalledTimes(1);
    expect([0, 1, 2].map((i) => Object.keys(jointsOf(got, i) ?? {}))).toEqual([
      ['neck'],
      ['neck'],
      [],
    ]);
    expect(got.report.gaps.map((g) => g.what)).toEqual(['the fog', 'two’s pose', 'three’s pose']);
    expect(got.report.gaps[1]!.why).toMatch(/some of those turns couldn’t come across/);
    expect(got.report.gaps[2]!.why).toBe('Why.');
  });

  it('leaves the report as it was for a file that isn’t there, or can’t be read', async () => {
    const world = imported({ witch: { NECK: about('x', 20) } });
    const long = glb({ NECK: null });
    new DataView(long.buffer).setUint32(12, 9999, true);
    const broken = glb({ NECK: null }).fill(0x7b, 20);
    for (const bytes of [null, new Uint8Array(3), new Uint8Array(40), long, broken]) {
      const got = await withPoses(world, () => Promise.resolve(bytes));
      expect(got.report).toEqual(world.report);
      expect(jointsOf(got)).toBeUndefined();
    }
    // A bone whose turn is nonsense is one that isn't there.
    const nonsense = glb({ NECK: { x: 'a', y: 0, z: 0, w: 1 } as unknown as Quat });
    expect((await withPoses(world, () => Promise.resolve(nonsense))).report).toEqual(world.report);
  });

  describe('a joint that was moved, not only turned (spec 25, section 2)', () => {
    const usual = {
      NECK: { x: 0, y: 0.5, z: 0.1 },
      HEAD: { x: 0, y: 0.2, z: 0 },
      JAW: { x: 0, y: 0, z: 0 },
      TAIL: { x: 0.1, y: 0, z: -1 },
    };
    const bigger = ({ x, y, z }: Vec3) => ({ x: x * 1.86, y: y * 1.86, z: z * 1.86 });
    /** The world with its joints' places changed, and its head at rest turned as given. */
    const moved = async (
      change: (p: Vec3, joint: string) => Vec3,
      { turned = {}, round = false, head = WHOLE, cls = 'Biped' } = {},
    ) => {
      const places = Object.fromEntries(
        Object.entries(usual).map(([joint, p]) => [joint, change(p, joint)]),
      );
      const world = imported({ witch: turned }, 'alice/Biped/witch', places, cls);
      const bones = { NECK: null, HEAD: head, JAW: null, TAIL: null };
      const got = await withPoses(world, () => Promise.resolve(glb(bones, round, usual)));
      const { joints, jointPlaces } = got.production.scenes[0]!.setup.objects[0]!;
      return { joints, jointPlaces, gaps: got.report.gaps };
    };
    /** The head moved by this much, in metres, on a model 1.86 times its size. */
    const headBy = (by: Vec3) => (p: Vec3, joint: string) => {
      const at = bigger(p);
      return joint === 'HEAD' ? { x: at.x + by.x, y: at.y + by.y, z: at.z + by.z } : at;
    };
    const is = (a: Vec3 | undefined, b: Vec3) => {
      for (const k of ['x', 'y', 'z'] as const) expect(a?.[k]).toBeCloseTo(b[k], 6);
    };

    it('comes in only where it was moved, and not when the model was made bigger', async () => {
      for (const same of [await moved((p) => p), await moved(bigger)]) {
        expect(same.jointPlaces).toBeUndefined();
        expect(same.gaps.map((g) => g.what)).toEqual(['the fog']);
      }
      // One turned round to face the front keeps its joints where Alice has them.
      expect((await moved(bigger, { round: true })).jointPlaces).toBeUndefined();
      // Four centimetres is what a stretched model can come to.
      expect((await moved(headBy({ x: 0, y: 0.04, z: 0 }))).jointPlaces).toBeUndefined();
      const up = await moved(headBy({ x: 0, y: 0.93, z: 0 }));
      expect(Object.keys(up.jointPlaces!)).toEqual(['head']);
      // At the model's own size: 0.93 / 1.86.
      is(up.jointPlaces!['head' as JointName], { x: 0, y: 0.5, z: 0 });
      expect(up.gaps.map((g) => g.what)).toEqual(['the fog']);
    });

    it('is moved in the axes it rests in, and half a turn about on a model turned round', async () => {
      // The head rests a quarter turn about Z: its own X is its neck's Y.
      const head = about('z', 90);
      const by = headBy({ x: 0, y: 0.93, z: 0.186 });
      is((await moved(by, { head })).jointPlaces!['head' as JointName], { x: 0.5, y: 0, z: 0.1 });
      is((await moved(by, { head, round: true })).jointPlaces!['head' as JointName], {
        x: -0.5,
        y: 0,
        z: -0.1,
      });
    });

    it('comes in with its turns', async () => {
      const both = await moved(headBy({ x: 0, y: 0.93, z: 0 }), {
        turned: { NECK: about('x', 20) },
      });
      expect(Object.keys(both.joints!)).toEqual(['neck']);
      expect(Object.keys(both.jointPlaces!)).toEqual(['head']);
      expect(both.gaps.map((g) => g.what)).toEqual(['the fog']);
    });

    it('stays in the report where the film can’t hold it: too far, or on a prop', async () => {
      const far = await moved(headBy({ x: 0, y: 1.86 * 10.1, z: 0 }));
      expect(far.jointPlaces).toBeUndefined();
      expect(far.gaps.map((g) => g.what)).toEqual(['the fog', 'witch’s joints']);
      const prop = await moved(headBy({ x: 0, y: 0.93, z: 0 }), { cls: 'Prop' });
      expect(prop.jointPlaces).toBeUndefined();
      expect(prop.gaps[1]).toMatchObject({
        what: 'witch’s joints',
        why: expect.stringMatching(/^Some of its parts were moved/) as string,
      });
      expect((await moved(bigger, { cls: 'Prop' })).gaps).toHaveLength(1);
    });
  });

  describe('somebody StoryStage stands its own way', () => {
    // Our standing: elbows bent, and arms lower than the model's own.
    const stand: Record<string, Quat> = {
      leftUpperArm: about('z', 25),
      leftLowerArm: about('x', 40),
      rightUpperArm: about('z', -25),
      rightLowerArm: about('x', 40),
      leftUpperLeg: about('x', 12),
      leftLowerLeg: about('x', 18),
      head: about('y', 4),
    };
    const undone = ({ x, y, z, w }: Quat): Quat => ({ x: -x, y: -y, z: -z, w });
    const back = new Map(Object.entries(stand).map(([j, q]) => [j as JointName, undone(q)]));
    const bones = {
      LEFT_SHOULDER: about('y', 90),
      LEFT_ELBOW: null,
      LEFT_KNEE: null,
      HEAD: null,
      LEFT_THUMB: null,
    };
    const come = (turns: Record<string, Quat>, standing = () => Promise.resolve(back)) =>
      withPoses(imported({ witch: turns }), () => Promise.resolve(glb(bones)), standing);
    /** Where the stage draws a joint, from rest: how it stands, then the set-up's turn. */
    const drawn = (joints: Readonly<Record<string, Quat>> | undefined, joint: string) =>
      mul(stand[joint]!, joints?.[joint] ?? WHOLE);

    it('is drawn as Alice had them, with the whole of an arm that was posed', async () => {
      const joints = jointsOf(await come({ LEFT_ELBOW: about('y', 60), HEAD: about('x', 30) }));
      near(drawn(joints, 'leftLowerArm'), about('y', 60));
      near(drawn(joints, 'head'), about('x', 30));
      // Nobody posed the upper arm, but the hand would be elsewhere if it hung our way.
      near(drawn(joints, 'leftUpperArm'), WHOLE);
      // The other arm, and the legs, go on standing as everybody does.
      expect(Object.keys(joints!).sort()).toEqual(['head', 'leftLowerArm', 'leftUpperArm']);
    });

    it('has only the joint that was posed in a leg, or a hand', async () => {
      const joints = jointsOf(await come({ LEFT_KNEE: about('x', 50), LEFT_THUMB: about('z', 9) }));
      near(drawn(joints, 'leftLowerLeg'), about('x', 50));
      expect(Object.keys(joints!)).toHaveLength(2);
      expect(joints).not.toHaveProperty('leftUpperLeg');
      expect(joints).not.toHaveProperty('leftUpperArm');
    });

    it('leaves out a joint Alice posed just as we stand', async () => {
      const joints = jointsOf(
        await come({ LEFT_ELBOW: stand['leftLowerArm']!, HEAD: about('x', 9) }),
      );
      expect(joints).not.toHaveProperty('leftLowerArm');
      expect(joints).toHaveProperty('head');
    });

    it('keeps a pose as it was where the stage can’t say, or for a joint it doesn’t give', async () => {
      const turns = { LEFT_ELBOW: about('y', 60) };
      const before = await come(turns, () => Promise.resolve(null as never));
      expect(jointsOf(before)).toEqual({ leftLowerArm: expect.anything() as unknown });
      near(jointsOf(before)?.['leftLowerArm'], about('y', 60));
      expect(await come(turns, () => Promise.reject(new Error('no')))).toEqual(before);
      expect(await come(turns, () => Promise.resolve(new Map()))).toEqual(before);
      expect(before.report.gaps.map((g) => g.what)).toEqual(['the fog']);
    });

    it('asks once for each model, and only when somebody is posed', async () => {
      const standing = vi.fn(() => Promise.resolve(back));
      const file = () => Promise.resolve(glb(bones));
      const still = { HEAD: about('y', 0.1) };
      await withPoses(imported({ one: still }), file, standing);
      expect(standing).not.toHaveBeenCalled();
      const posed = { HEAD: about('y', 20) };
      await withPoses(imported({ one: posed, two: posed }), file, standing);
      expect(standing).toHaveBeenCalledTimes(1);
      expect(standing).toHaveBeenCalledWith(expect.any(Uint8Array), 'Biped');
    });
  });

  it('reads one of the world’s own models from the files that came with it', async () => {
    const world = imported({ witch: { NECK: about('x', 20) } }, 'film/witch');
    const item = { id: 'film/witch', files: { model: 'witch.glb' } };
    const own = {
      ...world,
      production: {
        ...world.production,
        manifest: { ...world.production.manifest, models: [{ folder: 'f1', item }] },
      },
      modelFiles: new Map([['models/f1/witch.glb', glb({ NECK: null })]]),
    } as unknown as Imported;
    const backstage = vi.fn(() => Promise.resolve(null));
    near(jointsOf(await withPoses(own, backstage))?.['neck'], about('x', 20));
    expect(backstage).not.toHaveBeenCalled();
  });
});

describe('somebody in a Sims 2 person’s place (spec 25)', () => {
  const ours = 'makehuman/Biped/p29';
  const file = new Uint8Array([1, 2, 3]);
  const world = (turns: Record<string, Quat>, model = ours, cls = 'Biped') =>
    imported({ sam: turns }, model, {}, cls, false);
  const J = (name: string) => name as JointName;

  it('asks the stage, with each joint’s turn the way round StoryStage has it', async () => {
    const pose = vi.fn(() =>
      Promise.resolve(
        new Map([
          [J('leftLowerArm'), about('x', 30)],
          [J('hips'), WHOLE],
        ]),
      ),
    );
    const bytes = vi.fn(() => Promise.resolve(file));
    const turns = {
      LEFT_ELBOW: about('x', 40),
      // The root they hang from is a quarter turn back in The Sims 2's people.
      PELVIS_LOWER_BODY: about('x', -180),
      // A wrist and its hand are one joint here, whichever Alice wrote first.
      LEFT_HAND: about('y', 20),
      LEFT_WRIST: about('y', 30),
      RIGHT_HAND: about('y', 25),
    };
    const got = await withPoses(world(turns), bytes, undefined, pose);
    expect(bytes).toHaveBeenCalledWith(ours);
    const [given, cls, saved] = pose.mock.calls[0] as unknown as [
      Uint8Array,
      string,
      ReadonlyMap<string, { turn: Quat; onItself?: boolean }>,
    ];
    expect([given, cls]).toEqual([file, 'Biped']);
    expect([...saved.keys()].sort()).toEqual(['hips', 'leftHand', 'leftLowerArm', 'rightHand']);
    near(saved.get('leftLowerArm')!.turn, about('x', -40));
    near(saved.get('hips')!.turn, about('x', 90));
    near(saved.get('leftHand')!.turn, about('y', 50));
    near(saved.get('rightHand')!.turn, about('y', 25));
    expect([...saved].filter(([, t]) => t.onItself).map(([joint]) => joint)).toEqual(['rightHand']);
    // A joint that isn't turned isn't saved. Two couldn't come, so the report still says something.
    expect(Object.keys(jointsOf(got)!)).toEqual(['leftLowerArm']);
    expect(got.report.gaps.map((g) => g.what)).toEqual(['the fog', 'sam’s pose']);
    expect(got.report.gaps[1]!.why).toMatch(/some of those turns couldn’t come across/);
  });

  it('leaves the report once the whole pose is in', async () => {
    const pose = () => Promise.resolve(new Map([[J('head'), about('x', 30)]]));
    const got = await withPoses(
      world({ HEAD: about('x', 9) }),
      () => Promise.resolve(file),
      undefined,
      pose,
    );
    near(jointsOf(got)!['head'], about('x', 30));
    expect(got.report.gaps.map((g) => g.what)).toEqual(['the fog']);
  });

  it('stays as it was, and in the report, where the pose can’t be worked out', async () => {
    const turns = { HEAD: about('x', 9) };
    const read = () => Promise.resolve(file);
    const pose = vi.fn(() => Promise.resolve(new Map([[J('head'), about('x', 30)]])));
    for (const got of [
      await withPoses(world(turns), read),
      await withPoses(world(turns), read, undefined, () => Promise.reject(new Error('no'))),
      await withPoses(world(turns), () => Promise.resolve(null), undefined, pose),
      // Only a person has these joints: a flying saucer has others.
      await withPoses(world(turns, 'poly/Transport/ufo', 'Transport'), read, undefined, pose),
    ]) {
      expect(jointsOf(got)).toBeUndefined();
      expect(got.report).toEqual(world(turns).report);
    }
    expect(pose).not.toHaveBeenCalled();
  });
});
