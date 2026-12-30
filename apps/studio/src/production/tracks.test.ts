import { indexProgram, type NodeId } from '@storystage/ast';
import {
  exampleProduction,
  isTrackField,
  trackProblems,
  type Production,
} from '@storystage/production';
import { TRACK_EDIT_LIMITS, newTrack, resizeTrack, trackCurve } from '@storystage/stage';
import { IDENTITY, type Transform } from '@storystage/story-api';
import { checkProgram } from '@storystage/story-api/program-check';
import { describe, expect, it, vi } from 'vitest';
import { sceneType } from './characters.ts';
import type { NamedStep } from './sceneFields.ts';
import {
  GAUGE,
  addTrack,
  lookingAt,
  noRoomFor,
  nudgeTrack,
  otherMetres,
  placePoint,
  removeTrack,
  renameTrack,
  slide,
  tracksOf,
  withTrack,
  writeTrack,
} from './tracks.ts';

const example = exampleProduction();
const scene = example.scenes[0]!.id;
const label = (name: string) => `Add ${name}`;
const AT = { x: 0, y: 0, z: 5 };
const circle = newTrack('circle', AT, { rails: false });
const straight = newTrack('straight', AT, { rails: false });
/** Looking along +Z, as the scene is made. */
const view: Transform = IDENTITY;

function after(made: NamedStep): Production {
  if (!made.ok) throw new Error(made.refusal.code);
  return made.step.production;
}
const add = (p: Production, rails = true) => after(addTrack(p, scene, circle, rails, label));
const fields = (p: Production) =>
  sceneType(p, scene)!
    .fields.filter(isTrackField)
    .map((f) => f.name);

/** The example with track1, and its first object going along it. */
function going(): { p: Production; use: NodeId } {
  const p = add(example);
  const type = sceneType(p, scene)!;
  const [thing, track] = [type.fields[0]!, type.fields.find(isTrackField)!];
  const method = type.methods.find((m) => m.id === p.scenes[0]!.method)!;
  const id = (n: number) => `tk000${n}` as unknown as NodeId;
  const self = (n: number) => ({ id: id(n), kind: 'this' as const });
  const step = {
    id: id(1),
    kind: 'call' as const,
    callee: { kind: 'story' as const, name: 'goAlong' },
    target: { id: id(2), kind: 'fieldRef' as const, target: self(3), field: thing.id },
    args: { track: { id: id(4), kind: 'fieldRef' as const, target: self(5), field: track.id } },
    details: {},
  };
  const program = {
    ...p.program,
    types: p.program.types.map((t) =>
      t.id !== type.id
        ? t
        : {
            ...t,
            methods: t.methods.map((m) =>
              m.id === method.id ? { ...m, body: [...m.body, step] } : m,
            ),
          },
    ),
  };
  return { p: { ...p, program }, use: id(4) };
}

