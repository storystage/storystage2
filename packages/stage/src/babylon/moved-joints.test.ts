import {
  IDENTITY,
  backstageId,
  jointName,
  micros,
  objectId,
  type JointName,
  type SceneObjectSetup,
  type SceneSetup,
  type Vec3,
} from '@storystage/story-api';
import { describe, expect, it } from 'vitest';
import { add, axisTurns, length, rotate, scale, sub, v } from '../math.ts';
import { SETUP, cmd } from '../testing/conformance.ts';
import { headlessEngine } from './headless.ts';
import { BabylonStage } from './stage.ts';
import { tinyHumanUrl, tinySkeletonUrl } from './tiny-model.ts';

/** Joints out of their usual place (spec 25, section 2): somebody is as if they were made so. */
const J = jointName;
const [pat, ball, box] = ['pat', 'ball', 'box'].map(objectId) as [
  ReturnType<typeof objectId>,
  ReturnType<typeof objectId>,
  ReturnType<typeof objectId>,
];
const person = backstageId('test/Biped/person');
const JOINTS = [
  ...['hips', 'spine', 'chest', 'neck', 'head'],
  ...['left', 'right'].flatMap((s) =>
    ['UpperArm', 'LowerArm', 'Hand', 'UpperLeg', 'LowerLeg', 'Foot'].map((part) => s + part),
  ),
].map(jointName);

type Model = Parameters<typeof tinyHumanUrl>[0];
type Places = Record<string, Vec3>;
interface Inside {
  timeline: { state: unknown; targetNow(s: unknown, t: object, at: number): { position: Vec3 } };
  views: Map<string, { jointPlace(joint: string): Vec3 | null }>;
}
interface Scene {
  readonly model?: Model;
  readonly setup?: Partial<SceneObjectSetup>;
  readonly commands?: readonly object[];
  readonly backdrop?: SceneSetup['backdrop'];
}

async function scene(
  { model = {}, setup = {}, commands = [], backdrop = SETUP.backdrop }: Scene,
  jointPlaces?: Places,
) {
  const url = tinyHumanUrl(model);
  const stage = new BabylonStage(headlessEngine(), {
    models: { find: (id) => (id === person ? { url, joints: JOINTS } : null) },
  });
  const all: SceneSetup = {
    ...SETUP,
    backdrop,
    objects: [
      {
        ...{ id: pat, model: person, class: 'Biped', transform: IDENTITY },
        ...setup,
        ...(jointPlaces ? { jointPlaces } : {}),
      },
      ...[
        { id: ball, at: v(0.6, 1.9, 1), size: 0.2 },
        { id: box, at: v(3, 0, 0), size: 0.6 },
      ].map(({ id, at, size }) => ({
        ...{ id, model: { standIn: id }, class: 'Prop' as const },
        transform: { ...IDENTITY, position: at, scale: v(size, size, size) },
      })),
    ],
  };
  await stage.load(all);
  expect(stage.missing()).toEqual([]);
  stage.schedule(commands.map((c, i) => ({ ...cmd(0, 1, c as never), ...c, seq: i + 1 }) as never));
  const inside = stage as unknown as Inside;
  return {
    stage,
    all,
    at(seconds: number) {
      stage.seek(micros(seconds));
      const t = stage.time();
      return new Map(
        JOINTS.map((joint) => [
          joint,
          {
            drawn: inside.views.get(pat)!.jointPlace(joint)!,
            known: inside.timeline.targetNow(inside.timeline.state, { object: pat, joint }, t)
              .position,
          },
        ]),
      );
    },
  };
}
type At = Awaited<ReturnType<typeof scene>>['at'];
const drawn = (at: ReturnType<At>, joint: string) => at.get(J(joint))!.drawn;
const near = (a: Vec3, b: Vec3, what: string, within = 1e-3) =>
  expect(length(sub(a, b)), what).toBeLessThan(within);

