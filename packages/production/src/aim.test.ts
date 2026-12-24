import { IDENTITY, type LightLook } from '@storystage/story-api';
import { describe, expect, it } from 'vitest';
import {
  aimedAt,
  asNewLight,
  changedLight,
  lightShown,
  rotationOf,
  tiltOf,
  turnOf,
  turnedTo,
} from './aim.ts';

// Which way a thing faces, and a placed light's start and values (spec 21 section 5).

const near = (a: number, b: number) => expect(Math.abs(a - b)).toBeLessThan(1e-3);

describe('turning a thing', () => {
  it('keeps its tilt, straight up and straight down included', () => {
    for (const turn of [0, 0.125, 0.3, 0.875])
      for (const tilt of [-90, -45, 0, 30, 90]) {
        const q = turnedTo(aimedAt(turn, tilt), 0.6);
        near(turnOf(q), 0.6);
        near(tiltOf(q), tilt);
      }
  });

  it('is a plain turn about the vertical for a thing that isn’t tilted', () => {
    expect(turnedTo(rotationOf(0.25), 0.5)).toEqual(rotationOf(0.5));
  });

  it('keeps a roll too, such as one from an Alice world', () => {
    const rolled = { x: 0.1, y: 0.2, z: 0.3, w: Math.sqrt(1 - 0.14) };
    const back = turnedTo(turnedTo(rolled, 0.6), turnOf(rolled));
    for (const k of ['x', 'y', 'z', 'w'] as const) near(back[k], rolled[k]);
  });

  it('takes a turn below 0 or past 1, as degrees from the Prompter can give', () => {
    near(turnOf(turnedTo(aimedAt(0.1, 45), -0.25)), 0.75);
    near(turnOf(turnedTo(aimedAt(0.1, 45), 1.25)), 0.25);
  });
});

describe('a new light', () => {
  const place = { ...IDENTITY, rotation: rotationOf(0.5) };

  it('goes 2 m up, and a spotlight points 45° down, away from where a model would face', () => {
    expect(asNewLight(place, 'point')).toEqual({ ...place, position: { x: 0, y: 2, z: 0 } });
    const spot = asNewLight(place, 'spot');
    expect(spot.position.y).toBe(2);
    near(tiltOf(spot.rotation), 45);
    near(turnOf(spot.rotation) % 1, 0);
  });
});

describe('a light’s values', () => {
  const item: LightLook = { kind: 'spot', colour: '#fff2d0', brightness: 0.8, reach: 6 };

  it('are its item’s with the set-up’s over them, and only what differs is kept', () => {
    expect(lightShown(item, { reach: 3 })).toEqual({ ...item, reach: 3, coneDegrees: 40 });
    expect(changedLight(item, { colour: 'red', reach: 3 }, { reach: 6 })).toEqual({
      colour: 'red',
    });
    expect(changedLight(item, { coneDegrees: 60 }, { coneDegrees: 40 })).toEqual({});
  });
});
