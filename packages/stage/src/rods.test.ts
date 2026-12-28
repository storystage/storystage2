import { jointName, type Vec3 } from '@storystage/story-api';
import { describe, expect, it } from 'vitest';
import { length, sub, v } from './math.ts';
import { fitRods, stopAt, isCore, overlap, type Rod } from './rods.ts';

const chest = jointName('chest');
const rod = (from: Vec3, to: Vec3, thick = 0.1, joint = chest): Rod => ({
  ...{ joint, from, to, thick },
  skin: thick * 1.2,
});
/** A person's trunk, a metre tall and 0.2 m from the middle to the front. */
const trunk = (x: number, z = 0) => rod(v(x, 0.5, z), v(x, 1.5, z), 0.2);

/** Points all over a tube, `wide` from its middle, from one end to the other. */
function tube(from: Vec3, to: Vec3, wide: number): Vec3[] {
  const way = sub(to, from);
  const side = Math.abs(way.x) > Math.abs(way.y) ? v(0, 1, 0) : v(1, 0, 0);
  const n = length(way);
  const w = v(way.x / n, way.y / n, way.z / n);
  const u = v(
    side.y * w.z - side.z * w.y,
    side.z * w.x - side.x * w.z,
    side.x * w.y - side.y * w.x,
  );
  const k = 1 / length(u);
  const t = v(w.y * u.z - w.z * u.y, w.z * u.x - w.x * u.z, w.x * u.y - w.y * u.x);
  const out: Vec3[] = [];
  for (let i = 0; i <= 40; i++)
    for (let j = 0; j < 12; j++) {
      const a = (j / 12) * 2 * Math.PI;
      const [c, s] = [wide * k * Math.cos(a), wide * k * Math.sin(a)];
      const at = (p: 'x' | 'y' | 'z') => from[p] + (way[p] * i) / 40 + c * u[p] + s * t[p];
      out.push(v(at('x'), at('y'), at('z')));
    }
  return out;
}

describe('a rod', () => {
  it('lies along what it is fitted to, whichever way that goes, and is as thick', () => {
    for (const to of [v(0, 1, 0), v(1, 0, 0), v(0, 0, 1), v(0.6, -0.5, 0.6), v(-0.7, 0.7, 0)]) {
      const fitted = fitRods(chest, tube(v(0, 0, 0), to, 0.1))[0]!;
      expect(fitted.thick).toBeCloseTo(0.1, 2);
      expect(fitted.skin).toBeCloseTo(0.1, 2);
      const way = sub(fitted.to, fitted.from);
      const along = Math.abs(way.x * to.x + way.y * to.y + way.z * to.z);
      expect(along / (length(way) * length(to))).toBeGreaterThan(0.999);
      // Its round ends are inside, less the 3 points in 100 left out at each.
      const long = length(way) + 2 * fitted.thick;
      expect(long).toBeGreaterThan(0.9 * length(to));
      expect(long).toBeLessThanOrEqual(length(to) + 1e-9);
    }
  });

  it('leaves out the little that sticks out a long way', () => {
    const plain = fitRods(chest, tube(v(0, 0, 0), v(0, 1, 0), 0.1))[0]!;
    const feather = Array.from({ length: 10 }, (_, i) => v(0, 1 + i / 10, 0));
    const fitted = fitRods(chest, [...tube(v(0, 0, 0), v(0, 1, 0), 0.1), ...feather])[0]!;
    expect(Math.max(fitted.from.y, fitted.to.y)).toBeLessThan(1);
    expect(fitted.thick).toBeCloseTo(plain.thick, 2);
  });

  it('is a ball for something as wide as it is long, and never thinner than it is told', () => {
    const ball = fitRods(chest, tube(v(0, 0, 0), v(0, 0.2, 0), 0.1))[0]!;
    expect(length(sub(ball.to, ball.from))).toBeLessThan(0.02);
    const sheet = Array.from({ length: 100 }, (_, i) => v((i % 10) / 10, Math.floor(i / 10), 0));
    expect(fitRods(chest, sheet, { least: 0.5 })[0]!.thick).toBe(0.5);
    const same = Array.from({ length: 20 }, () => v(1, 2, 3));
    expect(fitRods(chest, same, { least: 0.01 })[0]).toMatchObject({
      from: v(1, 2, 3),
      thick: 0.01,
    });
  });

  it('is several side by side for something flat, none sticking out in front', () => {
    // A biscuit 1 m tall, 0.6 m wide and 0.1 m thick, turned a little to one side.
    const [c, s] = [Math.cos(0.4), Math.sin(0.4)];
    const biscuit: Vec3[] = [];
    for (let i = 0; i <= 20; i++)
      for (let j = 0; j <= 12; j++)
        for (const z of [-0.05, 0.05]) {
          const x = 0.6 * (j / 12 - 0.5);
          biscuit.push(v(x * c + z * s, i / 20, z * c - x * s));
        }
    const rods = fitRods(chest, biscuit, { across: 4 });
    expect(rods).toHaveLength(4);
    for (const r of rods) {
      expect(r.skin).toBeCloseTo(0.05, 6);
      for (const p of [r.from, r.to]) expect(Math.abs(p.x * s + p.z * c)).toBeLessThan(0.001);
    }
    const across = rods.map((r) => r.from.x * c - r.from.z * s).sort((a, b) => a - b);
    expect(across[0]).toBeLessThan(-0.2);
    expect(across[3]).toBeGreaterThan(0.2);
    // One alone is no thicker, and leaves the edges out. A few points sticking out get none.
    expect(fitRods(chest, biscuit)).toHaveLength(1);
    expect(fitRods(chest, biscuit)[0]!.skin).toBeCloseTo(0.05, 6);
    const fin = tube(v(0.3, 0.5, 0), v(0.6, 0.5, 0), 0.05).filter((_, i) => i % 8 === 0);
    const finned = [...tube(v(0, 0, 0), v(0, 1, 0), 0.1), ...fin];
    expect(fitRods(chest, finned, { across: 4 })).toHaveLength(1);
    // Another as near as it can be in front isn't in it.
    const next = fitRods(
      chest,
      biscuit.map((p) => v(p.x + 0.101 * s, p.y, p.z + 0.101 * c)),
      { across: 4 },
    );
    expect(overlap(rods, next)).toBeNull();
  });

  it('needs enough points to go by', () => {
    expect(fitRods(chest, [v(0, 0, 0), v(0, 1, 0)])).toEqual([]);
  });

  it('is of the body or of a limb', () => {
    const of = (name: string) => isCore(rod(v(0, 0, 0), v(0, 1, 0), 1, jointName(name)));
    for (const j of ['hips', 'spine', 'spineBase', 'upperChest', 'neck', 'head', 'pelvis'])
      expect(of(j)).toBe(true);
    for (const j of ['leftHand', 'leftUpperArm', 'tail', 'leftEar', 'rightWingTip', 'leftToes'])
      expect(of(j)).toBe(false);
  });
});

