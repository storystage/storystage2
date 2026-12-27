import { IDENTITY, type Transform, type Vec3 } from '@storystage/story-api';
import { describe, expect, it } from 'vitest';
import { MARKER_BOX, boxPoints, toView, viewRay } from './editing.ts';
import {
  FINGER_REACH,
  KNOB_SIZE,
  MOUSE_REACH,
  handleAt,
  handlePlaces,
  moveAlongGround,
  moveUpDown,
  onKnob,
  onSmall,
  resizeEvenly,
  ringPoints,
  turnAbout,
  type Viewing,
} from './handles.ts';
import { axisTurns, heading, v } from './math.ts';

/** Alice's lens, and a camera 6 m back and 2 m up looking along +Z, on a 640 by 360 view. */
const LENS = 0.5 / (2 * Math.PI);
const VIEW: Viewing = {
  pose: { position: v(0, 2, -6), rotation: IDENTITY.rotation },
  lens: LENS,
  width: 640,
  height: 360,
};
/** The way that camera looks. */
const AHEAD = v(0, 0, 1);
const UNIT = { min: v(-0.5, 0, -0.5), max: v(0.5, 1, 0.5) };
const at = (x: number, y: number, z: number): Transform => ({ ...IDENTITY, position: v(x, y, z) });
const ray = (x: number, y: number) => viewRay(VIEW.pose, LENS, 640, 360, x, y);
const onView = (p: { x: number; y: number; z: number }) => toView(VIEW.pose, LENS, 640, 360, p)!;

