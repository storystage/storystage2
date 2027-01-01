/** A move that a turn of the same object bends (the owner's choice, 31 Dec 2026). */
import {
  ANIMATION_STYLES,
  CAMERA,
  IDENTITY,
  ease,
  micros,
  objectId,
  type AnimationStyle,
  type ObjectId,
  type SceneSetup,
  type StageCommand,
  type Vec3,
} from '@storystage/story-api';
import { describe, expect, it } from 'vitest';
import { CurvedMove } from './curved-move.ts';
import { IDENTITY_Q, add, axisTurns, mul, rotate, scale, sub, v } from './math.ts';
import { cmd } from './testing/conformance.ts';
import { STAND_IN_BOX, Timeline } from './timeline.ts';

const [car, cart] = [objectId('car'), objectId('cart')];
const setup: SceneSetup = {
  backdrop: {},
  objects: [car, cart].map((id, i) => ({
    ...{ id, class: 'Prop', model: { standIn: id } },
    // Neither faces along an axis, or is anywhere round.
    transform: { ...IDENTITY, position: v(i, i / 7, -i), rotation: axisTurns(v(0, 1, 0), i / 5) },
  })),
  camera: { transform: { ...IDENTITY, position: v(0, 1.5, -8) } },
  markers: [],
};
function timeline(...commands: StageCommand[]): Timeline {
  const t = new Timeline();
  t.load(setup, () => ({ joints: [], box: STAND_IN_BOX, jointPlaces: new Map() }));
  t.schedule(commands);
  return t;
}
const styled = (style: AnimationStyle, c: StageCommand): StageCommand => ({ ...c, style });
const place = (t: Timeline, s: number, object: ObjectId = car): Vec3 => {
  t.seek(micros(s));
  return t.transform(object).position;
};
const near = (a: Vec3, b: Vec3, digits = 5) => {
  for (const k of ['x', 'y', 'z'] as const) expect(a[k], k).toBeCloseTo(b[k], digits);
};
const [AHEAD, LEFT, UP] = [v(0, 0, 1), v(1, 0, 0), v(0, 1, 0)];
const forward = (start: number, seconds: number, metres = 6, object: ObjectId = car) =>
  cmd(start, seconds, { object, kind: 'translate', by: scale(AHEAD, metres), space: 'self' });
const turn = (start: number, seconds: number, turns = 0.25, object: ObjectId = car, axis = UP) =>
  cmd(start, seconds, { object, kind: 'rotate', axis, turns, space: 'self' });

/** As Alice adds it up, in very small steps: each turn, then each move the way it faces then. */
function addedUp(commands: readonly StageCommand[], until: number): Vec3 {
  let [position, rotation] = [v(0, 0, 0), IDENTITY_Q];
  const N = 40_000;
  const done = (c: StageCommand, s: number) =>
    ease(c.style, (s * 1_000_000 - c.start) / c.duration);
  for (let n = 0; n < N; n++) {
    const [a, b] = [(n / N) * until, ((n + 1) / N) * until];
    const was = rotation;
    for (const c of commands)
      if (c.kind === 'rotate')
        rotation = mul(axisTurns(c.axis, c.turns * (done(c, b) - done(c, a))), rotation);
    for (const c of commands)
      if (c.kind === 'translate') {
        const step = scale(c.by, (done(c, b) - done(c, a)) / 2);
        position = add(position, add(rotate(was, step), rotate(rotation, step)));
      }
  }
  return position;
}

