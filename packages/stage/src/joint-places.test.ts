import type { JointName, Vec3 } from '@storystage/story-api';
import { describe, expect, it } from 'vitest';
import { jointFronts } from './joint-places.ts';
import { rotate } from './math.ts';

const FORWARD = { x: 0, y: 0, z: 1 };

function fronts(joints: Record<string, readonly [string | null, number, number, number]>) {
  const all = Object.entries(joints).map(([j, at]) => [j as JointName, at] as const);
  const rest = new Map(all.map(([j, [, x, y, z]]) => [j, { x, y, z } as Vec3]));
  const parents = new Map(all.map(([j, [parent]]) => [j, parent as JointName | null]));
  const found = jointFronts(rest, parents);
  return (joint: string) => {
    const turn = found.get(joint as JointName);
    return turn ? rotate(turn, FORWARD) : null;
  };
}

const near = (way: Vec3 | null, x: number, y: number, z: number) => {
  expect(way!.x).toBeCloseTo(x);
  expect(way!.y).toBeCloseTo(y);
  expect(way!.z).toBeCloseTo(z);
};

describe('the way a joint points at rest', () => {
  it('is along an arm and its fingers, and as the model faces for a head, a neck or a foot', () => {
    const of = fronts({
      chest: [null, 0, 1.2, 0],
      neck: ['chest', 0, 1.4, 0],
      head: ['neck', 0, 1.5, 0],
      leftEye: ['head', 0.05, 1.6, 0.1],
      leftUpperArm: ['chest', 0.2, 1.4, 0],
      leftLowerArm: ['leftUpperArm', 0.5, 1.4, 0],
      leftHand: ['leftLowerArm', 0.5, 1.1, 0],
      leftIndexProximal: ['leftHand', 0.55, 1.1, 0.1],
      leftLittleProximal: ['leftHand', 0.45, 1.1, 0.1],
      rightHand: ['chest', -0.2, 1.2, 0],
      leftUpperLeg: ['chest', 0.1, 0.8, 0],
      leftFoot: ['leftUpperLeg', 0.1, 0.1, 0],
      leftToes: ['leftFoot', 0.1, 0, 0.1],
    });
    for (const joint of ['chest', 'neck', 'head', 'leftEye', 'leftFoot', 'leftToes'])
      expect(of(joint), joint).toBeNull();
    near(of('leftUpperArm'), 1, 0, 0);
    near(of('leftLowerArm'), 0, -1, 0);
    // Between its fingers.
    near(of('leftHand'), 0, 0, 1);
    // With no fingers, on from what it hangs from.
    near(of('rightHand'), -1, 0, 0);
    near(of('leftUpperLeg'), 0, -1, 0);
  });

  it('is along a tail, straight behind too, and not for joints in one place', () => {
    const of = fronts({
      pelvis: [null, 0, 0.5, 0],
      tail: ['pelvis', 0, 0.5, -0.2],
      tail2: ['tail', 0, 0.5, -0.4],
      leftHip: ['pelvis', 0, 0.5, 0],
    });
    near(of('tail'), 0, 0, -1);
    near(of('tail2'), 0, 0, -1);
    expect(of('leftHip')).toBeNull();
  });
});
