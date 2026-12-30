/**
 * A scene's tracks, as the set-up panel changes them (spec 24, section 6; workplan 27.3). Adding,
 * renaming and removing one changes the code too, as one step (`sceneFields.ts`). Everything else
 * changes only the set-up, through the stage's own functions, so that a number typed here and a
 * point dragged on the picture stop at the same limits.
 */
import { TRACK_TYPE, type Production, type SceneId } from '@storystage/production';
import { withSetup } from '@storystage/staging';
import {
  TRACK_EDIT_LIMITS,
  moveTrackPoint,
  resizeTrack,
  slideTrack,
  trackMetres,
  type TrackLine,
  type TrackStop,
} from '@storystage/stage';
import type { TrackSetup, Transform, Vec3 } from '@storystage/story-api';
import {
  addNamed,
  removeNamed,
  renameNamed,
  type FieldKind,
  type NamedStep,
} from './sceneFields.ts';
import type { Studio } from '../studio.ts';
import { aheadOf, inFrontOfCamera, nudgePlace } from './setup.ts';

const TRACKS: FieldKind<TrackSetup> = {
  called: 'track',
  type: TRACK_TYPE,
  read: (setup) => setup.tracks ?? [],
  // Left out when there are none, so a film without tracks is as it was.
  write: ({ tracks: _, ...setup }, tracks) => (tracks.length > 0 ? { ...setup, tracks } : setup),
};

/** How far apart new rails are, in metres: Alice's trains fit them (S4). */
export const GAUGE = 2.02;
export const GAUGE_LIMITS = { min: 0.1, max: 5, step: 0.1 };

/** How far off a point can be put, in metres: wide enough for the longest track. */
export const POINT_LIMITS = {
  x: { min: -500, max: 500, step: 0.1 },
  y: { min: -10, max: 50, step: 0.1 },
  z: { min: -500, max: 500, step: 0.1 },
} as const;

/** What stopped a change: one of a track's own limits, or the edge of where things can be put. */
export type Stop = TrackStop | 'edge';
export interface Change {
  readonly track: TrackLine;
  readonly stopped: Stop | null;
}

export const tracksOf = (p: Production, scene: SceneId): readonly TrackSetup[] =>
  p.scenes.find((s) => s.id === scene)?.setup.tracks ?? [];

/** The metres of the scene's other tracks: they all share 2,000. */
export const otherMetres = (tracks: readonly TrackSetup[], id: string): number =>
  tracks.reduce((sum, t) => (t.id === id ? sum : sum + trackMetres(t)), 0);

/** Why a scene has no room for one more like this, or `null` if it has. */
export function noRoomFor(
  tracks: readonly TrackSetup[],
  line: TrackLine,
): 'tracks' | 'length' | null {
  if (tracks.length >= TRACK_EDIT_LIMITS.tracks) return 'tracks';
  const metres = tracks.reduce((sum, t) => sum + trackMetres(t), trackMetres(line));
  return metres > TRACK_EDIT_LIMITS.metres ? 'length' : null;
}

/** Adds a track, with rails or as a hidden line. */
export const addTrack = (
  p: Production,
  scene: SceneId,
  { points, looped }: TrackLine,
  rails: boolean,
  label: (name: string) => string,
): NamedStep =>
  addNamed(
    TRACKS,
    p,
    scene,
    (id) => ({ id, points, looped, ...(rails ? { rails: { gauge: GAUGE } } : {}) }),
    label,
  );

/** Removes a track. Refused while something goes along it. */
export const removeTrack = (
  p: Production,
  scene: SceneId,
  name: string,
  label: string,
): NamedStep => removeNamed(TRACKS, p, scene, name, label);

/** Renames a track, and the blocks that go along it follow. */
export const renameTrack = (
  p: Production,
  scene: SceneId,
  was: string,
  typed: string,
  label: string,
): NamedStep => renameNamed(TRACKS, p, scene, was, typed, label);

/** The production with one of the scene's tracks changed: its points and loop, or its rails. */
export const withTrack = (
  p: Production,
  scene: SceneId,
  id: string,
  { points, looped }: TrackLine,
  rails: TrackSetup['rails'] | undefined,
): Production =>
  withSetup(p, scene, (setup) =>
    TRACKS.write(
      setup,
      TRACKS.read(setup).map((t) =>
        t.id === id ? { id, points, looped, ...(rails ? { rails } : {}) } : t,
      ),
    ),
  );

const AXES = ['x', 'y', 'z'] as const;

/** Whether two lines go the same way through the same points, whichever objects hold them. */
function sameLine(a: TrackLine, b: TrackLine): boolean {
  const near = (n: number, m: number) => Math.abs(n - m) < 1e-9;
  return (
    a.looped === b.looped &&
    a.points.length === b.points.length &&
    a.points.every((p, i) => {
      const q = b.points[i]!;
      const turned =
        p.heading === undefined || q.heading === undefined
          ? p.heading === q.heading
          : near(p.heading, q.heading);
      return turned && AXES.every((axis) => near(p.position[axis], q.position[axis]));
    })
  );
}

