import {
  IDENTITY,
  micros,
  objectId,
  type JointName,
  type Quat,
  type SceneSetup,
  type Vec3,
} from '@storystage/story-api';
import { describe, expect, it } from 'vitest';
import { codedGait, codedSpeed, codedStride, codedTurns, legAt } from './coded-gait.ts';
import { v } from './math.ts';
import { cmd } from './testing/conformance.ts';
import { standInShape, Timeline, type Shape } from './timeline.ts';

const j = (name: string) => name as JointName;

/** A cat-sized animal: shoulders and hips 20 cm up, its knees half way down. */
function cat(): Shape {
  const places = new Map<JointName, Vec3>();
  for (const [side, x] of [
    ['Left', 0.05],
    ['Right', -0.05],
  ] as const) {
    places.set(j(`front${side}Shoulder`), v(x, 0.2, 0.15));
    places.set(j(`front${side}Knee`), v(x, 0.1, 0.15));
    places.set(j(`front${side}Ankle`), v(x, 0.04, 0.15));
    places.set(j(`back${side}Hip`), v(x, 0.2, -0.15));
    places.set(j(`back${side}Knee`), v(x, 0.12, -0.15));
    places.set(j(`back${side}Hock`), v(x, 0.06, -0.15));
  }
  return {
    joints: [...places.keys()],
    box: { min: v(-0.08, 0, -0.25), max: v(0.08, 0.3, 0.25) },
    jointPlaces: places,
  };
}

const gaitOf = (shape: Shape) => codedGait(shape.joints, shape.jointPlaces, shape.box)!;

/** A turn about the sideways axis, in turns: positive takes a foot back. */
const sideways = (q: Quat | undefined) => (q ? (2 * Math.atan2(q.x, q.w)) / (2 * Math.PI) : 0);

const LEGS = ['backLeft', 'frontLeft', 'backRight', 'frontRight'] as const;
const upper = (leg: string) => j(`${leg}${leg.startsWith('front') ? 'Shoulder' : 'Hip'}`);

