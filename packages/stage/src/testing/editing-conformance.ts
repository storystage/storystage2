/**
 * The scene view's contract (07-ux section 7.2): every `EditableStage` runs it, `FakeStage` here
 * and the Babylon.js stage once it's one. The fixture is `SETUP`: a cat at x = -1 and a dog at
 * x = 1, stand-ins a metre tall, with the camera 6 m back and 2 m up looking along +Z, on a view
 * 640 by 360 pixels.
 */
import {
  CAMERA,
  IDENTITY,
  StageError,
  jointName,
  micros,
  objectId,
  type SceneSetup,
  type TrackSetup,
  type Transform,
  type Vec3,
} from '@storystage/story-api';
import { describe, expect, it } from 'vitest';
import type { EditableStage } from '../contract.ts';
import { toView } from '../editing.ts';
import { SETUP, cmd } from './conformance.ts';

const cat = objectId('cat');
const dog = objectId('dog');
const at = (x: number, y: number, z: number): Transform => ({ ...IDENTITY, position: { x, y, z } });
const WITH_MARKER: SceneSetup = { ...SETUP, markers: [{ id: 'door', transform: at(0, 1, 0) }] };

/** Where the cat's body is on the view: right of the middle, since +X is on the picture's left. */
const CAT = { x: 437, y: 327 };

/** Where a point of the scene is on the view, through the scene's camera. */
const onView = (p: Vec3) => toView(SETUP.camera.transform, 0.5 / (2 * Math.PI), 640, 360, p)!;