const MOVES: Record<string, Places> = {
  'a shoulder': { leftUpperArm: v(0.1, 0.05, -0.04) },
  'an elbow and the hand on it': { rightLowerArm: v(-0.06, 0.02, 0.1), rightHand: v(0, 0.08, 0) },
  'the neck and the head': { neck: v(0.03, 0.1, 0.02), head: v(0, 0.07, 0.05) },
  'the hips': { hips: v(0.05, 0.1, -0.08) },
  'the chest': { chest: v(0.02, 0.09, 0.06) },
  'a leg and both feet': {
    ...{ leftUpperLeg: v(0.08, 0.03, 0.02), leftFoot: v(0.02, -0.2, 0.05) },
    rightFoot: v(0, 0.15, 0),
  },
};
const MODELS: Record<string, Model> = {
  'facing the front': {},
  'turned round, its bones each their own way': { facing: 'back', twisted: true },
  'with its arms down, twisted': { arms: 'A', twisted: true },
  "as Alice's, with its hips beside its spine": { rooted: 'joint', twisted: true },
  "as Alice's, turned round": { rooted: 'plain', facing: 'back' },
};
const posture = (name: string, start: number, on?: object) => ({
  ...{ object: pat, kind: 'posture', posture: name, start: start * 1e6, end: start * 1e6 + 1e6 },
  ...(on ? { on } : {}),
});
const turned: Partial<SceneObjectSetup> = {
  transform: { position: v(1, 0, 0.5), rotation: axisTurns(v(0, 1, 0), 0.15), scale: v(2, 2, 2) },
  joints: {
    [J('chest')]: axisTurns(v(0.6, 0, 0.8), 0.05),
    [J('hips')]: axisTurns(v(0, 0.6, 0.8), 0.06),
    [J('leftUpperArm')]: axisTurns(v(0, 0, 1), 0.1),
    [J('rightLowerArm')]: axisTurns(v(0.48, 0.6, 0.64), 0.12),
    [J('leftUpperLeg')]: axisTurns(v(1, 0, 0), -0.08),
  },
};
const DOING: Record<string, Scene> = {
  'at rest': {},
  'posed, turned and twice the size': { setup: turned },
  walking: { commands: [{ object: pat, kind: 'walk', to: box, gait: 'walk' }] },
  'sitting on something': { commands: [posture('sit', 0, box as never)] },
  'reaching and looking': {
    commands: [
      { object: pat, kind: 'reach', target: ball, then: 'stay' },
      { object: pat, kind: 'lookAt', target: ball },
    ],
  },
};

