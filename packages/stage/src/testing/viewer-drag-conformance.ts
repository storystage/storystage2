/**
 * Dragging with a mouse or a finger while a film plays (spec 23, section 3): every stage runs these.
 * The cat and the dog of `SETUP`, each a metre tall and half a metre across, are seen from above, so
 * a drag along the ground is exactly under the pointer.
 */
import {
  CAMERA,
  IDENTITY,
  micros,
  objectId,
  type ObjectId,
  type SceneSetup,
  type StageEvent,
  type Transform,
} from '@storystage/story-api';
import { describe, expect, it } from 'vitest';
import { ROOM_INSIDE } from '../backdrops.ts';
import type { Stage } from '../contract.ts';
import { heading } from '../math.ts';
import type { ViewerMover } from '../viewer-moves.ts';
import { SETUP, cmd } from './conformance.ts';

const cat = objectId('cat');
const dog = objectId('dog');
const crate = objectId('crate');
const at = (x: number, y: number, z: number): Transform => ({ ...IDENTITY, position: { x, y, z } });
const close = (a: number, b: number, digits = 4) => expect(a).toBeCloseTo(b, digits);
/** A camera looking `degrees` below level. */
const down = (degrees: number, t: Transform): Transform => {
  const half = (degrees * Math.PI) / 360;
  return { ...t, rotation: { x: Math.sin(half), y: 0, z: 0, w: Math.cos(half) } };
};
const ABOVE: SceneSetup = { ...SETUP, camera: { transform: down(45, at(0, 6, -6)) } };
const withCrate = (transform: Transform, size?: { x: number; y: number; z: number }) => ({
  ...ABOVE,
  objects: [
    ...ABOVE.objects,
    { id: crate, model: { standIn: 'crate', size }, class: 'Prop' as const, transform },
  ],
});

/** A stage whose own part for the viewer's moves takes the pointer, as both of ours do. */
export type DraggableStage = Stage & { readonly viewer: ViewerMover };

