import { describe, expect, it } from 'vitest';
import {
  CAMERA,
  COLOUR_LOOKS,
  IDENTITY,
  SCENE,
  StageError,
  backstageId,
  jointName,
  micros,
  objectId,
  type SceneSetup,
  type StageCommand,
} from '@storystage/story-api';
import { blurAt, filmColours, filmed, type FilmColours } from './film-looks.ts';
import { Timeline, standInShape } from './timeline.ts';

const near = objectId('near');
const far = objectId('far');
const lamp = objectId('lamp');
const head = jointName('HEAD');
const object = (id: typeof near, z: number) => ({
  id,
  model: backstageId('test/Prop/box'),
  class: 'Prop' as const,
  transform: { ...IDENTITY, position: { x: 0, y: 0, z } },
});

/** The camera at the middle looking along z, one thing 4 m away and one 10 m away. */
const SETUP: SceneSetup = {
  backdrop: {},
  objects: [object(near, 4), object(far, 10)],
  camera: { transform: IDENTITY },
  markers: [],
};
function scene(commands: readonly StageCommand[] = [], withLamp = false): Timeline {
  const timeline = new Timeline();
  const objects = withLamp ? [...SETUP.objects, object(lamp, 1)] : SETUP.objects;
  timeline.load({ ...SETUP, objects }, (o) =>
    o.id === lamp
      ? {
          ...standInShape([]),
          light: { kind: 'point', colour: '#ffffff', brightness: 1, reach: 10 },
        }
      : standInShape([]),
  );
  timeline.schedule(commands);
  return timeline;
}

type Asked = { kind: StageCommand['kind'] } & Record<string, unknown>;
let seq = 0;
const ask = (what: Asked, start = 0, seconds = 0): StageCommand =>
  ({
    seq: seq++,
    object: CAMERA,
    start: micros(start),
    duration: micros(seconds),
    style: 'beginAndEndAbruptly',
    ...what,
  }) as unknown as StageCommand;
const look = (name: string): Asked => ({ kind: 'colourLook', look: name });
const focus = (target: unknown, blur = 1): Asked => ({ kind: 'focus', target, blur });
const at = (timeline: Timeline, t: number) => {
  timeline.seek(micros(t));
  return timeline;
};

const PAINTS = {
  white: { r: 1, g: 1, b: 1 },
  grey: { r: 0.5, g: 0.5, b: 0.5 },
  red: { r: 1, g: 0, b: 0 },
  green: { r: 0, g: 1, b: 0 },
  blue: { r: 0, g: 0, b: 1 },
};

describe('what a colour look does to a colour (26.6)', () => {
  const film = (name: (typeof COLOUR_LOOKS)[number]) =>
    filmColours(name === 'natural' ? [] : [{ look: name, amount: 1 }]);

  it('leaves every colour alone when natural', () => {
    for (const paint of Object.values(PAINTS)) {
      const seen = filmed(film('natural'), paint);
      for (const c of ['r', 'g', 'b'] as const) expect(seen[c]).toBeCloseTo(paint[c], 9);
    }
  });

  it('keeps black black in every look, so a fade out is the same under any', () => {
    for (const name of COLOUR_LOOKS)
      expect(filmed(film(name), { r: 0, g: 0, b: 0 })).toEqual({ r: 0, g: 0, b: 0 });
  });

  it('takes all the colour out in black and white, and keeps bright things brighter', () => {
    const seen = Object.values(PAINTS).map((paint) => filmed(film('blackAndWhite'), paint));
    for (const { r, g, b } of seen) {
      expect(g).toBeCloseTo(r, 9);
      expect(b).toBeCloseTo(r, 9);
    }
    const [white, grey, red, green, blue] = seen.map(({ r }) => r) as [
      number,
      number,
      number,
      number,
      number,
    ];
    expect(white).toBeCloseTo(1, 9);
    expect(grey).toBeCloseTo(0.5, 9);
    expect(green).toBeGreaterThan(red);
    expect(red).toBeGreaterThan(blue);
  });

  it('turns grey brown in sepia, dark and blue at night, orange when warm and blue when cool', () => {
    const { grey } = PAINTS;
    const sepia = filmed(film('sepia'), grey);
    expect(sepia.r).toBeGreaterThan(sepia.g);
    expect(sepia.g).toBeGreaterThan(sepia.b);
    const night = filmed(film('night'), grey);
    expect(night.b).toBeGreaterThan(night.r);
    expect(Math.max(night.r, night.g, night.b)).toBeLessThan(0.5);
    const warm = filmed(film('warm'), grey);
    expect(warm.r).toBeGreaterThan(warm.b);
    const cool = filmed(film('cool'), grey);
    expect(cool.b).toBeGreaterThan(cool.r);
  });
});

