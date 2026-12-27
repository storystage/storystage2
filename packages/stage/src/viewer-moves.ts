/**
 * Moving things while a film plays (spec 23): what the viewer may move, the moves themselves, where
 * a thing can go, and what it's dropped on. Both stages use this one class, so they agree. It draws
 * nothing and hears no pointer: a stage gives it the timeline and the picture's shape.
 */
import {
  CAMERA,
  StageError,
  type Micros,
  type ObjectId,
  type StageEvent,
  type Vec3,
  type Watch,
} from '@storystage/story-api';
import type { Movable, ViewerMoves, ViewerStep, Way, Whereabouts } from './contract.ts';
import { ROOM_INSIDE } from './backdrops.ts';
import { FAR, boxPoints, rayHitsBox, toView, type Pose } from './editing.ts';
import { apart, footing, hullOf, overlap, within, type Hull } from './hull.ts';
import { add, axisTurns, length, mul, rotate, scale, sub, unit, v } from './math.ts';
import type { Timeline } from './timeline.ts';

/** How far a step goes, in metres, and a big one; and a turn, in turns. */
export const STEP = 0.1;
export const BIG_STEP = 1;
export const TURN_STEP = 0.125;

/** How many halvings find where a move has to stop: a big step to within a tenth of a millimetre. */
const HALVINGS = 14;
/** Two things put touching overlap by this much, or a twentieth of their reach if that's less. */
const TOUCH = 0.01;

/** How far a place is past each limit: 0 inside it. Each only ever stops a thing going further. */
interface Beyond {
  readonly ground: number;
  readonly room: number;
  readonly picture: number;
  readonly far: number;
}

export interface ViewerMovesOptions {
  /** The timeline now: a stage may make a new one when it loads. */
  readonly timeline: () => Timeline;
  /** The picture's width over its height. */
  readonly aspect: () => number;
  readonly fire: (event: StageEvent) => void;
  /** Something has moved, so what's drawn is to follow. */
  readonly moved?: () => void;
}

export class ViewerMover implements ViewerMoves {
  private readonly options: ViewerMovesOptions;
  /** What the program lets the viewer move, in the order it was asked for. */
  private allowed: readonly ObjectId[] = [];
  private on = true;
  /** What's held; whether letting go would be a drop; and whether `drag` has been fired for it. */
  private hold: { readonly object: ObjectId; moved: boolean; told: boolean } | null = null;
  /** Where each was before the viewer first moved it, or first moved it since a block last did. */
  private readonly homes = new Map<ObjectId, { readonly pose: Pose; last: Micros }>();
  private readonly listeners = new Set<(movable: readonly Movable[]) => void>();

  constructor(options: ViewerMovesOptions) {
    this.options = options;
  }

  // ---- For the stage -------------------------------------------------------------------------

  /** The program's watches: each call replaces the last. What can't be moved is left out. */
  watch(watches: readonly Watch[]): void {
    const { timeline } = this;
    const asked = watches.flatMap((w) => (w.kind === 'viewerMove' ? w.objects : []));
    const here = new Set(timeline.objects());
    this.allowed = [...new Set(asked)].filter(
      (id) => here.has(id) && id !== CAMERA && !timeline.isLight(id),
    );
    if (this.hold && !this.allowed.includes(this.hold.object)) this.letGo();
  }

  /** A load or a reset: nothing is held, and nothing has been moved. */
  forget(): void {
    this.hold = null;
    this.homes.clear();
  }

  /** After each `seek`: something hidden is put down, and the screen hears where everything is. */
  frame(): void {
    if (this.hold && this.hidden(this.hold.object)) this.letGo();
    if (this.listeners.size === 0) return;
    const movable = this.movable();
    for (const listener of [...this.listeners]) listener(movable);
  }

  dispose(): void {
    this.listeners.clear();
    this.forget();
  }

  // ---- The contract --------------------------------------------------------------------------

  allow(on: boolean): void {
    this.on = on;
    if (!on) this.letGo();
  }

  movable(): readonly Movable[] {
    return this.allowed
      .filter((id) => !this.hidden(id))
      .map((object) => {
        const points = this.points(object);
        const top = Math.max(...points.slice(0, 8).map((p) => p.y));
        const middle = points[8]!;
        return {
          object,
          inPicture: !!this.inPicture(middle),
          badge: this.badge(middle, v(middle.x, top, middle.z)),
          held: this.hold?.object === object,
        };
      });
  }

  neighbours(object: ObjectId): readonly ObjectId[] {
    this.known(object);
    return this.others(object);
  }

