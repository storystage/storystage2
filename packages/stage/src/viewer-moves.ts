/**
 * Moving things while a film plays (spec 23): what the viewer may move, the moves themselves, where
 * a thing can go, and what it's dropped on. Both stages use this one class, so they agree. It draws
 * nothing: a stage gives it the timeline, the picture's size, what's drawn at a point and what the
 * pointer does.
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
import { FAR, boxPoints, rayHitsBox, toView, viewRay, type Pose, type Ray } from './editing.ts';
import { apart, footing, hullOf, overlap, within, type Hull } from './hull.ts';
import { add, axisTurns, dot, length, mul, rotate, scale, sub, unit, v } from './math.ts';
import { levelAhead, slideFrom, slideTo, type Slide } from './slide.ts';
import type { Timeline } from './timeline.ts';

/** How far a step goes, in metres, and a big one; and a turn, in turns. */
export const STEP = 0.1;
export const BIG_STEP = 1;
export const TURN_STEP = 0.125;

/** How many halvings find where a move has to stop: right across a scene to within 0.02 mm. */
const HALVINGS = 24;
/** How far past a limit rounding may put something, in metres or as a part of the picture. */
const EDGE = 1e-6;
/** Two things put touching overlap by this much, or a twentieth of their reach if that's less. */
const TOUCH = 0.01;

/** How far a press moves before it's a drag and not a click, in pixels: a finger is less steady. */
export const DRAG_SLOP = 6;
export const FINGER_SLOP = 12;
/** A drag can start this near an object's middle, in pixels, so a small one has a 44-pixel target. */
export const NEAR_ENOUGH = 22;

/** What a drag does: along the ground, up and down with Shift, or a turn with Ctrl. */
type DragWay = 'slide' | 'lift' | 'turn';

/** What the pointer's place is measured from: where it was, and where the object was. */
interface Reference {
  readonly way: DragWay;
  readonly x: number;
  readonly y: number;
  /** Where the object was. */
  readonly start: Pose;
  /** The point of it that follows the pointer: its middle. */
  readonly anchor: Vec3;
  /** Where that was from the pointer, in pixels, so it doesn't jump to it. */
  readonly offset: { readonly x: number; readonly y: number };
  readonly slide: Slide;
  readonly camera: Pose;
  readonly lens: number;
}

/** A pointer that's down on something that can be moved. */
interface Press {
  readonly id: number;
  readonly object: ObjectId;
  readonly finger: boolean;
  readonly slop: number;
  x: number;
  y: number;
  way: DragWay;
  /** Set once it has moved far enough to be a drag. */
  from: Reference | null;
  /** Where the drag last put it. */
  last: Pose | null;
  /** The stage let go of the object (a pause, or it was hidden): the rest of the press does nothing. */
  over: boolean;
}

/** How far a place is past each limit: 0 inside it. Each only ever stops a thing going further. */
interface Beyond {
  readonly ground: number;
  readonly room: number;
  readonly picture: number;
  readonly far: number;
}

/** Which pointer, whether it's a finger, and the keys held with it. */
export interface PointerKeys {
  readonly id?: number;
  readonly finger?: boolean;
  readonly shift?: boolean;
  readonly ctrl?: boolean;
}

const wayOf = ({ shift = false, ctrl = false }: PointerKeys): DragWay =>
  shift ? 'lift' : ctrl ? 'turn' : 'slide';

const same = (a: Pose, b: Pose): boolean =>
  (['x', 'y', 'z'] as const).every(
    (k) => a.position[k] === b.position[k] && a.rotation[k] === b.rotation[k],
  ) && a.rotation.w === b.rotation.w;

export interface ViewerMovesOptions {
  /** The timeline now: a stage may make a new one when it loads. */
  readonly timeline: () => Timeline;
  /** The picture's size, in the pixels the pointer is given in. */
  readonly size: () => { readonly width: number; readonly height: number };
  /**
   * The nearest thing drawn at a point of the picture, and how far off. `exact` is for a press;
   * without it, as the mouse passes over, a character's box will do.
   */
  readonly drawn: (
    x: number,
    y: number,
    exact: boolean,
  ) => { readonly object: ObjectId; readonly distance: number } | null;
  readonly fire: (event: StageEvent) => void;
  /** Something has moved between frames, so what's drawn is to follow. */
  readonly moved?: () => void;
  /** The mouse pointer may have changed: see `hand`. */
  readonly pointed?: () => void;
}