describe('how blurred things are (26.6)', () => {
  const on = { near: 4, far: 5, blur: 0.8 };

  it('keeps all of what is in focus sharp', () => {
    for (const away of [4, 4.5, 5]) expect(blurAt(on, away)).toBe(0);
  });

  it('blurs more the nearer or further, up to the most asked for', () => {
    expect(blurAt(on, 10)).toBeCloseTo(0.4, 9);
    expect(blurAt(on, 1e9)).toBeCloseTo(0.8, 6);
    expect(blurAt(on, 3)).toBeCloseTo(-0.8 / 3, 9);
    expect(blurAt(on, 2)).toBeCloseTo(-0.8, 9);
    expect(blurAt(on, 0.5)).toBeCloseTo(-0.8, 9);
  });

  it('goes by proportion, so a model village and a real one look alike', () => {
    const small = { near: 0.4, far: 0.5, blur: 0.8 };
    for (const away of [1, 3, 8, 40])
      expect(blurAt(small, away / 10)).toBeCloseTo(blurAt(on, away), 9);
  });
});

describe('camera looks on the timeline (26.6)', () => {
  it('starts with none, and a scene without one has the state it always had', () => {
    const plain = at(scene(), 1);
    expect(plain.film()).toEqual({ colours: filmColours([]), darkCorners: 0, sunFlare: 0 });
    expect(plain.focus()).toBeNull();
    expect(plain.hasFilmLooks()).toBe(false);
    const before = plain.stateHash();
    // A look that has ended leaves nothing behind.
    const ended = scene([
      ask(look('sepia')),
      ask(focus(near), 0.1),
      ask(look('natural'), 0.5),
      ask(focus(null), 0.5),
    ]);
    expect(at(ended, 0.3).stateHash()).not.toBe(before);
    expect(at(ended, 1).stateHash()).toBe(before);
    expect(ended.hasFilmLooks()).toBe(true);
    expect(ended.hasFocus()).toBe(true);
  });

  it('changes from one colour look to another without going through natural', () => {
    const t = scene([ask(look('sepia')), ask(look('night'), 1, 2)]);
    expect(at(t, 0.5).film().colours).toEqual(filmColours([{ look: 'sepia', amount: 1 }]));
    const half = at(t, 2).film().colours;
    filmColours([
      { look: 'sepia', amount: 0.5 },
      { look: 'night', amount: 0.5 },
    ]).forEach((x, i) => expect(half[i]).toBeCloseTo(x, 9));
    expect(at(t, 3).film().colours).toEqual(filmColours([{ look: 'night', amount: 1 }]));
  });

  it('brings dark corners and the flare in over their time', () => {
    const t = scene([
      ask({ kind: 'darkCorners', amount: 0.8 }, 0, 2),
      ask({ kind: 'sunFlare', amount: 0.6 }, 1, 2),
    ]);
    expect(at(t, 1).film()).toMatchObject({ darkCorners: 0.4, sunFlare: 0 });
    expect(at(t, 2).film().darkCorners).toBeCloseTo(0.8, 9);
    expect(t.film().sunFlare).toBeCloseTo(0.3, 9);
  });

  it('keeps all of its target sharp, and follows it', () => {
    const t = scene([
      ask(focus(near, 0.5)),
      ask({ kind: 'translate', object: near, by: { x: 0, y: 0, z: 3 }, space: SCENE }, 1, 1),
    ]);
    const first = at(t, 0.5).focus()!;
    expect(first.blur).toBe(0.5);
    // All of it: its nearest side is nearer than its middle, and its furthest is further.
    expect(first.near).toBeLessThan(4);
    expect(first.far).toBeGreaterThan(4);
    const later = at(t, 2).focus()!;
    expect(Math.abs(later.near - first.near)).toBeCloseTo(3, 6);
    expect(later.far - later.near).toBeCloseTo(first.far - first.near, 6);
  });

  it('keeps only the part of someone it focuses on sharp, about 30 cm round it', () => {
    const t = new Timeline();
    t.load(SETUP, () => standInShape([head]));
    t.schedule([ask(focus({ object: near, joint: head }))]);
    const { near: from, far: to } = at(t, 1).focus()!;
    expect(to - from).toBeCloseTo(0.3, 6);
  });

  it('grows its blur from everything sharp, and changes focus on the way between two', () => {
    const t = scene([
      ask(focus(near, 0.6), 0, 1),
      ask(focus(far, 0.6), 1, 1),
      ask(focus(null), 2, 1),
    ]);
    const growing = at(t, 0.5).focus()!;
    const there = at(t, 1).focus()!;
    expect(growing.blur).toBeCloseTo(0.3, 9);
    expect(growing.near).toBeCloseTo(there.near, 9);
    const between = at(t, 1.5).focus()!;
    const next = at(t, 2).focus()!;
    expect(between.blur).toBeCloseTo(0.6, 9);
    expect(between.near).toBeGreaterThan(there.near);
    expect(between.near).toBeLessThan(next.near);
    const going = at(t, 2.5).focus()!;
    expect(going.blur).toBeCloseTo(0.3, 9);
    expect(going.near).toBeCloseTo(next.near, 9);
    expect(at(t, 3).focus()).toBeNull();
  });

  it('leaves nothing sharp when its target is behind the camera', () => {
    const t = scene([
      ask(focus(near)),
      ask({ kind: 'rotate', axis: { x: 0, y: 1, z: 0 }, turns: 0.5, space: 'self' }, 1),
    ]);
    const { near: from, far: to } = at(t, 2).focus()!;
    expect(from).toBeCloseTo(0.125, 6);
    expect(to).toBeCloseTo(0.125, 6);
  });

  it('refuses what a look cannot be', () => {
    const refused: Asked[] = [
      { ...look('sepia'), object: near },
      { ...focus(near), object: SCENE },
      look('purple'),
      focus(near, 1.5),
      focus(near, NaN),
      focus(CAMERA),
      focus(objectId('nobody')),
      { kind: 'darkCorners', amount: -0.1 },
      { kind: 'sunFlare', amount: 2 },
    ];
    for (const what of refused) expect(() => scene([ask(what)])).toThrow(StageError);
  });

  it('is cleared by a reset and by loading a scene', () => {
    const t = scene([ask(look('sepia')), ask(focus(near))]);
    t.reset();
    expect(at(t, 1).film().colours).toEqual(filmColours([]));
    expect(t.focus()).toBeNull();
    t.schedule([ask(look('sepia'))]);
    t.load(SETUP, () => standInShape([]));
    expect(at(t, 1).film().colours).toEqual(filmColours([]));
  });

  it('is the same however it got there', () => {
    const commands = [
      ask(look('sepia'), 0, 1),
      ask(focus(near, 0.7), 0.2, 1),
      ask({ kind: 'darkCorners', amount: 1 }, 0.5, 2),
      ask(focus(far, 0.4), 1.5, 1),
      ask(look('cool'), 1.7, 0.5),
      ask({ kind: 'sunFlare', amount: 1 }, 2),
    ];
    const moments = [2.4, 0.3, 1.9, 0, 1.6, 2.9];
    const [once, running] = [scene(commands), scene()];
    const straight = moments.map((t) => {
      const fresh = at(scene(commands), t);
      return [fresh.film(), fresh.focus(), fresh.stateHash()];
    });
    expect(moments.map((t) => [at(once, t).film(), once.focus(), once.stateHash()])).toEqual(
      straight,
    );
    // As a program runs: each scheduled as its time comes.
    for (const c of commands) {
      running.seek(c.start);
      running.schedule([c]);
    }
    expect(at(running, 2.9).stateHash()).toBe(straight[5]![2]);
  });
});

