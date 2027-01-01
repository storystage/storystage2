import { describe, expect, it } from 'vitest';
import { readArchive, writeArchive } from './archive.ts';
import { exampleProduction } from './example.ts';
import { openProduction, saveProduction } from './file.ts';
import { withObject } from './objects.ts';
import { duplicateScene } from './scenes.ts';
import { SKELETONS, jointFromAlice, jointsOf } from '@storystage/backstage';
import {
  JOINT_ID,
  JOINT_PLACE_MAX,
  POSE_JOINTS_MAX,
  POSE_TOLERANCE,
  isJointId,
  isJointPlace,
  isPoseTurn,
  keptJoints,
  keptPlaces,
} from './pose.ts';
import { FORMAT_VERSION, type Production } from './types.ts';

const p = exampleProduction();
const AT_REST = { x: 0, y: 0, z: 0, w: 1 };
/** A quarter turn about the joint's own y, as the Pose panel writes it. */
const QUARTER = { x: 0, y: Math.SQRT1_2, z: 0, w: Math.SQRT1_2 };
const NOD = { x: 0.2588190451, y: 0, z: 0, w: 0.9659258263 };

/** The example with scene s1's object `name` (penguin, a Flyer by Backstage id; fox, a stand-in) posed. */
const posed = (joints: unknown, name: 'penguin' | 'fox' = 'penguin'): Production => ({
  ...p,
  scenes: p.scenes.map((s) =>
    s.id === 's1'
      ? {
          ...s,
          setup: {
            ...s.setup,
            objects: s.setup.objects.map((o) =>
              o.id === name ? { ...o, joints: joints as never } : o,
            ),
          },
        }
      : s,
  ),
});

const open = (file: Uint8Array) => {
  const opened = openProduction(file);
  if (opened.status === 'broken') throw new Error(opened.problems.join(' / '));
  return opened;
};
const objectIn = (production: Production, name: string, scene = 's1') =>
  production.scenes.find((s) => s.id === scene)!.setup.objects.find((o) => o.id === name)!;