describe('a walk in code', () => {
  it('is for an animal with four legs, and not for a stand-in or a humanoid', () => {
    const gait = gaitOf(cat());
    expect(gait.legs).toHaveLength(4);
    expect(gait.legLength).toBeCloseTo(0.2, 9);
    // A stand-in's joints all rest at one place.
    const block = standInShape(cat().joints);
    expect(codedGait(block.joints, block.jointPlaces, block.box)).toBeNull();
    const human = new Map([[j('hips'), v(0, 1, 0)]]);
    expect(codedGait([j('hips')], human, cat().box)).toBeNull();
  });

  it("is for legs whose knees are above their shoulders, as an insect's are (S4's robot)", () => {
    const shape = cat();
    const places = new Map(shape.jointPlaces);
    for (const side of ['Left', 'Right'] as const) {
      const x = side === 'Left' ? 0.12 : -0.12;
      places.set(j(`front${side}Knee`), v(x, 0.23, 0.2));
    }
    expect(codedGait(shape.joints, places, shape.box)?.legs).toHaveLength(4);
    // But not for legs that sprawl flat, as a horned lizard's do.
    for (const side of ['Left', 'Right'] as const) {
      const x = side === 'Left' ? 0.12 : -0.12;
      places.set(j(`back${side}Knee`), v(x, 0.2, -0.2));
      places.set(j(`back${side}Hock`), v(x, 0.19, -0.25));
    }
    expect(codedGait(shape.joints, places, shape.box)).toBeNull();
  });

  it('goes as fast as its legs are long: a giraffe strides, a cat pads', () => {
    const small = gaitOf(cat());
    const tall = codedGait(
      small.legs.flatMap((l) => [l.upper, l.knee]),
      new Map([...cat().jointPlaces].map(([joint, p]) => [joint, v(p.x * 10, p.y * 10, p.z * 10)])),
      { min: v(-0.8, 0, -2.5), max: v(0.8, 3, 2.5) },
    )!;
    // About half a metre a second for the cat; ten times the legs, about three times as fast.
    expect(codedSpeed(small, 'walk')).toBeCloseTo(0.44, 2);
    expect(codedSpeed(tall, 'walk')! / codedSpeed(small, 'walk')!).toBeCloseTo(Math.sqrt(10), 9);
    expect(codedSpeed(small, 'run')!).toBeGreaterThan(2.5 * codedSpeed(small, 'walk')!);
  });

  it('puts its feet down one at a time walking, and two across trotting', () => {
    const gait = gaitOf(cat());
    // Each foot is furthest forward as it comes down.
    const ahead = (moving: 'walk' | 'run', cycles: number) => {
      const turns = codedTurns(gait, [{ moving, cycles, weight: 1 }]);
      const forward = (leg: string) => -sideways(turns.get(upper(leg)));
      return LEGS.filter((leg) => forward(leg) > 0.999 * Math.max(...LEGS.map(forward)));
    };
    expect([0, 0.25, 0.5, 0.75].map((c) => ahead('walk', c))).toEqual([
      ['backLeft'],
      ['frontLeft'],
      ['backRight'],
      ['frontRight'],
    ]);
    expect(ahead('run', 0)).toEqual(['frontLeft', 'backRight']);
    expect(ahead('run', 0.5)).toEqual(['backLeft', 'frontRight']);
  });

  it('keeps each foot planted while it is on the ground', () => {
    const gait = gaitOf(cat());
    for (const moving of ['walk', 'run'] as const) {
      const stride = codedStride(gait, moving)!;
      const onGround = moving === 'walk' ? 0.65 : 0.4;
      for (const leg of gait.legs) {
        // Where its foot is on the ground, as the body goes from one end of its time there.
        const down = leg.phase[moving];
        const feet = Array.from({ length: 21 }, (_, i) => {
          const cycles = down + (i / 20) * onGround;
          const turns = codedTurns(gait, [{ moving, cycles, weight: 1 }]);
          const forward = -sideways(turns.get(leg.upper)) * 2 * Math.PI;
          return cycles * stride + leg.length * Math.sin(forward);
        });
        // It moves back as the body goes forward: by under a twentieth of a stride.
        expect(Math.max(...feet) - Math.min(...feet)).toBeLessThan(stride / 20);
      }
    }
  });

  describe('a front leg that rests with its foot ahead of its shoulder', () => {
    /** The cat, its front feet this far ahead of its shoulders and 2 cm up. */
    const leaning = (ahead: number, ankles = true) => {
      const { joints, jointPlaces, box } = cat();
      const places = new Map(jointPlaces);
      for (const side of ['Left', 'Right'] as const) {
        places.set(j(`front${side}Foot`), v(side === 'Left' ? 0.05 : -0.05, 0.02, 0.15 + ahead));
        if (!ankles) places.delete(j(`front${side}Ankle`));
      }
      const named = [...new Set([...joints, ...places.keys()])].filter((n) => places.has(n));
      return codedGait(named, places, box)!;
    };
    const turnsAt = (gait: ReturnType<typeof leaning>, cycles: number, weight = 1) =>
      codedTurns(gait, [{ moving: 'walk', cycles, weight }]);

    it('steps under the body, not out in front of it (the wolf)', () => {
      // 23.5 degrees ahead, as the wolf's.
      const gait = leaning(0.18 * Math.tan((23.5 * Math.PI) / 180));
      const lean = 23.5 / 360;
      const furthest = (sign: 1 | -1) =>
        Math.max(
          ...Array.from({ length: 40 }, (_, i) => {
            const turn = sideways(turnsAt(gait, i / 40).get(j('frontLeftShoulder')));
            return sign * (lean - turn);
          }),
        );
      // Its foot goes behind its shoulder as well as ahead: from about 16 degrees to about 30.
      expect(furthest(-1) * 360).toBeCloseTo(15.8, 0);
      expect(furthest(1) * 360).toBeCloseTo(30.2, 0);
      // Standing still, it rests as it was made.
      expect(sideways(turnsAt(gait, 0.3, 0).get(j('frontLeftShoulder')))).toBe(0);
    });

    it('is left as it is when its foot is nearly under it, or it sprawls', () => {
      const plain = turnsAt(gaitOf(cat()), 0.3).get(j('frontLeftShoulder'));
      expect(turnsAt(leaning(0.02), 0.3).get(j('frontLeftShoulder'))).toEqual(plain);
      expect(turnsAt(leaning(0.4), 0.3).get(j('frontLeftShoulder'))).toEqual(plain);
    });

    it('folds its paw back from the knee when it has no ankle', () => {
      // The top of the front left foot's step: down at 0.25, off the ground 0.65 later.
      const top = 0.25 + 0.65 + 0.35 / 2;
      expect(sideways(turnsAt(leaning(0), top).get(j('frontLeftKnee')))).toBeLessThan(-0.05);
      expect(sideways(turnsAt(leaning(0, false), top).get(j('frontLeftKnee')))).toBeGreaterThan(
        0.05,
      );
    });
  });

  it('lifts a foot only while it swings forward', () => {
    expect(legAt(0.3, 0.65)).toEqual({ forward: 1 - 0.6 / 0.65, lift: 0 });
    const swing = legAt(0.825, 0.65);
    expect(swing.forward).toBeCloseTo(0, 9);
    expect(swing.lift).toBeCloseTo(1, 9);
  });

  it('walks a bird on two legs, one foot then the other, its wings still', () => {
    const places = new Map<JointName, Vec3>();
    for (const [side, x] of [
      ['left', 0.02],
      ['right', -0.02],
    ] as const) {
      places.set(j(`${side}Hip`), v(x, 0.05, 0));
      places.set(j(`${side}Knee`), v(x, 0.03, 0.01));
      places.set(j(`${side}Ankle`), v(x, 0.01, -0.005));
      places.set(j(`${side}WingShoulder`), v(x * 1.5, 0.07, 0));
    }
    const chick = codedGait([...places.keys()], places, {
      min: v(-0.04, 0, -0.04),
      max: v(0.04, 0.1, 0.04),
    })!;
    expect(chick.legs.map((l) => l.upper)).toEqual([j('leftHip'), j('rightHip')]);
    expect(chick.legs.every((l) => l.lower === l.knee.replace('Knee', 'Ankle'))).toBe(true);
    for (const moving of ['walk', 'run'] as const) {
      const at = (cycles: number) => codedTurns(chick, [{ moving, cycles, weight: 1 }]);
      // Each foot furthest forward as it comes down: the left at 0, the right half a cycle on.
      expect(sideways(at(0).get(j('leftHip')))).toBeLessThan(sideways(at(0).get(j('rightHip'))));
      expect(sideways(at(0.5).get(j('rightHip')))).toBeLessThan(
        sideways(at(0.5).get(j('leftHip'))),
      );
      expect(at(0.25).has(j('leftWingShoulder'))).toBe(false);
    }
  });

  it('beats its wings, for a flyer with wings and no fly clip', () => {
    const places = new Map([
      [j('leftWingShoulder'), v(0.01, 0.05, 0)],
      [j('leftWingTip'), v(0.06, 0.05, 0)],
      [j('rightWingShoulder'), v(-0.01, 0.05, 0)],
      [j('rightWingTip'), v(-0.06, 0.05, 0)],
    ]);
    const gait = codedGait([...places.keys()], places, {
      min: v(-0.06, 0, -0.03),
      max: v(0.06, 0.08, 0.03),
    })!;
    expect(gait.legs).toEqual([]);
    expect(gait.wings.map((w) => w.side)).toEqual([1, -1]);
    expect(codedSpeed(gait, 'walk')).toBeNull();
    // A quarter of a beat in, both wings are up: turned opposite ways about the way it faces.
    const turns = codedTurns(gait, [{ moving: 'walk', cycles: 0.25, weight: 1 }]);
    const left = turns.get(j('leftWingShoulder'))!;
    const right = turns.get(j('rightWingShoulder'))!;
    expect(left.z).toBeGreaterThan(0.1);
    expect(right.z).toBeCloseTo(-left.z, 9);
  });
});

