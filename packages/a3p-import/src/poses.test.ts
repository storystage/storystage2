import { backstageId, type Quat, type Vec3 } from '@storystage/story-api';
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
) {
  const other = gapOf('the fog');
  const poses = Object.entries(posed).map(([object, turns]) => ({
    object,
    turns: new Map(Object.entries(turns)),
    gap: Object.keys(turns).length > 0 ? gapOf(`${object}’s pose`) : null,
    places: new Map(Object.entries(places)),
    moved: gapOf(`${object}’s joints`),
  }));
  const objects = Object.keys(posed).map((id) => ({
    id,
    class: 'Biped',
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

  it('says a joint was moved only when it was, and not when the model was made bigger', async () => {
    const usual = {
      NECK: { x: 0, y: 0.5, z: 0.1 },
      HEAD: { x: 0, y: 0.2, z: 0 },
      JAW: { x: 0, y: 0, z: 0 },
      TAIL: { x: 0.1, y: 0, z: -1 },
    };
    const bones = { NECK: null, HEAD: null, JAW: null, TAIL: null };
    const said = async (change: (p: Vec3, joint: string) => Vec3, turned = {}, round = false) => {
      const places = Object.fromEntries(
        Object.entries(usual).map(([joint, p]) => [joint, change(p, joint)]),
      );
      const world = imported({ witch: turned }, 'alice/Biped/witch', places);
      const file = () => Promise.resolve(glb(bones, round, usual));
      return (await withPoses(world, file)).report.gaps.map((g) => g.what);
    };
    const bigger = ({ x, y, z }: Vec3) => ({ x: x * 1.86, y: y * 1.86, z: z * 1.86 });
    expect(await said((p) => p)).toEqual(['the fog']);
    expect(await said(bigger)).toEqual(['the fog']);
    // One turned round to face the front keeps its joints where Alice has them.
    expect(await said(bigger, {}, true)).toEqual(['the fog']);
    const headUp = (p: Vec3, joint: string) =>
      joint === 'HEAD' ? { ...bigger(p), y: 1 } : bigger(p);
    expect(await said(headUp)).toEqual(['the fog', 'witch’s joints']);
    // Its turns come in, and it's still said that one was moved.
    expect(await said(headUp, { NECK: about('x', 20) })).toEqual(['the fog', 'witch’s joints']);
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