describe('posing joints (format 1.5.0, spec 03 section 2.2)', () => {
  it('saves a pose as given and reopens it unchanged', () => {
    const pose = { head: NOD, leftWingShoulder: QUARTER, tail: AT_REST };
    const file = saveProduction(posed(pose));
    const opened = open(file);
    expect(opened.status).toBe('ok');
    expect(opened.dropped).toEqual([]);
    expect(opened.production).toEqual(posed(pose));
    expect(objectIn(opened.production, 'penguin').joints).toEqual(pose);
    expect(saveProduction(opened.production, opened.files)).toEqual(file);
  });

  it("keeps a model's own joints beyond its class's skeleton: the stage judges what it has", () => {
    // An Alice bird's extra joint, named from its Alice name by the joint map.
    const pose = { head: NOD, plumageCenterTip: QUARTER, leftUpperArm: AT_REST };
    const opened = open(saveProduction(posed(pose)));
    expect(opened.status).toBe('ok');
    expect(objectIn(opened.production, 'penguin').joints).toEqual(pose);
    expect(opened.dropped).toEqual([]);
  });

  it('drops a name that is not a well-formed joint id, reports it, and keeps the rest', () => {
    const bad = ['left arm', 'left_arm', '2ndTail', 'Head', '', 'x'.repeat(65)];
    const opened = open(
      saveProduction(posed({ head: NOD, ...Object.fromEntries(bad.map((n) => [n, NOD])) })),
    );
    expect(opened.status).toBe('ok');
    expect(objectIn(opened.production, 'penguin').joints).toEqual({ head: NOD });
    expect(opened.dropped).toHaveLength(bad.length);
    expect(opened.dropped).toContain(
      'scenes/s1.json: setup.objects[0].joints.left arm: dropped: not a joint name',
    );
    // A long name is shortened in the report.
    expect(opened.dropped).toContain(
      `scenes/s1.json: setup.objects[0].joints.${'x'.repeat(64)}…: dropped: not a joint name`,
    );
  });

  it(`keeps at most ${POSE_JOINTS_MAX} joints in a pose, and reports the rest as one`, () => {
    const many = Object.fromEntries(
      Array.from({ length: POSE_JOINTS_MAX + 10 }, (_, i) => [`joint${i}`, AT_REST]),
    );
    const opened = open(saveProduction(posed(many)));
    expect(Object.keys(objectIn(opened.production, 'penguin').joints!)).toHaveLength(
      POSE_JOINTS_MAX,
    );
    expect(opened.dropped).toEqual([
      `scenes/s1.json: setup.objects[0].joints: dropped 10 more: a pose holds at most ${POSE_JOINTS_MAX} joints`,
    ]);
  });

  it('drops a turn more than 1e-3 off unit length, and keeps one within it as written', () => {
    const long = { x: 0, y: 0, z: 0, w: 1.002 };
    const near = { x: 0, y: 0, z: 0, w: 1.0005 };
    const opened = open(saveProduction(posed({ head: long, neck: near })));
    const joints = objectIn(opened.production, 'penguin').joints!;
    expect(joints).toEqual({ neck: near });
    // Not normalised: the stage makes it exact when it loads.
    expect(joints['neck' as never]).toEqual({ x: 0, y: 0, z: 0, w: 1.0005 });
    expect(opened.dropped).toEqual([
      'scenes/s1.json: setup.objects[0].joints.head: dropped: should be a unit quaternion { x, y, z, w }',
    ]);
  });

  it("drops a declared stand-in's pose: the stage has no joints to turn", () => {
    const opened = open(saveProduction(posed({ head: NOD }, 'fox')));
    expect(opened.status).toBe('ok');
    expect(objectIn(opened.production, 'fox')).not.toHaveProperty('joints');
    expect(opened.dropped).toEqual([
      'scenes/s1.json: setup.objects[1].joints: dropped: a stand-in has no pose',
    ]);
  });

  it('drops turns that are not four finite numbers x, y, z and w', () => {
    for (const bad of [
      'nod',
      null,
      [0, 0, 0, 1],
      { x: 0, y: 0, z: 0 },
      { x: 0, y: 0, z: 0, w: '1' },
      { x: 0, y: 0, z: 0, w: 1, angle: 90 },
      { x: 0, y: 0, z: 0, w: 0 },
    ]) {
      const opened = open(saveProduction(posed({ head: bad, neck: NOD })));
      expect(objectIn(opened.production, 'penguin').joints).toEqual({ neck: NOD });
      expect(opened.dropped).toHaveLength(1);
    }
    // JSON has no NaN or Infinity: they're written as null, and dropped the same way.
    const opened = open(saveProduction(posed({ head: { ...NOD, w: NaN } })));
    expect(objectIn(opened.production, 'penguin')).not.toHaveProperty('joints');
  });

  it("drops joints that aren't an object, and a pose left empty, so a file never holds joints: {}", () => {
    for (const bad of ['wave', 3, null, [NOD]]) {
      const opened = open(saveProduction(posed(bad)));
      expect(opened.status).toBe('ok');
      expect(objectIn(opened.production, 'penguin')).not.toHaveProperty('joints');
      expect(opened.dropped).toEqual([
        'scenes/s1.json: setup.objects[0].joints: dropped: should be an object',
      ]);
    }
    for (const empty of [{}, { 'not a joint': NOD }]) {
      const opened = open(saveProduction(posed(empty)));
      expect(objectIn(opened.production, 'penguin')).not.toHaveProperty('joints');
      expect(saveProduction(opened.production, opened.files)).toEqual(saveProduction(p));
    }
  });

  it("treats __proto__ and Object's members (constructor, toString…) as names that are not joints", () => {
    // As JSON.parse reads a file: each is the object's own key, not Object's member.
    // In the order a saved file has them: its keys sorted.
    const names = ['__proto__', 'constructor', 'hasOwnProperty', 'toString', 'valueOf'];
    const joints = JSON.parse(
      `{${[...names, 'head'].map((n) => `"${n}": ${JSON.stringify(NOD)}`).join(', ')}}`,
    ) as Record<string, unknown>;
    expect(Object.keys(joints)).toEqual([...names, 'head']);
    const opened = open(saveProduction(posed(joints)));
    const kept = objectIn(opened.production, 'penguin').joints!;
    expect(Object.keys(kept)).toEqual(['head']);
    expect(Object.getPrototypeOf(kept)).toBe(Object.prototype);
    expect(opened.dropped).toEqual(
      names.map((n) => `scenes/s1.json: setup.objects[0].joints.${n}: dropped: not a joint name`),
    );
  });

  it('still opens a 1.4.0 file, migrated, with its original to keep', () => {
    const r = readArchive(saveProduction(p), { wanted: () => true });
    if (!r.ok) throw new Error(r.problem.code);
    const manifest = JSON.parse(new TextDecoder().decode(r.entries.get('manifest.json')!));
    const old = writeArchive(
      r.names.map((name) => ({
        name,
        bytes:
          name === 'manifest.json'
            ? new TextEncoder().encode(JSON.stringify({ ...manifest, formatVersion: '1.4.0' }))
            : r.entries.get(name)!,
      })),
    );
    const opened = open(old);
    expect(opened.status).toBe('migrated');
    expect(opened.original).toBe(old);
    expect(opened.production.manifest.formatVersion).toBe(FORMAT_VERSION);
    expect(saveProduction(opened.production, opened.files)).toEqual(saveProduction(p));
  });
});

