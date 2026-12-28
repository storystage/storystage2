import {
  CAMERA,
  IDENTITY,
  StageError,
  backstageId,
  jointName,
  micros,
  objectId,
} from '@storystage/story-api';
import { describe, expect, it } from 'vitest';
import { SETUP, cmd, describeStageContract } from './conformance.ts';
import { describeEditableStageContract } from './editing-conformance.ts';
import { describeViewerDragContract } from './viewer-drag-conformance.ts';
import { describeViewerMovesContract } from './viewer-moves-conformance.ts';
import { FakeStage } from './fake-stage.ts';
import { Timeline, standInShape } from '../timeline.ts';

describeStageContract('FakeStage', () => new FakeStage());
describeViewerMovesContract('FakeStage', () => new FakeStage());
describeViewerDragContract('FakeStage', () => new FakeStage());
describeEditableStageContract('FakeStage', () => new FakeStage());

const cat = objectId('cat');
const dog = objectId('dog');

describe('FakeStage', () => {
  it('records the calls made to it', async () => {
    const stage = new FakeStage();
    await stage.load(SETUP);
    stage.seek(micros(1));
    expect(stage.calls.map((c) => c.method)).toEqual(['load', 'seek']);
    expect(stage.calls[1]!.args).toEqual([micros(1)]);
  });

  it('lets a test fire stage events, and stop listening', async () => {
    const stage = new FakeStage();
    await stage.load(SETUP);
    const heard: string[] = [];
    const stop = stage.onEvent((e) => heard.push(e.kind));
    stage.emit({ kind: 'click', object: cat, x: 0.5, y: 0.5, at: 0 });
    stop();
    stage.emit({ kind: 'click', object: dog, x: 0.5, y: 0.5, at: 0 });
    expect(heard).toEqual(['click']);
  });

  it('gives actors a head and neck, and refuses a joint an object does not have', async () => {
    const stage = new FakeStage();
    await stage.load(SETUP);
    expect(stage.joints(cat)).toEqual([jointName('head'), jointName('neck')]);
    stage.schedule([
      cmd(0, 1, {
        object: cat,
        kind: 'joint',
        joint: jointName('head'),
        axis: { x: 0, y: 1, z: 0 },
        turns: 0.1,
      }),
    ]);
    expect(() =>
      stage.schedule([
        cmd(0, 1, {
          object: cat,
          kind: 'joint',
          joint: jointName('tail'),
          axis: { x: 0, y: 1, z: 0 },
          turns: 0.1,
        }),
      ]),
    ).toThrow(StageError);
  });

  it('plays on past a model it is told does not exist, and says so (spec 03, 1.3)', async () => {
    const stage = new FakeStage({ knownModels: [backstageId('Quadruped/Cat/AbyssinianCat')] });
    const dragon = backstageId('Dragon/Big');
    const setup = {
      ...SETUP,
      objects: [{ ...SETUP.objects[0]!, model: dragon }, SETUP.objects[1]!],
    };
    await stage.load(setup);
    expect(stage.objects()).toContain(SETUP.objects[0]!.id);
    expect(stage.missing()).toEqual([
      { kind: 'model', object: SETUP.objects[0]!.id, model: dragon },
    ]);
  });

  it('says a picture sky its Backstage lacks is missing, but not a ground (spec 17 §2)', async () => {
    const clearDay = backstageId('storystage/Sky/clearDay');
    const backdrop = {
      ground: backstageId('storystage/Ground/grass'),
      sky: clearDay,
      lighting: backstageId('storystage/Lighting/clearDay'),
    };
    const without = new FakeStage({ knownModels: [] });
    await without.load({ ...SETUP, objects: [], backdrop });
    expect(without.missing()).toEqual([{ kind: 'backdrop', id: clearDay }]);
    const withIt = new FakeStage({ knownModels: [clearDay] });
    await withIt.load({ ...SETUP, objects: [], backdrop });
    expect(withIt.missing()).toEqual([]);
  });

  it('says which posed joints a model has not got, and none for a stand-in (spec 03, 2.2)', async () => {
    const turn = { x: 0, y: 0, z: 0, w: 1 };
    const wing = jointName('leftWing');
    const pose = { [jointName('head')]: turn, [wing]: turn };
    const cat = backstageId('Quadruped/Cat/AbyssinianCat');
    const stage = new FakeStage({ knownModels: [cat] });
    await stage.load({
      ...SETUP,
      objects: [
        { ...SETUP.objects[0]!, model: cat, joints: pose },
        { ...SETUP.objects[1]!, joints: pose },
      ],
    });
    expect(stage.missing()).toEqual([{ kind: 'joint', object: SETUP.objects[0]!.id, joint: wing }]);
  });

  it('poses by a hand or foot as a test makes it, for the Pose panel (5.9)', async () => {
    const limbs = ['UpperArm', 'LowerArm', 'Hand', 'UpperLeg', 'LowerLeg', 'Foot'];
    const stage = new FakeStage({
      jointsFor: () => ['left', 'right'].flatMap((side) => limbs.map((l) => jointName(side + l))),
    });
    await stage.load(SETUP);
    stage.editing(true);
    expect(stage.poseHandles(cat)).toEqual(['leftHand', 'rightHand', 'leftFoot', 'rightFoot']);
    expect(stage.poseHandleJoints(cat, 'leftHand')).toEqual(
      ['leftUpperArm', 'leftLowerArm', 'leftHand'].map(jointName),
    );
    stage.showPoseHandles(cat);
    expect(stage.posingNow()).toBe(cat);
    const inside = stage as unknown as { timeline: { setupJoints(o: unknown): unknown } };
    const posed = () => inside.timeline.setupJoints(cat);
    expect(() => stage.showPoseHandles(objectId('nobody'))).toThrow(StageError);
    // A pose for the keyboard, the same each time, changing nothing.
    const target = { x: 1, y: 1, z: 1 };
    const joints = stage.posedReaching(cat, 'leftHand', target);
    expect(stage.posedReaching(cat, 'leftHand', target)).toEqual(joints);
    expect(Object.keys(joints).sort()).toEqual(['leftLowerArm', 'leftUpperArm']);
    // A drag as a test makes it: live, Esc has it to put back; then final.
    const poses: unknown[] = [];
    const taps: unknown[] = [];
    stage.onPose((e) => poses.push(e));
    stage.onTap((p) => taps.push(p));
    expect(stage.cancelDrag()).toBe(false);
    stage.dragPose(cat, 'leftHand', joints, { final: false });
    expect(posed()).toEqual(joints);
    // Esc puts back the pose from before the drag (S5).
    expect(stage.cancelDrag()).toBe(true);
    expect(posed()).toEqual({});
    stage.dragPose(cat, 'leftHand', joints);
    expect(stage.cancelDrag()).toBe(false);
    expect(poses).toEqual([
      { object: cat, handle: 'leftHand', joints, final: false },
      { object: cat, handle: 'leftHand', joints, final: true },
    ]);
    stage.tapPose(cat, 'rightFoot');
    expect(taps).toEqual([{ target: { object: cat }, ground: null, pose: 'rightFoot' }]);
    // Only on the object whose handles are shown.
    stage.tapPose(dog, 'rightFoot');
    stage.showPoseHandles(null);
    stage.tapPose(cat, 'rightFoot');
    expect(taps).toHaveLength(1);
    // Where a hand is follows the pose written, so keys that step from it add up (S5).
    const rest = stage.handlePlace(cat, 'rightHand');
    const first = { x: rest.x + 0.1, y: rest.y, z: rest.z };
    stage.setObject(cat, { joints: stage.posedReaching(cat, 'rightHand', first) });
    expect(stage.handlePlace(cat, 'rightHand')).toEqual(first);
    const second = { x: first.x + 0.1, y: first.y, z: first.z };
    stage.setObject(cat, { joints: stage.posedReaching(cat, 'rightHand', second) });
    expect(stage.handlePlace(cat, 'rightHand')).toEqual(second);
  });

  it('reports a tap only while editing, and a drag as a test makes it', async () => {
    const stage = new FakeStage();
    await stage.load(SETUP);
    const taps: unknown[] = [];
    const drags: unknown[] = [];
    stage.onTap((p) => taps.push(p.target));
    stage.onEdit((e) => drags.push(e.final));
    stage.tap(437, 327);
    expect(taps).toEqual([]);
    stage.editing(true);
    stage.tap(437, 327);
    expect(taps).toEqual([{ object: cat }]);
    const transform = stage.transform(cat);
    stage.drag({ target: { object: cat }, transform, final: false });
    stage.drag({ target: { object: cat }, transform, final: true });
    expect(drags).toEqual([false, true]);
  });

  it('keeps what is chosen across a load while it is still there', async () => {
    const stage = new FakeStage();
    await stage.load(SETUP);
    stage.choose({ object: cat });
    await stage.load(SETUP);
    expect(stage.chosen()).toEqual({ object: cat });
    await stage.load({ ...SETUP, objects: [SETUP.objects[1]!] });
    expect(stage.chosen()).toBeNull();
  });

  it("moves Look around's camera only while looking around", async () => {
    const stage = new FakeStage();
    await stage.load(SETUP);
    const elsewhere = { ...stage.transform(cat), position: { x: 5, y: 5, z: 5 } };
    stage.moveView(elsewhere);
    expect(stage.viewTransform().position.z).toBeCloseTo(-6, 5);
    stage.lookAround(true);
    stage.moveView(elsewhere);
    expect(stage.viewTransform().position.x).toBe(5);
    // The scene's camera stays where it was.
    expect(stage.transform(CAMERA).position.z).toBeCloseTo(-6, 5);
  });

  it('turns to face the other way round the short way', async () => {
    const stage = new FakeStage();
    await stage.load(SETUP);
    stage.schedule([cmd(0, 1, { object: cat, kind: 'turnToFace', target: dog })]);
    stage.seek(micros(1));
    const r = stage.transform(cat).rotation;
    // Facing +X from facing +Z is a quarter turn: sin(45°) about Y.
    expect(Math.abs(r.y)).toBeCloseTo(Math.SQRT1_2, 5);
  });

  it('refuses what a test tells it to, as a block it cannot do yet, and adds none of the batch', async () => {
    const stage = new FakeStage({ refuses: (c) => c.kind === 'opacity' });
    await stage.load(SETUP);
    const batch = [
      cmd(0, 1, { object: cat, kind: 'turnToFace', target: dog }),
      cmd(0, 1, { object: cat, kind: 'opacity', to: 0 }),
    ];
    expect(() => stage.schedule(batch)).toThrow(
      expect.objectContaining({ code: 'bad_argument', message: "The stage can't do opacity yet." }),
    );
    // None of the batch was added: the cat hasn't turned.
    stage.seek(micros(1));
    expect(Math.abs(stage.transform(cat).rotation.y)).toBeCloseTo(0, 5);
    // What it isn't told to refuse plays as ever.
    stage.schedule([batch[0]!]);
    stage.seek(micros(1));
    expect(Math.abs(stage.transform(cat).rotation.y)).toBeCloseTo(Math.SQRT1_2, 5);
  });

  it('refuses bad numbers', async () => {
    const stage = new FakeStage();
    await stage.load(SETUP);
    expect(() => stage.schedule([cmd(0, 1, { object: cat, kind: 'opacity', to: 2 })])).toThrow(
      /0 to 1/,
    );
    expect(() =>
      stage.schedule([
        cmd(0, 1, { object: cat, kind: 'translate', by: { x: NaN, y: 0, z: 0 }, space: 'scene' }),
      ]),
    ).toThrow(StageError);
  });
});

