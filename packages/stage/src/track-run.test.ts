import { describe, expect, it } from 'vitest';
import type { Pose } from './editing.ts';
import { add, axisTurns, dot, heading, length, rotate, sub, unit, v } from './math.ts';
import { newTrack, trackCurve, type TrackLine } from './track.ts';
import { trackRun, type RunOptions, type Runner } from './track-run.ts';

const UP = v(0, 1, 0);
const facing = (turns: number) => axisTurns(UP, turns);
const pose = (x: number, y: number, z: number, turns = 0): Pose => ({
  position: v(x, y, z),
  rotation: facing(turns),
});
const runner = (here: Pose, more: Partial<Runner> = {}): Runner => ({
  here,
  as: 'thing',
  middle: 0,
  reach: 0,
  lift: 0,
  ...more,
});
const usual: RunOptions = { backwards: false, laps: 1, faceAlong: true };
const run = (track: TrackLine, who: Runner, options: Partial<RunOptions> = {}) =>
  trackRun(trackCurve(track), track.looped, who, { ...usual, ...options });

const circle = newTrack('circle', v(0, 0, 0), { rails: true });
const round = trackCurve(circle);
const straight: TrackLine = {
  looped: false,
  points: [{ position: v(0, 0, 0) }, { position: v(0, 0, 10) }],
};
/** An Alice engine: its box runs from 2.24 m behind its origin to 7.33 m in front (S4). */
const engine = { middle: 2.545, reach: 3.35, lift: 0.4 };

/** The furthest it goes, and the most it turns, in any one centimetre: nothing may jump. */
function jumps(r: ReturnType<typeof run>, step = 0.01) {
  let [far, turn] = [0, 0];
  let was = r.at(0);
  for (let d = step; d <= r.length; d += step) {
    const now = r.at(d);
    far = Math.max(far, length(sub(now.position, was.position)));
    const [a, b] = [was, now].map((p) => rotate(p.rotation, v(0, 0, 1))) as [never, never];
    turn = Math.max(turn, Math.acos(Math.min(1, dot(a, b))));
    was = now;
  }
  return { far, turn };
}