export function describeEditableStageContract(
  name: string,
  make: () => EditableStage | Promise<EditableStage>,
) {
  describe(`${name} meets the scene view's contract`, () => {
    const loaded = async (setup: SceneSetup = SETUP) => {
      const stage = await make();
      await stage.load(setup);
      return stage;
    };

    it('picks an object, and the ground where the pointer meets it', async () => {
      const stage = await loaded();
      const { target, ground } = stage.pick(CAT.x, CAT.y);
      expect(target).toEqual({ object: cat });
      expect(ground!.y).toBeCloseTo(0, 5);
      // Beyond the cat, along the same line of sight.
      expect(ground!.z).toBeGreaterThan(0);
      expect(ground!.x).toBeLessThan(-1);
    });

    it('picks nothing, and no ground, in the sky', async () => {
      const stage = await loaded();
      expect(stage.pick(320, 5)).toEqual({ target: null, ground: null });
    });

    it('picks the ground alone where nothing stands', async () => {
      const stage = await loaded();
      const { target, ground } = stage.pick(320, 355);
      expect(target).toBeNull();
      expect(ground!.y).toBeCloseTo(0, 5);
      expect(Math.abs(ground!.x)).toBeLessThan(0.1);
    });

    it('picks a marker only while editing', async () => {
      const stage = await loaded(WITH_MARKER);
      // The marker is 1 m up, straight ahead: a little below the middle of the view.
      const y = 180 + Math.round((1 / (6 * Math.tan(0.25))) * 180);
      expect(stage.pick(320, y).target).toBeNull();
      stage.editing(true);
      expect(stage.pick(320, y).target).toEqual({ marker: 'door' });
    });

    it('picks a marker that shows through an object, and the object beside it', async () => {
      const stage = await loaded();
      // Inside the cat, as a character standing on its marker has it. It's drawn over the cat.
      const { x, y } = onView({ x: -1, y: 0.7, z: 0 });
      await stage.load({ ...SETUP, markers: [{ id: 'mark', transform: at(-1, 0.7, 0) }] });
      expect(stage.pick(x, y).target).toEqual({ object: cat });
      stage.editing(true);
      expect(stage.pick(x, y).target).toEqual({ marker: 'mark' });
      // The cat's top edge, clear of the marker.
      const top = onView({ x: -1, y: 0.96, z: -0.25 });
      expect(stage.pick(top.x, top.y).target).toEqual({ object: cat });
    });

    it('picks a marker by its nose, which is drawn too', async () => {
      const stage = await loaded();
      // Turned a quarter, so its nose sticks out to the side.
      const side = { ...at(0, 1, 0), rotation: { x: 0, y: Math.SQRT1_2, z: 0, w: Math.SQRT1_2 } };
      const { x, y } = onView({ x: 0.21, y: 1, z: 0 });
      await stage.load({ ...SETUP, markers: [{ id: 'door', transform: side }] });
      stage.editing(true);
      expect(stage.pick(x, y).target).toEqual({ marker: 'door' });
      stage.setMarker('door', at(0, 1, 0));
      expect(stage.pick(x, y).target).toBeNull();
    });

    describe('tracks (spec 24)', () => {
      // Across the view, through where the cat stands, and on past the dog.
      const line = (z: number, more: Partial<TrackSetup> = {}): TrackSetup => ({
        id: 'line',
        looped: false,
        points: [-3, 0, 3].map((x) => ({ position: { x, y: 0, z } })),
        ...more,
      });
      const withTrack = async (track: TrackSetup) => {
        const stage = await loaded({ ...SETUP, tracks: [track] });
        stage.editing(true);
        return stage;
      };
      const pickAt = (stage: EditableStage, p: Vec3) => {
        const { x, y } = onView(p);
        return stage.pick(x, y).target;
      };

      it('picks a line while editing, and what stands in front of it', async () => {
        const stage = await withTrack(line(0.8));
        expect(pickAt(stage, { x: 0.2, y: 0, z: 0.8 })).toEqual({ track: 'line' });
        // The line goes on behind the cat.
        expect(pickAt(stage, { x: -1.13, y: 0, z: 0.8 })).toEqual({ object: cat });
        // A line in front of the cat's feet is nearer than the cat.
        stage.setTrack('line', line(-0.6));
        expect(pickAt(stage, { x: -1, y: 0, z: -0.6 })).toEqual({ track: 'line' });
        stage.editing(false);
        expect(pickAt(stage, { x: 0.2, y: 0, z: -0.6 })).toBeNull();
      });

      it('picks rails anywhere across them', async () => {
        const stage = await withTrack(line(0));
        const between = { x: 0.2, y: 0, z: -1 };
        expect(pickAt(stage, between)).toBeNull();
        stage.setTrack('line', line(0, { rails: { gauge: 2 } }));
        expect(pickAt(stage, between)).toEqual({ track: 'line' });
      });

      it('picks the points of the chosen track alone', async () => {
        const stage = await withTrack(line(-0.6));
        const middle = { x: 0, y: 0, z: -0.6 };
        expect(pickAt(stage, middle)).toEqual({ track: 'line' });
        stage.choose({ track: 'line' });
        expect(pickAt(stage, middle)).toEqual({ track: 'line', point: 1 });
      });

      it('keeps a track chosen without a point that has gone, and refuses one it has not', async () => {
        const stage = await withTrack(line(-0.6));
        stage.choose({ track: 'line', point: 2 });
        for (const target of [{ track: 'other' }, { track: 'line', point: 3 }])
          expect(() => stage.choose(target)).toThrow(StageError);
        const two = { ...line(-0.6), points: line(-0.6).points.slice(0, 2) };
        stage.setTrack('line', two);
        // Its points still have handles, so it's still chosen.
        expect(pickAt(stage, { x: 0, y: 0, z: -0.6 })).toEqual({ track: 'line', point: 1 });
        await stage.load({ ...SETUP, tracks: [two] });
        expect(pickAt(stage, { x: 0, y: 0, z: -0.6 })).toEqual({ track: 'line', point: 1 });
      });

      it('refuses a track that could not be drawn, and keeps the one it had', async () => {
        const stage = await withTrack(line(0.8));
        const bad: Omit<TrackSetup, 'id'>[] = [
          { ...line(0), points: line(0).points.slice(0, 1) },
          { ...line(0), looped: true, points: line(0).points.slice(0, 2) },
          line(NaN),
          line(0, { rails: { gauge: 0 } }),
        ];
        for (const track of bad) expect(() => stage.setTrack('line', track)).toThrow(StageError);
        expect(() => stage.setTrack('other', line(0))).toThrow(StageError);
        expect(pickAt(stage, { x: 0.2, y: 0, z: 0.8 })).toEqual({ track: 'line' });
      });
    });

    it('picks what is behind a marker the view is inside, until the view moves off', async () => {
      const stage = await loaded();
      // As Add a marker makes it: exactly where the view is, turned the same way.
      await stage.load({ ...SETUP, markers: [{ id: 'here', transform: SETUP.camera.transform }] });
      stage.editing(true);
      expect(stage.pick(CAT.x, CAT.y).target).toEqual({ object: cat });
      expect(stage.pick(320, 5).target).toBeNull();
      stage.setMarker('here', at(0, 2, -4));
      expect(stage.pick(320, 180).target).toEqual({ marker: 'here' });
    });

    it("changes an object's set-up without reloading, and keeps its commands", async () => {
      const stage = await loaded();
      stage.schedule([cmd(0, 1, { object: cat, kind: 'moveTo', target: dog })]);
      stage.setObject(dog, { transform: at(3, 0, 0) });
      expect(stage.transform(dog).position.x).toBeCloseTo(3, 5);
      // The move now goes to where the dog is.
      stage.seek(micros(1));
      expect(stage.transform(cat).position.x).toBeCloseTo(3, 5);
      stage.seek(0);
      expect(stage.transform(cat).position.x).toBeCloseTo(-1, 5);
    });

    it("moves the camera's set-up, and only its place", async () => {
      const stage = await loaded();
      stage.setObject(CAMERA, { transform: at(0, 3, -8) });
      expect(stage.transform(CAMERA).position.z).toBeCloseTo(-8, 5);
      expect(() => stage.setObject(CAMERA, { opacity: 0.5 })).toThrow(StageError);
    });

    it('changes nothing for a change it refuses', async () => {
      const stage = await loaded();
      const before = stage.stateHash();
      for (const bad of [
        () => stage.setObject(objectId('owl'), { opacity: 1 }),
        () => stage.setObject(cat, { paint: 'nonsense' }),
        () => stage.setObject(cat, { opacity: 2 }),
        () => stage.setObject(cat, { transform: { ...at(0, 0, 0), scale: { x: 0, y: 1, z: 1 } } }),
      ])
        expect(bad).toThrow(StageError);
      expect(stage.stateHash()).toBe(before);
    });

    it('says at once what the scene camera sees, after a change', async () => {
      const stage = await loaded();
      expect(stage.inShot()).toEqual([cat, dog]);
      // Behind the camera, and then faded to nothing.
      stage.setObject(dog, { transform: at(1, 0, -10) });
      expect(stage.inShot()).toEqual([cat]);
      stage.setObject(cat, { opacity: 0 });
      expect(stage.inShot()).toEqual([]);
    });

    it("sees as far as the scene reaches, past Alice's 256 m (a life-size pyramid)", async () => {
      const stage = await loaded();
      stage.setObject(dog, { transform: at(0, 0, 400) });
      expect(stage.inShot()).toEqual([cat, dog]);
    });

    it('steps the camera back past 200 m when something is that big, to see it whole', async () => {
      const stage = await loaded();
      const back = () => {
        const start = stage.transform(CAMERA);
        let around: ReturnType<EditableStage['steppedCamera']>['around'] | undefined;
        let view = start.position;
        for (let i = 0; i < 40; i++) {
          const stepped = stage.steppedCamera('zoomOut', around);
          around = stepped.around;
          view = stepped.transform.position;
          stage.setObject(CAMERA, { transform: stepped.transform });
        }
        stage.setObject(CAMERA, { transform: start });
        return Math.hypot(view.x - around!.x, view.y - around!.y, view.z - around!.z);
      };
      expect(back()).toBeLessThanOrEqual(200 + 1e-6);
      // A dog 400 times its size, as big as a life-size pyramid.
      stage.setObject(dog, { transform: { ...at(1, 0, 0), scale: { x: 400, y: 400, z: 400 } } });
      expect(back()).toBeGreaterThan(900);
    });

    it('moves a marker', async () => {
      const stage = await loaded(WITH_MARKER);
      stage.setMarker('door', at(4, 0, 4));
      const r = stage.answer({ kind: 'distance', from: CAMERA, to: objectId('door'), at: 0 });
      expect(r.value).toBeCloseTo(Math.hypot(4, 2, 10), 5);
      expect(() => stage.setMarker('window', at(0, 0, 0))).toThrow(StageError);
    });

    it('chooses what is there, and refuses what is not', async () => {
      const stage = await loaded(WITH_MARKER);
      stage.choose({ object: cat });
      stage.choose({ marker: 'door' });
      stage.choose({ object: CAMERA });
      stage.choose(null);
      expect(() => stage.choose({ object: objectId('owl') })).toThrow(StageError);
      expect(() => stage.choose({ marker: 'window' })).toThrow(StageError);
    });

    it('goes back to the set-up when editing starts', async () => {
      const stage = await loaded();
      stage.schedule([cmd(0, 1, { object: cat, kind: 'moveTo', target: dog })]);
      stage.seek(micros(1));
      stage.editing(true);
      expect(stage.time()).toBe(0);
      expect(stage.transform(cat).position.x).toBeCloseTo(-1, 5);
    });

    it("looks around from the scene camera's place, and back", async () => {
      const stage = await loaded();
      const camera = stage.transform(CAMERA);
      stage.lookAround(true);
      expect(stage.viewTransform()).toEqual(camera);
      stage.lookAround(false);
      expect(stage.viewTransform()).toEqual(camera);
    });

    it('stops listening when asked', async () => {
      const stage = await loaded();
      const stopEdit = stage.onEdit(() => {});
      const stopTap = stage.onTap(() => {});
      stopEdit();
      stopTap();
    });

    it('keeps edit mode and Look around across a load', async () => {
      const stage = await loaded();
      stage.editing(true);
      stage.lookAround(true);
      const view = stage.viewTransform();
      const moved = { ...SETUP.objects[0]!, transform: at(-2, 0, 0) };
      await stage.load({ ...SETUP, objects: [moved, SETUP.objects[1]!] });
      expect(stage.viewTransform()).toEqual(view);
      expect(stage.time()).toBe(0);
      expect(stage.transform(cat).position.x).toBeCloseTo(-2, 5);
    });

    it('poses an object without reloading, and refuses a joint it has not got', async () => {
      const stage = await loaded();
      const head = jointName('head');
      const headTurn = () =>
        (
          stage.answer({ kind: 'transform', object: { object: cat, joint: head }, at: 0 })
            .value as Transform
        ).rotation;
      const quarter = { x: 0, y: Math.SQRT1_2, z: 0, w: Math.SQRT1_2 };
      stage.setObject(cat, { joints: { [head]: quarter } });
      expect(Math.abs(headTurn().y)).toBeCloseTo(Math.SQRT1_2, 5);
      const before = stage.stateHash();
      expect(() => stage.setObject(cat, { joints: { [jointName('leftWing')]: quarter } })).toThrow(
        StageError,
      );
      expect(() =>
        stage.setObject(cat, { joints: { [head]: { x: 1, y: 1, z: 0, w: 0 } } }),
      ).toThrow(StageError);
      expect(() => stage.setObject(CAMERA, { joints: {} })).toThrow(StageError);
      expect(stage.stateHash()).toBe(before);
      // The whole pose is replaced: none is rest.
      stage.setObject(cat, { joints: {} });
      expect(Math.abs(headTurn().w)).toBeCloseTo(1, 5);
    });
  });
}