describe("the viewer's own moves (spec 23)", () => {
  const moving = async () => {
    const timeline = new Timeline();
    timeline.load(SETUP, () => standInShape([]));
    const place = (x: number, t: number) => {
      timeline.seek(micros(t));
      timeline.place(cat, { position: { x, y: 0, z: 0 }, rotation: IDENTITY.rotation });
      return timeline.transform(cat).position.x;
    };
    return { timeline, place };
  };

  it('keep one entry however long a drag is, and one more for a block that starts in it', async () => {
    const { timeline, place } = await moving();
    for (let i = 0; i < 600; i++) expect(place(i / 100, 1 + i / 60)).toBeCloseTo(i / 100, 6);
    expect(timeline.placingsKept()).toBe(1);
    // A block that starts part-way may have used where it was.
    timeline.schedule([cmd(12, 1, { object: dog, kind: 'moveTo', target: cat })]);
    for (let i = 0; i < 60; i++) place(6 - i / 100, 12.5 + i / 60);
    expect(timeline.placingsKept()).toBe(2);
    expect(timeline.transform(dog).position.x).toBeCloseTo(5.99, 5);
    timeline.reset();
    expect(timeline.placingsKept()).toBe(0);
  });

  it('come out where they are put while a block is moving and turning the object', async () => {
    const { timeline } = await moving();
    timeline.schedule([
      cmd(0, 4, { object: cat, kind: 'translate', by: { x: 4, y: 0, z: 0 }, space: 'scene' }),
      cmd(0, 4, {
        object: cat,
        kind: 'rotate',
        axis: { x: 0, y: 1, z: 0 },
        turns: 1,
        space: 'scene',
      }),
    ]);
    const pose = { position: { x: -3, y: 1, z: 2 }, rotation: { x: 0, y: 1, z: 0, w: 0 } };
    for (const t of [1, 1.5, 2]) {
      timeline.seek(micros(t));
      timeline.place(cat, pose);
      const now = timeline.transform(cat);
      expect(now.position.x).toBeCloseTo(-3, 6);
      expect(now.position.z).toBeCloseTo(2, 6);
      expect(Math.abs(now.rotation.y)).toBeCloseTo(1, 6);
    }
    // Half of its move and turn are left when it's let go.
    timeline.seek(micros(4));
    expect(timeline.transform(cat).position.x).toBeCloseTo(-1, 6);
  });
});

describe('ten minutes of dragging (spec 23, section 8)', () => {
  it('leaves one entry, and its last minute is no slower than its first', async () => {
    const stage = new FakeStage();
    await stage.load(SETUP);
    const cat = objectId('cat');
    stage.watch([{ kind: 'viewerMove', objects: [cat] }]);
    stage.seek(micros(0));
    const { x, y } = stage.viewer.middle(cat)!;
    stage.viewer.pointerDown(x, y);
    const minute = (n: number) => {
      const began = performance.now();
      for (let i = 0; i < 1800; i++) {
        // Three moves of the mouse for each frame.
        for (let k = 0; k < 3; k++) stage.viewer.pointerMove(x + 20 + ((i + k) % 90), y + (i % 7));
        stage.seek(micros(n * 60 + i / 30));
      }
      return performance.now() - began;
    };
    const took = Array.from({ length: 10 }, (_, n) => minute(n));
    const timeline = (stage as unknown as { timeline: Timeline }).timeline;
    expect(timeline.placingsKept()).toBe(1);
    // A big allowance, as other programs share the computer: before joining it was 180 times.
    expect(took[9]!).toBeLessThan(5 * Math.max(...took.slice(0, 3)));
  });
});
