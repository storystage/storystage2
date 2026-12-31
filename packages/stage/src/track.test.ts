import { describe, expect, it } from 'vitest';
import { length, sub, v } from './math.ts';
import {
  TRACK_EDIT_LIMITS,
  TRACK_SHAPES,
  addTrackPoint,
  loopTrack,
  moveTrackPoint,
  newTrack,
  placeAfter,
  removeTrackPoint,
  resizeTrack,
  trackMetres,
  trackCurve,
  trackDirection,
  turnTrackPoint,
  type TrackLine,
} from './track.ts';

const line = (looped: boolean, ...points: [number, number, number, number?][]): TrackLine => ({
  looped,
  points: points.map(([x, y, z, heading]) => ({
    position: v(x, y, z),
    ...(heading === undefined ? {} : { heading }),
  })),
});

const circle = (n: number, radius: number) =>
  line(
    true,
    ...Array.from({ length: n }, (_, i): [number, number, number] => {
      const a = (i / n) * 2 * Math.PI;
      return [radius * Math.sin(a), 0, radius * Math.cos(a)];
    }),
  );

/** The same numbers every run. */
function random(seed: number) {
  let s = seed;
  return (low: number, high: number) => {
    s = (s * 16807) % 2147483647;
    return low + ((high - low) * s) / 2147483647;
  };
}

/** The steepest the drawn curve gets, as metres up for each metre along. */
function steepest(track: TrackLine, step = 0.05): number {
  const curve = trackCurve(track);
  let most = 0;
  for (let d = 0; d <= curve.length; d += step) {
    const { x, y, z } = curve.at(d).forward;
    most = Math.max(most, Math.abs(y) / Math.hypot(x, z));
  }
  return most;
}

