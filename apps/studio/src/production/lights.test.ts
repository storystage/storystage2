import type { LightLook, ObjectId, SceneObjectSetup } from '@storystage/story-api';
import { describe, expect, it } from 'vitest';
import { changedLight, darkLights, lightShown } from './lights.ts';

// A placed light's own values, and which ones shine (spec 21 section 5).

const SPOT: LightLook = { kind: 'spot', colour: '#fff2d0', brightness: 0.8, reach: 6 };

describe('a light’s values', () => {
  it('are its item’s, with the set-up’s over them, and a cone of 40° when the item has none', () => {
    expect(lightShown(SPOT)).toEqual({ ...SPOT, coneDegrees: 40 });
    expect(lightShown(SPOT, { reach: 3 }).reach).toBe(3);
  });

  it('keep only what differs from the item, so a value put back leaves nothing', () => {
    expect(changedLight(SPOT, undefined, { colour: 'red' })).toEqual({ colour: 'red' });
    expect(changedLight(SPOT, { colour: 'red' }, { reach: 3 })).toEqual({
      colour: 'red',
      reach: 3,
    });
    expect(changedLight(SPOT, { colour: 'red', reach: 3 }, { reach: 6 })).toEqual({
      colour: 'red',
    });
    expect(changedLight(SPOT, { coneDegrees: 60 }, { coneDegrees: 40 })).toEqual({});
  });
});

describe('the lights that give none', () => {
  const object = (id: string, cls: string) =>
    ({ id: id as ObjectId, class: cls }) as SceneObjectSetup;
  it('are those past the first three, whatever else is between them', () => {
    const objects = [
      object('a', 'Light'),
      object('chair', 'Prop'),
      object('b', 'Light'),
      object('c', 'Light'),
      object('d', 'Light'),
      object('owl', 'Flyer'),
    ];
    expect([...darkLights(objects)]).toEqual(['d']);
    expect([...darkLights(objects.slice(0, 4))]).toEqual([]);
  });
});
