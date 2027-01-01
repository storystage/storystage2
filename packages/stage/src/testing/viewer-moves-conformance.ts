/**
 * Moving things while a film plays (spec 23): every stage runs these. The fixture is `SETUP`: a cat
 * at x = -1 and a dog at x = 1, a metre tall and half a metre across, seen from 6 m back and 2 m up,
 * looking along +Z, so the picture's right is -X.
 */
import {
  CAMERA,
  IDENTITY,
  StageError,
  micros,
  objectId,
  type ObjectId,
  type SceneSetup,
  type StageEvent,
  type Transform,
} from '@storystage/story-api';
import { describe, expect, it } from 'vitest';
import type { Stage, ViewerStep } from '../contract.ts';
import { heading } from '../math.ts';
import { SETUP, cmd } from './conformance.ts';

const cat = objectId('cat');
const dog = objectId('dog');
const crate = objectId('crate');
const at = (x: number, y: number, z: number): Transform => ({ ...IDENTITY, position: { x, y, z } });
const close = (a: number, b: number) => expect(a).toBeCloseTo(b, 4);
const withCrate = (transform: Transform): SceneSetup => ({
  ...SETUP,
  objects: [...SETUP.objects, { id: crate, model: { standIn: 'crate' }, class: 'Prop', transform }],
});