describe('the pose rules', () => {
  it('fit every joint id the joint map gives, for every skeleton and from Alice names', () => {
    for (const skeleton of SKELETONS)
      for (const { id } of jointsOf(skeleton)) {
        expect(id).toMatch(JOINT_ID);
        expect(isJointId(id)).toBe(true);
      }
    for (const alice of ['PLUMAGE_CENTER_TIP', 'HAIR_0', 'HAIR_6', 'FINGER_1_TIP', 'X'])
      expect(isJointId(jointFromAlice('flyer', alice))).toBe(true);
    expect(jointFromAlice('flyer', 'PLUMAGE_CENTER_TIP')).toBe('plumageCenterTip');
  });

  it('keep no pose on a class without joints', () => {
    for (const cls of ['Prop', 'Text', 'Camera'] as const)
      expect(
        keptJoints({ model: 'example/Prop/box' as never, class: cls, joints: { head: NOD } }, 'x'),
      ).toEqual({
        joints: undefined,
        dropped: [`x: dropped: not posable: a ${cls} has no joints`],
      });
  });

  it('keep a turn within 1e-3 of unit length, and nothing else', () => {
    expect(POSE_TOLERANCE).toBe(1e-3);
    expect(isPoseTurn(AT_REST)).toBe(true);
    expect(isPoseTurn(QUARTER)).toBe(true);
    expect(isPoseTurn({ x: 0, y: 0, z: 0, w: 0.9995 })).toBe(true);
    expect(isPoseTurn({ x: 0, y: 0, z: 0, w: 0.998 })).toBe(false);
    expect(isPoseTurn({ x: 0, y: 0, z: 0, w: Infinity })).toBe(false);
    expect(isPoseTurn(Object.assign(Object.create({ w: 1 }), { x: 0, y: 0, z: 0 }))).toBe(false);
  });
});