describe('a walk in code on the timeline', () => {
  const kitty = objectId('kitty');
  const spot = objectId('spot');
  const at = (x: number) => ({ ...IDENTITY, position: v(x, 0, 0) });
  const scene: SceneSetup = {
    backdrop: {},
    objects: [{ id: kitty, model: { standIn: 'cat' }, class: 'Quadruped', transform: at(0) }],
    camera: { transform: { ...IDENTITY, position: v(0, 1.5, -8) } },
    markers: [{ id: spot, transform: at(2) }],
  };

  it('walks at its legs’ pace, its legs turning only while it goes', () => {
    const t = new Timeline();
    t.load(scene, () => cat());
    const walk = { object: kitty, kind: 'walk', to: spot, gait: 'walk' } as const;
    const seconds = 2 / Math.sqrt(0.1 * 9.81 * 0.2);
    expect(t.answer({ kind: 'naturalDuration', action: walk, at: 0 }, () => false).value).toBe(
      micros(seconds),
    );
    expect(t.shown(kitty).turns).toBeNull();
    t.schedule([{ ...cmd(0, seconds, walk), style: 'beginAndEndAbruptly' }]);
    t.seek(micros(seconds / 3));
    const turns = t.shown(kitty).turns!;
    expect([...turns.keys()]).toEqual(expect.arrayContaining(LEGS.map(upper)));
    t.seek(micros(seconds + 1));
    expect(t.shown(kitty).turns).toBeNull();
  });

  it('walks in code but runs with its own run, for an animal with a run and no walk', () => {
    const t = new Timeline();
    t.load(scene, () => ({ ...cat(), gaits: { run: { clip: 'gallop', speed: null } } }));
    const walk = { object: kitty, kind: 'walk', to: spot, gait: 'walk' } as const;
    t.schedule([{ ...cmd(0, 4, walk), style: 'beginAndEndAbruptly' }]);
    t.seek(micros(2));
    expect(t.shown(kitty).turns!.size).toBeGreaterThan(0);
    expect(t.shown(kitty).own).toEqual([]);
    const fast = new Timeline();
    fast.load(scene, () => ({ ...cat(), gaits: { run: { clip: 'gallop', speed: null } } }));
    const run = { object: kitty, kind: 'walk', to: spot, gait: 'run' } as const;
    // Run at its legs' trotting pace: 2 m at sqrt(0.8 g × 0.2 m).
    const seconds = 2 / Math.sqrt(0.8 * 9.81 * 0.2);
    expect(fast.answer({ kind: 'naturalDuration', action: run, at: 0 }, () => false).value).toBe(
      micros(seconds),
    );
    fast.schedule([{ ...cmd(0, seconds, run), style: 'beginAndEndAbruptly' }]);
    fast.seek(micros(seconds / 2));
    // At its own pace, by the clock.
    const [gallop, ...rest] = fast.shown(kitty).own;
    expect(rest).toEqual([]);
    expect(gallop!.name).toBe('gallop');
    expect(gallop!.weight).toBe(1);
    expect(gallop!.time).toBeCloseTo(seconds / 2, 5);
  });

  it('is not for an animal with a walk clip of its own', () => {
    const t = new Timeline();
    t.load(scene, () => ({ ...cat(), gaits: { walk: { clip: 'walk', speed: 0.5 } } }));
    const walk = { object: kitty, kind: 'walk', to: spot, gait: 'walk' } as const;
    t.schedule([{ ...cmd(0, 4, walk), style: 'beginAndEndAbruptly' }]);
    t.seek(micros(2));
    expect(t.shown(kitty).turns).toBeNull();
    expect(t.shown(kitty).own.map((l) => l.name)).toEqual(['walk']);
  });

  describe('for a long animal', () => {
    // Four times the cat: its nose is a metre ahead of its middle, and its tail 3 m behind.
    const big = { ...at(0), scale: v(4, 4, 4) };
    const chest = objectId('chest');
    const long: SceneSetup = {
      ...scene,
      objects: [
        { id: kitty, model: { standIn: 'horse' }, class: 'Quadruped', transform: big },
        { id: chest, model: { standIn: 'chest' }, class: 'Prop', transform: at(5) },
      ],
    };
    const loaded = () => {
      const t = new Timeline();
      const horse = { ...cat(), box: { min: v(-0.08, 0, -0.75), max: v(0.08, 0.3, 0.25) } };
      t.load(long, (o) =>
        o.id === kitty
          ? horse
          : {
              joints: [],
              box: { min: v(-0.5, 0, -0.5), max: v(0.5, 1, 0.5) },
              jointPlaces: new Map(),
            },
      );
      return t;
    };
    const x = (t: Timeline) => t.transform(kitty).position.x;

    it('stops with its nose short of the thing it walks to', () => {
      const t = loaded();
      t.schedule([cmd(0, 2, { object: kitty, kind: 'walk', to: chest, gait: 'walk' })]);
      t.seek(micros(2));
      // The chest's side is at 4.5 m, and there's 15 cm between them.
      expect(x(t)).toBeCloseTo(4.5 - 1 - 0.15, 5);
    });

    it('goes far enough past the edge that its tail is out of the picture', () => {
      const t = loaded();
      t.schedule([cmd(0, 2, { object: kitty, kind: 'walk', to: { edge: 'left' }, gait: 'run' })]);
      t.seek(micros(2));
      const far = x(t);
      const person = new Timeline();
      person.load(scene, () => cat());
      person.schedule([
        cmd(0, 2, { object: kitty, kind: 'walk', to: { edge: 'left' }, gait: 'run' }),
      ]);
      person.seek(micros(2));
      // A small one ends 1.5 m past the edge; this one its tail's 3 m, and a little more.
      expect(far - x(person)).toBeCloseTo(3 + 0.3 - 1.5, 5);
    });
  });
});
