/**
 * A scene's tracks on the scene view (spec 24, section 6): the line each is drawn as, the chosen
 * one's handles, and what a press lands on. Our own code, without Babylon.js, so that both stages
 * agree.
 */
import type { TrackSetup, Vec3 } from '@storystage/story-api';
import type { EditTarget, TrackTarget } from './contract.ts';
import { FAR, toView, type Ray } from './editing.ts';
import { toSegment, type Viewing } from './handles.ts';
import { add, dot, length, rotate, scale, sub, unit, v } from './math.ts';
import { RAILS } from './rails.ts';
import { placeAfter, trackCurve, type TrackCurve, type TrackLine } from './track.ts';

/** How near a press must be, in CSS pixels. */
export interface TrackReach {
  readonly point: number;
  readonly add: number;
  readonly line: number;
}
export const TRACK_MOUSE: TrackReach = { point: 12, add: 12, line: 8 };
/** A finger's targets are at least 44 pixels across. */
export const TRACK_FINGER: TrackReach = { point: 22, add: 22, line: 22 };

/** A plus is left out this near a point's handle, in CSS pixels, so that neither hides the other. */
const CROWDED = 44;
/** The drawn line has a place at least this often, in metres, and at every bend. */
const OFTEN = 2;
const FINEST = 0.25;
/** How far a line may bend between two of its places: about two degrees. */
const BEND = Math.cos(0.035);
/** An object this much nearer than the line, in metres, is in front of it. */
const IN_FRONT = 0.1;

/** The place on the view that a ray from its camera goes through, in CSS pixels. */
export const placeOnView = ({ origin, direction }: Ray, view: Viewing) =>
  toView(view.pose, view.lens, view.width, view.height, add(origin, scale(direction, FAR)))!;

/** Whether there's such a track, and such a point on it. */
export const hasTrack = (tracks: readonly TrackSetup[], { track, point = 0 }: TrackTarget) =>
  tracks.some((t) => t.id === track && t.points[point] !== undefined);

/** What's still chosen once the scene has changed: a track stays, without a point that has gone. */
export function stillChosen(
  target: EditTarget | null,
  has: (target: EditTarget) => boolean,
): EditTarget | null {
  if (!target || has(target)) return target;
  const whole = 'track' in target ? { track: target.track } : null;
  return whole && has(whole) ? whole : null;
}

/** The places a track's line is drawn through. */
export function linePath(curve: TrackCurve): Vec3[] {
  const n = Math.max(1, Math.ceil(curve.length / FINEST));
  const path: Vec3[] = [];
  let [from, way] = [-Infinity, v(0, 0, 0)];
  for (let i = 0; i <= n; i++) {
    const along = (curve.length * i) / n;
    // The end of a loop is its start: just short of it, the curve doesn't go back to the beginning.
    const { position, forward } = i === n ? curve.at(curve.length - 1e-9) : curve.at(along);
    if (i < n && along - from < OFTEN && dot(way, forward) > BEND) continue;
    path.push(position);
    [from, way] = [along, forward];
  }
  return path;
}

interface Drawn {
  readonly path: readonly Vec3[];
  /** The place for a new point after each one, half-way to the next. */
  readonly adds: readonly Vec3[];
}
/** By the track itself, which never changes: a new one is made for each change. */
const known = new WeakMap<TrackLine, Drawn>();

/** A track's line and its pluses' places, worked out once. */
export function drawnTrack(track: TrackLine): Drawn {
  let drawn = known.get(track);
  if (!drawn) {
    const sides = track.looped ? track.points : track.points.slice(1);
    drawn = { path: linePath(trackCurve(track)), adds: sides.map((_, i) => placeAfter(track, i)) };
    known.set(track, drawn);
  }
  return drawn;
}

/** A handle on the chosen track: one of its points, or a plus that adds one after it. */
export interface TrackHandle {
  readonly kind: 'point' | 'add';
  readonly index: number;
  readonly place: Vec3;
  /** Where it is on the view, in CSS pixels. */
  readonly x: number;
  readonly y: number;
}