describe('a scene’s tracks (spec 24)', () => {
  it('adds one to the code and the set-up as one step, and undoes both', () => {
    const made = addTrack(example, scene, circle, true, label);
    const p = after(made);
    expect(fields(p)).toEqual(['track1']);
    expect(tracksOf(p, scene)).toEqual([
      { id: 'track1', points: circle.points, looped: true, rails: { gauge: GAUGE } },
    ]);
    expect(trackProblems(tracksOf(p, scene))).toEqual([]);
    expect(checkProgram(p.program)).toEqual(checkProgram(example.program));
    expect(made.ok && made.step.label).toBe('Add track1');
    expect(fields(add(p))).toEqual(['track1', 'track2']);
    expect(tracksOf(add(example, false), scene)[0]).not.toHaveProperty('rails');
  });

  it('leaves no list behind when the last one goes', () => {
    const p = after(removeTrack(add(example), scene, 'track1', 'Remove track1'));
    expect(p.scenes[0]!.setup).not.toHaveProperty('tracks');
    expect(p.scenes[0]!.setup).toEqual(example.scenes[0]!.setup);
    expect(fields(p)).toEqual([]);
  });

  it('stays while something goes along it, and says which block', () => {
    const { p, use } = going();
    expect(removeTrack(p, scene, 'track1', 'Remove track1')).toEqual({
      ok: false,
      refusal: { code: 'objectInUse', uses: [use] },
    });
  });

  it('is renamed with the blocks that go along it', () => {
    const { p, use } = going();
    const next = after(renameTrack(p, scene, 'track1', 'the big loop', 'Rename track1'));
    expect(tracksOf(next, scene).map((t) => t.id)).toEqual(['theBigLoop']);
    expect(fields(next)).toEqual(['theBigLoop']);
    expect(indexProgram(next.program).has(use)).toBe(true);
  });

  it('has room for 8 tracks, and 2,000 m of them', () => {
    let p = example;
    for (let n = 0; n < 8; n++) {
      expect(noRoomFor(tracksOf(p, scene), circle)).toBeNull();
      p = add(p);
    }
    expect(noRoomFor(tracksOf(p, scene), circle)).toBe('tracks');
    const long = { looped: false, points: [0, 1990].map((x) => ({ position: { ...AT, x } })) };
    const one = tracksOf(after(addTrack(example, scene, long, false, label)), scene);
    expect(noRoomFor(one, circle)).toBe('length');
    expect(otherMetres(one, 'track1')).toBe(0);
    expect(otherMetres(one, 'track2')).toBe(1990);
  });

  it('changes its line and keeps its rails, or the other way round', () => {
    const p = add(example);
    const [track] = tracksOf(p, scene);
    const moved = withTrack(p, scene, 'track1', straight, track!.rails);
    expect(tracksOf(moved, scene)).toEqual([
      { id: 'track1', points: straight.points, looped: false, rails: { gauge: GAUGE } },
    ]);
    expect(tracksOf(withTrack(p, scene, 'track1', circle, undefined), scene)).toEqual([
      { id: 'track1', points: circle.points, looped: true },
    ]);
  });
});

describe('moving a track from the panel', () => {
  const key = (k: string, point: number | null, shift = false) =>
    nudgeTrack(straight, point, k, shift, view, 0)!;

  it('moves one point as the view sees it: 10 cm, or 1 m with Shift', () => {
    const [first, last] = straight.points.map((p) => p.position);
    const away = key('ArrowUp', 1);
    expect(away).toMatchObject({ kind: 'move', stopped: null });
    expect(away.track.points[0]!.position).toEqual(first);
    expect(away.track.points[1]!.position.z).toBeCloseTo(last!.z + 0.1, 6);
    expect(key('PageUp', 1, true).track.points[1]!.position.y).toBeCloseTo(1, 6);
  });

  it('moves all of it when no point is chosen, and makes it bigger and smaller', () => {
    const up = key('PageUp', null);
    expect(up.track.points.map((p) => p.position.y)).toEqual([0.1, 0.1]);
    const long = trackCurve(straight).length;
    expect(key('+', null)).toMatchObject({ kind: 'size', stopped: null });
    expect(trackCurve(key('+', null).track).length).toBeCloseTo(long * 1.1, 6);
    expect(nudgeTrack(straight, 0, '+', false, view, 0)).toBeNull();
    expect(nudgeTrack(straight, null, 'q', false, view, 0)).toBeNull();
  });

  it('says what stopped it: the slope, or the edge of the scene', () => {
    const steep = placePoint(straight, 1, { ...straight.points[1]!.position, y: 40 }, 0);
    expect(steep.stopped).toBe('slope');
    expect(steep.track.points[1]!.position.y).toBeGreaterThan(5);
    const far = placePoint(straight, 1, { ...straight.points[1]!.position, x: 900 }, 0);
    expect(far.stopped).toBe('edge');
    expect(far.track.points[1]!.position.x).toBe(500);
    const down = slide(straight, { x: 0, y: -11, z: 0 });
    expect(down.stopped).toBe('edge');
    expect(down.track.points.map((p) => p.position.y)).toEqual([-10, -10]);
    // At the edge already, it doesn't jump back.
    expect(slide(down.track, { x: 0, y: -1, z: 0 }).track).toEqual(down.track);
  });
});