/**
 * Writes a change to one of the scene's tracks as a step of undo, and says whether it did. One that
 * a limit stopped where it was is no step: Undo would have nothing to show for it.
 */
export function writeTrack(
  studio: Pick<Studio, 'production' | 'commit'>,
  scene: SceneId,
  id: string,
  label: string,
  line: TrackLine,
  rails: TrackSetup['rails'] | undefined,
  key?: string,
): boolean {
  const was = tracksOf(studio.production, scene).find((t) => t.id === id);
  if (!was || (sameLine(was, line) && was.rails?.gauge === rails?.gauge)) return false;
  studio.commit(label, withTrack(studio.production, scene, id, line, rails), key);
  return true;
}
const within = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n));

/** A point moved to a place, or as near to it as the limits let it. */
export function placePoint(track: TrackLine, index: number, to: Vec3, others: number): Change {
  const from = track.points[index]?.position;
  if (!from) return { track, stopped: null };
  const kept = { ...to };
  // One that's further off already, from a film made by hand, stays there until it's moved in.
  for (const a of AXES)
    kept[a] = within(
      to[a],
      Math.min(POINT_LIMITS[a].min, from[a]),
      Math.max(POINT_LIMITS[a].max, from[a]),
    );
  const change = moveTrackPoint(track, index, kept, others);
  const edge = AXES.some((a) => kept[a] !== to[a]);
  return { track: change.track, stopped: change.stopped ?? (edge ? 'edge' : null) };
}

/** The whole track moved, no point of it past the edges. */
export function slide(track: TrackLine, by: Vec3): Change {
  const kept = { ...by };
  for (const a of AXES) {
    const all = track.points.map((p) => p.position[a]);
    const { min, max } = POINT_LIMITS[a];
    kept[a] = within(
      by[a],
      Math.min(0, min - Math.min(...all)),
      Math.max(0, max - Math.max(...all)),
    );
  }
  return {
    track: slideTrack(track, kept),
    stopped: AXES.some((a) => Math.abs(kept[a] - by[a]) > 1e-9) ? 'edge' : null,
  };
}

/**
 * A drag on the picture, kept within the edges: the stage has none of its own (S3). `was` is the
 * track before it, and `now` as the stage left it.
 */
export function keptDrag(
  was: TrackLine,
  now: TrackLine,
  point: number | undefined,
  stopped: TrackStop | null,
  others: number,
): Change {
  const n = point ?? 0;
  const [from, to] = [was.points[n]?.position, now.points[n]?.position];
  if (!from || !to || was.points.length !== now.points.length) return { track: now, stopped };
  const by = { x: to.x - from.x, y: to.y - from.y, z: to.z - from.z };
  const kept = point === undefined ? slide(was, by) : placePoint(was, point, to, others);
  return kept.stopped === null ? { track: now, stopped } : kept;
}

const ORIGIN: Vec3 = { x: 0, y: 0, z: 0 };

/**
 * What a key does to a track, or to one of its points: the arrow keys move it along the ground as
 * `view` sees it, and Page Up and Page Down raise and lower it, 10 cm, or 1 m with Shift. + and −
 * resize a whole track by 10%. `null` for a key that does nothing.
 */
export function nudgeTrack(
  track: TrackLine,
  point: number | null,
  key: string,
  shift: boolean,
  view: Transform,
  others: number,
): (Change & { readonly kind: 'move' | 'size' }) | null {
  if (point === null && ['+', '=', '-', '_'].includes(key)) {
    const grow = key === '+' || key === '=' ? 1.1 : 1 / 1.1;
    return { ...resizeTrack(track, grow, others), kind: 'size' };
  }
  const from = point === null ? ORIGIN : track.points[point]?.position;
  const to = from && nudgePlace(from, key, shift, view);
  if (!to) return null;
  return {
    ...(point === null ? slide(track, to) : placePoint(track, point, to, others)),
    kind: 'move',
  };
}

/** What a new track is made from: where somebody is looking, and which way, in turns. */
export interface LookingAt {
  readonly at: Vec3;
  readonly facing: number;
}

/** How far away a new track may land and still be seen well, in metres. */
const NEAR = 20;

/**
 * Where the view looks: the ground in the middle of the picture. When that's sky, or ground a long
 * way off, it's the first ground near enough going down from there, so that a new track lands
 * in the picture. With no ground in it at all, it's a few metres ahead. `groundAt` gives the
 * ground so far down the picture's middle, from 0 at the top to 1.
 */
export function lookingAt(view: Transform, groundAt: (down: number) => Vec3 | null): LookingAt {
  const ahead = aheadOf(view);
  const { x, y, z } = view.position;
  // From high up, all of the ground is further off.
  const near = Math.max(NEAR, 4 * y);
  let at: Vec3 | null = null;
  for (let step = 10; step < 20; step++) {
    const ground = groundAt(step / 20);
    if (!ground) continue;
    at = ground;
    if (Math.hypot(ground.x - x, ground.y - y, ground.z - z) <= near) break;
  }
  return {
    at: at ?? inFrontOfCamera(view).position,
    facing: Math.atan2(ahead.x, ahead.z) / (2 * Math.PI),
  };
}