describe('trackCurve', () => {
  it('makes a circle from a few points on one', () => {
    for (const [n, off] of [
      [3, 0.008],
      [4, 0.0015],
      [6, 0.0002],
    ] as const) {
      const curve = trackCurve(circle(n, 5));
      expect(Math.abs(curve.length - 10 * Math.PI)).toBeLessThan(0.03);
      for (let d = 0; d < curve.length; d += 0.1)
        expect(Math.abs(length(curve.at(d).position) - 5)).toBeLessThan(off);
    }
  });

  it("follows Alice's curve from two points with a direction each", () => {
    const [sin, cos] = [Math.sin(Math.PI / 4), Math.cos(Math.PI / 4)];
    const curve = trackCurve(line(false, [0, 0, 19, 0.25], [19 * sin, 0, 19 * cos, 0.375]));
    expect(curve.length).toBeCloseTo((19 * Math.PI) / 4, 3);
    for (let d = 0; d <= curve.length; d += 0.5)
      expect(Math.abs(length(curve.at(d).position) - 19)).toBeLessThan(0.0001);
  });

  it('goes through every point, and is straight between two', () => {
    const track = line(false, [0, 0, 0], [6, 1, 3], [9, 0.5, -4], [2, 2, -9]);
    const curve = trackCurve(track);
    for (const { position } of track.points)
      expect(curve.nearest(position).away).toBeLessThan(1e-3);
    expect(curve.at(0).position).toEqual(track.points[0]!.position);
    const straight = trackCurve(line(false, [0, 0, 0], [0, 3, 4]));
    expect(straight.length).toBeCloseTo(5, 6);
    expect(straight.at(2.5).position.y).toBeCloseTo(1.5, 6);
    expect(straight.at(2.5).forward).toMatchObject({ y: expect.closeTo(0.6, 6) });
  });

  it('has the same distance between its places all the way along, to 1 mm', () => {
    const curve = trackCurve(line(true, [0, 0, 0], [30, 5, 4], [22, 9, -30], [1, 2, -12]));
    // The curve is measured in small pieces, as the straight line between two places is shorter.
    const long = (from: number) => {
      let sum = 0;
      for (let k = 0; k < 50; k++)
        sum += length(
          sub(curve.at(from + (k + 1) / 50).position, curve.at(from + k / 50).position),
        );
      return sum;
    };
    for (let d = 0; d < curve.length; d += 1) expect(Math.abs(long(d) - 1)).toBeLessThan(0.001);
  });

  it('goes round again, either way, and straight on past an open end', () => {
    const loop = trackCurve(circle(4, 5));
    const near = (a: number, b: number) =>
      expect(length(sub(loop.at(a).position, loop.at(b).position))).toBeLessThan(1e-9);
    near(3, 3 + 2 * loop.length);
    near(-1, loop.length - 1);
    const open = trackCurve(line(false, [0, 0, 0], [0, 0, 10]));
    expect(open.at(13).position.z).toBeCloseTo(13, 9);
    expect(open.at(-2).position.z).toBeCloseTo(-2, 9);
  });

  it('never goes near to straight up, though a hairpin climbs', () => {
    // Its points rise by 17 degrees. As one curve through space, it came out at 81.
    expect(steepest(line(false, [0, 0, 0], [10, 3, 0], [0, 6, 1]))).toBeLessThan(0.35);
    const pick = random(4);
    for (let k = 0; k < 60; k++) {
      const points: [number, number, number][] = [[0, 0, 0]];
      while (points.length < 6) {
        const [x, y, z] = points.at(-1)!;
        const [way, far, rise] = [pick(0, 2 * Math.PI), pick(1, 20), pick(-1, 1)];
        points.push([x + far * Math.sin(way), y + far * rise, z + far * Math.cos(way)]);
      }
      // 45 degrees between points is never more than 57 on the curve.
      expect(steepest(line(false, ...points), 0.5)).toBeLessThan(1.51);
    }
  });

  it('stays between its points in height, and is level at the top of a hill', () => {
    const curve = trackCurve(line(false, [0, 0, 0], [5, 2, 0], [10, 0, 0]));
    const top = curve.nearest(v(5, 2, 0));
    expect(curve.at(top.distance).forward.y).toBeCloseTo(0, 2);
    for (let d = 0; d < curve.length; d += 0.1) {
      expect(curve.at(d).position.y).toBeLessThan(2 + 1e-9);
      expect(curve.at(d).position.y).toBeGreaterThan(-1e-9);
    }
  });

  it('finds the nearest place to something', () => {
    const curve = trackCurve(line(true, [0, 0, 0], [30, 5, 4], [22, 9, -30], [1, 2, -12]));
    for (let d = 0.3; d < curve.length; d += 3.7) {
      const found = curve.nearest(curve.at(d).position);
      expect(found.distance).toBeCloseTo(d, 3);
      expect(found.away).toBeLessThan(1e-3);
    }
    const beside = trackCurve(line(false, [0, 0, 0], [0, 0, 10])).nearest(v(3, 0, 14));
    expect(beside.distance).toBeCloseTo(10, 9);
    expect(beside.away).toBeCloseTo(5, 9);
  });

  it('gives numbers for tracks no file would hold: points together, or one over another', () => {
    for (const track of [
      line(false, [1, 0, 1], [1, 0, 1]),
      line(false, [1, 0, 1], [1, 5, 1], [4, 0, 4]),
      line(true, [0, 0, 0], [5, 0, 0], [0, 0, 0]),
    ]) {
      const curve = trackCurve(track);
      expect(Number.isFinite(curve.length)).toBe(true);
      for (const d of [0, curve.length / 3, curve.length]) {
        const { position, forward } = curve.at(d);
        for (const n of [...Object.values(position), ...Object.values(forward)])
          expect(Number.isFinite(n)).toBe(true);
        expect(length(forward)).toBeCloseTo(1, 9);
      }
    }
  });
});