describe('where a new track lands', () => {
  /** A camera 1.6 m up, looking straight out: the horizon is in the middle of its picture. */
  const level = { ...IDENTITY, position: { x: 0, y: 1.6, z: -5 } };
  /** The ground a picture shows, seen by a camera that tilts down by `tilt`. */
  const ground = (camera: Transform, tilt: number) => (down: number) => {
    const angle = tilt + (down - 0.5) * 0.6;
    if (angle <= 0) return null;
    const { x, y, z } = camera.position;
    return { x, y: 0, z: z + y / Math.tan(angle) };
  };

  it('is the middle of the picture, looking down at the ground', () => {
    const asked: number[] = [];
    const looking = lookingAt(level, (down) => (asked.push(down), ground(level, 0.4)(down)));
    expect(asked).toEqual([0.5]);
    expect(looking.at.z).toBeCloseTo(-5 + 1.6 / Math.tan(0.4), 6);
    expect(looking.facing).toBeCloseTo(0, 6);
  });

  // It went under the bottom of the picture: 4 m ahead is too near for a level camera to see.
  it('is ground that’s in the picture, and near enough to see, when the middle is the horizon', () => {
    const { at } = lookingAt(level, ground(level, 0));
    const away = at.z - level.position.z;
    expect(away).toBeLessThanOrEqual(20);
    expect(Math.atan(1.6 / away)).toBeLessThan(0.3);
  });

  it('goes no nearer than it must from high up', () => {
    const high = { ...IDENTITY, position: { x: 0, y: 40, z: 0 } };
    expect(lookingAt(high, ground(high, 0.6)).at.z).toBeCloseTo(40 / Math.tan(0.6), 6);
  });

  it('is a few metres ahead when there’s only sky', () => {
    expect(lookingAt(level, () => null).at).toEqual({ x: 0, y: 0, z: -1 });
  });
});

// Each of these gives back a new track with the same numbers (S1's find, 30 Dec).
describe('a change that a limit stops at once', () => {
  /** What's committed when `made` is written over `was`. */
  function written(was: typeof straight, made: typeof straight) {
    const film = after(addTrack(example, scene, was, false, label));
    const commit = vi.fn<(label: string, next: Production) => void>();
    const did = writeTrack({ production: film, commit }, scene, 'track1', 'Move', made, undefined);
    expect(did).toBe(commit.mock.calls.length > 0);
    return commit.mock.calls.length;
  }
  const high = {
    ...straight,
    points: straight.points.map((p) => ({ ...p, position: { ...p.position, y: 50 } })),
  };

  it('is no step when all of the track is at the edge already', () => {
    const up = slide(high, { x: 0, y: 1, z: 0 });
    expect(up.stopped).toBe('edge');
    expect(written(high, up.track)).toBe(0);
    expect(written(high, slide(high, { x: 0, y: -1, z: 0 }).track)).toBe(1);
  });

  it('is no step when the point is at the edge already', () => {
    const { x, z } = high.points[0]!.position;
    const up = placePoint(high, 0, { x, y: 51, z }, 0);
    expect(up.stopped).toBe('edge');
    expect(written(high, up.track)).toBe(0);
  });

  it('is no step when the track is as long as it can be', () => {
    const bigger = resizeTrack(
      straight,
      1.1,
      TRACK_EDIT_LIMITS.metres - trackCurve(straight).length,
    );
    expect(bigger.stopped).toBe('length');
    expect(written(straight, bigger.track)).toBe(0);
  });

  it('is a step when only the loop or a direction changes', () => {
    expect(written(circle, { ...circle, looped: false })).toBe(1);
    const turned = circle.points.map((p, n) => (n === 0 ? { ...p, heading: 0.2 } : p));
    expect(written(circle, { ...circle, points: turned })).toBe(1);
  });
});