/** The light a screen gives out for a value it's sent (WCAG's relative luminance). */
const light = (x: number) => (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4);
const seen = (film: FilmColours, paint: (typeof PAINTS)['white'], shine: number) => {
  const { r, g, b } = filmed(film, { r: paint.r * shine, g: paint.g * shine, b: paint.b * shine });
  return 0.2126 * light(r) + 0.7152 * light(g) + 0.0722 * light(b);
};

/** The most times in any second that a painted place goes there and back by a tenth or more. */
function mostSwings(t: Timeline, until: number): number {
  const places = Object.values(PAINTS).flatMap((paint) =>
    [0, 0.85].map((corner) => ({
      paint,
      corner,
      turns: [] as number[],
      least: 1,
      most: 0,
      way: 0,
    })),
  );
  for (let f = 0; f < until * 120; f++) {
    t.seek(micros(f / 120));
    const { colours, darkCorners, sunFlare } = t.film();
    const lit = t.lamps().reduce((sum, l) => sum + l.brightness * 0.8, 0);
    for (const place of places) {
      const shine = Math.min(1, t.sky().fromAbove.g * 0.6 + lit) * (1 - t.fade());
      const now =
        Math.min(1, seen(colours, place.paint, shine) + 0.5 * sunFlare) *
        (1 - place.corner * darkCorners);
      if (f === 0) place.least = place.most = now;
      place.least = Math.min(place.least, now);
      place.most = Math.max(place.most, now);
      const down = place.most - now >= 0.1 && place.way >= 0;
      if (down || (now - place.least >= 0.1 && place.way <= 0)) {
        place.turns.push(f / 120);
        place.way = down ? -1 : 1;
        place.least = place.most = now;
      } else if (place.way > 0) place.least = now;
      else if (place.way < 0) place.most = now;
    }
  }
  return Math.max(
    ...places.map(({ turns }) =>
      Math.max(0, ...turns.map((a) => turns.filter((b) => b >= a && b < a + 0.99).length)),
    ),
  );
}