describe('trackRun', () => {
  it('starts from where it is, goes to the start of the track first, then round once', () => {
    const start = round.at(0).position;
    const r = run(circle, runner(pose(start.x, 0, start.z - 6)));
    expect(r.approach).toBeCloseTo(6, 6);
    expect(r.length).toBeCloseTo(6 + round.length, 6);
    expect(r.at(0)).toEqual({ position: v(start.x, 0, start.z - 6), rotation: facing(0) });
    expect(length(sub(r.at(6).position, start))).toBeLessThan(1e-6);
    expect(length(sub(r.at(r.length).position, start))).toBeLessThan(1e-6);
    // It arrives facing along the track.
    expect(dot(rotate(r.at(6).rotation, v(0, 0, 1)), round.at(0).forward)).toBeCloseTo(1, 6);
  });

  it('carries on from where it is on the track, so half and half make a whole lap', () => {
    for (const long of [{}, engine]) {
      const first = run(circle, runner(pose(3, 0, -8), long), { laps: 0.5 });
      const middle = first.at(first.length);
      const second = run(circle, runner(middle, long), { laps: 0.5 });
      expect(second.approach).toBe(0);
      expect(second.length).toBeCloseTo(round.length / 2, 3);
      const whole = run(circle, runner(pose(3, 0, -8), long));
      const [a, b] = [second.at(second.length), whole.at(whole.length)];
      expect(length(sub(a.position, b.position))).toBeLessThan(0.002);
      // No jolt where they join.
      expect(length(sub(second.at(0).position, middle.position))).toBeLessThan(1e-9);
      expect(jumps(second).turn).toBeLessThan(0.002);
    }
  });

  it('never jumps or spins, for a train, a person or the camera, from anywhere', () => {
    const hills: TrackLine = {
      looped: true,
      points: [
        [0, 0, 0],
        [14, 3, 4],
        [20, 6, -9],
        [4, 1, -15],
      ].map(([x, y, z]) => ({ position: v(x!, y!, z!) })),
    };
    for (const as of ['thing', 'walker', 'camera'] as const)
      for (const from of [pose(0, 0, -30), pose(9, 1, 3, 0.4), pose(-4, 0, 6, 0.5), pose(0, 0, 0)])
        for (const backwards of [false, true]) {
          const long = as === 'thing' ? engine : {};
          const { far, turn } = jumps(run(hills, runner(from, { as, ...long }), { backwards }));
          const which = `${as} ${JSON.stringify(from.position)} ${backwards}`;
          // At most a quarter further than it goes, as the ends of something long swing out.
          expect(far, which).toBeLessThan(0.0125);
          expect(turn, which).toBeLessThan(0.1);
        }
  });

  it('keeps both ends of an engine near the rails, and tips it with the slope', () => {
    const r = run(circle, runner(pose(0, 0, -30), engine));
    for (let d = r.approach; d < r.length; d += 5) {
      const p = r.at(d);
      const bottom = sub(p.position, rotate(p.rotation, v(0, engine.lift, 0)));
      for (const end of [-engine.reach, engine.reach]) {
        const there = add(bottom, rotate(p.rotation, v(0, 0, engine.middle + end)));
        expect(round.nearest(there).away).toBeLessThan(0.07);
      }
    }
    const hill: TrackLine = {
      looped: false,
      points: [{ position: v(0, 0, 0) }, { position: v(0, 10, 20) }],
    };
    const up = run(hill, runner(pose(0, 0, 0), engine)).at(12);
    expect(rotate(up.rotation, v(0, 0, 1)).y).toBeCloseTo(10 / Math.hypot(10, 20), 6);
  });

  it('keeps a person upright, who faces the way they walk to the track and along it', () => {
    const r = run(straight, runner(pose(5, 0, 0, 0.1), { as: 'walker' }));
    expect(r.approach).toBeCloseTo(5, 6);
    expect(heading(r.at(3).rotation)).toBeCloseTo(-0.25, 6);
    expect(Math.abs(heading(r.at(9).rotation))).toBeLessThan(1e-6);
    const hill = { ...straight, points: [straight.points[0]!, { position: v(0, 5, 10) }] };
    const climbs = run(hill, runner(pose(0, 0, 0), { as: 'walker' })).at(5);
    expect(rotate(climbs.rotation, UP).y).toBeCloseTo(1, 9);
  });

  it('keeps the camera as high above the track as it was, and looking along it', () => {
    const r = run(straight, runner(pose(0, 1.6, 0), { as: 'camera' }));
    expect(r.approach).toBe(0);
    expect(r.at(7).position).toMatchObject({ y: expect.closeTo(1.6, 9), z: expect.closeTo(7, 6) });
    expect(rotate(r.at(7).rotation, v(0, 0, 1)).y).toBeCloseTo(0, 9);
  });

  it('goes to the end of an open track once, and from there back to the start', () => {
    const half = run(straight, runner(pose(0, 0, 4)), { laps: 3 });
    expect([half.approach, half.length]).toEqual([0, expect.closeTo(6, 4)]);
    const again = run(straight, runner(pose(0, 0, 10)));
    expect([again.approach, again.length]).toEqual([expect.closeTo(10, 6), expect.closeTo(20, 6)]);
  });

  it('backs a train up, but turns a person round', () => {
    const train = run(straight, runner(pose(0, 0, 10)), { backwards: true });
    expect([train.approach, train.at(10).position.z]).toEqual([0, expect.closeTo(0, 6)]);
    expect(heading(train.at(5).rotation)).toBeCloseTo(0, 6);
    const person = run(straight, runner(pose(0, 0, 10), { as: 'walker' }), { backwards: true });
    expect(Math.abs(heading(person.at(5).rotation))).toBeCloseTo(0.5, 6);
  });

  it('keeps facing as it was with "face along" off', () => {
    const r = run(circle, runner(pose(3, 0, -8, 0.3), engine), { faceAlong: false });
    for (let d = 0; d < r.length; d += 7) expect(heading(r.at(d).rotation)).toBeCloseTo(0.3, 9);
    expect(jumps(r).far).toBeLessThan(0.0101);
  });

  it('stays on its own line where a figure of eight crosses itself', () => {
    const eight = newTrack('eight', v(0, 0, 0), { rails: true });
    const quarter = run(eight, runner(pose(0, 0, 0)), { laps: 0.25 });
    const crossing = quarter.at(quarter.length);
    const on = run(eight, runner(crossing), { laps: 0.25 });
    const whole = run(eight, runner(pose(0, 0, 0)), { laps: 0.5 });
    const ends = [on.at(on.length), whole.at(whole.length)].map((p) => p.position);
    expect(length(sub(ends[0]!, ends[1]!))).toBeLessThan(0.01);
    expect(unit(sub(ends[0]!, crossing.position))).not.toBeNull();
  });

  describe('four quarter laps of a figure of eight', () => {
    const eight = newTrack('eight', v(0, 0, 0), { rails: true });
    const curve = trackCurve(eight);
    const laps = curve.length / 4;
    const kinds = [
      ['a thing', {}],
      ['an engine', engine],
      ['a person', { as: 'walker' }],
      ['the camera', { as: 'camera' }],
    ] as const;

    for (const [name, who] of kinds)
      for (const backwards of [false, true])
        for (const faceAlong of [true, false])
          it(`end where one lap does: ${name}, ${backwards ? 'backwards' : 'forwards'}, ${faceAlong ? '' : 'not '}facing along`, () => {
            const options = { backwards, faceAlong };
            const start = pose(0, 0, 0, 0.13);
            const whole = run(eight, runner(start, who), options);
            let r = run(eight, runner(start, who), { ...options, laps: 0.25 });
            const { approach } = r;
            for (let i = 0; i < 4; i++) {
              if (i > 0) {
                const was = r.along(r.length)!;
                const from = r.at(r.length);
                r = run(eight, runner(from, { ...who, was }), { ...options, laps: 0.25 });
                expect(r.approach).toBe(0);
                expect(length(sub(r.at(0).position, from.position))).toBeLessThan(1e-9);
              }
              // It's never off the line that one whole lap is on.
              for (let d = r.approach; d <= r.length; d += 3) {
                const [a, b] = [r.at(d), whole.at(approach + i * laps + d - r.approach)];
                expect(length(sub(a.position, b.position))).toBeLessThan(0.01);
              }
            }
            const ends = [r.at(r.length), whole.at(whole.length)].map((p) => p.position);
            expect(length(sub(ends[0]!, ends[1]!))).toBeLessThan(0.01);
          });
  });

  it('goes by the way it faces when it was set down where a track crosses itself', () => {
    const eight = newTrack('eight', v(0, 0, 0), { rails: true });
    const curve = trackCurve(eight);
    for (const part of [0.25, 0.75])
      for (const backwards of [false, true]) {
        const { position, forward } = curve.at(curve.length * part);
        const here = pose(
          position.x,
          0,
          position.z,
          Math.atan2(forward.x, forward.z) / 6.283185307,
        );
        const r = run(eight, runner(here), { laps: 0.1, backwards });
        expect(r.approach).toBe(0);
        const on = part + (backwards ? -0.1 : 0.1);
        expect(r.along(r.length)! / curve.length).toBeCloseTo(on, 4);
      }
  });

  it('forgets where it was if it has been moved since', () => {
    const r = run(circle, runner(pose(3, 0, -8), { was: 12 }));
    expect(r.approach).toBeGreaterThan(1);
    expect(r.along(r.approach / 2)).toBeNull();
    // On the track, but at another place along it.
    const other = round.at(40);
    const here = { position: other.position, rotation: facing(0) };
    const on = run(circle, runner(here, { was: 12 }), { laps: 0.5, faceAlong: false });
    expect([on.approach, on.along(0)]).toEqual([0, expect.closeTo(40, 3)]);
  });

  it('turns to face along from where it is, if it was not facing along before', () => {
    const first = run(circle, runner(pose(3, 0, -8, 0.3), engine), { faceAlong: false, laps: 0.3 });
    const [here, was] = [first.at(first.length), first.along(first.length)!];
    const second = run(circle, runner(here, { ...engine, was }));
    expect(second.approach).toBe(0);
    expect(second.at(0)).toEqual(here);
    expect(jumps(second).far).toBeLessThan(0.05);
    const end = second.at(second.length);
    // Forwards or backing up, whichever is the shorter turn.
    expect(Math.abs(dot(rotate(end.rotation, v(0, 0, 1)), round.at(was).forward))).toBeGreaterThan(
      0.99,
    );
  });
});