describe('moving a point', () => {
  const hill = line(false, [0, 0, 0], [0, 0, 4], [0, 0, 8]);

  it('puts it where it was asked to go, if it may', () => {
    const { track, stopped } = moveTrackPoint(hill, 1, v(2, 0.5, 5));
    expect(stopped).toBeNull();
    expect(track.points[1]!.position).toEqual(v(2, 0.5, 5));
    expect(track.points[0]).toBe(hill.points[0]);
  });

  it('stops at 45 degrees on the curve, not just between the points', () => {
    const { track, stopped } = moveTrackPoint(hill, 1, v(0, 20, 4));
    expect(stopped).toBe('slope');
    expect(steepest(track)).toBeGreaterThan(0.99);
    expect(steepest(track)).toBeLessThan(1.001);
    expect(track.points[1]!.position.y).toBeLessThan(4);
  });

  it('stops 10 cm from its neighbour, but can be put on the other side of it', () => {
    const near = moveTrackPoint(hill, 1, v(0, 0, 0.02));
    expect(near.stopped).toBe('close');
    expect(near.track.points[1]!.position.z).toBeCloseTo(0.1, 2);
    expect(moveTrackPoint(hill, 1, v(0, 0, -3)).stopped).toBeNull();
  });

  it("stops at 2,000 m, with the scene's other tracks", () => {
    const { track, stopped } = moveTrackPoint(hill, 2, v(0, 0, 900), 1500);
    expect(stopped).toBe('length');
    expect(trackMetres(track)).toBeCloseTo(500, 0);
    expect(trackMetres(track)).toBeLessThanOrEqual(500 + 1e-6);
  });

  it('lets somebody mend a track that was too steep already, but not make it worse', () => {
    const steep = line(false, [0, 0, 0], [0, 6, 4], [0, 6, 12]);
    expect(moveTrackPoint(steep, 1, v(0, 5, 4)).stopped).toBeNull();
    expect(moveTrackPoint(steep, 1, v(0, 7, 4)).stopped).toBe('slope');
    expect(moveTrackPoint(steep, 2, v(0, 6, 13)).stopped).toBeNull();
  });

  it('is quick enough to drag, with the most points there can be', () => {
    const many = circle(TRACK_EDIT_LIMITS.pointsMost, 100);
    const start = performance.now();
    for (let k = 0; k < 10; k++) moveTrackPoint(many, 3, v(0, 300, 0));
    // A frame is 16 ms. Room for a busy computer, and for one six times slower.
    expect((performance.now() - start) / 10).toBeLessThan(100);
  });
});

describe('the rest of what the panel needs', () => {
  it('says which way the track goes at a point, worked out or not', () => {
    expect(trackDirection(circle(4, 5), 0)).toBeCloseTo(0.25, 9);
    expect(trackDirection(circle(4, 5), 3)).toBeCloseTo(0, 9);
    expect(trackDirection(line(false, [0, 0, 0, 0.4], [0, 0, 5]), 0)).toBe(0.4);
  });

  it('keeps the curve as it was when the worked out direction is written down', () => {
    const track = line(false, [0, 0, 0], [6, 0, 3], [9, 0, -4]);
    const heading = trackDirection(track, 1);
    const written = {
      ...track,
      points: track.points.map((p, i) => (i === 1 ? { ...p, heading } : p)),
    };
    const [a, b] = [trackCurve(track), trackCurve(written)];
    expect(length(sub(a.at(4).position, b.at(4).position))).toBeLessThan(1e-9);
  });

  it('adds a point on the curve, half-way to the next', () => {
    const track = circle(4, 5);
    const half = placeAfter(track, 0);
    expect(half.x).toBeCloseTo(5 * Math.SQRT1_2, 2);
    expect(half.z).toBeCloseTo(5 * Math.SQRT1_2, 2);
    const added = addTrackPoint(track, 0);
    expect(added.track.points).toHaveLength(5);
    expect(added.track.points[1]!.position).toEqual(half);
    // The last point of a loop has the first one after it.
    expect(addTrackPoint(track, 3).track.points[4]!.position.x).toBeLessThan(0);
  });

  it('adds one after the end of an open track, straight on', () => {
    const { track } = addTrackPoint(line(false, [0, 0, 0], [0, 1, 4]), 1);
    expect(track.points[2]!.position.z).toBeCloseTo(8, 9);
    expect(track.points[2]!.position.y).toBeCloseTo(2, 9);
  });

  it('adds none where there is no room', () => {
    const full = circle(TRACK_EDIT_LIMITS.pointsMost, 100);
    expect(addTrackPoint(full, 0)).toEqual({ track: full, stopped: 'points' });
    const short = line(false, [0, 0, 0], [0, 0, 0.15]);
    expect(addTrackPoint(short, 0)).toEqual({ track: short, stopped: 'close' });
    expect(addTrackPoint(line(false, [0, 0, 0], [0, 0, 1500]), 1).stopped).toBe('length');
  });

  it('makes the whole track bigger or smaller about its middle, on its lowest point', () => {
    const track = line(false, [0, 1, 0], [4, 3, 8]);
    const { track: big, stopped } = resizeTrack(track, 2);
    expect(stopped).toBeNull();
    expect(big.points.map((p) => p.position)).toEqual([v(-2, 1, -4), v(6, 5, 12)]);
    expect(resizeTrack(track, 1000).stopped).toBe('length');
    expect(trackMetres(resizeTrack(track, 1000, 500).track)).toBeCloseTo(1500, 6);
    const small = resizeTrack(track, 0.0001);
    expect(small.stopped).toBe('close');
    expect(trackMetres(small.track)).toBeCloseTo(TRACK_EDIT_LIMITS.gap, 9);
  });
});

