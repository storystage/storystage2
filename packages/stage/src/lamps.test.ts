/** Placed lights (WP26.5, spec 21 section 5), as the timeline works them out. */
import {
  IDENTITY,
  SCENE,
  StageError,
  micros,
  objectId,
  type LightChange,
  type LightLook,
  type ObjectId,
  type SceneObjectSetup,
  type StageCommand,
} from '@storystage/story-api';
import { describe, expect, it } from 'vitest';
import { LAMPS_MOST, PLAIN_LIGHT } from './lamps.ts';
import { rotate, v } from './math.ts';
import { Timeline, lightShape, standInShape } from './timeline.ts';

const SPOT: LightLook = { kind: 'spot', colour: '#ffffff', brightness: 1, reach: 12 };
const lamp = (i = 0) => objectId(`lamp${i}`);
const box = objectId('box');
const object = (id: ObjectId, more: Partial<SceneObjectSetup> = {}): SceneObjectSetup => ({
  id,
  model: { standIn: 'thing' },
  class: 'Prop',
  transform: IDENTITY,
  ...more,
});
const place = (x: number, y: number, z: number) => ({ ...IDENTITY, position: v(x, y, z) });

function scene(objects: readonly SceneObjectSetup[], item: LightLook = PLAIN_LIGHT): Timeline {
  const timeline = new Timeline();
  timeline.load({ backdrop: {}, objects, camera: { transform: IDENTITY }, markers: [] }, (o) =>
    o.id.startsWith('lamp') ? lightShape(item) : standInShape([]),
  );
  return timeline;
}

let seq = 0;
const change = (
  id: ObjectId,
  start: number,
  what: { brightness?: number; colour?: string; reach?: number },
  seconds = 0,
): StageCommand => ({
  seq: seq++,
  object: id,
  start: micros(start),
  duration: micros(seconds),
  style: 'beginAndEndAbruptly',
  kind: 'lamp',
  ...what,
});
const sky = (start: number, colour: string): StageCommand => ({
  seq: seq++,
  object: SCENE,
  start: micros(start),
  duration: micros(0),
  style: 'beginAndEndAbruptly',
  kind: 'atmosphere',
  colour,
});

describe('placed lights (26.5)', () => {
  it("starts with its item's values, and the set-up's over them", () => {
    const light: LightChange = { colour: 'red', reach: 3 };
    const [plain, own] = scene([object(lamp(0)), object(lamp(1), { light })], SPOT).lamps();
    expect(plain).toMatchObject({ kind: 'spot', brightness: 1, reach: 12, coneDegrees: 40 });
    expect(own).toMatchObject({ kind: 'spot', brightness: 1, reach: 3 });
    expect(own!.colour).toEqual({ r: 1, g: 0, b: 0 });
  });

  it('refuses values a light cannot have, in the set-up too', () => {
    for (const light of [
      { brightness: 2 },
      { brightness: Number.NaN },
      { reach: 0 },
      { reach: Infinity },
      { colour: 'nonesuch' },
      { coneDegrees: 0 },
      { coneDegrees: 0.5 },
      { coneDegrees: 200 },
    ])
      expect(() => scene([object(lamp(), { light })])).toThrow(StageError);
  });

  it('changes only what it is told to, two changes at once included', () => {
    const t = scene([object(lamp())]);
    t.schedule([
      change(lamp(), 0, { brightness: 0 }, 2),
      change(lamp(), 1, { colour: '#0000ff', reach: 9 }, 1),
    ]);
    t.seek(micros(1.5));
    const [on] = t.lamps();
    expect(on!.brightness).toBeCloseTo(0.25, 2);
    expect(on!.reach).toBeCloseTo(7, 1);
    t.seek(micros(3));
    expect(t.lamps()[0]).toMatchObject({ brightness: 0, reach: 9, colour: { r: 0, g: 0, b: 1 } });
    // Going back shows what it was.
    t.seek(micros(0));
    expect(t.lamps()[0]).toMatchObject({ brightness: 1, reach: 5 });
  });

  it('rides on a lantern, and points as it turns', () => {
    const t = scene(
      [object(box), object(lamp(), { vehicle: box, transform: place(0, 1, 0) })],
      SPOT,
    );
    t.schedule([
      {
        seq: seq++,
        object: box,
        start: micros(0),
        duration: micros(1),
        style: 'beginAndEndAbruptly',
        kind: 'moveTo',
        target: v(4, 0, 0),
      },
      {
        seq: seq++,
        object: lamp(),
        start: micros(1),
        duration: micros(0),
        style: 'beginAndEndAbruptly',
        kind: 'orient',
        to: { pointAt: box },
      },
    ]);
    t.seek(micros(0.5));
    expect(t.lamps()[0]!.position.x).toBeCloseTo(2, 6);
    t.seek(micros(1));
    // Straight down, as a spotlight over somebody's head has to.
    expect(rotate(t.lamps()[0]!.rotation, v(0, 0, 1)).y).toBeCloseTo(-1, 6);
  });

  it('shines the first three in the set-up, and keeps the rest in it', () => {
    const t = scene([0, 1, 2, 3, 4].map((i) => object(lamp(i))));
    t.schedule([change(lamp(4), 0, { brightness: 0.5 })]);
    expect(t.lamps().map((l) => l.object)).toEqual([lamp(0), lamp(1), lamp(2)]);
    expect(LAMPS_MOST).toBe(3);
    expect(t.lampsInSetUp().map((l) => l.shines)).toEqual([true, true, true, false, false]);
  });

  it('is never in the way of someone walking', () => {
    const t = scene([object(box, { transform: place(2, 0, 0) }), object(lamp())]);
    expect(t.navigationArea().obstacles).toHaveLength(1);
  });

  it('changes in the set-up without loading again', () => {
    const t = scene([object(lamp(), { light: { reach: 3 } }), object(box)]);
    t.setObject(lamp(), { light: { brightness: 0.25 } });
    expect(t.lamps()[0]).toMatchObject({ brightness: 0.25, reach: 3 });
    expect(() => t.setObject(lamp(), { light: { brightness: 3 } })).toThrow(StageError);
    expect(() => t.setObject(box, { light: { brightness: 1 } })).toThrow(StageError);
    expect(t.lamps()[0]).toMatchObject({ brightness: 0.25, reach: 3 });
  });
});

