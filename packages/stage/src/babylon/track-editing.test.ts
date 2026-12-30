/** Changing a track on the picture (spec 24, section 6), through the pointer, on the real stage. */
import { objectId, type SceneSetup, type TrackSetup, type Vec3 } from '@storystage/story-api';
import { describe, expect, it } from 'vitest';
import type { EditTarget, Picked, TrackEvent } from '../contract.ts';
import { toView } from '../editing.ts';
import { v } from '../math.ts';
import { SETUP } from '../testing/conformance.ts';
import { placeAfter, TRACK_EDIT_LIMITS } from '../track.ts';
import { headlessEngine } from './headless.ts';
import { BabylonStage } from './stage.ts';

const LINE: TrackSetup = {
  id: 'line',
  looped: false,
  points: [-2, 0, 2].map((x) => ({ position: v(x, 0, 3) })),
};
const onView = (p: Vec3) => toView(SETUP.camera.transform, 0.5 / (2 * Math.PI), 640, 360, p)!;
/** On the line, between a point and a plus. */
const ON_LINE = v(0.45, 0, 3);

async function editing(
  chosen: EditTarget | null = { track: 'line' },
  track = LINE,
  more: Partial<SceneSetup> = {},
) {
  const stage = new BabylonStage(headlessEngine());
  await stage.load({ ...SETUP, objects: [], tracks: [track], ...more });
  stage.editing(true);
  stage.choose(chosen);
  const events: TrackEvent[] = [];
  const taps: Picked['target'][] = [];
  stage.onTrack((e) => events.push(e));
  stage.onTap((p) => taps.push(p.target));
  const press = (p: Vec3, by: readonly [number, number][], shift = false, finger = false) => {
    let { x, y } = onView(p);
    stage.pointerDown(x, y, { shift, finger });
    for (const [dx, dy] of by) stage.pointerMove((x += dx), (y += dy), { shift });
    return () => stage.pointerUp(x, y);
  };
  const names = () =>
    (stage as unknown as { editView: { meshes(): { name: string; material: unknown }[] } }).editView
      .meshes()
      .map((m) => m.name);
  return { stage, events, taps, press, names };
}
const places = (t: TrackSetup) => t.points.map((p) => p.position);

