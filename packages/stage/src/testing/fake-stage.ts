/**
 * A stage with no graphics, for tests and for lanes that run before the real stage exists
 * (WP0.8). It works the scene out with the same `Timeline` as the real stage, records every call
 * made to it, and lets a test fire stage events.
 *
 * Approximations, listed so tests don't rely on them: collisions are "closer than 0.5 m"; every
 * object has a stand-in's size; the camera's shot is recorded, not framed; the rendered frame is a
 * few bytes derived from the state hash. As the scene view's stage it picks by the same rays as the
 * real stage, against those sizes; a marker is a 30 cm box; it has no handles, so a test drags
 * with `drag`, taps with `tap` and moves Look around's camera with `moveView`.
 */
import {
  CAMERA,
  StageError,
  type BackstageId,
  type JointName,
  type Micros,
  type ObjectId,
  type Quat,
  type SceneSetup,
  type StageCommand,
  type StageEvent,
  type StageQuery,
  type StageQueryResult,
  type StoryClass,
  type TrackSetup,
  type Transform,
  type Vec3,
  type Watch,
  jointName,
  shapeOf,
} from '@storystage/story-api';
import type {
  EditEvent,
  EditTarget,
  EditableStage,
  FrameImage,
  LoadOptions,
  Missing,
  ObjectChange,
  Picked,
  PoseEvent,
  PoseHandle,
  Speech,
  TrackEvent,
  ViewStep,
} from '../contract.ts';
import { reachTurns } from '../ik.ts';
import { POSE_HANDLES, limbOf, poleFor } from '../posing.ts';
import type { Viewing } from '../handles.ts';
import {
  boxPoints,
  groundPoint,
  inViewOf,
  markerFillsView,
  nearestMarker,
  rayHitsBox,
  viewRay,
  type Ray,
} from '../editing.ts';
import type { Box } from '../hull.ts';
import { conjugate, length, mul, sub } from '../math.ts';
import { furthestFor, orbitFrom, orbitStep, orbitView, stepCamera } from '../orbit.ts';
import { checkPictureSize } from '../picture.ts';
import { PLAIN_LIGHT, isLight } from '../lamps.ts';
import { Timeline, hashState, lightShape, standInShape, type Touching } from '../timeline.ts';
import { humanoidsFor } from '../humanoid/library.ts';
import { resolveBackdropKnown } from '../backdrops.ts';
import { inOrder } from '../missing.ts';
import { ViewerMover } from '../viewer-moves.ts';
import {
  TRACK_MOUSE,
  hasTrack,
  placeOnView,
  stillChosen,
  trackAt,
  trackHandleAt,
  trackHandles,
} from '../track-view.ts';

export { hashState };

export interface FakeStageCall {
  readonly method: string;
  readonly args: readonly unknown[];
}

export interface FakeStageOptions {
  /** If given, `load` refuses models not in this list (stand-ins are always fine). */
  readonly knownModels?: readonly BackstageId[];
  /** The joints each object has. Default: `head` and `neck` for anything that can act, none for the rest. */
  readonly jointsFor?: (
    cls: StoryClass,
    model: SceneSetup['objects'][number]['model'],
  ) => readonly JointName[];
  /** How each joint's own axes are turned at rest, as most models' are. Default: as it faces. */
  readonly jointTurns?: ReadonlyMap<JointName, Quat>;
  /** The view's size in pixels, for `pick`, `tap` and `inShot`. Default 640 by 360. */
  readonly view?: { readonly width: number; readonly height: number };
  /**
   * For testing what plays a scene when the stage refuses a block: `schedule` refuses a command
   * this says yes to, as either stage refuses one it can't do yet (a `bad_argument`
   * `StageError`), and adds none of its batch. The call is still recorded in `calls`, as it is
   * for any `schedule` the timeline refuses. Every command the contract has plays on both
   * stages now, so a test can't find a real one to refuse.
   */
  readonly refuses?: (command: StageCommand) => boolean;
}

const ACTORS: readonly StoryClass[] = ['Biped', 'Quadruped', 'Flyer', 'Swimmer', 'Slitherer'];
const defaultJoints: NonNullable<FakeStageOptions['jointsFor']> = (cls) =>
  ACTORS.includes(cls) ? [jointName('head'), jointName('neck')] : [];