describe('a joint out of its usual place', () => {
  for (const [name, model] of Object.entries(MODELS))
    for (const [what, doing] of Object.entries(DOING))
      it(`is drawn where the stage says it is: ${name}, ${what}`, async () => {
        const plain = await scene({ ...doing, model });
        for (const [which, places] of Object.entries(MOVES)) {
          const { at, stage } = await scene({ ...doing, model }, places);
          for (const t of [0, 0.6, 1.4]) {
            const [was, now] = [plain.at(t), at(t)];
            for (const [joint, { drawn, known }] of now) {
              // This model's arms have no shoulders to hang from, so they're a little off already.
              const arm = /Arm|Hand/.test(joint);
              const off = sub(was.get(joint)!.drawn, was.get(joint)!.known);
              near(sub(drawn, known), off, `${which}: ${joint} at ${t}`, arm ? 0.006 : 1e-4);
            }
          }
          stage.dispose();
        }
        plain.stage.dispose();
      });

  it('takes what hangs from it, and leaves the rest as it was', async () => {
    const by = v(0.1, 0.05, -0.04);
    for (const model of Object.values(MODELS)) {
      const [was, now] = [
        (await scene({ model })).at(0),
        (await scene({ model }, { leftUpperArm: by })).at(0),
      ];
      const moved = sub(drawn(now, 'leftUpperArm'), drawn(was, 'leftUpperArm'));
      expect(length(moved)).toBeCloseTo(length(by), 5);
      for (const joint of JOINTS) {
        const goes = /^left(UpperArm|LowerArm|Hand)$/.test(joint);
        near(sub(drawn(now, joint), drawn(was, joint)), goes ? moved : v(0, 0, 0), joint, 1e-5);
      }
    }
  });

  it('is the same way on a model turned round, and grows with its object', async () => {
    const by = v(0.1, 0.05, -0.04);
    for (const facing of ['front', 'back'] as const) {
      const [was, now] = [
        (await scene({ model: { facing }, setup: turned })).at(0),
        (await scene({ model: { facing }, setup: turned }, { hips: by })).at(0),
      ];
      const { rotation, scale } = turned.transform!;
      const moved = rotate(rotation, v(by.x * scale.x, by.y * scale.y, by.z * scale.z));
      near(sub(drawn(now, 'hips'), drawn(was, 'hips')), moved, facing, 1e-5);
    }
  });

  it("is as far out on an animal, whose maker's bones have sizes of their own", async () => {
    const bones = [
      { name: 'Armature', size: 0.01, turn: [Math.SQRT1_2, 0, 0, Math.SQRT1_2] as const },
      { name: 'spineBase', parent: 'Armature', at: [0, 0, -50] as const, size: 2 },
      { name: 'neck', parent: 'spineBase', at: [0, 20, -10] as const },
      { name: 'head', parent: 'neck', at: [0, 5, -5] as const, size: 0.5 },
      { name: 'frontLeftShoulder', parent: 'spineBase', at: [5, 10, 0] as const },
    ];
    const names = bones.slice(1).map((b) => b.name);
    const stage = new BabylonStage(headlessEngine(), {
      models: { find: () => ({ url: tinySkeletonUrl(bones), joints: names.map(jointName) }) },
    });
    const by = v(0.1, 0.05, -0.04);
    const at = async (jointPlaces: Places) => {
      await stage.load({
        ...SETUP,
        objects: [{ id: pat, model: person, class: 'Quadruped', transform: IDENTITY, jointPlaces }],
      });
      const { timeline, views } = stage as unknown as Inside;
      return names.map((joint) => {
        const drawn = views.get(pat)!.jointPlace(joint)!;
        near(drawn, timeline.targetNow(timeline.state, { object: pat, joint }, 0).position, joint);
        return drawn;
      });
    };
    const was = await at({});
    const now = await at({ neck: by });
    now.forEach((p, i) => {
      const goes = ['neck', 'head'].includes(names[i]!);
      expect(length(sub(p, was[i]!)), names[i]).toBeCloseTo(goes ? length(by) : 0, 5);
    });
  });

  it('goes back when it is put back, and when it has never been anywhere', async () => {
    const { stage, at } = await scene({});
    const was = at(0);
    stage.setObject(pat, { jointPlaces: { [J('leftHand')]: v(0, 0.2, 0) } });
    expect(length(sub(drawn(at(0), 'leftHand'), drawn(was, 'leftHand')))).toBeCloseTo(0.2, 4);
    stage.setObject(pat, { jointPlaces: {} });
    expect(at(0)).toEqual(was);
  });

  it('is refused for a joint the model has not got, or 10 m or more off, and changes nothing', async () => {
    const { stage, at } = await scene({}, { leftHand: v(0, 0.1, 0) });
    const was = at(0);
    for (const places of [{ wing: v(0, 1, 0) }, { leftHand: v(0, 11, 0) }, { head: v(NaN, 0, 0) }])
      expect(() => stage.setObject(pat, { jointPlaces: places as never })).toThrow();
    expect(at(0)).toEqual(was);
  });
});

describe('an arm out of its place', () => {
  /** The ball is up to Pat's left. */
  const reaching: Scene = {
    commands: [{ object: pat, kind: 'reach', target: ball, then: 'stay' }],
  };
  const gap = (at: ReturnType<At>, hand: string) => length(sub(drawn(at, hand), v(0.6, 1.9, 1)));

  it('reaches from where its shoulder is now', async () => {
    const [was, now] = [
      await scene(reaching),
      await scene(reaching, { leftUpperArm: v(0, 0.3, 0.3) }),
    ];
    expect(gap(now.at(2), 'leftHand')).toBeLessThan(gap(was.at(2), 'leftHand') - 0.1);
  });

  it('reaches with the hand that is nearer now', async () => {
    const up = (at: ReturnType<At>, side: string) => drawn(at, `${side}Hand`).y > 1.4;
    const was = (await scene(reaching)).at(2);
    expect([up(was, 'left'), up(was, 'right')]).toEqual([true, false]);
    const now = (await scene(reaching, { rightUpperArm: v(1.4, 0.2, 0.5) })).at(2);
    expect([up(now, 'left'), up(now, 'right')]).toEqual([false, true]);
  });
});