describe('changes that are made whole or not at all', () => {
  /** Tracks within the limits, as somebody might leave one. */
  function* tracks(seed: number, count: number): Generator<TrackLine> {
    const next = random(seed);
    for (let made = 0; made < count;) {
      const n = Math.floor(next(2, 8.99));
      const looped = n > 2 && next(0, 1) > 0.5;
      const points = Array.from({ length: n }, (): [number, number, number, number?] => {
        const place: [number, number, number] = [next(0, 30), next(0, 8), next(0, 30)];
        return next(0, 1) > 0.8 ? [...place, next(0, 1)] : place;
      });
      const track = line(looped, ...points);
      if (steepest(track, 0.5) > 0.9 || moveTrackPoint(track, 0, track.points[0]!.position).stopped)
        continue;
      made++;
      yield track;
    }
  }

  it('keeps to the slope limit whatever is changed, or gives back the track it was given', () => {
    const next = random(11);
    const refused = { add: 0, remove: 0, turn: 0, loop: 0 };
    for (const track of tracks(5, 400)) {
      const index = Math.floor(next(0, track.points.length - 0.01));
      const changes = {
        add: addTrackPoint(track, index),
        remove: removeTrackPoint(track, index),
        turn: turnTrackPoint(track, index, next(0, 1)),
        loop: loopTrack(track, !track.looped),
      };
      for (const [kind, { track: after, stopped }] of Object.entries(changes)) {
        if (stopped) {
          expect(after).toBe(track);
          refused[kind as keyof typeof refused]++;
        } else expect(steepest(after, 0.25)).toBeLessThan(TRACK_EDIT_LIMITS.slope + 1e-6);
      }
    }
    expect(refused.remove).toBeGreaterThan(0);
    expect(refused.loop).toBeGreaterThan(0);
  });

  it('turns a point, and goes back to the direction worked out', () => {
    const track = line(false, [0, 0, 0], [5, 0, 5], [10, 0, 0]);
    const { track: turned, stopped } = turnTrackPoint(track, 1, -0.75);
    expect(stopped).toBeNull();
    expect(turned.points[1]).toEqual({ position: v(5, 0, 5), heading: 0.25 });
    expect(turnTrackPoint(turned, 1, undefined).track).toEqual(track);
    expect(turnTrackPoint(track, 1, 3).track.points[1]!.heading).toBe(0);
    expect(turnTrackPoint(track, 1, -1e-20).track.points[1]!.heading).toBe(0);
  });

  it('refuses a direction, a missing point and a join that would be too steep', () => {
    // Setting off sideways makes the way up longer, and so less steep than straight there.
    const climb = line(false, [0, 0, 0, 0], [5, 5.1, 0]);
    expect(steepest(climb)).toBeLessThan(1);
    expect(turnTrackPoint(climb, 0, 0.25)).toEqual({ track: climb, stopped: 'slope' });
    expect(turnTrackPoint(climb, 0, undefined)).toEqual({ track: climb, stopped: 'slope' });
    expect(loopTrack(line(false, [0, 0, 0], [6, 3, 0], [12, 6, 0], [6, 6, 0]), true)).toMatchObject(
      { stopped: 'slope' },
    );
    const hill = line(false, [0, 0, 0], [4, 0, 9], [8, 6, 0]);
    expect(removeTrackPoint(hill, 1).stopped).toBeNull();
    const round = line(false, [0, 0, 0], [0, 3, 8], [1, 6, 0]);
    expect(removeTrackPoint(round, 1)).toEqual({ track: round, stopped: 'slope' });
  });

  it('leaves enough points for a track, and for a loop', () => {
    const two = line(false, [0, 0, 0], [5, 0, 0]);
    expect(removeTrackPoint(two, 0)).toEqual({ track: two, stopped: 'points' });
    expect(loopTrack(two, true)).toEqual({ track: two, stopped: 'points' });
    const three = circle(3, 5);
    expect(removeTrackPoint(three, 0)).toEqual({ track: three, stopped: 'points' });
    expect(loopTrack(three, false).track.looped).toBe(false);
    expect(loopTrack(three, true)).toEqual({ track: three, stopped: null });
  });

  it('counts the metres of the join, and the gap between the ends', () => {
    const open = line(false, [0, 0, 0], [900, 0, 0], [900, 0, 900]);
    expect(loopTrack(open, true)).toEqual({ track: open, stopped: 'length' });
    const near = line(false, [0, 0, 0], [5, 0, 5], [0.05, 0, 0]);
    expect(loopTrack(near, true).stopped).toBe('close');
  });

  it('does nothing with a number that is not one, or a point that is not there', () => {
    const track = circle(4, 5);
    const none = { track, stopped: null };
    expect(moveTrackPoint(track, 0, v(NaN, 0, 0))).toEqual(none);
    expect(moveTrackPoint(track, 0, v(0, Infinity, 0))).toEqual(none);
    expect(turnTrackPoint(track, 0, NaN)).toEqual(none);
    expect(resizeTrack(track, NaN)).toEqual(none);
    expect(removeTrackPoint(track, 9)).toEqual(none);
    expect(turnTrackPoint(track, 9, 0)).toEqual(none);
  });

  it('never says a whole turn for a direction worked out', () => {
    for (const shape of TRACK_SHAPES) {
      const track = newTrack(shape, v(0, 0, 0), { rails: true });
      for (const i of track.points.keys()) expect(trackDirection(track, i)).toBeLessThan(0.9995);
    }
    expect(trackDirection(newTrack('eight', v(0, 0, 0), { rails: true }), 4)).toBe(0);
  });
});