const closeBy: Touching = (a, b) => length(sub(a.transform.position, b.transform.position)) < 0.5;

export class FakeStage implements EditableStage {
  readonly calls: FakeStageCall[] = [];
  private readonly timeline = new Timeline();
  /** What the last `load` couldn't find. */
  private lost: readonly Missing[] = [];
  private listeners = new Set<(e: StageEvent) => void>();
  private readonly options: FakeStageOptions;
  private isEditing = false;
  /** How many loads have been asked for: the newest wins. */
  private loads = 0;
  private chosenTarget: EditTarget | null = null;
  private readonly poseListeners = new Set<(e: PoseEvent) => void>();
  private readonly trackListeners = new Set<(e: TrackEvent) => void>();
  private posing: ObjectId | null = null;
  /** A live `dragPose`'s object and its pose before the drag, for `cancelDrag`. */
  private dragging: { object: ObjectId; start: { readonly [joint: JointName]: Quat } } | null =
    null;
  /** The last `posedReaching` for each object and handle: its target and the pose it gave. */
  private readonly reached = new Map<
    string,
    { target: Vec3; joints: { readonly [joint: JointName]: Quat } }
  >();
  /** Look around's camera while it's on. */
  private around: Transform | null = null;
  private editListeners = new Set<(e: EditEvent) => void>();
  private tapListeners = new Set<(p: Picked) => void>();

  readonly viewer = new ViewerMover({
    timeline: () => this.timeline,
    size: () => this.size(),
    drawn: (x, y) => this.nearest(x, y),
    fire: (event) => this.emit(event),
  });

  constructor(options: FakeStageOptions = {}) {
    this.options = options;
  }

  private record(method: string, args: unknown[]) {
    this.calls.push({ method, args: structuredClone(args) });
  }

  missing(): readonly Missing[] {
    return [...this.lost, ...this.timeline.missingSounds()];
  }

  /** How black the scene's fade makes the picture now, from 0 to 1. */
  fade(): number {
    return this.timeline.fade();
  }

  /** Records preloading; there's nothing to get ready. */
  async preload(setup: SceneSetup): Promise<void> {
    this.record('preload', [setup]);
  }

  /** Recorded: the fake stage draws nothing, so it's done at once. */
  async drawn(): Promise<void> {
    this.record('drawn', []);
  }

  /** Recorded: the fake stage draws no crossfade. */
  endCrossfade(): void {
    this.record('endCrossfade', []);
  }

  /** A crossfade is recorded; the fake stage draws nothing, so the old scene simply goes. */
  /** Loads may overlap: the newest call wins, and an older one settles without taking over. */
  async load(setup: SceneSetup, options?: LoadOptions): Promise<void> {
    this.record('load', options ? [setup, options] : [setup]);
    this.dragging = null;
    const ticket = ++this.loads;
    // What it can't find shows as a stand-in, and the scene plays on (spec 03 section 1.3).
    const known = this.options.knownModels;
    const resolved = resolveBackdropKnown(setup.backdrop);
    const lost: Missing[] = resolved.missing.map((id) => ({ kind: 'backdrop', id }));
    // A picture sky is a Backstage item; a ground's texture is optional (spec 17 section 2).
    const { sky, ids } = resolved.backdrop;
    if (known && sky.picture && ids.sky && !known.includes(ids.sky))
      lost.push({ kind: 'backdrop', id: ids.sky });
    for (const o of setup.objects)
      if (known && typeof o.model === 'string' && !known.includes(o.model))
        lost.push({ kind: 'model', object: o.id, model: o.model });
    const jointsFor = this.options.jointsFor ?? defaultJoints;
    // Every object is the size of a stand-in, so the fake and the real stage agree on them.
    this.timeline.load(setup, (o) => {
      if (isLight(o)) return lightShape(PLAIN_LIGHT);
      const { jointTurns } = this.options;
      const { model } = o;
      const [size, shape] = typeof model === 'string' ? [] : [model.size, shapeOf(model)];
      return {
        ...standInShape(jointsFor(o.class, model), size, shape),
        ...(jointTurns && { jointTurns }),
      };
    });
    this.lost = inOrder(setup, lost, (id) => this.timeline.joints(id));
    const humanoids = await humanoidsFor(setup);
    // A newer load has its own timeline by now; this one leaves it alone.
    if (ticket !== this.loads) return;
    this.timeline.useHumanoids(humanoids.library, humanoids.navigation);
    this.viewer.watch([]);
    this.viewer.forget();
    // The scene view stays as it was: edit mode, what's chosen if it's still here, Look around.
    if (this.isEditing) this.timeline.reset();
    this.chosenTarget = stillChosen(this.chosenTarget, (t) => this.has(t));
  }