/** As the studio does it: it writes the film, then loads the set-up again on the models there. */
describe('a place that changes while the scene is open for editing', () => {
  const [shoulder, foot] = [{ leftUpperArm: v(0.1, 0.05, 0) }, { rightFoot: v(0, 0.2, 0.1) }];
  const open = async (jointPlaces: Places) => {
    const opened = await scene({}, jointPlaces);
    const { stage, all, at } = opened;
    stage.editing(true);
    const views = () => (stage as unknown as Inside).views.get(pat);
    const before = views();
    return {
      ...opened,
      async change(more: Partial<SceneObjectSetup>) {
        const [first, ...rest] = all.objects;
        const { jointPlaces: _, ...plain } = first!;
        void _;
        await stage.load({ ...all, objects: [{ ...plain, ...more }, ...rest] });
        // On the models already there: nothing's built again, so nothing flickers.
        expect(views()).toBe(before);
        return at(0);
      },
    };
  };
  const same = (a: ReturnType<At>, b: ReturnType<At>) => {
    for (const joint of JOINTS) near(drawn(a, joint), drawn(b, joint), joint, 1e-9);
  };

  it('goes back when it is taken out, and is there again when that is undone', async () => {
    const plain = (await scene({})).at(0);
    const { at, change } = await open(shoulder);
    const out = at(0);
    expect(length(sub(drawn(out, 'leftHand'), drawn(plain, 'leftHand')))).toBeGreaterThan(0.1);
    same(await change({}), plain);
    same(await change({ jointPlaces: shoulder }), out);
    // With its turn too, which is what "Put back" takes out together.
    const joints = { [J('leftUpperArm')]: axisTurns(v(0, 0, 1), 0.1) };
    const both = await change({ jointPlaces: shoulder, joints });
    same(await change({}), plain);
    same(await change({ jointPlaces: shoulder, joints }), both);
  });

  it('goes back by itself, and leaves the others out', async () => {
    const { change } = await open({ ...shoulder, ...foot });
    same(await change({ jointPlaces: foot }), (await scene({}, foot)).at(0));
    same(await change({ jointPlaces: shoulder }), (await scene({}, shoulder)).at(0));
  });

  it('takes the handles for the hands and feet along, and stays through a drag of one', async () => {
    const { stage, at, change } = await open({ ...shoulder, ...foot });
    stage.showPoseHandles(pat);
    const now = at(0);
    for (const handle of ['leftHand', 'rightHand', 'leftFoot', 'rightFoot'] as const)
      near(stage.handlePlace(pat, handle), drawn(now, handle), handle, 1e-9);
    // Dragging sends the turns alone.
    const target = add(drawn(now, 'leftUpperArm'), v(0.2, -0.35, 0.2));
    stage.setObject(pat, { joints: stage.posedReaching(pat, 'leftHand', target) });
    near(stage.handlePlace(pat, 'leftHand'), target, 'dragged');
    near(drawn(at(0), 'leftUpperArm'), drawn(now, 'leftUpperArm'), 'shoulder', 1e-9);
    const plain = (await scene({})).at(0);
    await change({});
    near(stage.handlePlace(pat, 'rightFoot'), drawn(plain, 'rightFoot'), 'foot', 1e-9);
  });
});

/** Up or down, one foot or both, or a whole leg. */
const FEET: Record<string, Places> = {
  'a foot lower': { leftFoot: v(0, -0.3, 0) },
  'both feet lower': { leftFoot: v(0, -0.3, 0), rightFoot: v(0, -0.3, 0) },
  'both feet higher': { leftFoot: v(0, 0.3, 0), rightFoot: v(0, 0.3, 0) },
  'a leg longer': { leftLowerLeg: v(0, -0.2, 0.1), leftFoot: v(0, -0.2, 0) },
  'both legs out': { leftUpperLeg: v(0.2, 0.1, 0), rightUpperLeg: v(-0.2, 0.1, 0) },
};
const STANDS: Record<string, Scene> = {
  'on the ground': {},
  'on a see-through ground': { backdrop: { ground: backstageId('storystage/Ground/ocean') } },
  'on top of something': {
    setup: { transform: { ...IDENTITY, position: v(3, 0.6, 0) } },
  },
  'walking there': { commands: [{ object: pat, kind: 'walk', to: box, gait: 'walk' }] },
  'sitting, then standing up': {
    commands: [posture('sit', 0, box as never), posture('stand', 1.5)],
  },
  'sitting on the ground, then standing up': {
    commands: [posture('sit', 0), posture('stand', 1.5)],
  },
  'lying down, then standing up': { commands: [posture('lie', 0), posture('stand', 1.5)] },
};