describe('flashing with camera looks: one count for all (#1172)', () => {
  const dark: Asked = { kind: 'darkCorners', amount: 1 };
  const clear: Asked = { kind: 'darkCorners', amount: 0 };
  const flicker: [string, readonly Asked[]][] = [
    ['night and natural', [look('night'), look('natural')]],
    ['dark corners', [dark, clear]],
    [
      'the flare',
      [
        { kind: 'sunFlare', amount: 1 },
        { kind: 'sunFlare', amount: 0 },
      ],
    ],
    [
      'a look and a fade taking turns',
      [
        look('night'),
        { kind: 'fade', object: SCENE, to: 0.6 },
        look('natural'),
        { kind: 'fade', object: SCENE, to: 0 },
      ],
    ],
  ];
  it.each(flicker)('never shows more than three flashes in a second: %s', (_, steps) => {
    const commands = Array.from({ length: 60 }, (_, i) => ask(steps[i % steps.length]!, i * 0.05));
    const most = mostSwings(scene(commands), 3);
    expect(most).toBeGreaterThanOrEqual(2);
    expect(most).toBeLessThanOrEqual(6);
  });

  it('holds for programs made at random, with the sky, a light and fades among them', () => {
    let seed = 31;
    const random = () => (seed = (seed * 48_271) % 2_147_483_647) / 2_147_483_647;
    const pick = <T>(from: readonly T[]) => from[Math.floor(random() * from.length)]!;
    for (let program = 0; program < 60; program++) {
      const longest = program % 2 ? 0.3 : 0;
      const commands: StageCommand[] = [];
      for (let t = 0; t < 3; t += random() * 0.12) {
        const up = random() < 0.5 ? 1 : 0;
        const what = pick<Asked>([
          look(pick(COLOUR_LOOKS)),
          look(pick(COLOUR_LOOKS)),
          { kind: 'darkCorners', amount: up },
          { kind: 'sunFlare', amount: up },
          { kind: 'fade', object: SCENE, to: up },
          { kind: 'light', object: SCENE, from: 'above', colour: up ? '#ffffff' : '#000000' },
          { kind: 'lamp', object: lamp, brightness: up },
        ]);
        commands.push(ask(what, t, random() * longest));
      }
      expect(mostSwings(scene(commands, true), 3), `program ${program}`).toBeLessThanOrEqual(6);
    }
  }, 20_000);

  it('shows one sudden change as it is, and three flashes in a second just as asked', () => {
    const steps = ['night', 'natural', 'night', 'natural', 'night', 'natural'];
    const t = scene(steps.map((name, i) => ask(look(name), 0.5 + i * 0.1)));
    steps.forEach((name, i) =>
      expect(at(t, 0.55 + i * 0.1).film().colours).toEqual(
        filmColours(name === 'natural' ? [] : [{ look: 'night', amount: 1 }]),
      ),
    );
  });

  it('never holds a focus back, as it changes no brightness', () => {
    const t = scene(Array.from({ length: 60 }, (_, i) => ask(focus(i % 2 ? near : far), i * 0.05)));
    const [a, b] = [at(t, 2.02).focus()!, at(t, 2.07).focus()!];
    expect(Math.abs(a.near - b.near)).toBeGreaterThan(5);
  });
});
