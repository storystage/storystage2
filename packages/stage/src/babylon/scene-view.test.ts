/**
 * The Babylon.js stage's scene view (07-ux section 7.2), through the pointer and keys as the
 * canvas's listeners give them. The contract itself is `describeEditableStageContract`, which
 * `stage.test.ts` runs. The fixture is `SETUP` on a 640 by 360 view: the cat's body is at
 * (437, 327), right of the middle, since +X is on the picture's left.
 */
import {
  CAMERA,
  IDENTITY,
  backstageId,
  objectId,
  type SceneSetup,
  type Transform,
  type Vec3,
} from '@storystage/story-api';
import { describe, expect, it, vi } from 'vitest';
import type { EditEvent, EditTarget, Picked } from '../contract.ts';
import { BACKDROP_TEMPLATES } from '../backdrops.ts';
import { toView } from '../editing.ts';
import { handlePlaces } from '../handles.ts';
import { add, heading, scale, sub, v } from '../math.ts';
import { SETUP } from '../testing/conformance.ts';
import { STAND_IN_BOX } from '../timeline.ts';
import { headlessEngine } from './headless.ts';
import { BabylonStage } from './stage.ts';

const cat = objectId('cat');
const dog = objectId('dog');
const CAT = { x: 437, y: 327 };
const at = (x: number, y: number, z: number): Transform => ({ ...IDENTITY, position: v(x, y, z) });

async function editing(setup: SceneSetup = SETUP) {
  const stage = new BabylonStage(headlessEngine());
  await stage.load(setup);
  stage.editing(true);
  const edits: EditEvent[] = [];
  const taps: Picked[] = [];
  stage.onEdit((e) => edits.push(e));
  stage.onTap((p) => taps.push(p));
  return { stage, edits, taps };
}

/** Where a point of the scene is on the view, through the scene's camera. */
function onView(stage: BabylonStage, p: { x: number; y: number; z: number }) {
  return toView(stage.viewTransform(), 0.5 / (2 * Math.PI), 640, 360, p)!;
}

