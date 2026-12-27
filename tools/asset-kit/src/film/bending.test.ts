/** Everybody bends the way they're asked to, whichever way their maker's joints turn. */
import { describe, expect, test } from 'vitest';
import { bendingOf, wordsFor } from './bending.ts';
import { PLAIN, catalogueFile, readCatalogue, type Catalogue } from './catalogue.ts';

type Q = [number, number, number, number];
const HALF = Math.SQRT1_2;
const names = [
  'head',
  'leftUpperArm',
  'leftLowerArm',
  'leftHand',
  'rightUpperArm',
  'rightLowerArm',
];
/** A head and two arms held straight out, each joint's own axes turned by `turn`. */
const person = (turn: Partial<Record<string, Q>> = {}, more: object = {}) => {
  const at: Record<string, [number, number, number]> = {
    head: [0, 1.6, 0],
    leftUpperArm: [0.2, 1.4, 0],
    leftLowerArm: [0.5, 1.4, 0],
    leftHand: [0.8, 1.4, 0],
    rightUpperArm: [-0.2, 1.4, 0],
    rightLowerArm: [-0.5, 1.4, 0],
  };
  return {
    nodes: names.map((name) => ({
      name,
      translation: at[name],
      ...(turn[name] ? { rotation: turn[name] } : {}),
    })),
    ...more,
  };
};

describe('which words bend a joint', () => {
  test('the plain ones, for a head that faces the front', () => {
    expect(bendingOf(person(), 'Biped', ['head'])).toEqual({});
  });

  test('the opposite ones for a head whose axes are back to front, as Alice has them', () => {
    const { head } = bendingOf(person({ head: [0, 1, 0, 0] }), 'Biped', ['head']);
    // Turn backward, roll left, and turn left as ever.
    expect(head).toEqual([-1, -3, 2]);
  });

  test('the opposite ones for a VRM 0.x avatar, which the stage turns round', () => {
    const humanBones = names.map((bone, node) => ({ bone, node }));
    const gltf = person({}, { extensions: { VRM: { humanoid: { humanBones } } } });
    expect(bendingOf(gltf, 'Biped', ['head']).head).toEqual([-1, -3, 2]);
  });

  test("a tail's too, which is only found once the avatar's own table has named its bones", () => {
    const table = {
      Hips: 'hips',
      Spine: 'spine',
      Head: 'head',
      LeftArm: 'leftUpperArm',
      RightArm: 'rightUpperArm',
      LeftUpLeg: 'leftUpperLeg',
      RightUpLeg: 'rightUpperLeg',
    };
    const nodes = [...Object.keys(table), 'Tail1', 'Tail2', 'Tail3'].map((name) => ({ name }));
    const humanBones = Object.values(table).map((bone, node) => ({ bone, node }));
    const gltf = { nodes, extensions: { VRM: { humanoid: { humanBones } } } };
    const words = bendingOf(gltf, 'Biped', ['head', 'tail2', 'tail3']);
    for (const joint of ['head', 'tail2', 'tail3'])
      expect(words[joint], joint).toEqual([-1, -3, 2]);
  });

  test('and says so if a joint Backstage lists is nowhere in the file', () => {
    expect(() => bendingOf(person(), 'Biped', ['head', 'tail'], 'test/person')).toThrow(
      'test/person has no tail in its file.',
    );
  });

  test('the ones that swing an arm as it hangs, though its file holds it out', () => {
    // A left arm held out along +X hangs after a quarter turn. Its own X then points down, so
    // turning left and right swing it to and fro, and forward only twists it.
    const { leftUpperArm, leftLowerArm } = bendingOf(person(), 'Biped', names);
    expect(leftUpperArm).toEqual([2, 3, -1]);
    expect(leftLowerArm).toEqual([2, 3, -1]);
    // KayKit's, whose arms' Y runs along the bone.
    const kaykit = person({ leftUpperArm: [-0.5, -0.5, -0.5, 0.5] });
    expect(bendingOf(kaykit, 'Biped', names).leftUpperArm).toEqual([3, 1, -2]);
  });

  test('never one that goes the wrong way, however a joint is turned', () => {
    const spin = (q: Q, [x, y, z]: number[]) => {
      const [a, b, c, w] = q;
      const t = [2 * (b * z! - c * y!), 2 * (c * x! - a * z!), 2 * (a * y! - b * x!)];
      return [
        x! + w * t[0]! + b * t[2]! - c * t[1]!,
        y! + w * t[1]! + c * t[0]! - a * t[2]!,
        z! + w * t[2]! + a * t[1]! - b * t[0]!,
      ];
    };
    const AXES = [[], [1, 0, 0], [0, 1, 0], [0, 0, 1]];
    let seed = 7;
    const random = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1;
    for (let i = 0; i < 500; i++) {
      const raw = [random(), random(), random(), random()];
      const n = Math.hypot(...raw);
      const q = raw.map((x) => x / n) as Q;
      const words = wordsFor(q);
      expect([...words].map(Math.abs).sort()).toEqual([1, 2, 3]);
      const got = words.map((w) => spin(q, AXES[Math.abs(w)]!).map((x) => x * Math.sign(w)));
      // Forward about +X, a tilt to the right about +Z, a turn left about +Y.
      expect(got[0]![0]).toBeGreaterThanOrEqual(0);
      expect(got[1]![2]).toBeGreaterThanOrEqual(0);
      expect(got[2]![1]).toBeGreaterThanOrEqual(0);
    }
    expect(wordsFor([0, 0, 0, 1])).toEqual(PLAIN);
    expect(wordsFor([HALF, 0, 0, HALF])[0]).toBe(1);
  });
});

test("the kit's list keeps each set of words once, and reads back the same", () => {
  const words = { head: [-1, -3, 2] as const };
  const items = [{ id: 'a', words }, { id: 'b' }, { id: 'c', words: { ...words } }];
  const c = { repository: 'r', commit: 'c', items, sounds: [] } as unknown as Catalogue;
  const file = catalogueFile(c);
  expect((JSON.parse(file) as { words: unknown[] }).words).toHaveLength(1);
  expect(readCatalogue(file)).toEqual(c);
});