export class ViewerMover implements ViewerMoves {
  private readonly options: ViewerMovesOptions;
  /** What the program lets the viewer move, in the order it was asked for. */
  private allowed: readonly ObjectId[] = [];
  private on = true;
  /** What's held; whether letting go would be a drop; and whether `drag` has been fired for it. */
  private hold: { readonly object: ObjectId; moved: boolean; told: boolean } | null = null;
  /** What a pause let go of once the buttons had moved it, and where: Done still drops it there. */
  private paused: { readonly object: ObjectId; readonly pose: Pose } | null = null;
  /** Where each was before the viewer first moved it, or first moved it since a block last did. */
  private readonly homes = new Map<ObjectId, { readonly pose: Pose; last: Micros }>();
  private readonly listeners = new Set<(movable: readonly Movable[]) => void>();
  private press: Press | null = null;
  /** Where the press began. */
  private origin = { x: 0, y: 0 };
  /** Where the mouse is over the picture, if it is, and what it's over that can be moved. */
  private mouse: { readonly x: number; readonly y: number } | null = null;
  private over: ObjectId | null = null;
  private readonly overListeners = new Set<(object: ObjectId | null) => void>();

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
    this.letGo();
    this.paused = null;
    this.homes.clear();
    this.setOver(null);
  }

  /**
   * Whether the viewer is moving an object, or what it rides on: two things that touch meanwhile
   * count as apart only once there's a clear gap, so a wavering hand doesn't set it off again.
   */
  moving(object: ObjectId): boolean {
    const held = this.hold?.object;
    return held !== undefined && (object === held || this.aboard(object, held));
  }

  /**
   * In each `seek`, before anything is drawn: what's dragged goes where the pointer is. That's one
   * move a frame, however often the pointer moved, and it holds against a block that's moving it.
   */
  follow(): void {
    const { press } = this;
    if (!press?.from || press.over) return;
    if (this.holding() !== press.object) {
      press.over = true;
      return;
    }
    const pose = this.dragged(press, press.from);
    press.last = pose;
    const now = this.pose(press.object);
    if (same(now, pose)) return;
    this.put(press.object, pose, false);
  }

  /** After each `seek`: something hidden is put down, and the screen hears where everything is. */
  frame(): void {
    if (this.hold && this.hidden(this.hold.object)) this.letGo();
    this.lookUnder();
    if (this.listeners.size === 0) return;
    const movable = this.movable();
    for (const listener of [...this.listeners]) listener(movable);
  }

  /** What the mouse pointer is: a hand over something to move, closed while it's pressed. */
  hand(): 'open' | 'closed' | null {
    if (this.press && !this.press.over) return 'closed';
    return this.over === null ? null : 'open';
  }

  /** The pointer goes down on the picture. True if it's on something that can be moved. */
  pointerDown(x: number, y: number, { id = 1, finger = false, ...keys }: PointerKeys = {}) {
    // A press that's over may never have been heard to end, if it did so over another window.
    if ((this.press && !this.press.over) || !this.on) return false;
    if (finger) this.mouse = null;
    const object = this.under(x, y, true);
    if (object === null) return false;
    const slop = finger ? FINGER_SLOP : DRAG_SLOP;
    const way = wayOf(keys);
    this.press = { id, object, finger, slop, x, y, way, from: null, last: null, over: false };
    this.origin = { x, y };
    this.options.pointed?.();
    return true;
  }

  pointerMove(x: number, y: number, { id = 1, finger = false, ...keys }: PointerKeys = {}): void {
    if (!finger) this.mouse = { x, y };
    const { press } = this;
    if (!press || press.id !== id || press.over) return;
    const way = wayOf(keys);
    if (!press.from) {
      if (Math.hypot(x - this.origin.x, y - this.origin.y) < press.slop) return;
      if (!this.pickUp(press.object)) {
        press.over = true;
        return;
      }
      press.way = way;
      press.from = this.reference(press.object, way, this.origin.x, this.origin.y);
    } else if (press.way !== way) {
      // Shift or Ctrl went down or up: go on from here, the other way.
      this.follow();
      if (press.over) return;
      press.way = way;
      press.from = this.reference(press.object, way, press.x, press.y);
    }
    press.x = x;
    press.y = y;
  }

  /** The pointer comes up: puts down what was dragged. True if it was a drag, and so no click. */
  pointerUp(id = 1): boolean {
    const { press } = this;
    if (!press || press.id !== id) return false;
    if (press.from && !press.over) {
      // It may have moved since the last frame, or there may not have been one.
      this.follow();
      this.options.moved?.();
    }
    const dragged = press.from !== null;
    const held = dragged && !press.over;
    this.press = null;
    if (held) this.putDown();
    this.options.pointed?.();
    return dragged;
  }

  /** Another window has come to the front: lets go of what's dragged, and it isn't a drop. */
  windowLeft(): void {
    if (this.press) this.letGo();
  }

  /** The browser took the pointer back: lets go, and it isn't a drop. */
  pointerCancel(id = 1): void {
    const { press } = this;
    if (!press || press.id !== id) return;
    this.press = null;
    if (press.from && this.hold?.object === press.object) this.letGo();
    this.options.pointed?.();
  }

  /** Where an object's middle is in the picture, in the pointer's pixels; null behind the camera. */
  middle(object: ObjectId): { readonly x: number; readonly y: number } | null {
    return this.pixels(this.points(object)[8]!);
  }

  /** The mouse has left the picture. */
  pointerLeave(): void {
    this.mouse = null;
    if (!this.press) this.setOver(null);
  }

  dispose(): void {
    this.listeners.clear();
    this.overListeners.clear();
    this.forget();
  }

  // ---- The contract --------------------------------------------------------------------------

  allow(on: boolean): void {
    this.on = on;
    if (on) return;
    const { hold, press } = this;
    if (hold?.moved && !(press?.from && !press.over) && !this.hidden(hold.object))
      this.paused = { object: hold.object, pose: this.pose(hold.object) };
    this.letGo();
    this.setOver(null);
  }

  movable(): readonly Movable[] {
    const { press } = this;
    const dragged = press?.from && !press.over ? press.object : null;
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
          dragged: object === dragged,
          outOfSight: object === dragged && this.behindSomething(object, middle),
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

  onHover(listener: (object: ObjectId | null) => void): () => void {
    this.overListeners.add(listener);
    return () => this.overListeners.delete(listener);
  }

  held(): ObjectId | null {
    return this.hold?.object ?? null;
  }

  pickUp(object: ObjectId): boolean {
    this.known(object);
    if (!this.on || !this.allowed.includes(object) || this.hidden(object)) return false;
    if (this.hold?.object === object) return true;
    const moved = this.stillPaused() === object;
    this.paused = null;
    this.putDown();
    this.hold = { object, moved, told: false };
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
    const object = hold ? (hold.moved ? hold.object : null) : this.stillPaused();
    if (hold || this.on) this.paused = null;
    this.hold = null;
    if (object === null) return;
    const onto = this.landedOn(object);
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

  /** What a pause let go of, if it's still where the viewer left it and can be put down now. */
  private stillPaused(): ObjectId | null {
    const { paused } = this;
    if (!paused || !this.on || !this.allowed.includes(paused.object)) return null;
    if (this.hidden(paused.object) || !same(paused.pose, this.pose(paused.object))) return null;
    return paused.object;
  }

  /** Lets go without it being a drop: a pause, or something hidden. */
  private letGo(): void {
    const { hold, press } = this;
    this.hold = null;
    if (!press || (hold && hold.object !== press.object)) return;
    press.over = true;
    this.options.pointed?.();
  }

  private setOver(object: ObjectId | null): void {
    if (object === this.over) return;
    this.over = object;
    this.options.pointed?.();
    for (const listener of [...this.overListeners]) listener(object);
  }

  /** What the mouse is over: worked out once a frame, however often the mouse moved. */
  private lookUnder(): void {
    const { press, mouse } = this;
    // A finger is over nothing until it drags: a frame can come in the middle of a tap.
    if (press && !press.over && (press.from || !press.finger)) this.setOver(press.object);
    else this.setOver(mouse && this.on ? this.under(mouse.x, mouse.y, false) : null);
  }

  /**
   * What a press takes hold of: something that can be moved and is right there, or the nearest
   * whose middle is near enough. If neither, one whose box is there with nothing drawn in front,
   * so the gap between a character's legs isn't a miss.
   */
  private under(x: number, y: number, exact: boolean): ObjectId | null {
    if (this.allowed.length === 0) return null;
    const { width, height } = this.options.size();
    const ray = this.ray(x, y);
    const seen = this.allowed
      .filter((id) => !this.hidden(id))
      .map((id) => {
        const at = this.inPicture(this.points(id)[8]!);
        const off = at ? Math.hypot(at.x * width - x, at.y * height - y) : Infinity;
        const { timeline } = this;
        return { id, off, box: rayHitsBox(ray, timeline.box(id)!, timeline.transform(id)) };
      });
    // Nothing near: there's no need to look at what's drawn, which costs more.
    if (!exact && !seen.some((s) => s.box !== null || s.off <= NEAR_ENOUGH)) return null;
    const drawn = this.options.drawn(x, y, exact);
    if (drawn && seen.some((s) => s.id === drawn.object)) return drawn.object;
    const first = (by: (s: (typeof seen)[number]) => number, most: number) =>
      seen.filter((s) => by(s) <= most).sort((a, b) => by(a) - by(b) || (a.id < b.id ? -1 : 1))[0]
        ?.id ?? null;
    return (
      first((s) => s.off, NEAR_ENOUGH) ??
      first((s) => s.box ?? Infinity, Math.min(drawn?.distance ?? FAR, FAR))
    );
  }

  /** The line of sight through a point of the picture. */
  private ray(x: number, y: number): Ray {
    const { width, height } = this.options.size();
    return viewRay(this.camera(), this.timeline.lens(), width, height, x, y);
  }

  private pixels(point: Vec3): { readonly x: number; readonly y: number } | null {
    const { width, height } = this.options.size();
    return toView(this.camera(), this.timeline.lens(), width, height, point);
  }

  /** Measures a drag from here, with the pointer at `x`, `y`. */
  private reference(object: ObjectId, way: DragWay, x: number, y: number): Reference {
    const start = this.pose(object);
    const middle = this.points(object)[8]!;
    const at = this.pixels(middle);
    const offset = at ? { x: at.x - x, y: at.y - y } : { x: 0, y: 0 };
    const ray = this.ray(x + offset.x, y + offset.y);
    // Very close up, its middle can be behind the camera: then what's a metre off stands for it.
    const anchor = at ? middle : add(ray.origin, ray.direction);
    const slide = slideFrom(ray, anchor, this.away(), this.foot(object));
    const [camera, lens] = [this.camera(), this.timeline.lens()];
    return { way, x, y, start, anchor, offset, slide, camera, lens };
  }

  /** Where a drag puts its object now, within the limits. */
  private dragged(press: Press, reference: Reference): Pose {
    const { object } = press;
    const from = press.last ?? reference.start;
    if (reference.way === 'turn') {
      // Across the whole picture is once round. The side the camera sees goes with the pointer.
      const by = (press.x - reference.x) / this.options.size().width;
      const rotation = mul(axisTurns(v(0, 1, 0), by), reference.start.rotation);
      return this.insideRoom(object, from, { ...from, rotation });
    }
    if (reference.way === 'lift') {
      const { camera, anchor, start } = reference;
      const depth = dot(sub(anchor, camera.position), rotate(camera.rotation, v(0, 0, 1)));
      const metres = (2 * Math.abs(depth) * Math.tan(reference.lens * Math.PI)) / this.tall();
      const y = start.position.y - (press.y - reference.y) * metres;
      return this.asFar(object, from, { ...from.position, y }).pose ?? from;
    }
    const now = this.steady(press, reference);
    const { width, height } = this.options.size();
    // Its middle stays in the picture, sliding along the edge, but isn't pulled in from outside.
    const keep = (n: number, began: number, most: number) =>
      Math.min(Math.max(n, Math.min(0, began)), Math.max(most, began));
    const ray = this.ray(
      keep(press.x + now.offset.x, now.x + now.offset.x, width),
      keep(press.y + now.offset.y, now.y + now.offset.y, height),
    );
    const by = sub(slideTo(now.slide, ray, now.anchor.y), now.anchor);
    const to = add(now.start.position, by);
    const { pose, whole } = this.asFar(object, from, to);
    if (whole) return pose!;
    // Stopped, perhaps by a wall: along it, one way and then the other.
    const near = pose ?? from;
    const across = this.asFar(object, near, { ...near.position, x: to.x }).pose ?? near;
    return this.asFar(object, across, { ...across.position, z: to.z }).pose ?? across;
  }

  private tall(): number {
    return this.options.size().height;
  }

  /**
   * The reference to go by once the camera has moved: a block can move it during a drag. Seen from
   * well above, the object stays under the pointer. Along the level that could send it far away,
   * and a camera riding on it would chase it, so there it stays where it is until the pointer moves.
   */
  private steady(press: Press, reference: Reference): Reference {
    const camera = this.camera();
    const lens = this.timeline.lens();
    if (same(camera, reference.camera) && lens === reference.lens) return reference;
    const at = { x: press.x + reference.offset.x, y: press.y + reference.offset.y };
    const { origin, direction } = this.ray(at.x, at.y);
    const height = origin.y - reference.anchor.y;
    const point = add(origin, scale(direction, -height / direction.y));
    const slide = slideFrom({ origin, direction }, point, this.away(), this.foot(press.object));
    const { above, exact } = reference.slide;
    const alike = exact && slide.exact && slide.above === above && height >= 0 === above;
    if (alike && !this.aboard(CAMERA, press.object))
      press.from = { ...reference, slide, camera, lens };
    else {
      const last = press.last ?? reference.start;
      press.from = {
        ...this.reference(press.object, reference.way, press.x, press.y),
        start: last,
      };
    }
    return press.from;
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

  /** How high its lowest part is. */
  private foot(object: ObjectId): number {
    return Math.min(...this.points(object).map((p) => p.y));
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
    if (!at) return null;
    // Something stopped by the edge is in it, though rounding may put it a hair past.
    const inside = { x: Math.min(Math.max(at.x, 0), 1), y: Math.min(Math.max(at.y, 0), 1) };
    return Math.max(Math.abs(at.x - inside.x), Math.abs(at.y - inside.y)) <= EDGE ? inside : null;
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
    const { width, height } = this.options.size();
    const across = width / height;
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
        // Not `before` and a little more: every frame of a long drag would add it again.
        (limit) => now[limit] <= Math.max(before[limit] * (1 + 1e-9), EDGE),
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
    return levelAhead(this.camera().rotation);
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

  /** Whether something is between the camera and an object's middle. One the camera is in doesn't count. */
  private behindSomething(object: ObjectId, middle: Vec3): boolean {
    const { position: origin } = this.camera();
    const line = sub(middle, origin);
    const direction = unit(line);
    if (!direction) return false;
    const far = length(line);
    return this.others(object).some((id) => {
      const box = this.timeline.box(id)!;
      const away = rayHitsBox({ origin, direction }, box, this.timeline.transform(id));
      return away !== null && away > 0 && away < far - EDGE;
    });
  }

  /**
   * What an object is on, as it's let go: what it touches, then what its middle is lined up with as
   * the camera sees it, nearest first. That's in front of it as well as behind, as something small
   * slid along the ground onto something bigger goes behind it.
   */
  private landedOn(object: ObjectId): ObjectId[] {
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
  private put(object: ObjectId, pose: Pose, show = true): void {
    const { timeline } = this;
    const at = timeline.time();
    const home = this.home(object);
    if (home) home.last = at;
    else this.homes.set(object, { pose: timeline.ownPose(object), last: at });
    timeline.place(object, pose);
    if (show) this.options.moved?.();
    const { hold } = this;
    if (!hold) return;
    hold.moved = true;
    if (hold.told) return;
    hold.told = true;
    this.options.fire({ kind: 'drag', object, at });
  }
}