export function describeViewerDragContract(
  name: string,
  make: () => DraggableStage | Promise<DraggableStage>,
) {
  describe(`${name} lets the viewer drag things (spec 23)`, () => {
    const playing = async (setup: SceneSetup = ABOVE, objects: readonly ObjectId[] = [cat]) => {
      const stage = await make();
      await stage.load(setup);
      const events: StageEvent[] = [];
      stage.onEvent((e) => {
        if (e.kind === 'drag' || e.kind === 'dropped') events.push(e);
      });
      stage.watch([{ kind: 'viewerMove', objects }]);
      let now = 1;
      stage.seek(micros(now));
      const { viewer } = stage;
      const frame = () => stage.seek(micros((now += 1 / 60)));
      const place = (id: ObjectId = cat) => stage.transform(id).position;
      const middle = (id: ObjectId = cat) => viewer.middle(id)!;
      /** Presses on an object's middle and moves by that many pixels, one frame for each 10. */
      const drag = (id: ObjectId, x: number, y: number, keys = {}) => {
        const from = middle(id);
        expect(viewer.pointerDown(from.x, from.y, keys)).toBe(true);
        const steps = Math.ceil(Math.hypot(x, y) / 10);
        for (let i = 1; i <= steps; i++) {
          viewer.pointerMove(from.x + (x * i) / steps, from.y + (y * i) / steps, keys);
          frame();
        }
        return { x: from.x + x, y: from.y + y };
      };
      return { stage, viewer, events, frame, place, middle, drag };
    };

    it('slides it along the ground under the pointer, at its own height', async () => {
      const { viewer, events, place, middle, drag } = await playing();
      const to = drag(cat, 120, -40);
      expect(viewer.held()).toBe(cat);
      expect(place().y).toBe(0);
      close(middle().x, to.x, 6);
      close(middle().y, to.y, 6);
      // To the right in the picture is -X, and up is away.
      expect(place().x).toBeLessThan(-2);
      expect(place().z).toBeGreaterThan(0.5);
      expect(viewer.pointerUp()).toBe(true);
      expect(viewer.held()).toBeNull();
      expect(events.map((e) => e.kind)).toEqual(['drag']);
    });

    it('brings a tall thing nearer as it goes down, though its middle is over the camera', async () => {
      const size = { x: 0.5, y: 8, z: 0.5 };
      const setup = {
        ...withCrate(at(0, 0, 6), size),
        camera: { transform: down(-10, at(0, 1.6, -6)) },
      };
      for (const [y, nearer] of [
        [30, true],
        [-30, false],
      ] as const) {
        const { place, middle, drag } = await playing(setup, [crate]);
        expect(middle(crate).y).toBeGreaterThan(0);
        drag(crate, 0, y);
        if (nearer) expect(place(crate).z).toBeLessThan(5.5);
        else expect(place(crate).z).toBeGreaterThan(6.5);
        expect(place(crate).y).toBe(0);
        // From 12 m away, by about half as much again, or a third less, for a twelfth of the picture.
        expect(place(crate).z + 6).toBeGreaterThan(7.5);
        expect(place(crate).z + 6).toBeLessThan(19);
      }
    });

    it('brings something wholly overhead nearer as it goes up', async () => {
      const setup = {
        ...withCrate(at(0, 4, 0), { x: 1, y: 1, z: 1 }),
        camera: { transform: down(-20, at(0, 1.6, -6)) },
      };
      const { place, middle, drag } = await playing(setup, [crate]);
      const to = drag(crate, 0, -30);
      expect(place(crate).z).toBeLessThan(-0.3);
      close(middle(crate).y, to.y, 6);
    });

    it('is still a click until it has gone 6 pixels, or 12 with a finger', async () => {
      for (const [finger, slop] of [
        [false, 6],
        [true, 12],
      ] as const) {
        const { viewer, events, frame, place, middle } = await playing();
        const { x, y } = middle();
        viewer.pointerDown(x, y, { finger });
        viewer.pointerMove(x + slop - 1, y, { finger });
        frame();
        expect(place().x).toBe(-1);
        expect(viewer.held()).toBeNull();
        expect(viewer.pointerUp()).toBe(false);
        viewer.pointerDown(x, y, { finger });
        viewer.pointerMove(x + slop, y, { finger });
        frame();
        expect(viewer.held()).toBe(cat);
        expect(viewer.pointerUp()).toBe(true);
        expect(events.map((e) => e.kind)).toEqual(['drag']);
      }
    });

    it('moves it even if it is let go before a frame, and drops it on what is there', async () => {
      const { viewer, events, middle } = await playing();
      const from = middle(cat);
      const to = middle(dog);
      viewer.pointerDown(from.x, from.y);
      viewer.pointerMove(to.x, to.y);
      expect(viewer.pointerUp()).toBe(true);
      close(middle(cat).x, to.x, 6);
      expect(events).toMatchObject([
        { kind: 'drag', object: cat },
        { kind: 'dropped', object: cat, onto: [dog] },
      ]);
    });

    it('takes no hold of a marker, and drops nothing on one', async () => {
      // One on its own, and one where the cat is let go. Each is asked for as well as the cat.
      const [alone, under] = [objectId('alone'), objectId('under')];
      const markers = [
        { id: alone, transform: at(1, 0.5, 2) },
        { id: under, transform: at(-1, 0.5, 1) },
      ];
      const { viewer, events, frame, place, middle } = await playing({ ...ABOVE, markers }, [
        ...[alone, under, cat],
      ]);
      const spot = await playing(withCrate(at(1, 0, 2)), [crate]);
      const there = spot.middle(crate);
      expect(viewer.pointerDown(there.x, there.y)).toBe(false);
      expect(viewer.neighbours(cat)).toEqual([dog]);
      const from = middle();
      const moved = { ...ABOVE.objects[0]!, transform: at(-1, 0, 1) };
      const to = (await playing({ ...ABOVE, objects: [moved] })).middle();
      viewer.pointerDown(from.x, from.y);
      viewer.pointerMove(to.x, to.y);
      frame();
      viewer.pointerUp();
      close(place().z, 1, 1);
      // It moved, and was dropped on nothing.
      expect(events).toMatchObject([{ kind: 'drag', object: cat }]);
    });

    it('drops a small thing on a big one it has slid behind, before what is further in front', async () => {
      // Along the ground, over the middle of the crate in the picture, the pin is behind it. A
      // pole stands nearer the camera, in line with them both.
      const pin = objectId('pin');
      const pole = objectId('pole');
      const prop = (id: ObjectId, size: { x: number; y: number; z: number }, t: Transform) => ({
        ...{ id, model: { standIn: id, size }, class: 'Prop' as const, transform: t },
      });
      const { viewer, events, frame, middle, drag } = await playing(
        {
          ...ABOVE,
          objects: [
            prop(pin, { x: 0.1, y: 0.05, z: 0.05 }, at(2, 0, 0)),
            prop(crate, { x: 1, y: 1, z: 0.8 }, at(-1, 0, 0)),
            prop(pole, { x: 1, y: 3, z: 0.2 }, at(-0.8, 0, -2)),
          ],
        },
        [pin],
      );
      const to = middle(crate);
      expect(viewer.movable()[0]).toMatchObject({ dragged: false, outOfSight: false });
      drag(pin, 20, 0);
      expect(viewer.movable()[0]).toMatchObject({ dragged: true, outOfSight: false });
      viewer.pointerMove(to.x, to.y);
      frame();
      expect(viewer.where(pin).touching).toEqual([]);
      // Behind them both, so its badge is all there is to see.
      expect(viewer.movable()[0]).toMatchObject({ held: true, dragged: true, outOfSight: true });
      viewer.pointerUp();
      expect(events.at(-1)).toMatchObject({ kind: 'dropped', object: pin, onto: [crate, pole] });
      // Let go, or held by the strip, it isn't dragged, and nobody asks what's in front of it.
      const still = { dragged: false, outOfSight: false };
      expect(viewer.movable()[0]).toMatchObject({ held: false, ...still });
      viewer.pickUp(pin);
      expect(viewer.movable()[0]).toMatchObject({ held: true, ...still });
    });

    it('goes up and down with Shift, and turns with Ctrl, changing part-way', async () => {
      const { stage, viewer, frame, place, middle } = await playing();
      const { x, y } = middle();
      viewer.pointerDown(x, y);
      viewer.pointerMove(x, y - 60, { shift: true });
      frame();
      const { y: up } = place();
      expect(up).toBeGreaterThan(0.5);
      close(place().x, -1);
      close(place().z, 0);
      // Letting go of Shift leaves it at that height, and doesn't make it jump.
      viewer.pointerMove(x, y - 60);
      frame();
      close(place().y, up);
      close(place().z, 0);
      viewer.pointerMove(x + 50, y - 60);
      frame();
      close(place().y, up);
      const along = place().x;
      expect(along).toBeLessThan(-1.2);
      // A quarter of the picture is a quarter of a turn, the near side going with the pointer.
      viewer.pointerMove(x + 50, y - 60, { ctrl: true });
      viewer.pointerMove(x + 50 + 160, y - 60, { ctrl: true });
      frame();
      close(place().x, along);
      close(heading(stage.transform(cat).rotation), 0.25);
      // Down stops at the ground.
      viewer.pointerMove(x + 210, y - 60, { shift: true });
      viewer.pointerMove(x + 210, y + 300, { shift: true });
      frame();
      close(place().y, 0);
    });

    it('picks up what is right there first, then the nearest middle within 22 pixels', async () => {
      const tiny = { x: 0.05, y: 0.05, z: 0.05 };
      const { viewer, middle, frame } = await playing(withCrate(at(0, 0, 0), tiny), [cat, crate]);
      const c = middle(crate);
      const holds = (x: number, y: number) => {
        const took = viewer.pointerDown(x, y);
        viewer.pointerMove(x, y + 30);
        frame();
        const held = viewer.held();
        viewer.pointerCancel();
        if (held) {
          viewer.pickUp(held);
          viewer.putBack();
          viewer.putDown();
        }
        return took ? held : null;
      };
      expect(holds(c.x, c.y)).toBe(crate);
      expect(holds(c.x + 21, c.y)).toBe(crate);
      expect(holds(c.x, c.y - 23)).toBeNull();
      // The crate beside the cat's leg: on the cat is the cat, however near the crate's middle is.
      const near = await playing(withCrate(at(-0.7, 0, -0.1), tiny), [crate, cat]);
      const k = near.middle(crate);
      const cx = near.middle(cat).x;
      const towards = Math.sign(cx - k.x);
      let x = k.x;
      while (Math.abs(x - k.x) < 21) {
        x += towards;
        if (near.viewer.pointerDown(x, k.y)) {
          near.viewer.pointerMove(x, k.y + 30);
          const held = near.viewer.held();
          near.viewer.pointerCancel();
          if (held === cat) return;
          expect(held).toBe(crate);
        }
      }
      throw new Error('never came to the cat');
    });

    it('takes no hold of what cannot be moved, or is hidden', async () => {
      const { stage, viewer, frame, middle } = await playing(ABOVE, [cat]);
      const d = middle(dog);
      expect(viewer.pointerDown(d.x, d.y)).toBe(false);
      expect(viewer.pointerDown(10, 10)).toBe(false);
      stage.schedule([cmd(1, 0, { object: cat, kind: 'opacity', to: 0 })]);
      frame();
      const c = middle(cat);
      expect(viewer.pointerDown(c.x, c.y)).toBe(false);
      viewer.pointerMove(c.x, c.y);
      frame();
      expect(viewer.hand()).toBeNull();
    });

    it('keeps its middle in the picture, sliding along the edge', async () => {
      const { viewer, place, middle, frame, drag } = await playing();
      drag(cat, 900, 0);
      close(middle().x, 640, 2);
      const { z } = place();
      const { x, y } = middle();
      viewer.pointerMove(x + 400, y - 60);
      frame();
      expect(place().z).toBeGreaterThan(z + 0.5);
      expect(viewer.movable()[0]!.inPicture).toBe(true);
    });

    it('never creeps past a limit, however long it is pushed against it', async () => {
      const { viewer, frame, middle, place } = await playing();
      const { x, y } = middle();
      viewer.pointerDown(x, y);
      for (let i = 0; i < 600; i++) {
        viewer.pointerMove(x + 300, y + 100 + (i % 3), { shift: i % 2 === 0 });
        frame();
      }
      expect(place().y).toBeGreaterThan(-2e-6);
    });

    it('slides along a wall of the Room, and never through it', async () => {
      const setup = {
        ...withCrate(at(-4, 0, 0)),
        backdrop: { ground: 'storystage/Ground/room' as never },
      };
      const camera = { transform: down(25, at(-3, 2.4, -4.5)) };
      const stage = await playing({ ...setup, camera }, [crate]);
      const { viewer, frame } = stage;
      const place = () => stage.place(crate);
      const { x, y } = stage.middle(crate);
      viewer.pointerDown(x, y);
      viewer.pointerMove(x + 200, y);
      frame();
      // It's half a metre across, so its side is at the wall.
      close(place().x, ROOM_INSIDE.min.x + 0.25);
      const { z } = place();
      viewer.pointerMove(x + 200, y - 30);
      frame();
      close(place().x, ROOM_INSIDE.min.x + 0.25);
      expect(place().z).toBeGreaterThan(z + 0.3);
    });

    it('never sends it far when the camera looks along its level', async () => {
      // Up is away while the camera is above its foot, though at 0.4 m it's below its middle.
      for (const height of [0.6, 0.5, 0.4]) {
        const setup = { ...SETUP, camera: { transform: at(0, height, -6) } };
        const { viewer, place, frame, middle } = await playing(setup);
        const { x, y } = middle();
        viewer.pointerDown(x, y);
        const away = () => place().z + 6;
        let last = away();
        for (let i = 1; i <= 60; i++) {
          viewer.pointerMove(x, y - i);
          frame();
          // It moves off once it has gone 6 pixels, so that first time by six of them.
          expect(away() / last).toBeLessThan(i === 6 ? 1.2 : 1.03);
          last = away();
        }
        expect(last).toBeGreaterThan(7);
        expect(last).toBeLessThan(6 * 6);
        viewer.pointerMove(x, y);
        frame();
        close(place().z, 0);
        // Straight across, it stays as far ahead, whatever the camera's height.
        viewer.pointerMove(x - 200, y);
        frame();
        close(place().z, 0);
        expect(place().x).toBeGreaterThan(0.5);
      }
    });

    it('holds it against a block, which carries on from where it is let go', async () => {
      const { stage, viewer, frame, place, middle } = await playing();
      const by = { x: 0, y: 0, z: 3 };
      stage.schedule([cmd(1, 2, { object: cat, kind: 'translate', by, space: 'scene' })]);
      const { x, y } = middle();
      viewer.pointerDown(x, y);
      viewer.pointerMove(x + 40, y);
      frame();
      const held = place();
      for (let i = 0; i < 59; i++) frame();
      close(place().z, held.z);
      close(place().x, held.x);
      viewer.pointerUp();
      for (let i = 0; i < 90; i++) frame();
      // It had half of its move still to do.
      close(place().z, held.z + 1.5, 1);
      close(place().x, held.x);
    });

    it('lets go for a pause or when it is hidden, which is not a drop or a click', async () => {
      const paused = await playing();
      const to = paused.middle(dog);
      paused.drag(cat, to.x - paused.middle().x, 0);
      paused.viewer.allow(false);
      expect(paused.viewer.hand()).toBeNull();
      const { x } = paused.place();
      paused.viewer.pointerMove(200, 200);
      paused.viewer.allow(true);
      paused.frame();
      expect(paused.place().x).toBe(x);
      expect(paused.viewer.pointerUp()).toBe(true);
      expect(paused.events.map((e) => e.kind)).toEqual(['drag']);

      const hidden = await playing();
      hidden.drag(cat, to.x - hidden.middle().x, 0);
      hidden.stage.schedule([
        cmd(hidden.stage.time() / 1e6, 0, { object: cat, kind: 'opacity', to: 0 }),
      ]);
      hidden.frame();
      expect(hidden.viewer.held()).toBeNull();
      expect(hidden.viewer.pointerUp()).toBe(true);
      expect(hidden.events.map((e) => e.kind)).toEqual(['drag']);

      const left = await playing();
      left.drag(cat, to.x - left.middle().x, 0);
      left.viewer.pointerCancel();
      expect(left.viewer.held()).toBeNull();
      expect(left.events.map((e) => e.kind)).toEqual(['drag']);
    });

    it('hears no click from a drag the window was left during, and can start another', async () => {
      const { viewer, events, frame, middle, drag } = await playing();
      drag(cat, 40, 0);
      viewer.windowLeft();
      expect(viewer.held()).toBeNull();
      expect(viewer.hand()).not.toBe('closed');
      expect(viewer.pointerUp()).toBe(true);
      // Or the button came up over another window, and the page never heard.
      drag(cat, 40, 0);
      viewer.windowLeft();
      const { x, y } = middle();
      viewer.pointerMove(x, y);
      frame();
      expect(viewer.hand()).toBe('open');
      drag(cat, 20, 0);
      expect(viewer.held()).toBe(cat);
      expect(events.map((e) => e.kind)).toEqual(['drag', 'drag', 'drag']);
    });

    it('forgets a press when the scene changes or starts again', async () => {
      const { stage, viewer, frame, place, drag } = await playing();
      drag(cat, 60, 0);
      stage.reset();
      stage.seek(micros(0));
      viewer.pointerMove(400, 200);
      frame();
      expect(place().x).toBe(-1);
      viewer.pointerUp();
      drag(cat, 60, 0);
      await stage.load(ABOVE);
      viewer.pointerMove(400, 200);
      frame();
      expect(place().x).toBe(-1);
      expect(viewer.held()).toBeNull();
    });

    it('moves one thing at a time: a second finger does nothing', async () => {
      const { viewer, frame, place, middle, drag } = await playing(ABOVE, [cat, dog]);
      drag(cat, 40, 0, { id: 1, finger: true });
      const d = middle(dog);
      const { x } = place(cat);
      expect(viewer.pointerDown(d.x, d.y, { id: 2, finger: true })).toBe(false);
      viewer.pointerMove(d.x + 80, d.y, { id: 2, finger: true });
      frame();
      expect(place(dog).x).toBe(1);
      expect(place(cat).x).toBe(x);
      expect(viewer.pointerUp(2)).toBe(false);
      expect(viewer.held()).toBe(cat);
    });

    it('stays under the pointer while a block moves the camera', async () => {
      const { stage, frame, place, middle, drag } = await playing();
      const to = drag(cat, 60, 20);
      const before = place().x;
      const by = { x: 2, y: 1, z: 0 };
      const start = stage.time() / 1e6;
      stage.schedule([cmd(start, 1, { object: CAMERA, kind: 'translate', by, space: 'scene' })]);
      for (let i = 0; i < 70; i++) frame();
      close(middle().x, to.x, 3);
      close(middle().y, to.y, 3);
      expect(place().y).toBe(0);
      expect(place().x).toBeGreaterThan(before + 1);
    });

    it('does not run away with a camera that rides on it, or one along its level', async () => {
      const { stage, viewer, frame, place } = await playing();
      stage.schedule([cmd(1, 0, { object: CAMERA, kind: 'vehicle', vehicle: cat })]);
      frame();
      const m = viewer.middle(cat)!;
      viewer.pointerDown(m.x, m.y);
      viewer.pointerMove(m.x + 40, m.y);
      frame();
      const { x } = place();
      expect(x).toBeLessThan(-1.1);
      for (let i = 0; i < 30; i++) frame();
      close(place().x, x);

      const low = await playing({ ...SETUP, camera: { transform: at(0, 0.6, -6) } });
      low.drag(cat, 30, 0);
      const there = low.place();
      const start = low.stage.time() / 1e6;
      const by = { x: 0, y: 0.4, z: 0 };
      low.stage.schedule([
        cmd(start, 1, { object: CAMERA, kind: 'translate', by, space: 'scene' }),
      ]);
      for (let i = 0; i < 70; i++) low.frame();
      close(low.place().z, there.z);
      close(low.place().x, there.x);
    });

    it('says what the mouse is over, only when that changes, and never for a finger', async () => {
      const { viewer, frame, middle } = await playing(ABOVE, [cat, dog]);
      const over: (ObjectId | null)[] = [];
      viewer.onHover((object) => over.push(object));
      const c = middle(cat);
      const d = middle(dog);
      for (const x of [c.x, c.x + 1, c.x + 2]) viewer.pointerMove(x, c.y);
      frame();
      frame();
      expect(over).toEqual([cat]);
      expect(viewer.hand()).toBe('open');
      viewer.pointerMove(d.x, d.y);
      frame();
      viewer.pointerMove(10, 10);
      frame();
      expect(over).toEqual([cat, dog, null]);
      expect(viewer.hand()).toBeNull();
      viewer.pointerMove(c.x, c.y);
      frame();
      viewer.pointerDown(c.x, c.y);
      expect(viewer.hand()).toBe('closed');
      viewer.pointerMove(d.x, d.y);
      frame();
      viewer.pointerLeave();
      frame();
      expect(over).toEqual([cat, dog, null, cat]);
      viewer.pointerUp();
      frame();
      viewer.pointerMove(c.x, c.y, { finger: true });
      frame();
      // Nor for a tap, however long it's held.
      const now = middle(cat);
      viewer.pointerDown(now.x, now.y, { finger: true });
      frame();
      viewer.pointerUp();
      frame();
      expect(over).toEqual([cat, dog, null, cat, null]);
      viewer.pointerMove(middle(dog).x, middle(dog).y);
      frame();
      viewer.allow(false);
      expect(over.at(-1)).toBeNull();
      expect(viewer.hand()).toBeNull();
    });
  });
}
