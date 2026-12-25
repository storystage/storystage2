import { Document, type Node } from '@gltf-transform/core';
import { describe, expect, it } from 'vitest';
import { reduceModel } from './optimize.ts';
import { mapSkeleton } from './skeleton-map.ts';
import { aliceJoints, losesJoint, settleWeights } from './skin.ts';

/** Every joint Alice's bipeds need here, each under its parent. */
const BIPED: Readonly<Record<string, string | null>> = {
  ROOT: null,
  PELVIS_LOWER_BODY: 'ROOT',
  SPINE_BASE: 'ROOT',
  SPINE_MIDDLE: 'SPINE_BASE',
  SPINE_UPPER: 'SPINE_MIDDLE',
  NECK: 'SPINE_UPPER',
  HEAD: 'NECK',
  LEFT_EYE: 'HEAD',
  ...Object.fromEntries(
    ['LEFT', 'RIGHT'].flatMap((s) => [
      [`${s}_CLAVICLE`, 'SPINE_UPPER'],
      [`${s}_SHOULDER`, `${s}_CLAVICLE`],
      [`${s}_ELBOW`, `${s}_SHOULDER`],
      [`${s}_WRIST`, `${s}_ELBOW`],
      [`${s}_HAND`, `${s}_WRIST`],
      [`${s}_HIP`, 'PELVIS_LOWER_BODY'],
      [`${s}_KNEE`, `${s}_HIP`],
      [`${s}_ANKLE`, `${s}_KNEE`],
      [`${s}_FOOT`, `${s}_ANKLE`],
    ]),
  ),
};

/** A triangle on a skeleton, whose skin names every joint but those in `loose`, as Alice's does. */
function model(
  points: readonly (readonly [joint: number, weight: number])[] = [[0, 1]],
  loose: readonly string[] = [],
  names: Readonly<Record<string, string | null>> = BIPED,
) {
  const doc = new Document();
  const buffer = doc.createBuffer();
  const sets = Math.max(1, Math.ceil(points.length / 4));
  const accessor = (
    type: 'VEC3' | 'VEC4',
    array: Float32Array<ArrayBuffer> | Uint16Array<ArrayBuffer>,
  ) => doc.createAccessor().setType(type).setArray(array).setBuffer(buffer);
  const prim = doc
    .createPrimitive()
    .setAttribute('POSITION', accessor('VEC3', new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0])))
    .setIndices(
      doc
        .createAccessor()
        .setType('SCALAR')
        .setArray(new Uint16Array([0, 1, 2]))
        .setBuffer(buffer),
    );
  for (let s = 0; s < sets; s++) {
    const four = Array.from({ length: 4 }, (_, k) => points[s * 4 + k] ?? ([0, 0] as const));
    const three = [four, four, four].flat();
    prim
      .setAttribute(`JOINTS_${s}`, accessor('VEC4', new Uint16Array(three.map(([j]) => j))))
      .setAttribute(`WEIGHTS_${s}`, accessor('VEC4', new Float32Array(three.map(([, w]) => w))));
  }
  const nodes = new Map<string, Node>();
  const scene = doc.createScene();
  const skin = doc.createSkin();
  for (const [name, parent] of Object.entries(names)) {
    const node = doc.createNode(name);
    nodes.set(name, node);
    if (parent) nodes.get(parent)!.addChild(node);
    else scene.addChild(node);
    if (!loose.includes(name)) skin.addJoint(node);
  }
  scene.addChild(
    doc.createNode('body').setMesh(doc.createMesh('body').addPrimitive(prim)).setSkin(skin),
  );
  return { doc, prim, skinned: skin.listJoints().map((n) => n.getName()) };
}

const shares = (prim: ReturnType<typeof model>['prim'], point = 0) =>
  [0, 1, 2].flatMap((s) => {
    const w = prim.getAttribute(`WEIGHTS_${s}`)?.getElement(point, []) ?? [];
    const j = prim.getAttribute(`JOINTS_${s}`)?.getElement(point, []) ?? [];
    return w.map((weight, k) => [j[k]!, weight] as const).filter(([, weight]) => weight > 0);
  });