describe('a track on the picture', () => {
  it('moves the point whose handle is dragged along the ground, and no other', async () => {
    const { events, press } = await editing();
    press(LINE.points[1]!.position, [
      [-10, 0],
      [-30, 0],
    ])();
    expect(events.map((e) => e.final)).toEqual([false, false, true]);
    const { did, target, track, stopped } = events.at(-1)!;
    expect([did, target, stopped]).toEqual(['movedPoint', { track: 'line', point: 1 }, null]);
    const [first, second, third] = places(track);
    expect([first, third]).toEqual([LINE.points[0]!.position, LINE.points[2]!.position]);
    // Dragged left on the view, it goes to +X.
    expect(second!.x).toBeGreaterThan(0.3);
    expect(second!.y).toBe(0);
  });

  it('lifts it with Shift, stops where it would be too steep, and says so', async () => {
    const { events, press } = await editing();
    press(LINE.points[1]!.position, [[0, -20]], true)();
    const low = places(events.at(-1)!.track)[1]!;
    expect(events.at(-1)!.stopped).toBeNull();
    expect(low.y).toBeGreaterThan(0.1);
    expect([low.x, low.z]).toEqual([0, 3]);
    const high = await editing();
    high.press(LINE.points[1]!.position, [[0, -160]], true)();
    const { stopped, track } = high.events.at(-1)!;
    expect(stopped).toBe('slope');
    expect(places(track)[1]!.y).toBeGreaterThan(low.y);
    expect(places(track)[1]!.y).toBeLessThan(2 * TRACK_EDIT_LIMITS.slope);
  });

  it('moves the whole track when its line is dragged', async () => {
    const rails = { ...LINE, rails: { gauge: 0.5 } };
    const { events, press } = await editing({ track: 'line', point: 0 }, rails);
    press(ON_LINE, [
      [-30, 0],
      [0, 10],
    ])();
    const { did, target, track } = events.at(-1)!;
    expect([did, target]).toEqual(['movedTrack', { track: 'line' }]);
    expect(track).toMatchObject({ id: 'line', looped: false, rails: { gauge: 0.5 } });
    const by = places(track).map((p, i) => p.x - LINE.points[i]!.position.x);
    expect(by[0]).toBeGreaterThan(0.2);
    for (const d of by) expect(d).toBeCloseTo(by[0]!, 9);
  });

  it('adds a point where a plus is pressed, chooses it, and reports it once', async () => {
    const { stage, events, press, names } = await editing();
    expect(names().filter((n) => n === 'track point')).toHaveLength(3);
    const place = placeAfter(LINE, 1);
    press(place, [])();
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({
      did: 'addedPoint',
      target: { track: 'line', point: 2 },
      stopped: null,
      final: true,
    });
    expect(places(events[0]!.track)[2]).toEqual(place);
    expect(names().filter((n) => n === 'track point')).toHaveLength(4);
    const { x, y } = onView(place);
    expect(stage.pick(x, y).target).toEqual({ track: 'line', point: 2 });
  });

  it('says why it added none, and leaves the track alone', async () => {
    const n = TRACK_EDIT_LIMITS.pointsMost;
    const full = {
      ...LINE,
      points: Array.from({ length: n }, (_, i) => ({ position: v((i - 32) * 1.5, 0, 3) })),
    };
    const { stage, events, press } = await editing({ track: 'line' }, full);
    press(placeAfter(full, 32), [])();
    expect(events).toEqual([
      { did: 'addedPoint', target: { track: 'line' }, track: full, stopped: 'points', final: true },
    ]);
    expect(stage.pick(1, 1).target).toBeNull();
  });

  it('is a tap when nothing moves: on a point, or on the line for the whole track', async () => {
    const { events, taps, press } = await editing({ track: 'line', point: 0 });
    press(LINE.points[2]!.position, [])();
    press(ON_LINE, [])();
    expect(taps).toEqual([{ track: 'line', point: 2 }, { track: 'line' }]);
    expect(events).toEqual([]);
  });

  it('can be taken hold of only once it is chosen', async () => {
    const { events, taps, press, names } = await editing(null);
    expect(names()).toEqual(['track']);
    press(LINE.points[1]!.position, [[-30, 0]])();
    expect(events).toEqual([]);
    press(LINE.points[1]!.position, [])();
    expect(taps.at(-1)).toEqual({ track: 'line' });
  });

  it('goes back on Esc to how it was when the drag began, though Shift was pressed', async () => {
    const { stage, events, press } = await editing();
    const { x, y } = onView(LINE.points[1]!.position);
    stage.pointerDown(x, y);
    stage.pointerMove(x - 30, y);
    // The first move with Shift only changes which way it goes.
    stage.pointerMove(x - 30, y - 5, { shift: true });
    stage.pointerMove(x - 30, y - 15, { shift: true });
    expect(places(events.at(-1)!.track)[1]!.y).toBeGreaterThan(0);
    expect(stage.cancelDrag()).toBe(true);
    stage.pointerUp(x - 30, y - 15);
    expect(events.some((e) => e.final)).toBe(false);
    // The next drag starts from the track as it was.
    press(LINE.points[0]!.position, [[-10, 0]])();
    expect(places(events.at(-1)!.track).slice(1)).toEqual(places(LINE).slice(1));
  });

  it('ends a drag that the browser took back where it got to', async () => {
    const { stage, events, press } = await editing();
    press(LINE.points[1]!.position, [[-30, 0]]);
    stage.pointerCancel();
    expect(events.at(-1)!.final).toBe(true);
    expect(stage.cancelDrag()).toBe(false);
  });

  it('shows a hidden line only while editing, and one with rails only while it is chosen', async () => {
    const { stage, names } = await editing(null, { ...LINE, rails: { gauge: 1 } });
    expect(names()).toEqual([]);
    stage.choose({ track: 'line' });
    expect(names()).toContain('track');
    stage.setTrack('line', LINE);
    stage.choose(null);
    expect(names()).toEqual(['track']);
    stage.editing(false);
    expect(names()).toEqual([]);
  });

  it('draws the rails where the track has gone while it is dragged', async () => {
    const { stage, press } = await editing({ track: 'line' }, { ...LINE, rails: { gauge: 0.5 } });
    const scene = () =>
      (stage as unknown as { scene: { getMeshByName(n: string): unknown } }).scene;
    const corners = () =>
      (
        scene().getMeshByName('rails') as { getVerticesData(k: string): ArrayLike<number> }
      ).getVerticesData('position');
    const before = Array.from(corners());
    press(LINE.points[1]!.position, [[-30, 0]]);
    expect(Array.from(corners())).not.toEqual(before);
  });

  it('gives a finger a target at least 44 pixels across', async () => {
    const near = { ...LINE.points[1]!.position };
    const { x, y } = onView(near);
    const at = (finger: boolean) => async () => {
      const { stage, events } = await editing();
      stage.pointerDown(x, y - 21, { finger });
      stage.pointerMove(x - 30, y - 21);
      stage.pointerUp(x - 30, y - 21);
      return events.at(-1)?.did ?? null;
    };
    expect(await at(true)()).toBe('movedPoint');
    expect(await at(false)()).toBeNull();
  });

  it('leaves a train on the rails to be chosen by any part of it', async () => {
    const train = {
      id: objectId('train'),
      model: { standIn: 'train' },
      class: 'Transport' as const,
      transform: {
        position: v(0.45, 0, 3),
        rotation: { x: 0, y: 0, z: 0, w: 1 },
        scale: v(1, 1, 1),
      },
    };
    const { stage } = await editing(null, { ...LINE, rails: { gauge: 0.5 } }, { objects: [train] });
    for (const y of [0.1, 0.5, 0.9]) {
      const at = onView(v(0.45, y, 2.8));
      expect(stage.pick(at.x, at.y).target).toEqual({ object: 'train' });
    }
  });
});