/** How many times what's drawn of the lights and sky turns, in the worst second. */
function mostSwings(t: Timeline, until: number): number {
  const turns: number[] = [];
  const last = new Map<string, { value: number; way: number }>();
  for (let f = 0; f < until * 120; f++) {
    t.seek(micros(f / 120));
    const now: [string, number][] = [
      ['sky', t.sky().atmosphere.g],
      ['fog', t.sky().fog],
      ['fade', t.fade()],
      ...t.lamps().flatMap(({ object: id, brightness, colour, reach }): [string, number][] => [
        [`${id} light`, brightness * colour.g],
        [`${id} reach`, reach / (reach + 5)],
      ]),
    ];
    let turned = false;
    for (const [name, value] of now) {
      const was = last.get(name) ?? { value, way: 0 };
      const by = value - was.value;
      if (Math.abs(by) >= 0.1 && Math.sign(by) !== was.way) turned = true;
      const way = Math.abs(by) >= 0.1 ? Math.sign(by) : was.way;
      last.set(name, { value: Math.abs(by) >= 0.1 || by * was.way > 0 ? value : was.value, way });
    }
    if (turned) turns.push(f / 120);
  }
  return Math.max(0, ...turns.map((a) => turns.filter((b) => b >= a && b < a + 1 - 1e-6).length));
}

/** The most swings in a second, in 3 s, of a wall that gets these shares of the lamps' light. */
function wallSwings(
  t: Timeline,
  shares: readonly number[],
  seenAs = (light: number) => light,
): number {
  const turns: number[] = [];
  let [least, most, way] = [Infinity, -Infinity, 0];
  for (let f = 0; f < 360; f++) {
    t.seek(micros(f / 120));
    const lit = seenAs(t.lamps().reduce((sum, l, i) => sum + l.brightness * (shares[i] ?? 0), 0));
    [least, most] = [Math.min(least, lit), Math.max(most, lit)];
    const down = most - lit >= 0.1 && way >= 0;
    if (down || (lit - least >= 0.1 && way <= 0)) {
      turns.push(f / 120);
      way = down ? -1 : 1;
      least = most = lit;
    } else if (way > 0) least = lit;
    else if (way < 0) most = lit;
  }
  return Math.max(0, ...turns.map((a) => turns.filter((b) => b >= a && b < a + 0.99).length));
}