describe('newTrack', () => {
  const at = v(3, 0.5, -2);
  /** The tightest bend: half a metre along, how much the direction turns. */
  const tightest = (track: TrackLine, step: number) => {
    const curve = trackCurve(track);
    let least = Infinity;
    for (let d = step; d < curve.length - step; d += step) {
      const [a, b] = [curve.at(d).forward, curve.at(d + step).forward];
      const turn = Math.acos(Math.min(1, a.x * b.x + a.y * b.y + a.z * b.z));
      if (turn > 1e-6) least = Math.min(least, step / turn);
    }
    return least;
  };

  it('fits a train on every shape with rails, and is small without', () => {
    for (const shape of TRACK_SHAPES) {
      const big = newTrack(shape, at, { rails: true });
      expect(tightest(big, 0.5), shape).toBeGreaterThan(16);
      expect(trackMetres(big)).toBeLessThan(TRACK_EDIT_LIMITS.metres / 4);
      const small = newTrack(shape, at, { rails: false });
      expect(trackMetres(small), shape).toBeLessThan(60);
      expect(big.looped).toBe(shape !== 'straight');
      // Every point can be moved, as nothing is past a limit from the start.
      expect(moveTrackPoint(small, 0, add1(small)).stopped, shape).toBeNull();
    }
  });
  const add1 = (track: TrackLine) => {
    const { x, y, z } = track.points[0]!.position;
    return v(x + 0.1, y, z);
  };

  it('has its nearest side where somebody looks, whichever way that is', () => {
    for (const facing of [0, 0.25, 0.5, 0.75, -0.25, 1.02]) {
      const a = Math.round(facing * 4) * (Math.PI / 2);
      for (const shape of TRACK_SHAPES) {
        const { points } = newTrack(shape, at, { rails: true, facing });
        const away = points.map(
          ({ position: p }) => (p.x - at.x) * Math.sin(a) + (p.z - at.z) * Math.cos(a),
        );
        expect(Math.min(...away), `${shape} ${facing}`).toBeCloseTo(0, 2);
        expect(points.every((p) => p.position.y === at.y)).toBe(true);
      }
    }
  });
});