describe('the scene view handles', () => {
  it('puts the ring round the bottom of the box, and the knob on top', () => {
    const places = handlePlaces(UNIT, at(1, 0, 2), true);
    expect(places.ring.centre).toEqual(v(1, 0, 2));
    // Clear of the box's corners, which are 0.71 m out.
    expect(places.ring.radius).toBeGreaterThan(Math.SQRT1_2);
    expect(places.knob).toEqual(v(1, 1, 2));
    expect(places.base).toEqual(v(1, 0, 2));
    expect(handlePlaces(MARKER_BOX, at(0, 1, 0), false).knob).toBeNull();
    const ring = ringPoints(places.ring);
    expect(ring[0]).toEqual(ring[ring.length - 1]);
  });

  it('projects back to where the ray came from', () => {
    for (const [x, y] of [
      [320, 180],
      [10, 300],
      [600, 40],
    ] as const) {
      const r = ray(x, y);
      const p = toView(VIEW.pose, LENS, 640, 360, {
        x: r.origin.x + r.direction.x * 5,
        y: r.origin.y + r.direction.y * 5,
        z: r.origin.z + r.direction.z * 5,
      })!;
      expect(p.x).toBeCloseTo(x, 6);
      expect(p.y).toBeCloseTo(y, 6);
    }
    expect(toView(VIEW.pose, LENS, 640, 360, v(0, 2, -10))).toBeNull();
  });

  it('finds the knob first, then the ring, and neither elsewhere', () => {
    const places = handlePlaces(UNIT, at(0, 0, 0), true);
    const knob = onView(places.knob!);
    expect(handleAt(places, VIEW, knob.x + 5, knob.y)).toBe('resize');
    const front = onView(v(0, 0, -places.ring.radius));
    expect(handleAt(places, VIEW, front.x, front.y + 3)).toBe('turn');
    expect(handleAt(places, VIEW, 20, 20)).toBeNull();
  });

  it('keeps the handles clear of the object on the view, near or far', () => {
    for (const reach of [MOUSE_REACH, FINGER_REACH])
      for (const [size, away] of [
        [0.1, 0],
        [0.1, 30],
        [1, 0],
        [1, 60],
        [3, 6],
      ] as const) {
        const t = { ...at(0, 0, away), scale: v(size, size, size) };
        const places = handlePlaces(UNIT, t, true, VIEW, reach);
        const ys = boxPoints(UNIT, t).map((p) => onView(p).y);
        const knob = onView(places.knob!);
        // The whole of the knob is above the outline, and its reach is off the object's middle.
        expect(knob.y + KNOB_SIZE / 2).toBeLessThan(Math.min(...ys));
        const middle = onView(v(0, size / 2, away));
        expect(middle.y - knob.y).toBeGreaterThan(reach.body + reach.knob - 1);
        const side = onView(v(places.ring.radius, 0, away));
        expect(Math.abs(side.x - middle.x)).toBeGreaterThan(reach.body + reach.ring - 1);
      }
    // Looking straight down too, where up in the scene is towards the camera.
    const down = { ...VIEW, pose: { position: v(0, 6, 0), rotation: axisTurns(v(1, 0, 0), 0.25) } };
    const seen = (p: Vec3) => toView(down.pose, LENS, 640, 360, p)!;
    const { knob } = handlePlaces(UNIT, at(0, 0, 0), true, down);
    const ys = boxPoints(UNIT, at(0, 0, 0)).map((p) => seen(p).y);
    expect(seen(knob!).y).toBeLessThan(Math.min(...ys));
  });

  it('never raises the knob off the view, and takes hold of it over something big', () => {
    let over = 0;
    for (const reach of [MOUSE_REACH, FINGER_REACH])
      for (const size of [0.1, 0.5, 1, 1.7, 3, 6])
        for (let away = -4; away < 40; away += 0.5) {
          const t = { ...at(0, 0, away), scale: v(size, size, size) };
          const plain = toView(VIEW.pose, LENS, 640, 360, handlePlaces(UNIT, t, true).knob!);
          const places = handlePlaces(UNIT, t, true, VIEW, reach);
          const knob = toView(VIEW.pose, LENS, 640, 360, places.knob!);
          // Wherever it was on the view before being raised, it still is.
          if (!plain || plain.y < 0 || plain.y > 360) continue;
          expect(knob!.y).toBeGreaterThanOrEqual(Math.min(plain.y, 11) - 0.5);
          expect(onKnob(places, VIEW, knob!.x, knob!.y + 6)).toBe(true);
          expect(onKnob(places, VIEW, knob!.x, knob!.y + 12)).toBe(false);
          const ys = boxPoints(UNIT, t).map((p) => toView(VIEW.pose, LENS, 640, 360, p)?.y ?? 0);
          if (knob!.y > Math.min(...ys)) over++;
        }
    expect(over).toBeGreaterThan(0);
  });

  it('counts a press near something small or thin as on it, and not near something big', () => {
    const mug = { ...at(0, 0, 0), scale: v(0.1, 0.1, 0.1) };
    const m = onView(v(0, 0.05, 0));
    expect(onSmall(UNIT, mug, VIEW, m.x + 9, m.y - 9)).toBe(true);
    expect(onSmall(UNIT, mug, VIEW, m.x + 14, m.y)).toBe(false);
    expect(onSmall(UNIT, mug, VIEW, m.x + 14, m.y, FINGER_REACH)).toBe(true);
    // A pole: anywhere up it, and as near to each side.
    const pole = { ...at(0, 0, 0), scale: v(0.05, 2, 0.05) };
    const p = onView(v(0, 1.8, 0));
    expect(onSmall(UNIT, pole, VIEW, p.x + 9, p.y)).toBe(true);
    expect(onSmall(UNIT, pole, VIEW, p.x + 14, p.y)).toBe(false);
    // Something big is taken hold of by what's drawn of it, so an arch's gap isn't on it.
    expect(onSmall(UNIT, at(0, 0, 0), VIEW, 320, onView(v(0, 0.5, 0)).y)).toBe(false);
  });

  it('moves along the ground with the pointer, keeping the height', () => {
    const start = at(0, 0.5, 0);
    const from = ray(320, 250);
    const to = ray(200, 250);
    const grab = { x: 0, y: 0.5, z: 0 };
    const moved = moveAlongGround(start, grab, from, to, AHEAD)!;
    expect(moved.position.y).toBe(0.5);
    // Screen-left is +X.
    expect(moved.position.x).toBeGreaterThan(0.5);
    // Back where it began, it's where it began.
    expect(moveAlongGround(start, grab, from, from, AHEAD)!.position).toEqual(start.position);
  });

  it('moves something at exactly the camera’s height, steadily and both ways', () => {
    const start = at(0, 2, 0);
    const grab = start.position;
    const drag = (x: number, y: number) =>
      moveAlongGround(start, grab, ray(320, 180), ray(x, y), AHEAD)!.position;
    // Across: 100 pixels at 6 m is the same as anywhere else.
    expect(drag(220, 180).x).toBeCloseTo((6 * 100 * Math.tan(LENS * Math.PI)) / 180, 6);
    expect(drag(220, 180).z).toBeCloseTo(0, 6);
    // Up is away and down is nearer, never far for a small movement.
    expect(drag(320, 170).z).toBeGreaterThan(0.5);
    expect(drag(320, 170).z).toBeLessThan(1.5);
    expect(drag(320, 190).z).toBeLessThan(-0.5);
    expect(drag(320, 190).z).toBeGreaterThan(-1.5);
    expect(drag(320, 180).z).toBeCloseTo(0, 9);
  });

  it('goes on towards the horizon and past it, but not beyond what is drawn', () => {
    const start = at(0, 0, 0);
    const from = ray(320, 290);
    let last = -Infinity;
    for (let y = 290; y > 150; y -= 5) {
      const { z } = moveAlongGround(start, start.position, from, ray(320, y), AHEAD)!.position;
      expect(z).toBeGreaterThan(last);
      last = z;
    }
    expect(moveAlongGround(start, start.position, from, ray(320, 5), AHEAD)).toBeNull();
  });

  it('moves up and down with Shift, and nowhere else', () => {
    const start = at(0, 0, 0);
    const grab = v(0, 0.5, 0);
    const lifted = moveUpDown(start, grab, ray(320, 250), ray(320, 200))!;
    expect(lifted.position.y).toBeGreaterThan(0.3);
    expect(lifted.position.x).toBe(0);
    expect(lifted.position.z).toBe(0);
  });

  it('turns about the vertical as the pointer goes round the ring', () => {
    const start = at(0, 0, 0);
    const places = handlePlaces(UNIT, start, true);
    const front = onView(v(0, 0, -places.ring.radius));
    const side = onView(v(places.ring.radius, 0, 0));
    const turned = turnAbout(start, places.ring, ray(front.x, front.y), ray(side.x, side.y))!;
    // From -Z round to +X is a quarter turn back the other way: -0.25 turns, the short way.
    expect(heading(turned.rotation)).toBeCloseTo(-0.25, 6);
    expect(turned.position).toEqual(start.position);
  });

  it('resizes evenly, by how far the knob goes from the base', () => {
    const start = at(0, 0, 0);
    const places = handlePlaces(UNIT, start, true);
    const knob = onView(places.knob!);
    const base = onView(places.base);
    const tall = base.y - knob.y;
    const bigger = resizeEvenly(start, places, VIEW, knob.x, knob.y, knob.x, knob.y - tall)!;
    expect(bigger.scale.x).toBeCloseTo(2, 6);
    expect(bigger.scale.y).toBeCloseTo(2, 6);
    const smallest = resizeEvenly(start, places, VIEW, knob.x, knob.y, knob.x, knob.y + 10 * tall)!;
    expect(smallest.scale.x).toBeGreaterThan(0);
  });
});