describe('flashing with placed lights: one count for all (#1172)', () => {
  const lights = [0, 1, 2].map((i) => object(lamp(i)));
  const steps = Array.from({ length: 80 }, (_, i) => i);
  const flicker: [string, (i: number) => StageCommand][] = [
    ['a light on and off', (i) => change(lamp(), i * 0.05, { brightness: i % 2 })],
    ['its colour', (i) => change(lamp(), i * 0.05, { colour: i % 2 ? '#ffffff' : '#000000' })],
    ['its reach', (i) => change(lamp(), i * 0.05, { reach: i % 2 ? 20 : 0.1 })],
    [
      'three lights taking turns',
      (i) => change(lamp(i % 3), i * 0.05, { brightness: Math.floor(i / 3) % 2 }),
    ],
    [
      'a light and the sky taking turns',
      (i) =>
        i % 2
          ? change(lamp(), i * 0.05, { brightness: ((i - 1) / 2) % 2 })
          : sky(i * 0.05, (i / 2) % 2 ? '#ffffff' : '#000000'),
    ],
  ];
  it.each(flicker)('never shows more than three flashes in a second: %s', (_, step) => {
    const t = scene(lights);
    t.schedule(steps.map(step));
    const most = mostSwings(t, 4);
    expect(most).toBeGreaterThan(2);
    expect(most).toBeLessThanOrEqual(6);
  });

  it.each([0, 0.3])(
    'holds for programs made at random, changes up to %d s long',
    (longest) => {
      let seed = 7;
      const random = () => (seed = (seed * 48_271) % 2_147_483_647) / 2_147_483_647;
      for (let program = 0; program < 60; program++) {
        const commands: StageCommand[] = [];
        for (let at = 0; at < 3; at += random() * 0.12) {
          const [up, seconds] = [random() < 0.5 ? 1 : 0, random() * longest];
          const kind = Math.floor(random() * 6);
          const line = {
            seq: seq++,
            object: SCENE,
            start: micros(at),
            duration: micros(seconds),
            style: 'beginAndEndAbruptly' as const,
          };
          const colour = up ? '#ffffff' : '#000000';
          if (kind < 3) commands.push(change(lamp(kind), at, { brightness: up }, seconds));
          else if (kind === 3) commands.push({ ...line, kind: 'atmosphere', colour });
          else if (kind === 4) commands.push({ ...line, kind: 'fog', density: up });
          else commands.push({ ...line, kind: 'fade', to: up });
        }
        const t = scene(lights);
        t.schedule(commands);
        expect(mostSwings(t, 3)).toBeLessThanOrEqual(6);
      }
    },
    20_000,
  );

  it('counts a wall that lights stepping opposite ways flash, though neither turns back', () => {
    let seed = 11;
    const random = () => (seed = (seed * 48_271) % 2_147_483_647) / 2_147_483_647;
    // S4's own case first: two lamps, a third at a time, 0.05 s apart. Then others at random.
    for (let program = 0; program < 60; program++) {
      const made = <T>(first: T, other: T) => (program === 0 ? first : other);
      const count = made(2, 2 + Math.floor(random() * 2));
      const gap = made(0.05, 0.02 + random() * 0.08);
      const stairs = Array.from({ length: count }, (_, i) => {
        const steps = made(3, 2 + Math.floor(random() * 6));
        return i % 2 ? { steps, on: steps, way: -1 } : { steps, on: 0, way: 1 };
      });
      const commands = Array.from({ length: Math.floor(3 / gap) }, (_, n) => {
        const stair = stairs[n % count]!;
        stair.on += stair.way;
        if (stair.on === 0 || stair.on === stair.steps) stair.way = -stair.way;
        return change(lamp(n % count), n * gap, { brightness: stair.on / stair.steps });
      });
      const t = scene(lights);
      t.schedule(commands);
      const shares = stairs.map(() => made(0.75, 0.2 + random() * 0.5));
      expect(wallSwings(t, shares)).toBeLessThanOrEqual(6);
    }
  }, 20_000);

  it('counts a wall that lights changing together by unequal amounts flash (S4’s second review)', () => {
    let seed = 21;
    const random = () => (seed = (seed * 48_271) % 2_147_483_647) / 2_147_483_647;
    // S4's own case first: one lamp down evenly while the other goes up by a lot, then a little.
    for (let program = 0; program < 60; program++) {
      const made = <T>(first: T, other: T) => (program === 0 ? first : other);
      const steps = made(5, 3 + Math.floor(random() * 4));
      const gap = made(0.034, 0.03 + random() * 0.06);
      const duration = random() < made(0, 0.3) ? gap * 0.8 : 0;
      const [more, less] = [made(0.6, 0.5 + random() / 2), made(0.27, random() / 2)];
      const shares = [0.9, 0.9 * made(0.5, 0.3 + random())];
      const commands: StageCommand[] = [];
      let [up, down] = [0, 1];
      for (let n = 0; 0.2 + n * gap < 3; n++) {
        const way = Math.floor(n / steps) % 2 ? -1 : 1;
        up = Math.min(1, Math.max(0, up + (way * (n % 2 ? less : more)) / steps));
        down = Math.min(1, Math.max(0, down - way / steps));
        commands.push(
          change(lamp(0), 0.2 + n * gap, { brightness: up }, duration),
          change(lamp(1), 0.2 + n * gap, { brightness: down }, duration),
        );
      }
      const t = scene(lights);
      t.schedule(commands);
      expect(wallSwings(t, shares)).toBeLessThanOrEqual(6);
      // And as bright as a wall near them, where a small change is a big one to the eye.
      expect(wallSwings(t, shares, (x) => Math.min(1, 0.05 + 2 * x) ** 2.2)).toBeLessThanOrEqual(6);
    }
  }, 20_000);

  it('never holds back a flicker too small to see, or lights crossing five times a second', () => {
    for (const [size, gap] of [
      [0.01, 0.05],
      [1, 0.2],
    ] as const) {
      const t = scene(lights);
      const at = (n: number) => 0.5 + (n % 2 ? size : -size) / 2;
      const times = Array.from({ length: 40 }, (_, n) => n);
      t.schedule(
        times.flatMap((n) => [
          change(lamp(0), n * gap, { brightness: at(n) }),
          change(lamp(1), n * gap, { brightness: at(n + 1) }),
        ]),
      );
      for (const n of times) {
        t.seek(micros((n + 0.5) * gap));
        expect(t.lamps()[0]!.brightness).toBeCloseTo(at(n), 9);
        expect(t.lamps()[1]!.brightness).toBeCloseTo(at(n + 1), 9);
      }
    }
  });

  it('never holds back changes that come five a second or fewer', () => {
    let seed = 3;
    const random = () => (seed = (seed * 48_271) % 2_147_483_647) / 2_147_483_647;
    const t = scene(lights);
    const lit = [1, 1, 1];
    const commands: StageCommand[] = [];
    const shown: number[][] = [];
    for (let n = 0; n < 60; n++) {
      const which = Math.floor(random() * 3);
      lit[which] = Math.round(random() * 10) / 10;
      commands.push(change(lamp(which), n * 0.2, { brightness: lit[which]! }));
      shown.push([...lit]);
    }
    t.schedule(commands);
    shown.forEach((asked, n) => {
      t.seek(micros(n * 0.2 + 0.1));
      t.lamps().forEach((l, i) => expect(l.brightness).toBeCloseTo(asked[i]!, 9));
    });
  });

  it('shows changes made together at once, however many there are', () => {
    // Night falling with three lamps lit, three times over: a swing each time, not six.
    const t = scene(lights);
    const night = [0, 1, 2].flatMap((i) => [
      sky(1 + i * 0.1, i % 2 ? '#ffffff' : '#000000'),
      ...lights.map(({ id }) => change(id, 1 + i * 0.1, { brightness: i % 2 ? 0 : 1 })),
      ...lights.map(({ id }) => change(id, 1 + i * 0.1, { reach: i % 2 ? 1 : 9 })),
    ]);
    t.schedule(night);
    for (const i of [0, 1, 2]) {
      t.seek(micros(1 + i * 0.1));
      expect(t.sky().atmosphere.r).toBe(i % 2);
      expect(t.lamps().map((l) => l.brightness)).toEqual(i % 2 ? [0, 0, 0] : [1, 1, 1]);
      expect(t.lamps().map((l) => l.reach)).toEqual(i % 2 ? [1, 1, 1] : [9, 9, 9]);
    }
  });

  it('shows one sudden change as it is, and tells a program what it set', () => {
    const t = scene(lights);
    t.schedule([change(lamp(), 1, { brightness: 0 })]);
    t.seek(micros(1));
    expect(t.lamps()[0]!.brightness).toBe(0);
    const u = scene(lights);
    u.schedule(steps.map(flicker[0]![1]));
    const asked = steps.map((i) => {
      const query = { kind: 'lamp', object: lamp(), at: micros(i * 0.05) } as const;
      return (u.answer(query, () => false).value as { brightness: number }).brightness;
    });
    expect(asked).toEqual(steps.map((i) => i % 2));
  });

  it('leaves out a light that does not shine', () => {
    const t = scene([0, 1, 2, 3].map((i) => object(lamp(i))));
    t.schedule([
      ...steps.map((i) => change(lamp(3), i * 0.05, { brightness: i % 2 })),
      change(lamp(0), 3, { brightness: 0 }),
    ]);
    t.seek(micros(3));
    expect(t.lamps()[0]!.brightness).toBe(0);
  });
});