describe('a foot out of its usual place', () => {
  for (const [what, doing] of Object.entries(STANDS))
    it(`neither lifts nor sinks anybody: ${what}`, async () => {
      for (const model of [{}, { rooted: 'joint' as const, twisted: true }]) {
        const plain = await scene({ ...doing, model });
        for (const [which, places] of Object.entries(FEET)) {
          const moved = await scene({ ...doing, model }, places);
          for (const t of [0, 0.5, 1, 1.4, 1.8, 2.2, 3]) {
            const [was, now] = [plain.at(t), moved.at(t)];
            for (const joint of ['hips', 'chest', 'head', 'leftHand', 'rightHand'])
              near(drawn(now, joint), drawn(was, joint), `${which}: ${joint} at ${t}`, 1e-6);
          }
          moved.stage.dispose();
        }
        plain.stage.dispose();
      }
    });
});

describe('a film with a joint out of its place', () => {
  it('is the same played and jumped to', async () => {
    const doing: Scene = {
      setup: { joints: { [J('chest')]: axisTurns(v(0, 1, 0), 0.05) } },
      commands: [
        { object: pat, kind: 'walk', to: box, gait: 'walk' },
        { ...posture('sit', 1, box as never) },
      ],
    };
    const places = Object.assign({}, ...Object.values(MOVES)) as Places;
    const [jumped, played] = [await scene(doing, places), await scene(doing, places)];
    const end = jumped.at(2.5);
    for (let i = 0; i < 150; i++) played.at(i / 60);
    const stepped = played.at(2.5);
    for (const [joint, { drawn: d }] of end)
      near(stepped.get(joint as JointName)!.drawn, d, joint, 1e-9);
    expect(played.stage.stateHash()).toBe(jumped.stage.stateHash());
  });
});