export function describeViewerMovesContract(name: string, make: () => Stage | Promise<Stage>) {
  describe(`${name} lets the viewer move things (spec 23)`, () => {
    /** A stage playing `setup`, with what may be moved, and the events that matter here. */
    const playing = async (setup: SceneSetup = SETUP, objects: readonly ObjectId[] = [cat]) => {
      const stage = await make();
      await stage.load(setup);
      const events: StageEvent[] = [];
      stage.onEvent((e) => {
        if (e.kind === 'drag' || e.kind === 'dropped') events.push(e);
      });
      stage.watch([{ kind: 'viewerMove', objects }]);
      stage.seek(micros(1));
      const place = (id: ObjectId = cat) => stage.transform(id).position;
      const steps = (step: ViewerStep, times: number, big = false) => {
        for (let i = 0; i < times; i++) stage.viewer.step(step, big);
      };
      return { stage, viewer: stage.viewer, events, place, steps };
    };

    it('moves only what the program lists, and only once it is picked up', async () => {
      const { stage, viewer, place } = await playing();
      expect(viewer.movable().map((m) => m.object)).toEqual([cat]);
      expect(viewer.step('up')).toBe(false);
      expect(viewer.pickUp(dog)).toBe(false);
      expect(viewer.pickUp(cat)).toBe(true);
      expect(viewer.held()).toBe(cat);
      expect(viewer.step('up')).toBe(true);
      close(place().y, 0.1);
      expect(() => viewer.pickUp(objectId('owl'))).toThrow(StageError);
      // Two blocks add up; the camera can't be moved, whatever is asked for.
      stage.watch([
        { kind: 'viewerMove', objects: [cat, CAMERA] },
        { kind: 'viewerMove', objects: [dog, cat] },
      ]);
      expect(viewer.movable().map((m) => m.object)).toEqual([cat, dog]);
    });

    it('leaves out a marker, or a name that is not in the scene, and plays on (S6)', async () => {
      const setup = { ...SETUP, markers: [{ id: 'door', transform: at(0, 0, 0) }] };
      const { stage, viewer } = await playing(setup, [objectId('door'), cat, objectId('owl')]);
      const heard: number[] = [];
      viewer.onFrame((movable) => heard.push(movable.length));
      stage.seek(micros(2));
      expect(heard).toEqual([1]);
      expect(viewer.movable().map((m) => m.object)).toEqual([cat]);
    });

    it('steps the way each arrow points in the picture, 10 cm or 1 m', async () => {
      const { viewer, place, steps } = await playing();
      viewer.pickUp(cat);
      steps('left', 1);
      close(place().x, -0.9);
      steps('right', 2);
      close(place().x, -1.1);
      steps('away', 1, true);
      close(place().z, 1);
      steps('nearer', 5);
      close(place().z, 0.5);
      steps('up', 1, true);
      steps('down', 3);
      close(place().y, 0.7);
      close(place().x, -1.1);
    });

    it('goes by the camera as it is, looking along another way or straight down', async () => {
      const side = { ...at(6, 2, 0), rotation: { x: 0, y: -Math.SQRT1_2, z: 0, w: Math.SQRT1_2 } };
      const { viewer, place } = await playing({ ...SETUP, camera: { transform: side } });
      viewer.pickUp(cat);
      viewer.step('away');
      close(place().x, -1.1);
      close(place().z, 0);
      const above = { ...at(0, 8, 0), rotation: { x: Math.SQRT1_2, y: 0, z: 0, w: Math.SQRT1_2 } };
      const down = await playing({ ...SETUP, camera: { transform: above } });
      down.viewer.pickUp(cat);
      down.viewer.step('away');
      close(down.place().z, 0.1);
      down.viewer.step('left');
      close(down.place().x, -0.9);
    });

    it("turns an eighth, to the object's own left or right, where it stands", async () => {
      const { stage, viewer, steps } = await playing();
      viewer.pickUp(cat);
      steps('turnLeft', 1);
      const turn = () => heading(stage.transform(cat).rotation);
      close(turn(), 0.125);
      steps('turnRight', 3);
      close(turn(), -0.25);
      close(stage.transform(cat).position.x, -1);
    });

    it('stays on the ground and in the picture, going as far as it can', async () => {
      const { viewer, place, steps } = await playing();
      viewer.pickUp(cat);
      expect(viewer.step('down')).toBe(false);
      close(place().y, 0);
      steps('up', 1);
      expect(viewer.step('down', true)).toBe(false);
      close(place().y, 0);
      steps('left', 40, true);
      const far = place().x;
      expect(viewer.movable()[0]!.inPicture).toBe(true);
      expect(viewer.step('left')).toBe(false);
      close(place().x, far);
      expect(viewer.step('right')).toBe(true);
    });

    it('never goes further away than the scene is drawn', async () => {
      const { stage, viewer, steps } = await playing();
      viewer.pickUp(cat);
      steps('away', 270, true);
      expect(stage.transform(cat).position.z).toBeGreaterThan(245);
      expect(stage.transform(cat).position.z).toBeLessThan(251);
    });

    it('never pulls in what starts outside, and lets it come back', async () => {
      // Half in the ground, and off the picture's left.
      const { viewer, place } = await playing(withCrate(at(12, -0.5, 0)), [crate]);
      expect(viewer.movable()[0]).toMatchObject({ inPicture: false, badge: null });
      viewer.pickUp(crate);
      expect(viewer.step('down')).toBe(false);
      expect(viewer.step('left')).toBe(false);
      close(place(crate).x, 12);
      close(place(crate).y, -0.5);
      expect(viewer.step('right', true)).toBe(true);
      expect(viewer.step('up')).toBe(true);
      close(place(crate).x, 11);
      close(place(crate).y, -0.4);
    });

    it('goes under ground you can see into, such as the sea', async () => {
      const goesUnder = async (ground: string, groundOpacity?: number) => {
        const { viewer, place } = await playing({
          ...SETUP,
          backdrop: {
            fog: 0,
            ground: `storystage/Ground/${ground}` as never,
            ...(groundOpacity === undefined ? {} : { groundOpacity }),
          },
          camera: { transform: at(0, 1, -6) },
        });
        viewer.pickUp(cat);
        const went = viewer.step('down');
        close(place().y, went ? -0.1 : 0);
        return went;
      };
      expect(await goesUnder('ocean')).toBe(true);
      expect(await goesUnder('grass')).toBe(false);
      // As solid as the film has it, whatever that ground usually is.
      expect(await goesUnder('ocean', 1)).toBe(false);
      expect(await goesUnder('grass', 0.3)).toBe(true);
      expect(await goesUnder('grass', 0)).toBe(true);
      expect(await goesUnder('room', 0.3)).toBe(false);
    });

    it("stays inside a room's walls, turning as well", async () => {
      const long = { ...at(0, 0, 1), scale: { x: 0.5, y: 1, z: 12 } };
      const room = { ground: 'storystage/Ground/room' as never };
      const { stage, viewer, steps } = await playing(
        { ...withCrate(long), backdrop: room, camera: { transform: at(0, 1.5, -4.5) } },
        [cat, crate],
      );
      viewer.pickUp(cat);
      steps('away', 12, true);
      close(stage.transform(cat).position.z, 4.75);
      steps('up', 5, true);
      expect(stage.transform(cat).position.y).toBeLessThanOrEqual(2.0001);
      // Six metres long: turned across, its end would go through the side wall, so it's moved in.
      viewer.pickUp(crate);
      steps('left', 6, true);
      const before = stage.transform(crate).position.x;
      steps('turnLeft', 2);
      expect(stage.transform(crate).position.x).toBeLessThan(before - 0.4);
      close(stage.transform(crate).position.x, 2);
    });

    it('says when something first moves, and what it is dropped on', async () => {
      const { stage, viewer, events, steps } = await playing();
      viewer.pickUp(cat);
      expect(events).toEqual([]);
      steps('left', 16);
      expect(events).toEqual([{ kind: 'drag', object: cat, at: micros(1) }]);
      stage.seek(micros(2));
      viewer.putDown();
      expect(viewer.held()).toBeNull();
      expect(events[1]).toEqual({ kind: 'dropped', object: cat, onto: [dog], at: micros(2) });
      // Picked up and put down again without moving isn't a drop.
      viewer.pickUp(cat);
      viewer.putDown();
      expect(events).toHaveLength(2);
      // On nothing, nothing is sent.
      viewer.pickUp(cat);
      steps('right', 3, true);
      viewer.putDown();
      expect(events.map((e) => e.kind)).toEqual(['drag', 'dropped', 'drag']);
    });

    it('drops on what its middle is lined up with in the picture, nearest first, after what it touches', async () => {
      // The dog is 4 m behind the crate as the camera sees it, and the cat further still.
      const line = (z: number): Transform => at((z + 6) / 6, 0, z);
      const setup: SceneSetup = {
        ...withCrate(line(-2)),
        camera: { transform: at(0, 0.5, -6) },
        objects: [
          { ...SETUP.objects[0]!, transform: line(6) },
          { ...SETUP.objects[1]!, transform: line(2) },
          { id: crate, model: { standIn: 'crate' }, class: 'Prop', transform: line(-2) },
        ],
      };
      const { stage, viewer, events } = await playing(setup, [crate, cat]);
      const drop = (object: ObjectId) => {
        viewer.pickUp(object);
        viewer.step('up');
        viewer.step('down');
        viewer.putDown();
        const last = events.at(-1)!;
        return last.kind === 'dropped' ? last.onto : null;
      };
      expect(drop(crate)).toEqual([dog, cat]);
      // In front of it counts as well as behind.
      expect(drop(cat)).toEqual([dog, crate]);
      stage.schedule([cmd(1, 0, { object: dog, kind: 'opacity', to: 0 })]);
      stage.seek(micros(1.5));
      expect(drop(crate)).toEqual([cat]);
    });

    it('is never dropped on, put clear of, or placed by what rides on it (S6)', async () => {
      const rider = objectId('rider');
      const setup = withCrate(at(-1, 0, 2));
      const { stage, viewer, events, steps } = await playing({
        ...setup,
        objects: [
          ...setup.objects,
          { id: rider, model: { standIn: 'rider' }, class: 'Prop', transform: at(-1, 0.9, 2) },
        ],
      });
      // The rider is aboard the crate, and the crate is aboard the cat.
      stage.schedule([
        cmd(0, 0, { object: rider, kind: 'vehicle', vehicle: crate }),
        cmd(0, 0, { object: crate, kind: 'moveTo', target: { x: -1, y: 0.9, z: 0 } }),
        cmd(0, 0, { object: crate, kind: 'vehicle', vehicle: cat }),
      ]);
      stage.seek(micros(1));
      viewer.pickUp(cat);
      expect(viewer.where(cat)).toMatchObject({ nearest: { object: dog }, touching: [] });
      steps('right', 2);
      viewer.putDown();
      expect(events.map((e) => e.kind)).toEqual(['drag']);
      viewer.pickUp(cat);
      expect(viewer.putTouching(crate)).toBe(false);
      expect(viewer.putTouching(dog)).toBe(true);
      viewer.putDown();
      expect(events.at(-1)).toMatchObject({ kind: 'dropped', onto: [dog] });
    });

    it('puts it touching another, on the near side, as high as it stands', async () => {
      const { stage, viewer, events, place } = await playing();
      stage.schedule([cmd(0, 0, { object: dog, kind: 'moveTo', target: { x: 1, y: 0.4, z: 0 } })]);
      stage.seek(micros(1));
      viewer.pickUp(cat);
      expect(viewer.putTouching(dog)).toBe(true);
      close(place().y, 0.4);
      expect(place().x).toBeGreaterThan(0.45);
      expect(place().x).toBeLessThan(0.6);
      expect(viewer.where(cat).touching).toEqual([dog]);
      viewer.putDown();
      expect(events.at(-1)).toMatchObject({ kind: 'dropped', onto: [dog] });
      expect(viewer.putTouching(dog)).toBe(false);
    });

    it('touches nothing else when it is put touching one, if there is room', async () => {
      // A crate stands where the cat would go.
      const { viewer } = await playing(withCrate(at(0.45, 0, 0)));
      viewer.pickUp(cat);
      expect(viewer.putTouching(dog)).toBe(true);
      expect(viewer.where(cat).touching).toEqual([dog]);
    });

    it('says there is no room to put it by something out of the picture', async () => {
      const { viewer, place } = await playing(withCrate(at(40, 0, 0)));
      viewer.pickUp(cat);
      expect(viewer.putTouching(crate)).toBe(false);
      close(place().x, -1);
    });

    it('puts it back where it was before the viewer moved it, and that is no drop', async () => {
      const { stage, viewer, events, place, steps } = await playing();
      viewer.pickUp(cat);
      expect(viewer.putBack()).toBe(false);
      steps('left', 16);
      steps('turnLeft', 1);
      viewer.putDown();
      stage.seek(micros(2));
      // Later, after letting go, it's still the first place.
      viewer.pickUp(cat);
      steps('away', 2);
      expect(viewer.putBack()).toBe(true);
      close(place().x, -1);
      close(place().z, 0);
      close(heading(stage.transform(cat).rotation), 0);
      const said = events.length;
      viewer.putDown();
      expect(events).toHaveLength(said);
    });

    it('says once that something moved, however often it is moved and put back (S2)', async () => {
      const { viewer, events, steps } = await playing();
      viewer.pickUp(cat);
      steps('left', 2);
      viewer.putBack();
      steps('left', 16);
      viewer.putDown();
      expect(events.map((e) => e.kind)).toEqual(['drag', 'dropped']);
    });

    it('can be let go by whatever hears that it moved (S2)', async () => {
      const { stage, viewer, place, steps } = await playing();
      viewer.pickUp(cat);
      steps('left', 2);
      viewer.putDown();
      viewer.pickUp(cat);
      stage.onEvent((e) => {
        if (e.kind === 'drag') viewer.allow(false);
      });
      expect(viewer.putBack()).toBe(true);
      expect(viewer.held()).toBeNull();
      close(place().x, -1);
    });

    it('puts it back past a block at the very time it was moved, before or part-way (S2)', async () => {
      const { stage, viewer, place, steps } = await playing();
      const by = { x: 0, y: 0, z: 4 };
      stage.schedule([
        cmd(1, 0, { object: cat, kind: 'moveTo', target: { x: -2, y: 0, z: 0 } }),
        cmd(0, 2, { object: cat, kind: 'translate', by, space: 'scene' }),
      ]);
      const { z } = place();
      viewer.pickUp(cat);
      steps('left', 3);
      expect(viewer.putBack()).toBe(true);
      close(place().x, -2);
      close(place().z, z);
    });

    it('puts it back where a block last put it, if one has moved it since', async () => {
      const { stage, viewer, place, steps } = await playing();
      viewer.pickUp(cat);
      steps('away', 3);
      stage.schedule([cmd(2, 1, { object: cat, kind: 'moveTo', target: { x: -2, y: 0, z: 0 } })]);
      stage.seek(micros(4));
      expect(viewer.putBack()).toBe(false);
      steps('up', 2);
      expect(viewer.putBack()).toBe(true);
      close(place().x, -2);
      close(place().y, 0);
    });

    it('lets a block that is moving it carry on from where it is put', async () => {
      const { stage, viewer, place } = await playing();
      const by = { x: -2, y: 0, z: 0 };
      stage.schedule([
        {
          ...cmd(1, 2, { object: cat, kind: 'translate', by, space: 'scene' }),
          style: 'beginAndEndAbruptly',
        },
      ]);
      stage.seek(micros(2));
      close(place().x, -2);
      viewer.pickUp(cat);
      viewer.step('left', true);
      close(place().x, -1);
      stage.seek(micros(4));
      close(place().x, -2);
      // One that starts later goes where it says.
      stage.schedule([cmd(5, 1, { object: cat, kind: 'moveTo', target: dog })]);
      stage.seek(micros(6));
      close(place().x, 1);
    });

    it('answers questions about it, and the same moves give the same scene', async () => {
      const hash = async () => {
        const { stage, viewer, steps } = await playing();
        viewer.pickUp(cat);
        steps('left', 7);
        const answer = stage.answer({ kind: 'transform', object: cat, at: micros(1) } as never);
        expect(JSON.stringify(answer)).toContain('-0.3');
        stage.seek(micros(2));
        return stage.stateHash();
      };
      expect(await hash()).toBe(await hash());
    });

    it('keeps what rides on it, and leaves it riding on what carries it', async () => {
      const { stage, viewer, place, steps } = await playing(SETUP, [cat, dog]);
      stage.schedule([cmd(0, 0, { object: dog, kind: 'vehicle', vehicle: cat })]);
      stage.seek(micros(1));
      viewer.pickUp(cat);
      steps('away', 1, true);
      close(place(dog).z, 1);
      viewer.pickUp(dog);
      steps('up', 1, true);
      close(place(dog).y, 1);
      stage.schedule([cmd(2, 0, { object: cat, kind: 'moveTo', target: { x: -1, y: 0, z: 3 } })]);
      stage.seek(micros(3));
      close(place(dog).z, 3);
      // Back to its place aboard, wherever that has gone.
      expect(viewer.putBack()).toBe(true);
      close(place(dog).y, 0);
      close(place(dog).z, 3);
    });

    it('lets go when paused, hidden, reset or loaded, and none of those is a drop', async () => {
      const { stage, viewer, events, steps } = await playing(SETUP, [cat, dog]);
      const onDog = () => {
        expect(viewer.pickUp(cat)).toBe(true);
        steps('left', 16);
        steps('right', 1);
      };
      onDog();
      viewer.allow(false);
      expect(viewer.held()).toBeNull();
      expect(viewer.pickUp(cat)).toBe(false);
      expect(viewer.movable()).toHaveLength(2);
      viewer.allow(true);
      expect(viewer.held()).toBeNull();
      expect(viewer.pickUp(cat)).toBe(true);
      stage.schedule([cmd(1, 0.5, { object: cat, kind: 'opacity', to: 0 })]);
      stage.seek(micros(2));
      expect(viewer.held()).toBeNull();
      expect(viewer.movable().map((m) => m.object)).toEqual([dog]);
      expect(viewer.pickUp(cat)).toBe(false);
      stage.reset();
      onDog();
      stage.reset();
      expect(viewer.held()).toBeNull();
      close(stage.transform(cat).position.x, -1);
      onDog();
      await stage.load(SETUP);
      expect(viewer.held()).toBeNull();
      expect(viewer.movable()).toEqual([]);
      expect(events.filter((e) => e.kind === 'dropped')).toEqual([]);
    });

    it('drops it on Done after a pause, if it is still where the viewer left it (S5)', async () => {
      const { stage, viewer, events, steps } = await playing(SETUP, [cat, dog]);
      const drops = () => events.filter((e) => e.kind === 'dropped').length;
      const onDogThenPause = () => {
        viewer.pickUp(cat);
        steps('left', 16);
        viewer.allow(false);
        viewer.putDown();
        viewer.allow(true);
      };
      onDogThenPause();
      expect(drops()).toBe(0);
      viewer.putDown();
      expect(events.at(-1)).toMatchObject({ kind: 'dropped', object: cat, onto: [dog] });
      viewer.putDown();
      expect(drops()).toBe(1);
      // The same if it's picked up again first, but not once it's put back.
      stage.reset();
      onDogThenPause();
      viewer.pickUp(cat);
      viewer.putDown();
      expect(drops()).toBe(2);
      stage.reset();
      onDogThenPause();
      viewer.pickUp(cat);
      expect(viewer.putBack()).toBe(true);
      viewer.putDown();
      // Nor if another is picked up meanwhile, it starts again, or a block has moved it.
      stage.reset();
      onDogThenPause();
      viewer.pickUp(dog);
      viewer.putDown();
      viewer.putDown();
      onDogThenPause();
      stage.reset();
      viewer.putDown();
      onDogThenPause();
      stage.schedule([
        cmd(0, 0.5, {
          object: cat,
          kind: 'translate',
          by: { x: 0.01, y: 0, z: 0 },
          space: 'scene',
        }),
      ]);
      stage.seek(micros(2));
      viewer.putDown();
      expect(drops()).toBe(2);
    });

    it('gives the screen each badge at every seek, over the top of its object', async () => {
      const { stage, viewer } = await playing();
      const heard: unknown[] = [];
      const stop = viewer.onFrame((movable) => heard.push(movable));
      viewer.pickUp(cat);
      stage.seek(micros(2));
      expect(heard).toHaveLength(1);
      const [{ badge, held, inPicture }] = viewer.movable() as [
        ReturnType<typeof viewer.movable>[0],
      ];
      expect({ held, inPicture }).toEqual({ held: true, inPicture: true });
      // Right of the middle, and below it: the cat's top is a metre below the camera.
      expect(badge!.x).toBeGreaterThan(0.55);
      expect(badge!.x).toBeLessThan(0.75);
      close(badge!.y, 0.5 + 1 / 6 / Math.tan(0.25) / 2);
      stop();
      stage.seek(micros(3));
      expect(heard).toHaveLength(1);
    });

    it('keeps the badge of a close-up at the edge its top is past (S5)', async () => {
      const badge = async (camera: Transform) => {
        const { viewer } = await playing({ ...SETUP, camera: { transform: camera } });
        return viewer.movable()[0]!;
      };
      // Half a metre from the cat's face, level with its middle: its top is above the picture.
      const face = await badge(at(-1, 0.5, -0.75));
      expect(face.inPicture).toBe(true);
      close(face.badge!.x, 0.5);
      expect(face.badge!.y).toBe(0);
      // Looking down at its middle from close by, its top is behind the camera.
      const lean = Math.atan2(0.4, 0.2) / 2;
      const down = { x: Math.sin(lean), y: 0, z: 0, w: Math.cos(lean) };
      const over = await badge({ ...at(-1, 0.9, -0.2), rotation: down });
      expect(over.inPicture).toBe(true);
      close(over.badge!.x, 0.5);
      expect(over.badge!.y).toBe(0);
      // Its top in the picture and its middle below it: the badge is on its top.
      const top = await badge(at(-1, 1.1, -1.5));
      expect(top.inPicture).toBe(false);
      expect(top.badge!.y).toBeGreaterThan(0.5);
      // Neither in the picture: none.
      expect((await badge(at(-1, 5, -1.5))).badge).toBeNull();
    });

    it('lists what it can be put touching: not itself, its passengers, or what is hidden', async () => {
      const { stage, viewer } = await playing(withCrate(at(0, 0, 2)));
      expect(viewer.neighbours(cat)).toEqual([dog, crate]);
      stage.schedule([
        cmd(1, 0, { object: dog, kind: 'opacity', to: 0 }),
        cmd(2, 0, { object: crate, kind: 'vehicle', vehicle: cat }),
      ]);
      stage.seek(micros(1.5));
      expect(viewer.neighbours(cat)).toEqual([crate]);
      stage.seek(micros(2));
      expect(viewer.neighbours(cat)).toEqual([]);
      expect(viewer.neighbours(crate)).toEqual([cat]);
      expect(() => viewer.neighbours(objectId('owl'))).toThrow(StageError);
    });

    it('says where something is, from the nearest thing, as the camera sees it', async () => {
      const { viewer, steps } = await playing();
      expect(viewer.where(cat)).toEqual({
        inPicture: true,
        nearest: { object: dog, way: 'right' },
        touching: [],
      });
      viewer.pickUp(cat);
      steps('left', 2, true);
      steps('away', 1, true);
      expect(viewer.where(cat).nearest).toEqual({ object: dog, way: 'behind' });
      steps('nearer', 2, true);
      expect(viewer.where(cat).nearest!.way).toBe('inFront');
      steps('away', 1, true);
      steps('up', 1, true);
      expect(viewer.where(cat).nearest!.way).toBe('above');
      expect(() => viewer.where(objectId('owl'))).toThrow(StageError);
    });

    it("keeps the stage's own numbers out of a program's reach", async () => {
      const { stage } = await playing();
      const own = { ...cmd(1, 0, { object: cat, kind: 'opacity', to: 0 }), seq: 2 ** 52 };
      expect(() => stage.schedule([own])).toThrow(StageError);
    });
  });
}