describe('two bodies', () => {
  it('are in each other only as far as they go in', () => {
    expect(overlap([trunk(0)], [trunk(0.41)])).toBeNull();
    const o = overlap([trunk(0)], [trunk(0.3)])!;
    expect(o.depth).toBeCloseTo(0.1, 9);
    expect(o.share).toBeCloseTo(0.5, 9);
    expect(o.point.x).toBeCloseTo(0.15, 9);
    expect(overlap([], [trunk(0)])).toBeNull();
  });

  it('are measured where they are deepest, for the thinner of the two', () => {
    const body = rod(v(0, 0.5, 0), v(0, 1.45, 0), 0.2);
    const neck = rod(v(0, 1.6, 0), v(0, 1.7, 0), 0.05, jointName('neck'));
    const arm = rod(v(-0.5, 1.65, 0), v(0.5, 1.65, 0), 0.05, jointName('leftUpperArm'));
    const o = overlap([body, neck], [arm])!;
    // The arm goes right through the neck, and only just touches the trunk.
    expect(o).toMatchObject({ a: 'neck', b: 'leftUpperArm' });
    expect(o.share).toBeCloseTo(2, 9);
  });

  it('are found crossed, end to end, side by side, and as balls', () => {
    const across = rod(v(-1, 1, 0.25), v(1, 1, 0.25), 0.1);
    expect(overlap([trunk(0)], [across])!.depth).toBeCloseTo(0.05, 9);
    const above = rod(v(0, 1.75, 0), v(0, 2.5, 0), 0.1);
    expect(overlap([trunk(0)], [above])!.depth).toBeCloseTo(0.05, 9);
    const ball = (x: number) => rod(v(x, 1, 0), v(x, 1, 0), 0.1);
    expect(overlap([ball(0)], [ball(0.15)])!.depth).toBeCloseTo(0.05, 9);
    expect(overlap([ball(0.25)], [trunk(0)])!.depth).toBeCloseTo(0.05, 9);
    expect(overlap([trunk(0)], [ball(0.25)])!.depth).toBeCloseTo(0.05, 9);
  });
});