describe('a move with nothing turning it', () => {
  const by = v(0.123, 0.456, 5.678);
  const straight = cmd(1, 3, { object: car, kind: 'translate', by, space: 'scene' });
  const own = { ...straight, space: 'self' } as StageCommand;
  it.each<[string, StageCommand[]]>([
    ['by itself', []],
    ['with a turn just before it, and one just after', [turn(0, 1, 1), turn(4, 1)]],
    ['with something else turning', [turn(1, 3, 0.25, cart), turn(2, 1, 0.3, CAMERA)]],
    [
      'with another move, and other blocks of its own',
      [
        cmd(1.5, 2, { object: car, kind: 'translate', by: LEFT, space: 'scene' }),
        cmd(1.5, 1, { object: car, kind: 'say', text: 'Hi', bubble: 'say' }),
        cmd(1.5, 1, { object: car, kind: 'resize', factor: v(2, 2, 2) }),
      ],
    ],
  ])('is to the last digit where it was, %s', (what, others) => {
    // A whole turn before it isn't quite no turn, so there the scene's own axes can't be used.
    const with_ = (c: StageCommand) =>
      timeline(...others.filter((o) => !what.includes('just before') || o.start > c.start), c);
    const [a, b] = [with_(own), with_(straight)];
    for (let s = 0; s <= 6; s += 0.137) expect(place(a, s)).toStrictEqual(place(b, s));
  });
  it('is straight as seen by somebody else, by the scene, and to a place', () => {
    const goes: StageCommand[] = [
      cmd(0, 2, { object: car, kind: 'translate', by: AHEAD, space: { asSeenBy: cart } }),
      cmd(0, 2, { object: car, kind: 'translate', by: AHEAD, space: 'scene' }),
      cmd(0, 2, { object: car, kind: 'moveTo', target: cart }),
      cmd(0, 2, { object: car, kind: 'moveToward', target: cart, amount: 3 }),
    ];
    for (const c of goes) {
      const [a, b] = [timeline(c, turn(0, 2)), timeline(c)];
      for (const s of [0.3, 1, 2, 9]) expect(place(a, s)).toStrictEqual(place(b, s));
    }
  });
});