  objects(): readonly ObjectId[] {
    return this.timeline.objects();
  }

  joints(object: ObjectId): readonly JointName[] {
    return this.timeline.joints(object);
  }

  schedule(commands: readonly StageCommand[]): void {
    this.record('schedule', [commands]);
    const refused = this.options.refuses && commands.find(this.options.refuses);
    if (refused) throw new StageError('bad_argument', `The stage can’t do ${refused.kind} yet.`);
    this.timeline.schedule(commands);
  }

  reset(): void {
    this.record('reset', []);
    this.timeline.reset();
    this.viewer.forget();
  }

  seek(t: Micros): void {
    this.record('seek', [t]);
    this.timeline.seek(t);
    this.viewer.follow();
    this.viewer.frame();
  }

  time(): Micros {
    return this.timeline.time();
  }

  transform(object: ObjectId): Transform {
    return this.timeline.transform(object);
  }

  speech(object: ObjectId): Speech | null {
    return this.timeline.speech(object);
  }

  answer(query: StageQuery): StageQueryResult {
    this.record('answer', [query]);
    return this.timeline.answer(query, closeBy);
  }

  onEvent(listener: (event: StageEvent) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  /** A test fires proximity and view events itself, with `emit`; what the viewer may move works. */
  watch(watches: readonly Watch[]): void {
    this.record('watch', [watches]);
    this.viewer.watch(watches);
  }

  /** Test helper: fire a stage event, as a click or a collision would. */
  emit(event: StageEvent): void {
    for (const l of [...this.listeners]) l(event);
  }

  /** Its characters are blocks, with no bodies to go by. */
  overlap(): null {
    return null;
  }

  stateHash(): number {
    return this.timeline.stateHash();
  }

  async renderFrame(): Promise<FrameImage> {
    this.record('renderFrame', []);
    return hashPicture(this.stateHash(), 1, 1);
  }

  /** Every pixel is the colour of the scene's hash at `at`, so equal scenes give equal pictures. */
  async picture(at: Micros, width: number, height: number): Promise<FrameImage> {
    this.record('picture', [at, width, height]);
    checkPictureSize(width, height);
    const now = this.timeline.time();
    this.timeline.seek(at);
    const h = this.timeline.stateHash();
    this.timeline.seek(now);
    return hashPicture(h, width, height);
  }

  dispose(): void {
    this.record('dispose', []);
    this.viewer.dispose();
    this.listeners.clear();
    this.editListeners.clear();
    this.tapListeners.clear();
    this.poseListeners.clear();
    this.trackListeners.clear();
  }

  editing(on: boolean): void {
    this.record('editing', [on]);
    this.isEditing = on;
    if (on) this.timeline.reset();
  }

  emptyBoards(words: string | null): void {
    this.record('emptyBoards', [words]);
  }

  /** Whether edit mode is on, for a test. */
  isEditingNow(): boolean {
    return this.isEditing;
  }

  pick(x: number, y: number): Picked {
    const ray = this.rayAt(x, y);
    const target = this.hit(ray)?.target ?? null;
    return { target, ground: groundPoint(ray, this.timeline.ground()) };
  }

  private rayAt(x: number, y: number): Ray {
    const { width, height } = this.size();
    return viewRay(this.viewTransform(), this.timeline.lens(), width, height, x, y);
  }

  /** What a press while a film plays would be on: an object, by its box. */
  private nearest(x: number, y: number): { object: ObjectId; distance: number } | null {
    const found = this.hit(this.rayAt(x, y));
    return found && 'object' in found.target
      ? { object: found.target.object, distance: found.distance }
      : null;
  }

  private hit(ray: Ray): { target: EditTarget; distance: number } | null {
    let nearest: { target: EditTarget; distance: number } | null = null;
    const consider = (target: EditTarget, box: Box, t: Transform) => {
      const distance = rayHitsBox(ray, box, t);
      if (distance !== null && (!nearest || distance < nearest.distance))
        nearest = { target, distance };
    };
    const objects = (lights: boolean) => {
      for (const object of this.objects()) {
        const box = this.timeline.box(object);
        if (this.timeline.isLight(object) !== lights) continue;
        if (object !== CAMERA && box && this.showing(object))
          consider({ object }, box, this.timeline.transform(object));
      }
      return nearest;
    };
    if (this.isEditing) {
      const handle = this.trackHandleHit(ray);
      if (handle) return handle;
      // A light is seen only while editing, as a small lamp. The lamps and markers are drawn over
      // everything, so they come first, as on the real stage.
      const lamp = objects(true);
      if (lamp) return lamp;
      const on = nearestMarker(
        ray,
        [...this.timeline.markerPlaces()].filter(
          ([, m]) => !markerFillsView(this.viewTransform(), this.timeline.lens(), m.position),
        ),
      );
      if (on) return { target: { marker: on.marker }, distance: on.distance };
      const line = this.trackHit(ray, (to) => this.objectHit(to));
      if (line) return line;
    }
    return objects(false);
  }

  /** How far along a ray the nearest object is, by its box. */
  private objectHit(ray: Ray): number | null {
    const hits = this.objects().flatMap((object) => {
      const box = this.timeline.box(object);
      if (object === CAMERA || !box || this.timeline.isLight(object) || !this.showing(object))
        return [];
      return rayHitsBox(ray, box, this.timeline.transform(object)) ?? [];
    });
    return hits.length > 0 ? Math.min(...hits) : null;
  }

  private viewing(): Viewing {
    return { pose: this.viewTransform(), lens: this.timeline.lens(), ...this.size() };
  }

  /** The chosen track's handle that a ray goes near, as on the real stage. */
  private trackHandleHit(ray: Ray): { target: EditTarget; distance: number } | null {
    const target = this.chosenTarget;
    if (this.posing || !target || !('track' in target)) return null;
    const track = this.timeline.tracks().find((t) => t.id === target.track);
    const view = this.viewing();
    const at = placeOnView(ray, view);
    const found = track && trackHandleAt(trackHandles(track, view), at.x, at.y, TRACK_MOUSE);
    if (!found) return null;
    const point = found.kind === 'point' ? { point: found.index } : {};
    const distance = length(sub(found.place, ray.origin));
    return { target: { track: target.track, ...point }, distance };
  }

  private trackHit(
    ray: Ray,
    blocked: (ray: Ray) => number | null,
  ): { target: EditTarget; distance: number } | null {
    const view = this.viewing();
    const { x, y } = placeOnView(ray, view);
    const hit = trackAt(this.timeline.tracks(), view, ray, x, y, TRACK_MOUSE, blocked);
    return hit && { target: { track: hit.track }, distance: hit.distance };
  }

  choose(target: EditTarget | null): void {
    this.record('choose', [target]);
    if (target && !this.has(target))
      throw new StageError(
        'unknown_object',
        'object' in target
          ? `There is nothing called ${target.object} in this scene.`
          : 'marker' in target
            ? `There is no marker called ${target.marker} in this scene.`
            : `There is no track called ${target.track} in this scene, or no such point on it.`,
      );
    this.chosenTarget = target;
  }

  poseHandles(object: ObjectId): readonly PoseHandle[] {
    if (!this.objects().includes(object)) return [];
    return POSE_HANDLES.filter((handle) => {
      const { root, middle, end } = limbOf(handle);
      return [root, middle, end].every((joint) => this.timeline.restPlace(object, joint));
    });
  }

  showPoseHandles(object: ObjectId | null): void {
    this.record('showPoseHandles', [object]);
    if (object !== null && !this.has({ object }))
      throw new StageError('unknown_object', `There is nothing called ${object} in this scene.`);
    this.posing = object;
  }

  /** The object whose pose handles are shown, for a test. */
  posingNow(): ObjectId | null {
    return this.posing;
  }

  onPose(listener: (event: PoseEvent) => void): () => void {
    this.poseListeners.add(listener);
    return () => this.poseListeners.delete(listener);
  }

  /** Puts back a drag a test began with `dragPose(..., { final: false })`, as the pointer's would be. */
  cancelDrag(): boolean {
    this.record('cancelDrag', []);
    const drag = this.dragging;
    this.dragging = null;
    if (!drag) return false;
    this.timeline.setObject(drag.object, { joints: drag.start });
    return true;
  }

  /**
   * Test helper: a pose handle's drag reported with `joints`, as the pointer's would be, and the
   * set-up following it. Until a `final` one, `cancelDrag` has a drag to put back.
   */
  dragPose(
    object: ObjectId,
    handle: PoseHandle,
    joints: { readonly [joint: JointName]: Quat },
    { final = true }: { final?: boolean } = {},
  ): void {
    // The pose before the first live step, for Esc.
    const start = this.dragging?.object === object ? this.dragging.start : null;
    if (!final) this.dragging = { object, start: start ?? this.timeline.setupJoints(object) };
    else this.dragging = null;
    this.timeline.setObject(object, { joints });
    for (const l of [...this.poseListeners]) l({ object, handle, joints, final });
  }

  poseHandleJoints(object: ObjectId, handle: PoseHandle): readonly JointName[] {
    this.limbPlaces(object, handle);
    const { root, middle, end } = limbOf(handle);
    return [root, middle, end];
  }

  /**
   * The fake doesn't pose its stand-ins, so a hand or foot is where it rests, unless the set-up
   * has the pose the last `posedReaching` for it gave: then it's where that was asked to reach,
   * so keys that step from here add up (S5).
   */
  handlePlace(object: ObjectId, handle: PoseHandle): Vec3 {
    const rest = this.limbPlaces(object, handle).end;
    const last = this.reached.get(`${object} ${handle}`);
    if (!last) return rest;
    const now = this.timeline.setupJoints(object);
    const { root, middle } = limbOf(handle);
    const same = (j: JointName) => JSON.stringify(now[j]) === JSON.stringify(last.joints[j]);
    return same(root) && same(middle) ? last.target : rest;
  }

  /**
   * The fake's pose is approximate: each turn is the solver's, in the object's own axes, as if
   * every joint rested unturned. Enough for the studio's tests to see a pose written.
   */
  posedReaching(
    object: ObjectId,
    handle: PoseHandle,
    target: Vec3,
  ): { readonly [joint: JointName]: Quat } {
    const limb = limbOf(handle);
    const places = this.limbPlaces(object, handle);
    const facing = this.timeline.transform(object).rotation;
    const turns = reachTurns(places, target, poleFor(handle, places, facing));
    const own = (q: Quat) => mul(conjugate(facing), mul(q, facing));
    const joints = {
      ...this.timeline.setupJoints(object),
      [limb.root]: own(turns.root),
      [limb.middle]: own(turns.middle),
    };
    this.reached.set(`${object} ${handle}`, { target, joints });
    return joints;
  }

  private limbPlaces(
    object: ObjectId,
    handle: PoseHandle,
  ): { root: Vec3; middle: Vec3; end: Vec3 } {
    if (!this.objects().includes(object))
      throw new StageError('unknown_object', `There is nothing called ${object} in this scene.`);
    const { root, middle, end } = limbOf(handle);
    const at = [root, middle, end].map((joint) => this.timeline.restPlace(object, joint));
    if (!at[0] || !at[1] || !at[2])
      throw new StageError('unknown_joint', `${object} can’t be posed by its ${handle}.`);
    return { root: at[0], middle: at[1], end: at[2] };
  }

  private has(target: EditTarget): boolean {
    return 'object' in target
      ? this.objects().includes(target.object)
      : 'marker' in target
        ? this.timeline.markerPlaces().has(target.marker)
        : hasTrack(this.timeline.tracks(), target);
  }

  /** What's chosen, for a test. */
  chosen(): EditTarget | null {
    return this.chosenTarget;
  }

  onEdit(listener: (event: EditEvent) => void): () => void {
    this.editListeners.add(listener);
    return () => this.editListeners.delete(listener);
  }

  onTrack(listener: (event: TrackEvent) => void): () => void {
    this.trackListeners.add(listener);
    return () => this.trackListeners.delete(listener);
  }

  onTap(listener: (picked: Picked) => void): () => void {
    this.tapListeners.add(listener);
    return () => this.tapListeners.delete(listener);
  }

  /** Test helper: a handle drag, as the real stage's handles report one. */
  drag(event: EditEvent): void {
    for (const l of [...this.editListeners]) l(event);
  }

  /** Test helper: a change to a track on the picture, as the real stage's handles report one. */
  dragTrack(event: TrackEvent): void {
    this.timeline.setTrack(event.track.id, event.track);
    for (const l of [...this.trackListeners]) l(event);
  }

  /** Test helper: a click or tap at (x, y), reported only while editing. */
  tap(x: number, y: number): void {
    if (!this.isEditing) return;
    const picked = this.pick(x, y);
    for (const l of [...this.tapListeners]) l(picked);
  }

  /** Test helper: a tap on a shown pose handle, as the pointer's would be reported. */
  tapPose(object: ObjectId, handle: PoseHandle): void {
    if (!this.isEditing || this.posing !== object) return;
    const ground = null;
    for (const l of [...this.tapListeners]) l({ target: { object }, ground, pose: handle });
  }

  setObject(object: ObjectId, change: ObjectChange): void {
    this.record('setObject', [object, change]);
    this.timeline.setObject(object, change);
  }

  setMarker(id: string, transform: Transform): void {
    this.record('setMarker', [id, transform]);
    this.timeline.setMarker(id, transform);
  }

  setTrack(id: string, track: Omit<TrackSetup, 'id'>): void {
    this.record('setTrack', [id, track]);
    this.timeline.setTrack(id, track);
    this.chosenTarget = stillChosen(this.chosenTarget, (t) => this.has(t));
  }

  lookAround(on: boolean): void {
    this.record('lookAround', [on]);
    this.around = on ? this.timeline.transform(CAMERA) : null;
  }

  /** Test helper: moves Look around's camera, as the pointer or the keys would. */
  moveView(transform: Transform): void {
    if (this.around) this.around = transform;
  }

  viewTransform(): Transform {
    return this.around ?? this.timeline.transform(CAMERA);
  }

  viewStep(step: ViewStep): boolean {
    this.record('viewStep', [step]);
    if (!this.around) return false;
    const from = orbitFrom(this.around, this.timeline.ground(), [], this.furthest());
    this.around = orbitView(orbitStep(from, step));
    return true;
  }

  steppedCamera(step: ViewStep, around?: Vec3): { transform: Transform; around: Vec3 } {
    const camera = this.timeline.transform(CAMERA);
    return stepCamera(camera, this.timeline.ground(), [], step, around, this.furthest());
  }

  /** How far the view steps may take the camera, from the sizes it was given, as the real stage. */
  private furthest(): number {
    return furthestFor(
      this.objects().flatMap((object) => {
        const box = this.timeline.box(object);
        return box ? [{ box, scale: this.timeline.transform(object).scale }] : [];
      }),
    );
  }

  inShot(): readonly ObjectId[] {
    const { width, height } = this.size();
    const camera = this.timeline.transform(CAMERA);
    const lens = this.timeline.lens();
    return this.objects().filter((object) => {
      const box = this.timeline.box(object);
      if (object === CAMERA || !box || !this.showing(object)) return false;
      if (this.timeline.isLight(object)) return false;
      return boxPoints(box, this.timeline.transform(object)).some((p) =>
        inViewOf(camera, lens, width / height, p),
      );
    });
  }

  private size() {
    return this.options.view ?? { width: 640, height: 360 };
  }

  /** Not faded to nothing. */
  private showing(object: ObjectId): boolean {
    const q = { kind: 'isVisible', object, at: this.timeline.time() } as const;
    return this.timeline.answer(q, closeBy).value === true;
  }
}

function hashPicture(h: number, width: number, height: number): FrameImage {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let p = 0; p < data.length; p += 4)
    data.set([h >>> 24, (h >>> 16) & 255, (h >>> 8) & 255, 255], p);
  return { width, height, data };
}