  onFrame(listener: (movable: readonly Movable[]) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  held(): ObjectId | null {
    return this.hold?.object ?? null;
  }

  pickUp(object: ObjectId): boolean {
    this.known(object);
    if (!this.on || !this.allowed.includes(object) || this.hidden(object)) return false;
    if (this.hold?.object === object) return true;
    this.putDown();
    this.hold = { object, moved: false, told: false };
    return true;
  }

  step(step: ViewerStep, big = false): boolean {
    const object = this.holding();
    if (object === null) return false;
    const from = this.pose(object);
    if (step === 'turnLeft' || step === 'turnRight') {
      const by = step === 'turnLeft' ? TURN_STEP : -TURN_STEP;
      const rotation = mul(axisTurns(v(0, 1, 0), by), from.rotation);
      this.put(object, this.insideRoom(object, from, { ...from, rotation }));
      return true;
    }
    const way = scale(this.way(step), big ? BIG_STEP : STEP);
    const { pose, whole } = this.asFar(object, from, add(from.position, way));
    if (pose) this.put(object, pose);
    return whole;
  }

  putTouching(other: ObjectId): boolean {
    this.known(other);
    const object = this.holding();
    if (object === null || !this.others(object).includes(other)) return false;
    const from = this.pose(object);
    const own = this.hull(object);
    const target = this.hull(other);
    const others = this.others(object).filter((id) => id !== other);
    const towards = Math.atan2(own.base.x - target.base.x, own.base.z - target.base.z);
    const before = this.beyond(object, from);
    const level = this.beyond(other, this.pose(other)).ground;
    let best: { readonly pose: Pose; readonly touched: number } | null = null;
    // Round the other from the side it's on now: nearest first, and touching nothing else if it can.
    for (const eighth of [0, 1, -1, 2, -2, 3, -3, 4]) {
      const angle = towards + (eighth / 8) * 2 * Math.PI;
      const way = v(Math.sin(angle), 0, Math.cos(angle));
      const reach = footing(target, way.x, way.z) + footing(own, -way.x, -way.z);
      const base = add(target.base, scale(way, reach - Math.min(TOUCH, reach / 20)));
      const pose = { ...from, position: add(from.position, sub(base, own.base)) };
      const { ground, room, picture, far } = this.beyond(object, pose);
      if (room > 0 || picture > 0 || far > 0 || ground > Math.max(before.ground, level)) continue;
      const hull = this.hull(object, pose);
      if (!within(hull, target)) continue;
      const touched = others.filter((id) => within(hull, this.hull(id))).length;
      if (!best || touched < best.touched) best = { pose, touched };
      if (touched === 0) break;
    }
    if (!best) return false;
    this.put(object, best.pose);
    return true;
  }

  putBack(): boolean {
    const object = this.holding();
    const home = object === null ? undefined : this.home(object);
    if (object === null || !home) return false;
    const { timeline } = this;
    this.put(object, timeline.carriedPose(object, home.pose));
    this.homes.delete(object);
    // Putting it back is not dropping it, unless it's moved again. Whatever heard it move may have
    // let go of it meanwhile.
    if (this.hold?.object === object) this.hold.moved = false;
    return true;
  }

  putDown(): void {
    if (this.hold && this.hidden(this.hold.object)) this.letGo();
    const { hold } = this;
    this.hold = null;
    if (!hold?.moved) return;
    const { object } = hold;
    const onto = this.under(object);
    if (onto.length) this.options.fire({ kind: 'dropped', object, onto, at: this.timeline.time() });
  }

  where(object: ObjectId): Whereabouts {
    this.known(object);
    const own = this.hull(object);
    const middle = this.points(object)[8]!;
    const others = this.others(object).map((id) => {
      const hull = this.hull(id);
      return { id, gap: apart(own, hull), touching: within(own, hull) };
    });
    others.sort((a, b) => a.gap - b.gap || (a.id < b.id ? -1 : 1));
    const nearest = others[0]?.id ?? null;
    return {
      inPicture: !!this.inPicture(middle),
      nearest:
        nearest === null
          ? null
          : { object: nearest, way: this.wayFrom(this.points(nearest)[8]!, middle) },
      touching: others.filter((o) => o.touching).map((o) => o.id),
    };
  }

  // ---- Inside --------------------------------------------------------------------------------

  private get timeline(): Timeline {
    return this.options.timeline();
  }

  private known(object: ObjectId): void {
    if (!this.timeline.objects().includes(object))
      throw new StageError('unknown_object', `There is nothing called ${object} in this scene.`);
  }

  /** What's held, if the viewer may move it now. */
  private holding(): ObjectId | null {
    if (this.hold && this.hidden(this.hold.object)) this.letGo();
    return this.on ? (this.hold?.object ?? null) : null;
  }

  /** Lets go without it being a drop: a pause, or something hidden. */
  private letGo(): void {
    this.hold = null;
  }

  private hidden(object: ObjectId): boolean {
    return this.timeline.current().get(object)!.opacity <= 0;
  }

  /** What there is to touch or be beside: not the camera, a light or anything hidden. */
  private solid(object: ObjectId): boolean {
    return object !== CAMERA && !this.timeline.isLight(object) && !this.hidden(object);
  }

  /** What an object can be by or on: not what rides on it, however many are between (S6). */
  private others(object: ObjectId): ObjectId[] {
    return this.timeline
      .objects()
      .filter((id) => id !== object && this.solid(id) && !this.aboard(id, object));
  }

  /** Whether something rides on `carrier`, or on something that does. */
  private aboard(object: ObjectId, carrier: ObjectId): boolean {
    const state = this.timeline.current();
    let ride = state.get(object)!.vehicle;
    while (ride !== null && ride !== carrier) ride = state.get(ride)!.vehicle;
    return ride !== null;
  }

  private pose(object: ObjectId): Pose {
    const { position, rotation } = this.timeline.transform(object);
    return { position, rotation };
  }

  /** The corners of its box in the scene, and then its middle. */
  private points(object: ObjectId, pose: Pose = this.pose(object)): Vec3[] {
    const { scale: size } = this.timeline.transform(object);
    return boxPoints(this.timeline.box(object)!, { ...pose, scale: size });
  }

  private hull(object: ObjectId, pose: Pose = this.pose(object)): Hull {
    const { scale: size } = this.timeline.transform(object);
    return hullOf(this.timeline.box(object)!, { ...pose, scale: size });
  }

  private camera(): Pose {
    return this.pose(CAMERA);
  }

  /** Where a point is in the picture, as fractions from its left and its top; null outside it. */
  private inPicture(point: Vec3): { readonly x: number; readonly y: number } | null {
    const at = this.seen(point);
    return at && at.x >= 0 && at.x <= 1 && at.y >= 0 && at.y <= 1 ? at : null;
  }

  /**
   * Where an object's badge goes: on its top, or, when that's past an edge of the picture but its
   * middle isn't, as in a close-up, at that edge (S5).
   */
  private badge(middle: Vec3, top: Vec3): { readonly x: number; readonly y: number } | null {
    const inside = this.inPicture(middle);
    if (!inside) return this.inPicture(top);
    // A top beside or behind the camera is over the top of the picture.
    const at = this.seen(top) ?? { x: inside.x, y: 0 };
    const within = (n: number) => Math.min(Math.max(n, 0), 1);
    return { x: within(at.x), y: within(at.y) };
  }

  private seen(point: Vec3) {
    const across = this.options.aspect();
    const at = toView(this.camera(), this.timeline.lens(), across, 1, point);
    return at && { x: at.x / across, y: at.y };
  }

  private beyond(object: ObjectId, pose: Pose): Beyond {
    const { timeline } = this;
    const points = this.points(object, pose);
    const corners = points.slice(0, 8);
    const middle = points[8]!;
    const seen = this.seen(middle);
    const { min, max } = ROOM_INSIDE;
    const out = (p: Vec3) =>
      Math.max(min.x - p.x, p.x - max.x, p.y - max.y, min.z - p.z, p.z - max.z);
    const from = this.camera().position;
    return {
      ground: timeline.seeIntoGround()
        ? 0
        : Math.max(0, ...corners.map((p) => timeline.ground() - p.y)),
      room: timeline.room() ? Math.max(0, ...corners.map(out)) : 0,
      picture: seen ? Math.max(0, -seen.x, seen.x - 1, -seen.y, seen.y - 1) : Infinity,
      far: Math.max(0, length(sub(middle, from)) - FAR),
    };
  }

  /**
   * As far towards `to` as the limits let it go, and whether that's all the way. Each limit is an
   * edge crossed once along a straight line, so halving finds it. Something already past one can
   * stay as far past it, or come in, but goes no further.
   */
  private asFar(object: ObjectId, from: Pose, to: Vec3): { pose: Pose | null; whole: boolean } {
    const before = this.beyond(object, from);
    const at = (part: number): Pose => ({
      ...from,
      position: add(from.position, scale(sub(to, from.position), part)),
    });
    const fits = (pose: Pose) => {
      const now = this.beyond(object, pose);
      return (['ground', 'room', 'picture', 'far'] as const).every(
        (limit) => now[limit] <= before[limit] + 1e-6,
      );
    };
    if (fits(at(1))) return { pose: at(1), whole: true };
    let low = 0;
    let high = 1;
    for (let i = 0; i < HALVINGS; i++) {
      const middle = (low + high) / 2;
      if (fits(at(middle))) low = middle;
      else high = middle;
    }
    return { pose: low > 0 ? at(low) : null, whole: false };
  }

  /** Turning can push a corner through a wall: it's moved in as far as that. */
  private insideRoom(object: ObjectId, from: Pose, to: Pose): Pose {
    if (!this.timeline.room()) return to;
    const past = (pose: Pose, axis: 'x' | 'z') => {
      const all = this.points(object, pose).map((p) => p[axis]);
      return {
        low: Math.max(0, ROOM_INSIDE.min[axis] - Math.min(...all)),
        high: Math.max(0, Math.max(...all) - ROOM_INSIDE.max[axis]),
      };
    };
    const inwards = (axis: 'x' | 'z') => {
      const before = past(from, axis);
      const after = past(to, axis);
      return Math.max(0, after.low - before.low) - Math.max(0, after.high - before.high);
    };
    return { ...to, position: add(to.position, v(inwards('x'), 0, inwards('z'))) };
  }

  /** The way a step goes along the ground: as its arrow points in the picture. */
  private way(step: Exclude<ViewerStep, 'turnLeft' | 'turnRight'>): Vec3 {
    if (step === 'up') return v(0, 1, 0);
    if (step === 'down') return v(0, -1, 0);
    const away = this.away();
    // The camera's right is its own -X.
    const right = v(-away.z, 0, away.x);
    if (step === 'away') return away;
    if (step === 'nearer') return scale(away, -1);
    return step === 'right' ? right : scale(right, -1);
  }

  /** Level, the way the camera looks; looking straight down or up, the way the top of the picture is. */
  private away(): Vec3 {
    const { rotation } = this.camera();
    const level = (p: Vec3) => v(p.x, 0, p.z);
    const looks = rotate(rotation, v(0, 0, 1));
    const flat = level(looks);
    if (length(flat) > 0.05) return unit(flat)!;
    const top = level(rotate(rotation, v(0, 1, 0)));
    return unit(top) ?? v(0, 0, 1);
  }

  /** Which way `to` is from `from` as the camera sees it. */
  private wayFrom(from: Vec3, to: Vec3): Way {
    const by = sub(to, from);
    const away = this.away();
    const right = by.x * -away.z + by.z * away.x;
    const back = by.x * away.x + by.z * away.z;
    const most = Math.max(Math.abs(right), Math.abs(back), Math.abs(by.y));
    if (most === Math.abs(right)) return right < 0 ? 'left' : 'right';
    if (most === Math.abs(back)) return back < 0 ? 'inFront' : 'behind';
    return by.y < 0 ? 'below' : 'above';
  }

  /**
   * What an object is on, as it's let go: what it touches, then what its middle is lined up with as
   * the camera sees it, nearest first. That's in front of it as well as behind, as something small
   * slid along the ground onto something bigger goes behind it.
   */
  private under(object: ObjectId): ObjectId[] {
    const own = this.hull(object);
    const middle = this.points(object)[8]!;
    const { position } = this.camera();
    const line = sub(middle, position);
    const near = length(line);
    const direction = unit(line);
    const touching: { id: ObjectId; order: number }[] = [];
    const lined: { id: ObjectId; order: number }[] = [];
    for (const id of this.others(object)) {
      const hull = this.hull(id);
      if (within(own, hull)) {
        touching.push({ id, order: -overlap(own, hull) });
        continue;
      }
      if (!direction || !this.inPicture(middle)) continue;
      const box = this.timeline.box(id)!;
      const placed = this.timeline.transform(id);
      const beyond = rayHitsBox({ origin: middle, direction }, box, placed);
      const back = rayHitsBox({ origin: middle, direction: scale(direction, -1) }, box, placed);
      const gap = Math.min(beyond ?? Infinity, back !== null && back <= near ? back : Infinity);
      if (gap < Infinity) lined.push({ id, order: gap });
    }
    const sorted = (list: typeof touching) =>
      list.sort((a, b) => a.order - b.order || (a.id < b.id ? -1 : 1)).map(({ id }) => id);
    return [...sorted(touching), ...sorted(lined)];
  }

  private home(object: ObjectId): { readonly pose: Pose; last: Micros } | undefined {
    const home = this.homes.get(object);
    return home && !this.timeline.movedByBlock(object, home.last) ? home : undefined;
  }

  /** Moves what's held, and says so the first time. */
  private put(object: ObjectId, pose: Pose): void {
    const { timeline } = this;
    const at = timeline.time();
    const home = this.home(object);
    if (home) home.last = at;
    else this.homes.set(object, { pose: timeline.ownPose(object), last: at });
    timeline.place(object, pose);
    this.options.moved?.();
    const { hold } = this;
    if (!hold) return;
    hold.moved = true;
    if (hold.told) return;
    hold.told = true;
    this.options.fire({ kind: 'drag', object, at });
  }
}