describe('a move that a turn bends', () => {
  it.each(ANIMATION_STYLES)('is an arc of a circle when both keep step, %s', (style) => {
    const t = timeline(styled(style, forward(0, 2, 30)), styled(style, turn(0, 2)));
    const radius = 60 / Math.PI;
    for (const s of [0.01, 0.4, 1, 1.7, 2, 8]) {
      const { x, z } = place(t, s);
      expect(Math.hypot(x - radius, z)).toBeCloseTo(radius, 6);
      const share = ease(style, s / 2);
      expect(z).toBeCloseTo(radius * Math.sin((share * Math.PI) / 2), 6);
    }
  });
  it.each<[string, StageCommand[]]>([
    ['a short turn', [forward(0, 4), turn(0, 1.3)]],
    ['a short move', [forward(0, 1.3), turn(0, 4)]],
    ['a turn that starts part-way', [forward(0, 3), turn(1.21, 1)]],
    ['one that starts part-way and goes on after', [forward(0, 2), turn(1.21, 3, -0.7)]],
    ['one going already', [turn(0, 3, 1), forward(1.21, 1)]],
    ['two turns, one after the other', [forward(0, 4), turn(0.5, 1), turn(1.7, 1, -0.5)]],
    ['many turns round', [forward(0, 3, 40), turn(0, 3, 6)]],
    [
      'different styles',
      [
        styled('beginAndEndAbruptly', forward(0, 3)),
        styled('beginGentlyAndEndAbruptly', turn(0.4, 2)),
      ],
    ],
    ['a pitch, so it loops', [forward(0, 3, 20), turn(0, 3, -1, car, LEFT)]],
    [
      'a roll, for a move up',
      [
        cmd(0, 2, { object: car, kind: 'translate', by: UP, space: 'self' }),
        turn(0, 2, 0.25, car, AHEAD),
      ],
    ],
  ])('goes where small steps add up to: %s', (_, commands) => {
    const t = timeline(...commands);
    for (const s of [0.7, 1.5, 2.3, 5]) near(place(t, s), addedUp(commands, s), 6);
  });
  it('is bent the same as seen by itself', () => {
    const own = forward(0, 2);
    const [a, b] = [own, { ...own, space: { asSeenBy: car } } as StageCommand].map((c) =>
      timeline(c, turn(0, 2)),
    );
    for (const s of [0.5, 1.2, 3]) expect(place(b!, s)).toStrictEqual(place(a!, s));
  });
  it('isn’t bent by a roll when it goes forward', () => {
    const t = timeline(forward(0, 2), turn(0, 2, 0.4, car, AHEAD));
    for (const s of [0.5, 1.2, 3]) near(place(t, s), place(timeline(forward(0, 2)), s), 9);
  });
  it('goes the new way from an instant turn on', () => {
    const t = timeline(styled('beginAndEndAbruptly', forward(0, 2)), turn(1.234, 0));
    near(place(t, 5), v(6 * (1 - 1.234 / 2), 0, 6 * (1.234 / 2)), 9);
    // As they start together, too.
    near(place(timeline(forward(0, 2), turn(0, 0)), 5), v(6, 0, 0), 9);
  });
  it('is bent by "turn to face" and "point at"', () => {
    for (const c of [
      cmd(0, 2, { object: car, kind: 'turnToFace', target: cart }),
      cmd(0, 2, { object: car, kind: 'orient', to: { pointAt: cart } }),
    ])
      expect(place(timeline(forward(0, 2), c), 3).x).toBeGreaterThan(1);
  });
  it('goes the new way once the viewer has turned it', () => {
    const t = timeline(styled('beginAndEndAbruptly', forward(0, 2)));
    const position = place(t, 0.5);
    t.place(car, { position, rotation: axisTurns(UP, 0.25) });
    near(place(t, 2), v(4.5, 0, 1.5), 9);
  });
  it('comes back to where it began, twice round a ride of straights and bends', () => {
    const bends = [0, 1, 3, 4, 6, 7, 9, 10];
    const ride = [
      ...[-1, 2, 5, 8].map((s) => forward(s + 1, 1, 10)),
      ...bends.flatMap((s) => [forward(s + 1, 1, 30), turn(s + 1, 1)]),
    ];
    near(place(timeline(...ride), 12), v(0, 0, 0), 7);
  });
  it('is as far from other things as it looks, part of the way round', () => {
    const t = timeline(forward(0, 2, 30), turn(0, 2));
    const radius = 60 / Math.PI;
    const middle = v(radius * (1 - Math.SQRT1_2), 0, radius * Math.SQRT1_2);
    t.place(cart, { position: middle, rotation: IDENTITY_Q });
    t.seek(micros(5));
    const answer = t.answer({ kind: 'distance', from: car, to: cart, at: micros(1) }, () => false);
    expect((answer as { value: number }).value).toBeCloseTo(0, 6);
  });
  it('is where it’s asked about, part of the way round', () => {
    const t = timeline(forward(0, 2, 30), turn(0, 2));
    const then = place(t, 1.3);
    t.seek(micros(5));
    const answer = t.answer({ kind: 'transform', object: car, at: micros(1.3) }, () => false);
    expect(answer).toMatchObject({ value: { position: then } });
  });
  it('is the camera’s too', () => {
    const t = timeline(forward(0, 2, 30, CAMERA), turn(0, 2, 0.25, CAMERA));
    near(sub(place(t, 2, CAMERA), v(0, 1.5, -8)), v(60 / Math.PI, 0, 60 / Math.PI));
  });
  it('is in the same place played, jumped to, looked back at, and with the turn told late', () => {
    const commands = [forward(0, 3), turn(0.61, 1.7), turn(1, 2.5, 0.1), forward(2, 1.1, 2)];
    const times = Array.from({ length: 90 }, (_, i) => i / 23);
    const played = timeline(...commands);
    const seen = times.map((s) => place(played, s));
    for (const [i, s] of times.entries()) {
      expect(place(timeline(...commands), s)).toStrictEqual(seen[i]);
      expect(place(played, s)).toStrictEqual(seen[i]);
    }
    // As a click tells it, when the time comes, and a little after.
    for (const late of [0, 0.3, 1.2]) {
      const told = timeline();
      const waiting = [...commands];
      for (const [i, s] of times.entries()) {
        told.seek(micros(s));
        while (waiting[0] && waiting[0].start + late * 1_000_000 <= s * 1_000_000)
          told.schedule([waiting.shift()!]);
        if (waiting.length === 0) expect(place(told, s)).toStrictEqual(seen[i]);
      }
      expect(waiting).toEqual([]);
    }
  });
  it('is straight until the turn starts, to the last digit', () => {
    const [a, b] = [timeline(forward(0, 3), turn(1.21, 1)), timeline(forward(0, 3))];
    for (let s = 0; s <= 1.21; s += 0.11) expect(place(a, s)).toStrictEqual(place(b, s));
    expect(place(a, 1.6)).not.toEqual(place(b, 1.6));
  });
});