describe("the Babylon.js stage's scene view", () => {
  it('drags the chosen object along the ground, and says where it put it', async () => {
    const { stage, edits } = await editing();
    stage.choose({ object: cat });
    expect(stage.pointerDown(CAT.x, CAT.y)).toBe(true);
    stage.pointerMove(CAT.x - 60, CAT.y);
    stage.pointerMove(CAT.x - 120, CAT.y);
    stage.pointerUp(CAT.x - 120, CAT.y);
    expect(edits.map((e) => e.final)).toEqual([false, false, true]);
    const put = edits.at(-1)!.transform;
    // Dragged left on the view, it goes to +X, along the ground.
    expect(put.position.x).toBeGreaterThan(-0.5);
    expect(put.position.y).toBe(0);
    // The set-up has it there at once.
    expect(stage.transform(cat)).toEqual(put);
  });

  it('drags it with the camera level with where it is taken hold of', async () => {
    // Half a metre up: the middle of the view is the middle of the cat.
    const cats = [{ ...SETUP.objects[0]!, transform: at(0, 0, 0) }];
    const camera = { transform: at(0, 0.5, -6) };
    const { stage, edits } = await editing({ ...SETUP, objects: cats, camera });
    stage.choose({ object: cat });
    stage.pointerDown(320, 180);
    stage.pointerMove(260, 180);
    const across = stage.transform(cat).position;
    expect(across.x).toBeGreaterThan(0.45);
    expect(across.z).toBeCloseTo(0, 6);
    stage.pointerMove(320, 160);
    const away = stage.transform(cat).position;
    expect(away.z).toBeGreaterThan(1);
    expect(away.z).toBeLessThan(6);
    stage.pointerUp(320, 160);
    expect(edits.at(-1)).toMatchObject({ final: true, transform: { position: { y: 0 } } });
  });

  it('moves a thing by any part of it, however small it is on the view (S5)', async () => {
    // A mug, 12 cm tall, 6 m off: smaller than the knob, which used to take every press.
    const mug = objectId('mug');
    const small = { ...at(0, 0, 0), scale: v(0.12, 0.12, 0.12) };
    const setup: SceneSetup = {
      ...SETUP,
      objects: [{ id: mug, model: { standIn: 'mug' }, class: 'Prop', transform: small }],
      markers: [{ id: 'far', transform: at(2, 0, 14) }],
    };
    const drag = async (target: EditTarget, x: number, y: number, finger = false) => {
      const { stage, edits } = await editing(setup);
      stage.choose(target);
      stage.pointerDown(x, y, { finger });
      stage.pointerMove(x - 20, y + 8);
      stage.pointerUp(x - 20, y + 8);
      const last = edits.at(-1)?.transform;
      const start = 'marker' in target ? at(2, 0, 14) : small;
      stage.dispose();
      if (!last) return 'nothing';
      if (last.scale.x !== start.scale.x) return 'resized';
      return last.position.x === start.position.x ? 'turned' : 'moved';
    };
    const { stage } = await editing(setup);
    const m = onView(stage, v(0, 0.06, 0));
    const f = onView(stage, v(2, 0, 14));
    stage.dispose();
    for (const [dx, dy] of [
      [0, 0],
      [4, 0],
      [0, -8],
      [-9, 9],
    ] as const) {
      expect(await drag({ object: mug }, m.x + dx, m.y + dy)).toBe('moved');
      expect(await drag({ marker: 'far' }, f.x + dx, f.y + dy)).toBe('moved');
    }
    // A finger's middle is seldom where it's meant to be.
    expect(await drag({ object: mug }, m.x + 18, m.y - 18, true)).toBe('moved');
    // Its handles are clear of it: the knob above, and the ring at each side.
    expect(await drag({ object: mug }, m.x, m.y - 28)).toBe('resized');
    expect(await drag({ object: mug }, m.x + 24, m.y)).toBe('turned');
    expect(await drag({ object: mug }, m.x, m.y - 44, true)).toBe('resized');
    expect(await drag({ marker: 'far' }, f.x + 24, f.y)).toBe('turned');
  });

  it('takes hold of a marker behind or inside an object, wherever it shows (S5)', async () => {
    const markers = [
      { id: 'mark', transform: at(-1, 0.7, 0) },
      { id: 'near', transform: at(-0.83, 0.92, -1) },
    ];
    const press = async (target: EditTarget | null, where: Vec3, across: number, all = markers) => {
      const { stage, edits, taps } = await editing({ ...SETUP, markers: all });
      stage.choose(target);
      const { x, y } = onView(stage, where);
      stage.pointerDown(x, y);
      if (across) stage.pointerMove(x + across, y);
      stage.pointerUp(x + across, y);
      stage.dispose();
      return { moved: edits.at(-1)?.target ?? null, tapped: taps.at(-1)?.target ?? null };
    };
    const mark = v(-1, 0.7, 0);
    const only = markers.slice(0, 1);
    // A tap where the marker shows chooses it, whether or not the cat is chosen already.
    expect((await press(null, mark, 0, only)).tapped).toEqual({ marker: 'mark' });
    expect((await press({ object: cat }, mark, 0, only)).tapped).toEqual({ marker: 'mark' });
    // A tap on the cat, clear of the marker, chooses the cat.
    expect((await press(null, v(-1, 0.96, -0.25), 0, only)).tapped).toEqual({ object: cat });
    // A drag moves whichever of them is chosen.
    expect((await press({ marker: 'mark' }, mark, -40, only)).moved).toEqual({ marker: 'mark' });
    expect((await press({ object: cat }, mark, -40, only)).moved).toEqual({ object: cat });
    // The chosen marker is held even where another is in front. A tap takes the one in front.
    expect((await press({ marker: 'mark' }, mark, -40)).moved).toEqual({ marker: 'mark' });
    expect((await press({ marker: 'mark' }, mark, 0)).tapped).toEqual({ marker: 'near' });
  });

  it('lifts it with Shift', async () => {
    const { stage, edits } = await editing();
    stage.choose({ object: cat });
    stage.pointerDown(CAT.x, CAT.y, { shift: true });
    stage.pointerMove(CAT.x, CAT.y - 40, { shift: true });
    stage.pointerUp(CAT.x, CAT.y - 40);
    const put = edits.at(-1)!.transform;
    expect(put.position.y).toBeGreaterThan(0.2);
    expect(put.position.x).toBeCloseTo(-1, 9);
  });

  it('turns it by its ring, and resizes it by its knob', async () => {
    const { stage, edits } = await editing();
    stage.choose({ object: cat });
    const view = {
      pose: stage.viewTransform(),
      lens: 0.5 / (2 * Math.PI),
      width: 640,
      height: 360,
    };
    const places = handlePlaces(STAND_IN_BOX, stage.transform(cat), true, view);
    const r = places.ring.radius;
    const front = onView(stage, v(-1, 0, -r));
    const side = onView(stage, v(-1 - r, 0, 0));
    stage.pointerDown(front.x, front.y);
    stage.pointerMove(side.x, side.y);
    stage.pointerUp(side.x, side.y);
    expect(Math.abs(heading(edits.at(-1)!.transform.rotation))).toBeCloseTo(0.25, 2);
    const knob = onView(stage, places.knob!);
    stage.pointerDown(knob.x, knob.y);
    stage.pointerMove(knob.x, knob.y - 30);
    stage.pointerUp(knob.x, knob.y - 30);
    const grown = edits.at(-1)!.transform.scale;
    expect(grown.x).toBeGreaterThan(1.2);
    expect(grown.x).toBeCloseTo(grown.y, 9);
  });

  it('reports a tap, with what was there, and a press on the chosen object as one', async () => {
    const { stage, taps, edits } = await editing();
    stage.pointerDown(CAT.x, CAT.y);
    stage.pointerUp(CAT.x + 2, CAT.y);
    expect(taps.map((p) => p.target)).toEqual([{ object: cat }]);
    stage.choose({ object: cat });
    stage.pointerDown(CAT.x, CAT.y);
    stage.pointerUp(CAT.x, CAT.y);
    stage.pointerDown(320, 5);
    stage.pointerUp(320, 5);
    expect(taps.map((p) => p.target)).toEqual([{ object: cat }, { object: cat }, null]);
    expect(edits).toEqual([]);
  });

  it('takes a tap on the ring or the knob for what else is there (S5)', async () => {
    const tapped = async (where: 'ring' | 'knob', there?: 'marker' | 'object') => {
      const view = {
        pose: SETUP.camera.transform,
        lens: 0.5 / (2 * Math.PI),
        width: 640,
        height: 360,
      };
      const places = handlePlaces(STAND_IN_BOX, SETUP.objects[0]!.transform, true, view);
      const spot = where === 'ring' ? v(-1, 0, -places.ring.radius) : places.knob!;
      // In front of the handle, on the way it's looked at.
      const from = view.pose.position;
      const { x, y, z } = add(from, scale(sub(spot, from), 0.85));
      const { stage, edits, taps } = await editing({
        ...SETUP,
        objects: [
          ...SETUP.objects,
          ...(there === 'object'
            ? [{ ...SETUP.objects[0]!, id: dog, transform: at(x, y - 0.5, z) }]
            : []),
        ],
        markers: there === 'marker' ? [{ id: 'mark', transform: at(x, y, z) }] : [],
      });
      stage.choose({ object: cat });
      const p = onView(stage, spot);
      stage.pointerDown(p.x, p.y);
      stage.pointerUp(p.x + 1, p.y);
      expect(edits).toEqual([]);
      stage.dispose();
      return taps.map((t) => t.target);
    };
    for (const where of ['ring', 'knob'] as const) {
      expect(await tapped(where, 'marker'), where).toEqual([{ marker: 'mark' }]);
      expect(await tapped(where, 'object'), where).toEqual([{ object: dog }]);
      // Over bare ground or the sky it stays chosen, and the ring over its own object says nothing.
      expect(await tapped(where), where).toEqual([]);
    }
  });

  it("puts an object handle's drag back on Esc, and reports nothing more (5.9)", async () => {
    const { stage, edits } = await editing();
    stage.choose({ object: cat });
    const start = stage.transform(cat);
    stage.pointerDown(CAT.x, CAT.y);
    stage.pointerMove(CAT.x - 60, CAT.y);
    expect(stage.transform(cat)).not.toEqual(start);
    const live = edits.length;
    expect(stage.cancelDrag()).toBe(true);
    expect(stage.transform(cat)).toEqual(start);
    stage.pointerUp(CAT.x - 60, CAT.y);
    expect(edits).toHaveLength(live);
    expect(edits.some((e) => e.final)).toBe(false);
    // With nothing being dragged, it does nothing, and says so.
    expect(stage.cancelDrag()).toBe(false);
    expect(stage.transform(cat)).toEqual(start);
  });

  it('puts it back to where the whole drag began, though Shift was pressed on the way', async () => {
    const { stage } = await editing();
    stage.choose({ object: cat });
    const start = stage.transform(cat);
    stage.pointerDown(CAT.x, CAT.y);
    stage.pointerMove(CAT.x - 60, CAT.y);
    stage.pointerMove(CAT.x - 60, CAT.y - 30, { shift: true });
    expect(stage.cancelDrag()).toBe(true);
    expect(stage.transform(cat)).toEqual(start);
  });

  it('leaves the pointer alone while neither editing nor looking around', async () => {
    const stage = new BabylonStage(headlessEngine());
    await stage.load(SETUP);
    expect(stage.pointerDown(CAT.x, CAT.y)).toBe(false);
    expect(stage.wheel(100)).toBe(false);
    expect(stage.viewKey('ArrowLeft')).toBe(false);
  });

  it('looks around by dragging, the wheel and the arrow keys, and never moves the camera', async () => {
    const stage = new BabylonStage(headlessEngine());
    await stage.load(SETUP);
    const camera = stage.transform(CAMERA);
    stage.lookAround(true);
    expect(stage.pointerDown(320, 180)).toBe(true);
    stage.pointerMove(420, 180);
    stage.pointerUp(420, 180);
    const dragged = stage.viewTransform();
    // Dragged right, the camera goes to its left, which is +X.
    expect(dragged.position.x).toBeGreaterThan(0);
    expect(stage.wheel(-300)).toBe(true);
    expect(stage.viewKey('ArrowUp')).toBe(true);
    expect(stage.viewKey('a')).toBe(false);
    expect(stage.viewTransform()).not.toEqual(dragged);
    expect(stage.transform(CAMERA)).toEqual(camera);
    stage.lookAround(false);
    expect(stage.viewTransform()).toEqual(camera);
  });

  it('steps for the buttons, as the keys do, only while looking around (owner, 24 Nov)', async () => {
    const stage = new BabylonStage(headlessEngine());
    await stage.load(SETUP);
    const camera = stage.transform(CAMERA);
    expect(stage.viewStep('circleLeft')).toBe(false);
    stage.lookAround(true);
    const steps = [
      'circleLeft',
      'circleRight',
      'riseAndLookDown',
      'dropAndLookUp',
      'zoomIn',
      'zoomOut',
      'panLeft',
      'panRight',
      'panUp',
      'panDown',
    ] as const;
    for (const step of steps) {
      const before = stage.viewTransform();
      expect(stage.viewStep(step)).toBe(true);
      expect(stage.viewTransform()).not.toEqual(before);
    }
    // A step and its key go the same way.
    const keyed = new BabylonStage(headlessEngine());
    await keyed.load(SETUP);
    keyed.lookAround(true);
    stage.lookAround(false);
    stage.lookAround(true);
    stage.viewStep('panLeft');
    keyed.viewKey('ArrowLeft', { shift: true });
    expect(keyed.viewTransform()).toEqual(stage.viewTransform());
    expect(stage.transform(CAMERA)).toEqual(camera);
  });

  it('pans by Shift and the arrows, a Shift-drag, a right-drag and two fingers', async () => {
    const stage = new BabylonStage(headlessEngine());
    await stage.load(SETUP);
    stage.lookAround(true);
    const start = stage.viewTransform();
    const turnedLike = (a: typeof start, b: typeof start) => expect(a.rotation).toEqual(b.rotation);
    expect(stage.viewKey('ArrowUp', { shift: true })).toBe(true);
    const keyed = stage.viewTransform();
    turnedLike(keyed, start);
    expect(keyed.position.y).toBeGreaterThan(start.position.y);
    // Dragged right with Shift, the camera slides to its left, which is +X, without turning.
    expect(stage.pointerDown(320, 180, { shift: true })).toBe(true);
    stage.pointerMove(420, 180, { shift: true });
    stage.pointerUp(420, 180);
    const shifted = stage.viewTransform();
    turnedLike(shifted, start);
    expect(shifted.position.x).toBeGreaterThan(keyed.position.x);
    expect(stage.pointerDown(320, 180, { button: 2 })).toBe(true);
    stage.pointerMove(220, 180);
    stage.pointerUp(220, 180);
    const right = stage.viewTransform();
    turnedLike(right, start);
    expect(right.position.x).toBeLessThan(shifted.position.x);
    // Two fingers moving together pan; they don't turn it.
    stage.pointerDown(300, 180, { id: 1 });
    stage.pointerDown(340, 180, { id: 2 });
    stage.pointerMove(300, 230, { id: 1 });
    stage.pointerMove(340, 230, { id: 2 });
    stage.pointerUp(300, 230, { id: 1 });
    stage.pointerUp(340, 230, { id: 2 });
    const fingers = stage.viewTransform();
    turnedLike(fingers, start);
    expect(fingers.position.y).toBeGreaterThan(right.position.y);
  });

  it('takes a right press only while looking around, and a press to pan chooses nothing', async () => {
    const { stage, taps } = await editing();
    expect(stage.pointerDown(CAT.x, CAT.y, { button: 2 })).toBe(false);
    stage.lookAround(true);
    expect(stage.pointerDown(CAT.x, CAT.y, { shift: true })).toBe(true);
    stage.pointerUp(CAT.x, CAT.y);
    expect(taps).toEqual([]);
  });

  it("says where a step would put the scene's camera, and changes nothing (Camera view)", async () => {
    const stage = new BabylonStage(headlessEngine());
    await stage.load(SETUP);
    const camera = stage.transform(CAMERA);
    // With no change, the camera is where it was: the orbit starts exactly at it.
    const { transform: left, around: pivot } = stage.steppedCamera('circleLeft');
    expect(left.position).not.toEqual(camera.position);
    expect(stage.transform(CAMERA)).toEqual(camera);
    // It's where the same step takes Look around's camera from the scene's camera.
    stage.lookAround(true);
    stage.viewStep('circleLeft');
    const around = stage.viewTransform();
    for (const k of ['x', 'y', 'z'] as const)
      expect(left.position[k]).toBeCloseTo(around.position[k], 9);
    expect(left.scale).toEqual(camera.scale);
    // Given back the point it went round, the next step goes round it again.
    const again = stage.steppedCamera('circleLeft', pivot).around;
    for (const k of ['x', 'y', 'z'] as const) expect(again[k]).toBeCloseTo(pivot[k], 9);
  });

  it('draws the outline, the handles and the markers only while editing', async () => {
    const withMarker = { ...SETUP, markers: [{ id: 'door', transform: at(0, 1, 0) }] };
    const stage = new BabylonStage(headlessEngine());
    await stage.load(withMarker);
    stage.choose({ object: cat });
    expect(stage.editMeshes()).toBe(0);
    stage.editing(true);
    // Twelve edges, the ring, the knob, and the marker with its nose.
    expect(stage.editMeshes()).toBe(16);
    await stage.renderFrame();
    expect(stage.editMeshes()).toBe(16);
    stage.choose(null);
    expect(stage.editMeshes()).toBe(2);
    stage.editing(false);
    expect(stage.editMeshes()).toBe(0);
  });

  it('draws nothing of a marker the view is inside, or that would fill it', async () => {
    const here = { ...SETUP, markers: [{ id: 'here', transform: SETUP.camera.transform }] };
    const stage = new BabylonStage(headlessEngine());
    await stage.load(here);
    stage.editing(true);
    // Chosen, as a marker just added is: no box, nose, outline or ring round the view.
    stage.choose({ marker: 'here' });
    expect(stage.editMeshes()).toBe(0);
    // Look around starts in the same place, and the marker shows once it has moved off.
    stage.lookAround(true);
    expect(stage.editMeshes()).toBe(0);
    for (let i = 0; i < 3; i++) stage.viewStep('zoomOut');
    expect(stage.editMeshes()).toBe(15);
    stage.lookAround(false);
    expect(stage.editMeshes()).toBe(0);
    // Straight ahead, half a metre off it fills the view, and a metre off it doesn't.
    stage.setMarker('here', at(0, 2, -5.5));
    expect(stage.editMeshes()).toBe(0);
    stage.setMarker('here', at(0, 2, -5));
    expect(stage.editMeshes()).toBe(15);
    stage.dispose();
  });

  it('hides only the marker the view is inside, and moves it once the view is off it', async () => {
    const markers = [
      { id: 'here', transform: SETUP.camera.transform },
      { id: 'door', transform: at(0, 1, 0) },
    ];
    const { stage, edits, taps } = await editing({ ...SETUP, markers });
    stage.choose({ marker: 'here' });
    // The other one's box and nose.
    expect(stage.editMeshes()).toBe(2);
    // A drag there doesn't take hold of the hidden one, though it's chosen.
    stage.pointerDown(320, 180);
    stage.pointerMove(400, 180);
    stage.pointerUp(400, 180);
    expect(edits).toEqual([]);
    // Off it and looking down a little, a tap finds it, and a drag moves it, as high as it was.
    stage.lookAround(true);
    for (let i = 0; i < 3; i++) stage.viewStep('zoomOut');
    for (let i = 0; i < 2; i++) stage.viewStep('riseAndLookDown');
    const { x, y } = onView(stage, SETUP.camera.transform.position);
    stage.pointerDown(x, y);
    stage.pointerUp(x, y);
    expect(taps.at(-1)!.target).toEqual({ marker: 'here' });
    stage.pointerDown(x, y);
    stage.pointerMove(x - 30, y);
    stage.pointerMove(x - 60, y);
    stage.pointerUp(x - 60, y);
    const last = edits.at(-1)!;
    expect(last).toMatchObject({ target: { marker: 'here' }, final: true });
    expect(last.transform.position.x).toBeGreaterThan(0.1);
    expect(last.transform.position.y).toBeCloseTo(2, 9);
    stage.dispose();
  });

  it('draws a small lamp for each light, which can be chosen and has no size (26.5)', async () => {
    const lamp = objectId('lamp');
    // Inside the cat, so only what's drawn over everything can be chosen there.
    const light: SceneSetup['objects'][number] = {
      id: lamp,
      model: { standIn: 'lamp' },
      class: 'Prop',
      transform: at(-1, 0.5, 0),
      light: { brightness: 0.5 },
    };
    const setup = { ...SETUP, objects: [...SETUP.objects, light] };
    const { stage } = await editing(setup);
    const { x, y } = onView(stage, v(-1, 0.5, 0));
    // A bulb and its rim.
    expect(stage.editMeshes()).toBe(2);
    expect(stage.pick(x, y).target).toEqual({ object: lamp });
    stage.choose({ object: lamp });
    // With twelve edges and the ring, but no knob.
    expect(stage.editMeshes()).toBe(15);
    stage.choose(null);
    stage.editing(false);
    // Out of the set-up, it isn't there to see.
    expect(stage.editMeshes()).toBe(0);
    expect(stage.pick(x, y).target).toEqual({ object: cat });
    expect(stage.inShot()).not.toContain(lamp);
    const clicked: unknown[] = [];
    stage.onEvent((e) => clicked.push(e));
    stage.watch([{ kind: 'view', objects: [lamp] }]);
    stage.seek(1000 as never);
    expect(clicked).toEqual([]);
    // Its values change without the scene being built again.
    const inside = stage as unknown as { scene: { lights: { range?: number }[] } };
    const { scene } = inside;
    await stage.load({ ...setup, objects: [...SETUP.objects, { ...light, light: { reach: 9 } }] });
    expect(inside.scene).toBe(scene);
    expect(scene.lights).toHaveLength(6);
    expect(scene.lights.at(-1)!.range).toBe(9);
  });

  it('waits for shadow patches as they will be drawn, at low quality', async () => {
    // Fitted only later, a patch wasn't ready for the first picture on a graphics card that
    // prepares shaders in the background. Software drawing never shows it, so look as it waits.
    const stage = new BabylonStage(headlessEngine(), { quality: 'low' });
    const { backdrop } = BACKDROP_TEMPLATES.find((t) => t.id === 'grass')!;
    const loading = stage.load({ ...SETUP, backdrop });
    const inside = stage as unknown as {
      scene: { getMeshByName(name: string): { visibility: number } | null } | null;
    };
    await vi.waitFor(() => {
      const patch = inside.scene?.getMeshByName('cat shadow');
      expect(patch?.visibility).toBeGreaterThan(0);
      expect(patch?.visibility).toBeLessThan(1);
    });
    stage.dispose();
    await loading;
  });

  it('keeps the scene when a load changes only places, paint and fading', async () => {
    const stage = new BabylonStage(headlessEngine());
    await stage.load(SETUP);
    const before = stage.measure();
    const scene = (stage as unknown as { scene: unknown }).scene;
    const moved = { ...SETUP.objects[0]!, transform: at(-2, 0, 0), paint: 'red', opacity: 0.5 };
    await stage.load({ ...SETUP, objects: [moved, SETUP.objects[1]!] });
    expect((stage as unknown as { scene: unknown }).scene).toBe(scene);
    expect(stage.transform(cat).position.x).toBe(-2);
    expect(stage.measure()).toEqual(before);
    // Another model is another scene.
    const owl = { ...moved, model: backstageId('Flyer/Owl') };
    await stage.load({ ...SETUP, objects: [owl, SETUP.objects[1]!] });
    expect((stage as unknown as { scene: unknown }).scene).not.toBe(scene);
  });
});