describe('settleWeights', () => {
  it('makes a point’s weights add up to 1, each joint keeping its share of the whole', () => {
    const { doc, prim } = model([
      [3, 0.5],
      [4, 1.5],
    ]);
    expect(settleWeights(doc)).toBe(1);
    expect(shares(prim)).toEqual([
      [4, 0.75],
      [3, 0.25],
    ]);
  });

  it('leaves weights that are right alone, to the byte', () => {
    const { doc, prim } = model([
      [3, 0.253],
      [4, 0.75],
    ]);
    const was = prim.getAttribute('WEIGHTS_0');
    expect(settleWeights(doc)).toBe(0);
    expect(prim.getAttribute('WEIGHTS_0')).toBe(was);
  });

  it('keeps the eight strongest joints, as the stage reads no more, and drops the third set', () => {
    const { doc, prim } = model(Array.from({ length: 9 }, (_, i) => [i, (i + 1) / 45] as const));
    settleWeights(doc);
    expect(prim.getAttribute('WEIGHTS_2')).toBeNull();
    const kept = shares(prim);
    expect(kept.map(([joint]) => joint)).toEqual([8, 7, 6, 5, 4, 3, 2, 1]);
    expect(kept.reduce((sum, [, w]) => sum + w, 0)).toBeCloseTo(1, 5);
  });

  it('settles a part of 200,000 points, as a detailed model can have (S6)', () => {
    const { doc, prim } = model();
    const count = 200_000;
    const fill = (name: string, array: Float32Array<ArrayBuffer> | Uint16Array<ArrayBuffer>) =>
      prim.getAttribute(name)!.setArray(array);
    fill('POSITION', new Float32Array(count * 3));
    fill('JOINTS_0', new Uint16Array(count * 4));
    fill(
      'WEIGHTS_0',
      new Float32Array(count * 4).map((_, i) => (i % 4 === 0 ? 2 : 0)),
    );
    expect(settleWeights(doc)).toBe(1);
    expect(shares(prim, count - 1)).toEqual([[0, 1]]);
  });

  it('drops a weight that isn’t a number, as a damaged file can have', () => {
    const { doc, prim } = model([
      [3, Infinity],
      [4, 0.5],
      [5, NaN],
    ]);
    expect(settleWeights(doc)).toBe(1);
    expect(shares(prim)).toEqual([[4, 1]]);
    // Beside weights that are right, too.
    const beside = model([
      [4, 1],
      [3, Infinity],
    ]);
    expect(settleWeights(beside.doc)).toBe(1);
    expect(shares(beside.prim)).toEqual([[4, 1]]);
  });

  it('leaves a point that follows nothing as it is', () => {
    const { doc, prim } = model([[0, 0]]);
    expect(settleWeights(doc)).toBe(0);
    expect(shares(prim)).toEqual([]);
  });
});

describe('joints that move no skin themselves', () => {
  const feet = ['LEFT_ANKLE', 'LEFT_FOOT', 'RIGHT_ANKLE', 'RIGHT_FOOT'];

  it('are kept where the class needs them: a ghost’s feet, under its sheet (our foot is Alice’s ankle)', async () => {
    const { doc, skinned } = model(undefined, feet);
    expect(mapSkeleton(skinned, 'biped').status).toBe('prop-only');
    const keepLeaves = losesJoint(doc, 'biped');
    expect(keepLeaves).toBe(true);
    await reduceModel(doc, { triangles: 100, textureMaxPx: 512 }, { keepLeaves });
    const extra = aliceJoints(doc, skinned, 'biped');
    expect(extra).toEqual(expect.arrayContaining(['LEFT_ANKLE', 'RIGHT_ANKLE']));
    expect(mapSkeleton([...skinned, ...extra], 'biped').status).toBe('mapped');
  });

  it('are listed when something that moves hangs from them: a head that only carries its eyes', async () => {
    const { doc, skinned } = model(undefined, ['HEAD']);
    expect(losesJoint(doc, 'biped')).toBe(false);
    await reduceModel(doc, { triangles: 100, textureMaxPx: 512 });
    expect(aliceJoints(doc, skinned, 'biped')).toEqual(['HEAD']);
  });

  it('aren’t listed when nothing hangs from them and the class can do without', () => {
    const { doc, skinned } = model(undefined, ['LEFT_EYE']);
    expect(losesJoint(doc, 'biped')).toBe(false);
    expect(aliceJoints(doc, skinned, 'biped')).toEqual([]);
  });

  it('can’t be made up: a model that never had them is still prop only', () => {
    const names = Object.fromEntries(Object.entries(BIPED).filter(([n]) => !feet.includes(n)));
    const { doc, skinned } = model(undefined, [], names);
    expect(losesJoint(doc, 'biped')).toBe(false);
    expect(mapSkeleton([...skinned, ...aliceJoints(doc, skinned, 'biped')], 'biped').status).toBe(
      'prop-only',
    );
  });

  it('are found however long the chain of nodes: 9,000', () => {
    const chain = Object.fromEntries(
      Array.from({ length: 9_000 }, (_, i) => [`N${i}`, i ? `N${i - 1}` : null]),
    );
    const { doc, skinned } = model(undefined, ['HEAD'], { ...chain, ...BIPED });
    expect(losesJoint(doc, 'biped')).toBe(false);
    expect(aliceJoints(doc, skinned, 'biped')).toEqual(['HEAD']);
  });

  it('are Alice’s alone: a model named any other way is left to its own names', () => {
    const { doc } = model(undefined, [], { hips: null, spine: 'hips', head: 'spine' });
    expect(losesJoint(doc, 'biped')).toBe(false);
    expect(aliceJoints(doc, ['hips'], 'biped')).toEqual([]);
  });
});