describe('a curved move and something it rides on', () => {
  const on = (at: number, vehicle: ObjectId | null) =>
    cmd(at, 0, { object: car, kind: 'vehicle', vehicle });
  const curve = [forward(0, 3), turn(0.4, 2)];
  it.each([
    ['gets on part-way', [on(1.3, cart)]],
    ['gets on before the turn', [on(0.2, cart)]],
    ['gets off part-way', [on(0, cart), on(1.3, null)]],
    ['gets on and off', [on(0.7, cart), on(1.9, null)]],
  ])('goes the same way when it %s, as that stands still', (_, rides) => {
    const [a, b] = [timeline(...rides, ...curve), timeline(...curve)];
    for (const s of [0.3, 0.8, 1.5, 2.2, 4]) near(place(a, s), place(b, s), 8);
  });
  it('is carried by what turns, as a straight one is', () => {
    const rides = on(0, cart);
    const a = timeline(rides, forward(0, 3), turn(0, 3, 0.5, cart));
    const own = (t: Timeline, s: number) => {
      t.seek(micros(s));
      return t.current().get(car)!.position;
    };
    const b = timeline(rides, forward(0, 3));
    for (const s of [0.5, 1.5, 3]) expect(own(a, s)).toStrictEqual(own(b, s));
  });
});

describe('one long move with many turns in it', () => {
  // Some last past the next ones, so what has turned isn't always what began first.
  const turns = Array.from({ length: 150 }, (_, i) =>
    turn(0.5 + i / 15, i % 7 === 0 ? 0.9 : i % 5 === 0 ? 0 : 0.05, i % 3 ? 0.03 : -0.05),
  );
  it('is in the same place with each told as it starts, or late, as with all told at once', () => {
    const long = forward(0, 12, 30);
    const whole = timeline(long, ...turns);
    for (const late of [0, 0.11]) {
      const told = timeline(long);
      for (const c of turns) {
        told.seek(micros(c.start / 1_000_000 + late));
        told.schedule([c]);
        // Something else it does, which doesn't turn it.
        if (c.seq % 4 === 0)
          told.schedule([{ ...c, seq: c.seq + 1e6, kind: 'opacity', to: 0.5 } as StageCommand]);
      }
      for (let s = 0; s < 14; s += 0.31) expect(place(told, s)).toStrictEqual(place(whole, s));
    }
  });
  it('takes no longer for a turn that comes late in it than for one that comes early', () => {
    const move = new CurvedMove(forward(0, 100), AHEAD);
    let asked = 0;
    const costs = Array.from({ length: 1000 }, (_, i) => {
      const [start, before] = [i * 100_000, asked];
      move.forget(i, start);
      const by = () => (asked++, axisTurns(UP, 0.01));
      move.add({ start, end: start + 100_000, isLater: true, boards: false, by });
      for (const part of [0.3, 0.6, 1]) move.at(start + part * 100_000);
      return asked - before;
    });
    expect(Math.max(...costs.slice(500))).toBeLessThanOrEqual(Math.max(...costs.slice(0, 20)));
  });
});

it('keeps nothing of curved moves that have long ended', () => {
  const t = timeline();
  for (let i = 0; i < 600; i++) {
    t.schedule([forward(i / 10, 0.1, 0.25), turn(i / 10, 0.1, 0.01)]);
    t.seek(micros((i + 1) / 10));
  }
  const { curved } = t as unknown as { curved: ReadonlyMap<number, unknown> };
  expect(curved.size).toBeLessThan(20);
});