describe('a hand on its way to a body', () => {
  const body = [trunk(0), rod(v(0, 1.8, 0), v(0, 1.8, 0), 0.15, jointName('head'))];
  /** Where it stops. */
  const none = { thick: 0, long: 0 };
  const stop = (start: Vec3, end: Vec3, thick = 0) => {
    const k = stopAt(start, end, body, { thick, long: 0 })?.free ?? 1;
    const at = (p: 'x' | 'y' | 'z') => start[p] + (end[p] - start[p]) * k;
    return v(at('x'), at('y'), at('z'));
  };
  /** How far a point is from the surface; less than 0 inside. */
  const off = (p: Vec3) =>
    Math.min(
      ...body.map((r) => {
        const y = Math.max(r.from.y, Math.min(r.to.y, p.y));
        return length(sub(p, v(0, y, 0))) - r.skin;
      }),
    );

  it('stops at the side of it, or that much short', () => {
    expect(stop(v(2, 1, 0), v(0, 1, 0)).x).toBeCloseTo(0.24, 9);
    expect(stop(v(2, 1, 0), v(0, 1, 0), 0.05).x).toBeCloseTo(0.29, 9);
    expect(stop(v(2, 1, 0), v(-2, 1, 0)).x).toBeCloseTo(0.24, 9);
  });

  it('stops at what it comes to first, and at a round end', () => {
    expect(stop(v(0, 3, 0), v(0, 0, 0)).y).toBeCloseTo(1.98, 9);
    expect(stop(v(0, 0, 0), v(0, 3, 0)).y).toBeCloseTo(0.26, 9);
  });

  it('says which way the body is from there, turning smoothly from one part to the next', () => {
    expect(stopAt(v(2, 1, 0), v(0, 1, 0), body, none)!.into.x).toBeCloseTo(-1, 9);
    let last: Vec3 | null = null;
    for (let i = 0; i <= 400; i++) {
      const y = 0.8 + i / 400;
      const to = stopAt(v(2, y, 0), v(0, y, 0), body, none)!.into;
      expect(length(to)).toBeCloseTo(1, 9);
      if (last) expect(length(sub(to, last))).toBeLessThan(0.1);
      last = to;
    }
  });

  it('lies flatter the nearer it comes, before its fingers would go in', () => {
    const size = { thick: 0.02, long: 0.2 };
    const flat = (x: number) => stopAt(v(2, 1, 0), v(x, 1, 0), body, size)?.flat ?? 0;
    // Its wrist stops 0.26 m from the middle, and its fingers go 0.2 m further.
    expect(flat(0.5)).toBe(0);
    // Straight on, its fingertips would be right at the surface. It's a little turned already.
    expect(flat(0.46)).toBeCloseTo(0.26, 1);
    // Half way, they'd be there at 60 degrees, two thirds of a quarter turn.
    expect(flat(0.36)).toBeCloseTo(0.68, 1);
    expect(flat(0.26)).toBeGreaterThan(0.95);
    expect(flat(0)).toBeGreaterThan(0.95);
  });

  it('goes all the way past it, short of it, or away from it', () => {
    expect(stopAt(v(2, 1, 0.5), v(-2, 1, 0.5), body, none)).toBeNull();
    expect(stopAt(v(2, 1, 0), v(0.5, 1, 0), body, none)).toBeNull();
    expect(stopAt(v(1, 1, 0), v(2, 1, 0), body, none)).toBeNull();
    expect(stopAt(v(0.5, 0, 0), v(0.5, 2, 0), body, none)).toBeNull();
    expect(stopAt(v(1, 1, 0), v(1, 1, 0), body, none)).toBeNull();
    expect(stopAt(v(2, 1, 0), v(0, 1, 0), [], none)).toBeNull();
  });

  it('comes out from inside, but goes no deeper', () => {
    expect(stopAt(v(0.1, 1, 0), v(2, 1, 0), body, none)?.free ?? 1).toBe(1);
    expect(stopAt(v(0.1, 1, 0), v(-2, 1, 0), body, none)!.free).toBe(0);
    expect(stopAt(v(0.1, 1, 0), v(0, 1, 0), body, none)!.free).toBe(0);
  });

  it('is never more than a little inside, from anywhere to anywhere', () => {
    // The same numbers every time.
    let seed = 7;
    const next = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1;
    let met = 0;
    for (let i = 0; i < 2000; i++) {
      const a = v(next(), 1 + next(), next());
      const b = v(next(), 1 + next(), next());
      if (off(a) < 0) continue;
      const at = stop(a, b);
      expect(off(at)).toBeGreaterThan(-0.05);
      if (length(sub(at, b)) > 0.05) met++;
    }
    expect(met).toBeGreaterThan(100);
  });

  it('never jumps as what it goes to, or comes from, moves a little', () => {
    let last: Vec3 | null = null;
    // Past the head and the trunk, over the top of the head, and round them.
    for (let i = 0; i <= 4000; i++) {
      const a = (i / 4000) * 2 * Math.PI;
      const at = stop(v(1.2, 1.4, 0), v(-0.6 * Math.cos(a), 1.5 + 0.9 * Math.sin(a), 0.3));
      if (last) expect(length(sub(at, last))).toBeLessThan(0.05);
      last = at;
    }
  });
});