/** The chosen track's handles that are in front of the camera. */
export function trackHandles(track: TrackLine, view: Viewing): TrackHandle[] {
  const seen = (kind: TrackHandle['kind'], places: readonly Vec3[]) =>
    places.flatMap((place, index): TrackHandle[] => {
      const at = toView(view.pose, view.lens, view.width, view.height, place);
      return at ? [{ kind, index, place, x: at.x, y: at.y }] : [];
    });
  const points = seen(
    'point',
    track.points.map((p) => p.position),
  );
  const adds = seen('add', drawnTrack(track).adds).filter(({ x, y }) =>
    points.every((p) => Math.hypot(p.x - x, p.y - y) >= CROWDED),
  );
  return [...points, ...adds];
}

/** The nearest handle to a place on the view, within reach. */
export function trackHandleAt(
  handles: readonly TrackHandle[],
  x: number,
  y: number,
  reach: TrackReach,
): TrackHandle | null {
  let [best, least]: [TrackHandle | null, number] = [null, Infinity];
  for (const handle of handles) {
    const off = Math.hypot(handle.x - x, handle.y - y);
    if (off <= reach[handle.kind] && off < least) [best, least] = [handle, off];
  }
  return best;
}

/** Where a press takes hold of a track: near its line on the view, or anywhere on its rails. */
function lineAt(track: TrackSetup, view: Viewing, ray: Ray, x: number, y: number, reach: number) {
  const { path } = drawnTrack(track);
  const forward = rotate(view.pose.rotation, v(0, 0, 1));
  const half = track.rails ? (RAILS.sleeperLong * track.rails.gauge) / 2 : 0;
  const seen = path.map((p) => toView(view.pose, view.lens, view.width, view.height, p));
  let [best, least]: [Vec3 | null, number] = [null, reach];
  let [on, near]: [Vec3 | null, number] = [null, Infinity];
  for (let i = 1; i < path.length; i++) {
    const [p, q, a, b] = [path[i - 1]!, path[i]!, seen[i - 1], seen[i]];
    if (a && b) {
      const { off, part } = toSegment(x, y, a, b);
      if (off <= least) {
        // Half-way on the view is nearer than half-way in the scene.
        const deep = (at: Vec3) => dot(sub(at, view.pose.position), forward);
        const [far, close] = [part * deep(p), (1 - part) * deep(q)];
        [best, least] = [add(p, scale(sub(q, p), far / (far + close))), off];
      }
    }
    if (half === 0) continue;
    const rail = onStretch(ray, p, q);
    if (rail && rail.off <= half && rail.distance < near) [on, near] = [rail.at, rail.distance];
  }
  return on ?? best;
}

/** Where a ray meets the level of a short stretch of track, and how far from its middle that is. */
function onStretch(ray: Ray, p: Vec3, q: Vec3) {
  const along = v(q.x - p.x, 0, q.z - p.z);
  const long = dot(along, along);
  let part = 0.5;
  let at = p;
  let distance = 0;
  // Twice: on a slope, the first try says which height to look at.
  for (let k = 0; k < 2; k++) {
    distance = (p.y + part * (q.y - p.y) - ray.origin.y) / ray.direction.y;
    if (!(distance > 0) || !Number.isFinite(distance)) return null;
    at = add(ray.origin, scale(ray.direction, distance));
    const from = v(at.x - p.x, 0, at.z - p.z);
    part = long === 0 ? 0 : Math.min(1, Math.max(0, dot(from, along) / long));
  }
  const off = Math.hypot(at.x - p.x - part * along.x, at.z - p.z - part * along.z);
  return { at, distance, off };
}

/**
 * The track whose line is at a place on the view, and where it's taken hold of. `blocked` gives how
 * far along a ray the nearest object is: somebody standing in front of a line is chosen, not it.
 */
export function trackAt(
  tracks: readonly TrackSetup[],
  view: Viewing,
  ray: Ray,
  x: number,
  y: number,
  reach: TrackReach,
  blocked: (ray: Ray) => number | null,
): { readonly track: string; readonly at: Vec3; readonly distance: number } | null {
  let best: { track: string; at: Vec3; distance: number } | null = null;
  for (const track of tracks) {
    const at = lineAt(track, view, ray, x, y, reach.line);
    const way = at && sub(at, ray.origin);
    const direction = way && unit(way);
    if (!direction) continue;
    const distance = length(way);
    if (best && distance >= best.distance) continue;
    const front = blocked({ origin: ray.origin, direction });
    if (front === null || front > distance - IN_FRONT) best = { track: track.id, at, distance };
  }
  return best;
}