/** Joints that a block moves as the film plays, in films from Alice (spec 25, section 2.4). */
describe('a joint that moves as the film plays', () => {
  const goes = (joint: string, by: Vec3, start = 0, seconds = 1) => ({
    ...{ object: pat, kind: 'jointMove', joint: J(joint), by, along: 'joint' },
    ...{ start: start * 1e6, duration: seconds * 1e6 },
  });
  const ALL = Object.assign({}, ...Object.values(MOVES)) as Places;
  const size = (doing: Scene) => doing.setup?.transform?.scale.x ?? 1;
  /** How far the model would be made with that joint out, to look the same. */
  const own = (doing: Scene, joint: string, by: Vec3) => {
    const turn = doing.setup?.joints?.[J(joint)];
    return scale(turn ? rotate(turn, by) : by, 1 / size(doing));
  };

  for (const [name, model] of Object.entries(MODELS))
    for (const what of ['at rest', 'posed, turned and twice the size', 'walking'])
      it(`is drawn as if made so: ${name}, ${what}`, async () => {
        const doing = { model, ...DOING[what]! };
        const film = await scene({
          ...doing,
          commands: [
            ...(doing.commands ?? []),
            ...Object.entries(ALL).map(([joint, by]) => goes(joint, by)),
          ],
        });
        const made = await scene(
          doing,
          Object.fromEntries(
            Object.entries(ALL).map(([joint, by]) => [joint, own(doing, joint, by)]),
          ),
        );
        for (const t of [1, 1.4]) {
          const [is, was] = [film.at(t), made.at(t)];
          for (const [joint, { drawn: d, known }] of is) {
            near(d, drawn(was, joint), `${joint} at ${t}`, 1e-6);
            near(known, was.get(joint)!.known, `${joint} known at ${t}`, 1e-6);
          }
        }
        for (const { stage } of [film, made]) stage.dispose();
      });

  it('lifts a whole arm 7 cm and back in a shrug, and nothing else', async () => {
    for (const model of Object.values(MODELS)) {
      // As much up as its own axes have it, whichever way those go.
      const lift = v(0, 0.0725, 0);
      const shrug = (joint: string) => [
        { ...goes(joint, lift, 0, 0.5), along: 'straight' },
        { ...goes(joint, scale(lift, -1), 0.5, 0.5), along: 'straight' },
      ];
      const [still, film] = [
        await scene({ model }),
        await scene({ model, commands: [...shrug('leftUpperArm'), ...shrug('rightUpperArm')] }),
      ];
      for (const [t, up] of [
        [0, 0],
        [0.25, 0.0725 / 2],
        [0.5, 0.0725],
        [0.75, 0.0725 / 2],
        [1, 0],
        [4, 0],
      ] as const) {
        // They breathe, and this model's arms have no shoulders to hang from.
        const [was, now] = [still.at(t), film.at(t)];
        for (const joint of JOINTS) {
          const by = /Arm|Hand/.test(joint) ? v(0, up, 0) : v(0, 0, 0);
          near(sub(drawn(now, joint), drawn(was, joint)), by, `${joint} at ${t}`, 2e-3);
        }
      }
    }
  });

  const busy: Scene = {
    setup: { ...turned, jointPlaces: { [J('leftFoot')]: v(0.02, -0.1, 0) } },
    commands: [
      { object: pat, kind: 'walk', to: box, gait: 'walk' },
      goes('leftUpperArm', v(0.1, 0.05, -0.04), 0.2, 1.5),
      goes('leftFoot', v(0, 0.1, 0.1), 0.5, 0.5),
      { ...goes('leftUpperArm', v(0, 0, 0)), kind: 'joint', axis: v(0, 0, 1), turns: 0.2 },
      goes('head', v(0, 0.1, 0), 1.2, 1),
    ],
  };

  it("goes by Alice's axes on one of our models that is marked for it, limb by limb", async () => {
    const SIDES = ['left', 'right'];
    const by = (part: string, x: number, start: number) =>
      SIDES.map((side) => ({
        ...{ object: pat, kind: 'jointMove', joint: J(side + part), along: 'joint' },
        ...{ by: v(x, 0, 0), start: micros(start), duration: micros(0.5) },
      }));
    const commands = [
      ...[...by('Foot', 0.25, 0), ...by('LowerLeg', 0.25, 1), ...by('LowerArm', 0.5, 2)],
      ...[...by('Hand', -0.5, 3), ...by('UpperArm', 0.25, 4)],
    ];
    for (const model of [{ twisted: true }, { arms: 'A', twisted: true }] as Model[]) {
      const doing = { model, commands, setup: { jointAxes: 'alice' } } as const;
      const [played, was] = [await scene(doing), (await scene({ model })).at(0)];
      for (const t of [0.3, 0.9, 1.4, 1.9, 2.3, 3.4, 4.2, 5]) {
        const now = played.at(t);
        for (const [joint, { drawn, known }] of now) {
          const off = sub(was.get(joint)!.drawn, was.get(joint)!.known);
          near(sub(drawn, known), off, `${joint} at ${t}`, 0.006);
        }
      }
      // A leg's "left" is the person's, whatever way its maker turned the bone.
      for (const side of SIDES) {
        const shin = sub(drawn(played.at(5), `${side}LowerLeg`), drawn(was, `${side}LowerLeg`));
        expect(length(shin), side).toBeCloseTo(0.25, 2);
        // They stand with their legs a little apart, so it's a little off level.
        expect(shin.x, side).toBeGreaterThan(0.24);
      }
      const jumped = await scene(doing);
      jumped.at(5);
      expect(played.stage.stateHash()).toBe(jumped.stage.stateHash());
      for (const { stage } of [played, jumped]) stage.dispose();
    }
  });

  it('is the same played, jumped to and looked back at', async () => {
    const [jumped, played] = [await scene(busy), await scene(busy)];
    for (const t of [0.7, 1.6, 2.5]) {
      const now = jumped.at(t);
      const hash = jumped.stage.stateHash();
      for (let i = 0; i <= t * 60; i++) played.at(i / 60);
      const stepped = played.at(t);
      for (const [joint, { drawn: d }] of now)
        near(stepped.get(joint)!.drawn, d, `${joint} at ${t}`, 1e-9);
      expect(played.stage.stateHash()).toBe(hash);
    }
    const back = jumped.at(0.7);
    for (const [joint, { drawn: d }] of played.at(0.7))
      near(drawn(back, joint), d, `${joint} looked back at`, 1e-9);
  });

  it('starts from the set-up again when its scene is loaded on the models there', async () => {
    const [film, plain] = [await scene(busy), await scene({ setup: busy.setup! })];
    film.at(1.1);
    // Its blocks go too.
    await film.stage.load(film.all);
    for (const t of [0, 1.1]) {
      const [again, was] = [film.at(t), plain.at(t)];
      for (const joint of JOINTS) near(drawn(again, joint), drawn(was, joint), joint, 1e-9);
    }
  });
});