describe('where joints start (format 1.21.0, spec 25 section 2.3)', () => {
  const placed = (
    jointPlaces: unknown,
    name: 'penguin' | 'fox' = 'penguin',
    more: object = {},
  ): Production => ({
    ...p,
    scenes: p.scenes.map((s) =>
      s.id !== 's1'
        ? s
        : {
            ...s,
            setup: {
              ...s.setup,
              objects: s.setup.objects.map((o) =>
                o.id === name ? { ...o, ...more, jointPlaces: jointPlaces as never } : o,
              ),
            },
          },
    ),
  });
  const UP = { x: 0, y: 0.25, z: 0 };

  it('saves them as given and reopens them, beside a pose or without one', () => {
    const places = { head: UP, plumageCenterTip: { x: -10, y: 10, z: 0.001 } };
    for (const more of [{}, { joints: { head: NOD } }]) {
      const film = placed(places, 'penguin', more);
      const opened = open(saveProduction(film));
      expect(opened.status).toBe('ok');
      expect(opened.dropped).toEqual([]);
      expect(opened.production).toEqual(film);
    }
  });

  it('drops what doesn’t fit, with a note, and keeps the rest and the pose', () => {
    const film = placed(
      {
        head: { x: 0, y: 10.01, z: 0 },
        neck: UP,
        tail: { x: 0, y: 1 },
        beak: { ...UP, w: 1 },
        jaw: { ...UP, x: '1' },
        'left arm': UP,
      },
      'penguin',
      { joints: { head: NOD } },
    );
    const opened = open(saveProduction(film));
    expect(opened.status).toBe('ok');
    const penguin = objectIn(opened.production, 'penguin');
    expect(penguin.jointPlaces).toEqual({ neck: UP });
    expect(penguin.joints).toEqual({ head: NOD });
    const at = 'scenes/s1.json: setup.objects[0].jointPlaces';
    expect([...opened.dropped!].sort()).toEqual([
      `${at}.beak: dropped: should be { x, y, z }, each from -10 to 10`,
      `${at}.head: dropped: should be { x, y, z }, each from -10 to 10`,
      `${at}.jaw: dropped: should be { x, y, z }, each from -10 to 10`,
      `${at}.left arm: dropped: not a joint name`,
      `${at}.tail: dropped: should be { x, y, z }, each from -10 to 10`,
    ]);
  });

  it('never fails the film: one of any kind opens, with none on a stand-in', () => {
    for (const bad of ['up', 3, null, [UP], { head: null }, { head: UP.y }]) {
      const opened = open(saveProduction(placed(bad)));
      expect(opened.status).toBe('ok');
      expect(objectIn(opened.production, 'penguin')).not.toHaveProperty('jointPlaces');
      expect(opened.dropped).toHaveLength(1);
    }
    const fox = open(saveProduction(placed({ head: UP }, 'fox')));
    expect(objectIn(fox.production, 'fox')).not.toHaveProperty('jointPlaces');
    expect(fox.dropped).toHaveLength(1);
  });

  it('leaves out a joint that hasn’t moved, and an empty list, without a note', () => {
    const still = { head: { x: 0, y: -0, z: 0 } };
    for (const nothing of [{}, still]) {
      const opened = open(saveProduction(placed(nothing)));
      expect(opened.dropped).toEqual([]);
      expect(opened.production).toEqual(p);
    }
    const some = open(saveProduction(placed({ ...still, neck: UP })));
    expect(objectIn(some.production, 'penguin').jointPlaces).toEqual({ neck: UP });
  });

  it('keeps at most as many as a pose, and none on a class with no joints', () => {
    const many = Object.fromEntries(
      Array.from({ length: POSE_JOINTS_MAX + 3 }, (_, i) => [`j${i}`, UP]),
    );
    const model = objectIn(p, 'penguin').model;
    const kept = keptPlaces({ model, class: 'Flyer', jointPlaces: many }, 'places');
    expect(Object.keys(kept.places!)).toHaveLength(POSE_JOINTS_MAX);
    expect(kept.dropped).toHaveLength(1);
    const prop = keptPlaces({ model, class: 'Prop', jointPlaces: { head: UP } }, 'places');
    expect(prop).toEqual({
      places: undefined,
      dropped: ['places: dropped: not posable: a Prop has no joints'],
    });
  });

  it('knows a place: three numbers within the limit', () => {
    expect(isJointPlace({ x: JOINT_PLACE_MAX, y: -JOINT_PLACE_MAX, z: 0 })).toBe(true);
    for (const n of [NaN, Infinity, -Infinity, 10.5])
      expect(isJointPlace({ ...UP, x: n })).toBe(false);
  });
});

describe('whose axes an object’s joint blocks go by (format 1.21.0)', () => {
  const marked: Production = {
    ...p,
    scenes: p.scenes.map((s) => ({
      ...s,
      setup: {
        ...s.setup,
        objects: s.setup.objects.map((o) =>
          o.id === 'penguin' ? { ...o, jointAxes: 'alice' } : o,
        ),
      },
    })),
  };

  it('is saved, opened, copied with its scene, and kept through other changes', () => {
    const file = saveProduction(marked);
    const opened = open(file);
    expect(opened.dropped).toEqual([]);
    expect(opened.production).toEqual(marked);
    expect(saveProduction(opened.production, opened.files)).toEqual(file);

    const twice = duplicateScene(marked, p.scenes[0]!.id, { heading: 'Copy', label: 'Copy scene' });
    if (!twice.ok) throw new Error(twice.refusal.code);
    const copy = twice.step.production.scenes.find((s) => !p.scenes.some((o) => o.id === s.id))!;
    const axes = copy.setup.objects.map((o) => [o.id, o.jointAxes]);
    expect(axes).toContainEqual(['penguin', 'alice']);

    const nod = { joints: { head: NOD } as never };
    for (const change of [{ opacity: 0.5 }, nod, { joints: {}, jointPlaces: {} }]) {
      const changed = withObject(marked, p.scenes[0]!.id, 'penguin', change);
      if ('code' in changed) throw new Error(changed.code);
      expect(objectIn(changed, 'penguin').jointAxes).toBe('alice');
    }
  });

  it('leaves a film without it as it was, byte for byte', () => {
    expect(JSON.stringify(open(saveProduction(p)).production)).not.toContain('jointAxes');
    expect(saveProduction(open(saveProduction(p)).production)).toEqual(saveProduction(p));
  });
});
