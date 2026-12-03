import { IDENTITY, jointName, micros, objectId, type SceneSetup } from '@storystage/story-api';
import { describe, expect, it } from 'vitest';
import { axisTurns, v } from './math.ts';
import { cmd } from './testing/conformance.ts';
import { Timeline, type Shape, type Wings } from './timeline.ts';

const owl = objectId('owl');
const left = jointName('leftWingShoulder');
const right = jointName('rightWingShoulder');
const scene: SceneSetup = {
  backdrop: {},
  objects: [{ id: owl, model: { standIn: 'owl' }, class: 'Flyer', transform: IDENTITY }],
  camera: { transform: { ...IDENTITY, position: v(0, 1.5, -8) } },
  markers: [],
};
// Spread: each wing a quarter turn up about the model's front-to-back axis; folded: a sixth down.
const UP = 0.25;
const DOWN = -1 / 6;
const wings: Wings = {
  spread: new Map([
    [left, axisTurns(v(0, 0, 1), UP)],
    [right, axisTurns(v(0, 0, 1), -UP)],
  ]),
  folded: new Map([
    [left, axisTurns(v(0, 0, 1), DOWN)],
    [right, axisTurns(v(0, 0, 1), -DOWN)],
  ]),
};
const flyer = (w?: Wings): Shape => ({
  joints: [left, right],
  box: { min: v(-0.3, 0, -0.2), max: v(0.3, 0.4, 0.2) },
  jointPlaces: new Map([
    [left, v(0.1, 0.25, 0)],
    [right, v(-0.1, 0.25, 0)],
  ]),
  ...(w ? { wings: w } : {}),
});
const timeline = (w?: Wings) => {
  const t = new Timeline();
  t.load(scene, () => flyer(w));
  return t;
};
/** How far a joint is turned about the front-to-back axis, in turns. */
const turnOf = (t: Timeline, joint: typeof left) => {
  const q = t.current().get(owl)!.joints.get(joint) ?? { x: 0, y: 0, z: 0, w: 1 };
  return (2 * Math.atan2(q.z, q.w)) / (2 * Math.PI);
};

describe('spreading and folding wings', () => {
  it('turns each wing joint to its pose, from wherever it is, and straightening undoes it', () => {
    const t = timeline(wings);
    t.schedule([
      cmd(0, 1, { object: owl, kind: 'pose', pose: 'wingsSpread' }),
      cmd(1, 1, { object: owl, kind: 'pose', pose: 'wingsFolded' }),
      cmd(2, 1, { object: owl, kind: 'pose', pose: 'straight' }),
    ]);
    t.seek(micros(0.5));
    expect(turnOf(t, left)).toBeCloseTo(UP / 2, 6);
    t.seek(micros(1));
    expect(turnOf(t, left)).toBeCloseTo(UP, 6);
    expect(turnOf(t, right)).toBeCloseTo(-UP, 6);
    // Folding goes from spread, not from rest.
    t.seek(micros(1.5));
    expect(turnOf(t, left)).toBeCloseTo((UP + DOWN) / 2, 6);
    t.seek(micros(2));
    expect(turnOf(t, left)).toBeCloseTo(DOWN, 6);
    expect(turnOf(t, right)).toBeCloseTo(-DOWN, 6);
    t.seek(micros(3));
    expect(turnOf(t, left)).toBeCloseTo(0, 6);
    expect(turnOf(t, right)).toBeCloseTo(0, 6);
  });

  it('spreading wings already spread does nothing', () => {
    const t = timeline(wings);
    t.schedule([
      cmd(0, 1, { object: owl, kind: 'pose', pose: 'wingsSpread' }),
      cmd(1, 1, { object: owl, kind: 'pose', pose: 'wingsSpread' }),
    ]);
    for (const at of [1, 1.5, 2]) {
      t.seek(micros(at));
      expect(turnOf(t, left)).toBeCloseTo(UP, 6);
    }
  });

  it("keeps still for the block's time on a flyer with no wings' pose", () => {
    const t = timeline();
    t.schedule([cmd(0, 1, { object: owl, kind: 'pose', pose: 'wingsFolded' })]);
    t.seek(micros(1));
    expect(t.current().get(owl)!.joints.size).toBe(0);
  });

  it('refuses a pose there is no such thing as', () => {
    const t = timeline(wings);
    expect(() =>
      t.schedule([cmd(0, 1, { object: owl, kind: 'pose', pose: 'wingsFlapped' as 'straight' })]),
    ).toThrow(/no pose called wingsFlapped/);
  });
});
