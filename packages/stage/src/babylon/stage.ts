/**
 * The Babylon.js stage (WP5). The timeline works the scene out; this class only shows it. Each
 * `seek` copies the timeline's state onto Babylon.js objects, and nothing else ever moves them,
 * so a frame depends only on the scene time.
 *
 * The scene is right-handed, as the contract says. Babylon.js's cameras look along -Z there, but
 * the contract has everything facing +Z, so the camera's node is turned half a turn (see `show`).
 * That puts +X on the left of the screen, which is what spec 02 calls left.
 */
import { Logger } from '@babylonjs/core/Misc/logger.js';
import { FreeCamera } from '@babylonjs/core/Cameras/freeCamera.js';
import '@babylonjs/core/Culling/ray.js';
import '@babylonjs/core/Engines/Extensions/engine.readTexture.js';
import { Layer } from '@babylonjs/core/Layers/layer.js';
import { FloatingOriginCurrentScene } from '@babylonjs/core/Materials/floatingOriginMatrixOverrides.js';
import { RenderTargetTexture } from '@babylonjs/core/Materials/Textures/renderTargetTexture.js';
import type { AbstractEngine } from '@babylonjs/core/Engines/abstractEngine.js';
import { Ray as PickRay } from '@babylonjs/core/Culling/ray.core.js';
import { Frustum } from '@babylonjs/core/Maths/math.frustum.js';
import { Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh.js';
import { Scene } from '@babylonjs/core/scene.js';
import { SCENE_BUDGET, jointsOf, skeletonOf } from '@storystage/backstage';
import {
  CAMERA,
  StageError,
  type JointName,
  type Micros,
  type ObjectId,
  type Quat,
  type SceneObjectSetup,
  type SceneSetup,
  type StageCommand,
  type StageEvent,
  type StageQuery,
  type StageQueryResult,
  type StandInShape,
  type TrackSetup,
  type Transform,
  type Watch,
  type Vec3,
  shapeOf,
} from '@storystage/story-api';
import { resolveBackdropKnown } from '../backdrops.ts';
import { drawObjectsWhole } from './draw-order.ts';
import { drawnFrom } from './drawn-side.ts';
import { FilmLooks } from './film-looks.ts';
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
  PlacedTarget,
  TrackEvent,
  TrackTarget,
  ViewStep,
} from '../contract.ts';
import { POSE_HANDLES, POSE_REACH, limbOf, onFacingPlane, poleFor } from '../posing.ts';
import {
  FAR as VIEW_FAR,
  MARKER_BOX,
  markerFillsView,
  nearestMarker,
  rayHitsMarker,
  boxPoints,
  groundPoint,
  rayHitsBox,
  reachFrom,
  toView,
  viewRay,
  type Ray,
  type Pose,
} from '../editing.ts';
import {
  FINGER_REACH,
  MOUSE_REACH,
  handleAt,
  handlePlaces,
  moveAlongGround,
  moveUpDown,
  onKnob,
  onSmall,
  resizeEvenly,
  turnAbout,
  type Handle,
  type HandlePlaces,
  type Reach,
  type Viewing,
} from '../handles.ts';
import { levelAhead } from '../slide.ts';
import {
  furthestFor,
  orbitBy,
  orbitDrag,
  orbitFrom,
  orbitPanDrag,
  orbitStep,
  orbitView,
  stepCamera,
  type Orbit,
} from '../orbit.ts';
import { farApart, footReach, hullOf, within, type Box } from '../hull.ts';
import { inOrder } from '../missing.ts';
import { add, length, mul, rotate, scale, sub, v } from '../math.ts';
import { checkPictureSize } from '../picture.ts';
import { isCore, overlap, type Overlap, type Rod } from '../rods.ts';
import { LAMP_BOX, PLAIN_LIGHT, isLight } from '../lamps.ts';
import { ACTORS, Timeline, standInBox, standInShape, type Touching } from '../timeline.ts';
import { ViewerMover } from '../viewer-moves.ts';
import {
  addTrackPoint,
  moveTrackPoint,
  slideTrack,
  trackMetres,
  type TrackChange,
  type TrackStop,
} from '../track.ts';
import {
  TRACK_FINGER,
  TRACK_MOUSE,
  drawnTrack,
  hasTrack,
  placeOnView,
  stillChosen,
  trackAt,
  trackHandleAt,
  trackHandles,
  type TrackReach,
} from '../track-view.ts';
import { halve } from './halve.ts';
import { humanoidsFor } from '../humanoid/library.ts';
import { backdropItems, buildBackdrop, loadBackdropParts, type ShowSky } from './backdrop.ts';
import { EditView, type EditDrawing } from './edit-view.ts';
import { buildFade } from './fade.ts';
import { SceneGlow } from './glow.ts';
import { SceneLamps } from './lamps.ts';
import { ParticleCloud, particlePictures } from './particles.ts';
import { MappedShadows, SHADOW, type Caster, type Shadows, type Still } from './shadows.ts';
import { SoftPatches } from './soft-patches.ts';
import { DrawnRails, hasRails } from './tracks.ts';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial.js';
import { QUALITY, type Quality, type Renderer } from './quality.ts';
import { showsInView, unlikeStanding } from './in-view.ts';
import { GraphicsLost, goneNow } from './lost.ts';
import { ModelLibrary, placeLight, type ModelSource, type PlacedModel } from './models.ts';
import { buildShape, buildStandIn } from './stand-in.ts';
import { BoardView, buildBoard } from './board.ts';
import { dropPictures, pictureIds, scenePictures, type ScenePictures } from './pictures.ts';
import { buildWords, wordsReady } from './words.ts';
import { oneOfEach, shadersOf } from './unseen-shaders.ts';
import { setRotation, type ObjectView } from './view.ts';

/** A camera with no rotation looks along +Z. */
const CAMERA_TURN: Quat = { x: 0, y: 1, z: 0, w: 0 };
/** Alice's clipping distances. The viewing angle is the timeline's `lens`. */
const NEAR = 0.125;
const FAR = 256;

/** The most live frames left out while a first camera look gets ready: about two seconds. */
const MOST_WAITED = 120;
/** How long a frame of an export waits for one, in milliseconds. */
const LONGEST_READYING = 15_000;
/** How long a disposed stage waits for a load under way before its engine goes, in milliseconds. */
const LONGEST_CLOSING = 15_000;
/**
 * How many disposed stages may wait at once. Somebody going quickly from tab to tab on a slow
 * connection left 25 engines behind, each with its memory (S4 asked, 26 Dec).
 */
const MOST_CLOSING = 2;
/** The disposed stages that are waiting, the oldest first: each lets its engine go. */
const closing = new Set<() => void>();

/** A pair being watched for proximity, and the distance that counts as near. */
interface Near {
  readonly a: ObjectId;
  readonly b: ObjectId;
  readonly distance: number;
}

/** With no models to find, a scene can still use stand-ins. */
const NO_MODELS: ModelSource = { find: () => null };

export interface BabylonStageParts {
  readonly models?: ModelSource;
  /** Which renderer the engine is (`createBabylonStage` chose it). */
  readonly renderer?: Renderer;
  readonly quality?: Quality;
  /** Drawing an export, frame by frame: a crossfade's old scene always moves. */
  readonly offscreen?: boolean;
  /** Rain and snow stop at whatever is over them (#1242). Off only to test and time it. */
  readonly roofs?: boolean;
}

/** How much the scene asks of the device, against Backstage's scene budget (WP3.9). */
export interface SceneMeasure {
  readonly triangles: number;
  readonly budget: number;
  readonly fits: boolean;
}

/** How many times wider and taller an export, or a picture, is drawn, before it's averaged down. */
export const SUPERSAMPLE = 2;

/**
 * Pixels read back, as a `FrameImage` has them: top row first, red, green, blue, alpha.
 * - WebGL reads the bottom row first.
 * - WebGPU reads the canvas top row first, in its own channel order, which is blue first on most
 *   devices (`bgra8unorm`).
 * - A render target (`picture`) comes back bottom row first and red first on both.
 */
function asFrame(
  read: Uint8Array,
  width: number,
  height: number,
  { bottomUp, bgra }: { bottomUp: boolean; bgra: boolean },
): Uint8ClampedArray {
  const out = new Uint8ClampedArray(width * height * 4);
  const row = width * 4;
  for (let y = 0; y < height; y++)
    out.set(read.subarray(y * row, (y + 1) * row), (bottomUp ? height - 1 - y : y) * row);
  if (bgra) redFirst(out);
  return out;
}

function redFirst(pixels: Uint8ClampedArray): void {
  for (let p = 0; p < pixels.length; p += 4) {
    const blue = pixels[p]!;
    pixels[p] = pixels[p + 2]!;
    pixels[p + 2] = blue;
  }
}

/** The pixels read back as a frame of this size, from a picture drawn `k` times as big (1 or 2). */
function smaller(
  read: Uint8Array,
  width: number,
  height: number,
  k: number,
  order: { bottomUp: boolean; bgra: boolean },
): Uint8ClampedArray {
  if (k === 1) return asFrame(read, width, height, order);
  const out = halve(read, width, height, order.bottomUp);
  if (order.bgra) redFirst(out);
  return out;
}

export class BabylonStage implements EditableStage {
  private readonly engine: AbstractEngine;
  private readonly models: ModelSource;
  private timeline = new Timeline();
  private readonly listeners = new Set<(e: StageEvent) => void>();
  private scene: Scene | null = null;
  private library: ModelLibrary | null = null;
  private camera: FreeCamera | null = null;
  private views = new Map<ObjectId, ObjectView>();
  /** What `overlap` has worked out of the scene as it's shown now. */
  private readonly cores = new Map<ObjectId, readonly Rod[]>();
  private owners = new Map<AbstractMesh, ObjectId>();
  private showSky: ShowSky | null = null;
  private showFade: ((amount: number) => void) | null = null;
  /** The glow round the scene's glowing items, if it has any (WP26.2). */
  private glow: SceneGlow | null = null;
  /** The rails of the scene's tracks, if any has them (spec 24). */
  private rails: DrawnRails | null = null;
  /** The shadows everything casts, if anything does (WP26.3). */
  private shadows: Shadows | null = null;
  /** The placed lights that shine, if it has any (WP26.5). */
  private lamps: SceneLamps | null = null;
  /** The particles of effects and weather, once a command asks for any (WP26.4). */
  private particles: ParticleCloud | null = null;
  /** The camera's looks, once a command asks for any (WP26.6). */
  private film: FilmLooks | null = null;
  /** How many live frames have been left out while the looks got ready. */
  private waited = 0;
  /** Somebody watches it: `startLive` has been called, though it may be stopped now. */
  private watched = false;
  /** The canvas has changed size since the last picture. */
  private resized = false;
  private watches: readonly Watch[] = [];
  /** What was true at the last check, so that events fire on a change. */
  /** Moving things while a film plays (spec 23). */
  readonly viewer = new ViewerMover({
    timeline: () => this.timeline,
    size: () => this.viewSize(),
    drawn: (x, y, exact) => this.drawnAt(x, y, exact),
    fire: (event) => this.fire(event),
    moved: () => this.show(),
    pointed: () => this.showHand(),
  });
  private touchingPairs = new Map<string, readonly [ObjectId, ObjectId]>();
  /** Pairs that touched, or were near, while the viewer was moving one: apart only once well apart. */
  private wavering = new Set<string>();
  private nearPairs = new Map<string, Near>();
  private inView = new Set<ObjectId>();
  private drawing: (() => void) | null = null;
  /** Whether the device's graphics have gone for good. */
  private gone = false;
  private readonly goneListeners = new Set<() => void>();
  /** How many times they've gone, WebGL's that came back included. */
  private losses = 0;
  /** What the last `load` couldn't find (spec 03 section 1.3). */
  private lost: readonly Missing[] = [];
  /** A scene that will probably come next, its models loading (WP8.2). */
  private preloaded: {
    scene: Scene;
    library: ModelLibrary;
    /** Which pictures it has read, in order, as how many there are says how big each one is. */
    ids: string;
    pictures: Promise<ScenePictures>;
  } | null = null;
  /** The scene's pictures, which the next one takes those it shows too from. */
  private pictures: ScenePictures = new Map();
  /** The scene before, fading out over this one (WP8.3). */
  private leaving: Leaving | null = null;
  private readonly offscreen: boolean;
  private readonly roofs: boolean;
  /** What can keep rain and snow off. */
  private overhead: readonly Caster[] = [];
  /** Each object's shape as placed, so a load that changes only places can keep the scene. */
  private shapes = new Map<ObjectId, PlacedModel['shape']>();
  private placedAs = '';
  // The scene view (07-ux section 7.2).
  private isEditing = false;
  /** What an empty billboard says while editing (`emptyBoards`). */
  private emptyWords: string | null = null;
  private chosenTarget: EditTarget | null = null;
  /** Look around's camera while it's on: where it is, and its orbit once it has moved. */
  private around: { view: Transform; orbit: Orbit | null } | null = null;
  private viewCamera: FreeCamera | null = null;
  private editView: EditView | null = null;
  private readonly editListeners = new Set<(e: EditEvent) => void>();
  private readonly tapListeners = new Set<(p: Picked) => void>();
  private readonly poseListeners = new Set<(e: PoseEvent) => void>();
  private readonly trackListeners = new Set<(e: TrackEvent) => void>();
  /** How near a press must be: a finger's or a mouse's, whichever pressed last. */
  private reach: Reach = MOUSE_REACH;
  /** The object whose pose handles are shown (the Pose panel's), or none. */
  private posing: ObjectId | null = null;
  private readonly pointers = new Map<number, { x: number; y: number }>();
  private gesture: Gesture | null = null;
  /** How many loads have been asked for: the newest wins (`load`). */
  private loads = 0;
  /** Loads that haven't settled, and whether the stage has been disposed. */
  private readonly underWay = new Set<Promise<void>>();
  private closed = false;
  /** When each character's skin was last brought to its drawn pose, for picking. */
  private skinned = new WeakMap<AbstractMesh, string>();

  readonly renderer: Renderer;
  readonly quality: Quality;

  constructor(
    engine: AbstractEngine,
    {
      models = NO_MODELS,
      renderer = 'webgl2',
      quality = 'standard',
      offscreen = false,
      roofs = true,
    }: BabylonStageParts = {},
  ) {
    this.roofs = roofs;
    this.offscreen = offscreen;
    this.engine = engine;
    this.models = models;
    this.renderer = renderer;
    this.quality = quality;
    engine.onContextLostObservable.add(() => void this.losses++);
  }

  /**
   * The triangles the loaded scene draws, everything included, against the scene budget. The
   * budget is provisional until the reference devices have been measured (#6).
   */
  measure(): SceneMeasure {
    const scene = this.loaded();
    let triangles = 0;
    for (const mesh of scene.meshes) if (mesh.isEnabled()) triangles += mesh.getTotalIndices() / 3;
    const budget = SCENE_BUDGET.triangles;
    return { triangles, budget, fits: triangles <= budget };
  }

  async preload(setup: SceneSetup): Promise<void> {
    if (!this.closed) await this.unlessGone(this.building(this.prefetch(setup)));
  }

  private readPictures(setup: SceneSetup, scene: Scene): Promise<ScenePictures> {
    const find = (id: string) => this.models.picture?.(id) ?? null;
    return scenePictures(setup.objects, find, scene, this.pictures);
  }

  private async prefetch(setup: SceneSetup): Promise<void> {
    this.dropPreloaded();
    const scene = this.newScene();
    const library = new ModelLibrary(scene, this.models);
    const pictures = this.readPictures(setup, scene);
    this.preloaded = { scene, library, ids: pictureIds(setup.objects).join(), pictures };
    await Promise.all([
      pictures.then(() => {}),
      ...setup.objects.flatMap((o) =>
        typeof o.model === 'string' ? [library.prefetch(o.model)] : [],
      ),
      ...backdropItems(resolveBackdropKnown(setup.backdrop).backdrop).map(async (id) => {
        if (await library.has(id)) await library.prefetch(id);
      }),
      humanoidsFor(setup).then(
        () => {},
        () => {},
      ),
    ]);
  }

  missing(): readonly Missing[] {
    return [...this.lost, ...this.timeline.missingSounds()];
  }

  /**
   * Loads may overlap, as the studio's set-up load and Rehearse's can: the newest call wins,
   * whichever finishes first. A load overtaken by a newer one drops only the scene it was
   * building and settles without taking over (found by S2: Rehearse stuck at starting). So does
   * one asked for once the stage is disposed, as a view that has closed can still ask.
   */
  async load(setup: SceneSetup, options: LoadOptions = {}): Promise<void> {
    if (!this.closed) await this.unlessGone(this.building(this.loadScene(setup, options)));
  }

  private async loadScene(setup: SceneSetup, options: LoadOptions): Promise<void> {
    const ticket = ++this.loads;
    const overtaken = () => ticket !== this.loads;
    const placedAs = placement(setup);
    if (this.scene && placedAs === this.placedAs && !options.crossfade && !this.leaving) {
      await this.loadInPlace(setup, overtaken);
      return;
    }
    const known = resolveBackdropKnown(setup.backdrop);
    const backdrop = known.backdrop;
    const missing: Missing[] = known.missing.map((id) => ({ kind: 'backdrop', id }));
    // A scene got ready ahead, whether this one or not, keeps what it has loaded.
    const ready = this.preloaded;
    this.preloaded = null;
    const scene = ready?.scene ?? this.newScene();
    const library = ready?.library ?? new ModelLibrary(scene, this.models);
    const timeline = new Timeline();
    const crossfade = options.crossfade ?? 0;
    if (!(Number.isInteger(crossfade) && crossfade >= 0)) {
      this.dropScene(scene, library);
      throw new StageError(
        'bad_argument',
        'A crossfade lasts a whole number of microseconds, 0 or more.',
      );
    }
    try {
      const parts = await loadBackdropParts(scene, backdrop, library, missing);
      const showSky = buildBackdrop(scene, backdrop, parts);
      const camera = new FreeCamera('camera', Vector3.Zero(), scene);
      camera.minZ = NEAR;
      camera.maxZ = FAR;
      const readAhead = ready && (await ready.pictures);
      const isRead = ready?.ids === pictureIds(setup.objects).join();
      if (readAhead && !isRead) dropPictures(readAhead);
      const pictures = readAhead && isRead ? readAhead : await this.readPictures(setup, scene);
      const placing = setup.objects.map((o) =>
        place(o, library, scene, missing, pictures, overtaken),
      );
      const placed = await Promise.all(placing).catch(async (e: unknown) => {
        // The scene can go only once nothing is still being made in it.
        await Promise.allSettled(placing);
        throw e;
      });
      const objects = new Map(setup.objects.map((o, i) => [o.id, placed[i]!]));
      if (setup.objects.some((o) => o.class === 'Text')) await settledWithin([wordsReady()], 2000);
      const rails = hasRails(setup.tracks) ? new DrawnRails(scene, setup.tracks!) : null;
      timeline.load(setup, (o) => objects.get(o.id)!.shape);
      const humanoids = await humanoidsFor(setup);
      timeline.useHumanoids(humanoids.library, humanoids.navigation);
      if (overtaken()) {
        this.dropScene(scene, library);
        return;
      }
      this.dropLeaving();
      if (crossfade > 0 && this.scene && this.camera) {
        // The old scene, drawn into a picture each frame, laid over the new one (`fadeLeaving`).
        const target = new RenderTargetTexture(
          'leaving',
          { width: this.engine.getRenderWidth(), height: this.engine.getRenderHeight() },
          this.scene,
          { generateMipMaps: false },
        );
        const layer = new Layer('leaving', null, scene, false);
        layer.texture = target;
        this.leaving = {
          scene: this.scene,
          library: this.library!,
          camera: this.camera,
          views: this.views,
          showSky: this.showSky,
          showFade: this.showFade,
          glow: this.glow,
          shadows: this.shadows,
          particles: this.particles,
          film: this.film,
          lamps: this.lamps,
          timeline: this.timeline,
          from: this.timeline.time(),
          duration: crossfade,
          target,
          layer,
        };
      } else this.dropScene(this.scene, this.library);
      this.timeline = timeline;
      this.lost = inOrder(setup, missing, (id) => objects.get(id)?.shape.joints ?? []);
      this.scene = scene;
      this.library = library;
      this.pictures = pictures;
      this.camera = camera;
      this.showSky = showSky;
      this.showFade = buildFade(scene, camera);
      this.watches = [];
      this.viewer.watch([]);
      this.viewer.forget();
      this.views = new Map([...objects].map(([id, { view }]) => [id, view]));
      this.owners = new Map(
        [...this.views].flatMap(([id, view]) => view.meshes.map((m) => [m, id] as const)),
      );
      const viewOf = new Map(
        [...objects.values()].flatMap(({ view }) => view.meshes.map((m) => [m, view] as const)),
      );
      drawObjectsWhole(scene, (mesh) => viewOf.get(mesh), [...this.views.values()]);
      // An export always draws every effect in full.
      const drawn = this.offscreen ? 'standard' : this.quality;
      const glowing = [...objects.values()].filter((o) => o.glows).flatMap((o) => o.view.meshes);
      this.glow = glowing.length ? new SceneGlow(scene, new Set(glowing), drawn) : null;
      this.particles = null;
      this.film = null;
      const lamps = timeline.lamps();
      this.lamps = lamps.length ? new SceneLamps(scene, lamps) : null;
      this.shadows =
        setup.shadows === false
          ? null
          : castShadows(scene, objects, drawn, backdrop.ground !== null, rails);
      this.rails = rails;
      const acting = new Set(
        setup.objects.filter((o) => ACTORS.includes(o.class)).map((o) => o.id),
      );
      this.overhead = this.roofs ? castersOf(objects).filter((c) => !acting.has(c.object)) : [];
      this.shapes = new Map([...objects].map(([id, { shape }]) => [id, shape]));
      this.placedAs = placedAs;
      // The scene view's camera and drawing belonged to the scene before.
      this.editView?.dispose();
      this.editView = null;
      this.viewCamera = null;
      this.gesture = null;
    } catch (e) {
      this.dropScene(scene, library);
      if (overtaken()) return;
      throw e;
    }
    this.keepSceneView();
    this.show();
    this.notice(false);
    // As they'll be drawn, so that being ready counts them too. A graphics card that prepares its
    // shaders in the background left the shadow patches out of a first picture at low quality.
    this.readyEffects();
    // A newer load may drop this scene before it's ready, and then it never will be.
    particlePictures();
    await readyOrGone(scene);
    await this.warm(scene);
  }

  /**
   * Babylon.js gets a model's face shapes right only from the second drawing of them, so the
   * first frame with a face showed none (seen on Seed-san), and the live loop drew a cut-out's
   * first fades without blending while that shader compiled. Gets the shaders of every part faded
   * ready as a scene loads, and draws every face shape a little, and then none, unseen.
   *
   * Without a face, one part is drawn for all that share shaders. Drawing every part took eight
   * buffers for each on WebGPU, about 7,900 for a scene of 945 parts (S4 found it, 29 Dec 2026).
   */
  private async warm(scene: Scene): Promise<void> {
    const views = [...this.views.values()].filter((v) => v.needsWarming);
    if (views.length === 0 || scene.isDisposed || !this.camera) return;
    const unseen = new RenderTargetTexture('warm', { width: 16, height: 16 }, scene, {
      generateMipMaps: false,
    });
    const meshes = views.flatMap((v) => v.meshes);
    const faces = meshes.filter((m) => m.morphTargetManager);
    try {
      unseen.activeCamera = this.camera;
      for (const warm of [true, false]) {
        for (const view of views) view.warm(warm);
        if (warm) {
          shadersOf(meshes, unseen);
          await readyOrGone(scene);
          if (scene.isDisposed || scene !== this.scene) return;
          unseen.renderList = [...new Set([...faces, ...oneOfEach(meshes, unseen)])];
        } else unseen.renderList = faces;
        if (unseen.renderList.length === 0) continue;
        unseen.render();
        await readyOrGone(scene);
        if (scene.isDisposed || scene !== this.scene) return;
        unseen.render();
      }
    } finally {
      unseen.dispose();
      for (const view of views) view.warm(null);
      if (scene === this.scene) this.show();
    }
  }

  /**
   * A set-up with the same objects, models and backdrop as the scene loaded, only placed, painted
   * or faded differently: a new timeline on the same scene, so nothing is built again and the
   * picture doesn't flicker (the studio loads the set-up again after each change in the scene view).
   */
  private async loadInPlace(setup: SceneSetup, overtaken: () => boolean): Promise<void> {
    const timeline = new Timeline();
    timeline.load(setup, (o) => this.shapes.get(o.id)!);
    const humanoids = await humanoidsFor(setup);
    if (overtaken()) return;
    timeline.useHumanoids(humanoids.library, humanoids.navigation);
    this.timeline = timeline;
    // The same models and backdrop, but the pose or a track may have changed.
    this.rails?.show(setup.tracks ?? []);
    this.lost = inOrder(setup, this.lost, (id) => this.shapes.get(id)?.joints ?? []);
    this.watches = [];
    this.viewer.watch([]);
    this.viewer.forget();
    this.keepSceneView();
    this.show();
    this.notice(false);
  }

  /** After a load: what's chosen while it's still there, and Look around's camera, as it was. */
  private keepSceneView(): void {
    this.chosenTarget = stillChosen(this.chosenTarget, (t) => this.has(t));
    if (this.around && !this.viewCamera) this.viewCamera = this.newViewCamera();
    this.touchAction();
  }

  objects(): readonly ObjectId[] {
    return this.timeline.objects();
  }

  joints(object: ObjectId): readonly JointName[] {
    return this.timeline.joints(object);
  }

  async drawn(): Promise<void> {
    const { scene } = this;
    if (this.closed || this.gone || !scene) return;
    await settledWithin([readyOrGone(scene), looksReady(scene, this.film)], LONGEST_DRAWING);
    // Meanwhile it may have been closed, or have loaded another scene, which has a load of its own.
    if (this.closed || this.gone || scene !== this.scene) return;
    this.engine.beginFrame();
    this.drawScene();
    this.engine.endFrame();
    await settledWithin([finished(this.engine)], LONGEST_DRAWING);
  }

  schedule(commands: readonly StageCommand[]): void {
    this.timeline.schedule(commands);
    if (this.scene && !this.particles && this.timeline.hasParticles())
      this.particles = new ParticleCloud(
        this.scene,
        this.offscreen ? 'standard' : this.quality,
        this.glow,
        this.overhead,
      );
    if (this.scene && this.camera && this.timeline.hasFilmLooks()) {
      const { antialias } = QUALITY[this.quality];
      const drawn = this.offscreen ? 'standard' : this.quality;
      if (!this.film) this.waited = 0;
      this.film ??= new FilmLooks(this.scene, this.camera, drawn, antialias && !this.offscreen);
      if (this.timeline.hasFocus()) this.film.withFocus();
    }
    this.show();
  }

  reset(): void {
    this.dropLeaving();
    this.timeline.reset();
    this.viewer.forget();
    this.show();
    this.notice(false);
  }

  /** Only time going forward fires events: rewinding fires nothing. */
  seek(t: Micros): void {
    const forward = t >= this.timeline.time();
    this.timeline.seek(t);
    this.viewer.follow();
    this.show();
    this.notice(forward);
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
    return this.timeline.answer(query, this.touching);
  }

  overlap(a: ObjectId, b: ObjectId): Overlap | null {
    return overlap(this.coreOf(a), this.coreOf(b));
  }

  /** The head, neck and trunk of a character, as it's posed now. None if it can't be seen. */
  private coreOf(object: ObjectId): readonly Rod[] {
    let core = this.cores.get(object);
    if (!core) {
      const view = this.views.get(object);
      core = view?.shows() ? view.rods().filter(isCore) : [];
      this.cores.set(object, core);
    }
    return core;
  }

  onEvent(listener: (event: StageEvent) => void): () => void {
    this.listeners.add(listener);
    // Nothing keeps track of who's touching while nobody is listening.
    if (this.listeners.size === 1) this.notice(false);
    return () => this.listeners.delete(listener);
  }

  /** A click on the picture, in its own pixels from the top left. Before there's a scene, nothing. */
  click(x: number, y: number): void {
    if (!this.scene) return;
    const across = x / this.engine.getRenderWidth();
    const up = 1 - y / this.engine.getRenderHeight();
    // The picture may be drawn smaller than it's shown.
    const { width, height } = this.viewSize();
    const object = this.objectHit(this.rayAt(across * width, (1 - up) * height))?.object ?? null;
    this.fire({ kind: 'click', object, x: across, y: up, at: this.time() });
  }

  watch(watches: readonly Watch[]): void {
    const objects = new Set(this.objects());
    for (const watch of watches) {
      // What can't be moved is left out, as the contract says, so a film still plays.
      if (watch.kind === 'viewerMove') continue;
      const ids = watch.kind === 'proximity' ? [...watch.a, ...watch.b] : watch.objects;
      const missing = ids.find((id) => !objects.has(id));
      if (missing !== undefined)
        throw new StageError('unknown_object', `There is nothing called ${missing} in this scene.`);
      if (watch.kind === 'proximity' && !(watch.distance >= 0))
        throw new StageError('bad_argument', 'A distance is zero or more metres.');
    }
    this.watches = structuredClone(watches);
    this.viewer.watch(watches);
    // Measured now, not in the middle of the film as they first sit down.
    for (const w of watches)
      if (w.kind === 'view') for (const id of w.objects) this.views.get(id)?.jointBoxes().next();
    this.notice(false);
  }

  /** A key press, by its Story API name. */
  key(key: string): void {
    this.fire({ kind: 'key', key, at: this.time() });
  }

  /** A key let go, by its Story API name. */
  keyRelease(key: string): void {
    this.fire({ kind: 'keyRelease', key, at: this.time() });
  }

  /**
   * Draws every frame until `stopLive`. `beforeFrame` runs first, for the runtime bridge to
   * `seek` to the clock's time. For a fixed time step, use `seek` and `renderFrame` instead.
   */
  startLive(beforeFrame: () => void = () => {}): void {
    this.stopLive();
    if (this.gone) return;
    this.watched = true;
    this.drawing = () => {
      beforeFrame();
      // The picture stays as it was for the moment a first look takes to get ready: a black and
      // white film would flash its colours before turning grey.
      if (this.film && !this.film.begun() && this.waited++ < MOST_WAITED) return;
      this.drawScene();
    };
    this.engine.runRenderLoop(this.drawing);
  }

  private drawScene(): void {
    if (this.resized) this.engine.resize();
    this.resized = false;
    this.drawLeaving();
    this.readyEffects();
    this.scene?.render();
  }

  stopLive(): void {
    if (this.drawing) this.engine.stopRenderLoop(this.drawing);
    this.drawing = null;
  }

  /**
   * Calls `listener` when the device's graphics have gone for good: nothing more can be drawn here,
   * and a new stage on a new canvas shows the picture again. At once, if they've gone already.
   */
  onGraphicsLost(listener: () => void): () => void {
    if (this.gone) listener();
    this.goneListeners.add(listener);
    return () => void this.goneListeners.delete(listener);
  }

  /** The graphics have gone (`whenLost`): stops drawing, and says so. */
  graphicsGone(): void {
    if (this.gone || this.closed) return;
    this.gone = true;
    this.stopLive();
    for (const listener of [...this.goneListeners]) listener();
  }

  /**
   * Call when the canvas changes size. A new size clears the canvas, so a stage that's watched keeps
   * its last picture, scaled by the page, and takes the size just before the next: no blank picture
   * is painted as a window is dragged (S3), nor while the stage is stopped (S5).
   */
  resize(): void {
    if (this.watched) this.resized = true;
    else this.engine.resize();
  }

  stateHash(): number {
    return this.timeline.stateHash();
  }

  private stillDraws(): void {
    if (this.gone || goneNow(this.engine)) throw new GraphicsLost();
  }

  /**
   * `work`, or `GraphicsLost` as soon as they go for good: on a lost device a scene never gets
   * ready, and whoever waited, such as the automatic check, would wait for ever (found by S2).
   */
  private unlessGone<T>(work: Promise<T>): Promise<T> {
    return new Promise((resolve, reject) => {
      const stop = this.onGraphicsLost(() => reject(new GraphicsLost()));
      work.then(
        (made) => {
          stop();
          resolve(made);
        },
        (e: unknown) => {
          stop();
          reject(e instanceof Error ? e : new Error(String(e)));
        },
      );
    });
  }

  renderFrame(): Promise<FrameImage> {
    return this.unlessGone(this.drawFrame());
  }

  private async drawFrame(): Promise<FrameImage> {
    this.stillDraws();
    const scene = this.loaded();
    // A material can need a new shader part-way through a film (spike 1.4, rule 5).
    await readyOrGone(scene);
    await looksReady(scene, this.film);
    // A load meanwhile replaced the scene: the frame is the new one's.
    if (scene !== this.scene) return this.drawFrame();
    // Kept, as the crossfade may end meanwhile.
    const { leaving } = this;
    if (leaving) {
      await readyOrGone(leaving.scene);
      await looksReady(leaving.scene, leaving.film);
      if (scene !== this.scene) return this.drawFrame();
      this.drawLeaving();
    }
    const drawnWidth = this.engine.getRenderWidth();
    const drawnHeight = this.engine.getRenderHeight();
    // A frame is always the scene's camera, and never shows handles or markers.
    const view = scene.activeCamera;
    scene.activeCamera = this.camera;
    this.showSetUpMarks(false);
    this.readyEffects();
    let pixels: ArrayBufferView;
    try {
      scene.render();
      pixels = await this.engine.readPixels(0, 0, drawnWidth, drawnHeight);
    } finally {
      scene.activeCamera = view;
      this.showSetUpMarks(true);
    }
    // What's read once they've gone is blank.
    this.stillDraws();
    // An export is drawn bigger, then averaged down to the size asked for.
    const k = this.offscreen ? SUPERSAMPLE : 1;
    const width = Math.floor(drawnWidth / k);
    const height = Math.floor(drawnHeight / k);
    const webgpu = this.renderer === 'webgpu';
    // A WebGPU canvas keeps its own channel order: blue first on most devices.
    const format = (this.engine as unknown as { _options?: { swapChainFormat?: string } })._options
      ?.swapChainFormat;
    const bgra = webgpu && (format ?? '').startsWith('bgra');
    return {
      width,
      height,
      data: smaller(pixels as Uint8Array, width, height, k, { bottomUp: !webgpu, bgra }),
    };
  }

  /**
   * WP5.7: the scene at `at`, drawn into a picture of its own. The scene goes back to its last
   * `seek` before the picture is read, so a live frame drawn meanwhile shows the right time, and
   * no events fire. If WebGL goes meanwhile and comes back, it's drawn again, never blank.
   */
  async picture(at: Micros, width: number, height: number): Promise<FrameImage> {
    for (;;) {
      await this.backAgain();
      const { losses } = this;
      const kept = () => losses === this.losses && !this.gone && !goneNow(this.engine);
      try {
        const image = await this.unlessGone(this.drawPicture(at, width, height));
        if (kept()) return image;
      } catch (e) {
        if (kept()) throw e;
      }
    }
  }

  /** Waits for WebGL to come back, where it has gone and may. */
  private async backAgain(): Promise<void> {
    if (this.gone || (this.offscreen && goneNow(this.engine))) throw new GraphicsLost();
    if (!goneNow(this.engine)) return;
    const { onContextRestoredObservable: restored } = this.engine;
    let told: ReturnType<typeof restored.add> | undefined;
    try {
      await this.unlessGone(
        new Promise<void>((back) => void (told = restored.addOnce(() => back()))),
      );
    } finally {
      restored.remove(told ?? null);
    }
  }

  private async drawPicture(at: Micros, width: number, height: number): Promise<FrameImage> {
    const scene = this.loaded();
    checkPictureSize(width, height);
    await readyOrGone(scene);
    await looksReady(scene, this.film);
    if (scene !== this.scene) return this.drawPicture(at, width, height);
    // Smoothed edges, as an export's frames are: drawn bigger with no multisampling, which a GPU
    // doesn't repeat exactly, then averaged. A picture too big for that is drawn as asked.
    const most = this.engine.getCaps().maxTextureSize;
    const k = Math.max(width, height) * SUPERSAMPLE <= most ? SUPERSAMPLE : 1;
    const target = new RenderTargetTexture(
      'picture',
      { width: width * k, height: height * k },
      scene,
      {
        generateMipMaps: false,
      },
    );
    try {
      const now = this.timeline.time();
      try {
        this.timeline.seek(at);
        this.show();
        // The scene's own picture: no handles, and nothing of a scene fading out over it.
        this.showSetUpMarks(false);
        if (this.leaving) this.leaving.layer.isEnabled = false;
        const { glow, shadows, particles, film, timeline } = this;
        drawInto(target, scene, this.camera!, { glow, shadows, particles, film, timeline });
        // WebGPU only records the drawing here, and writes the bones at once: sent later, it
        // would draw the bones put back below (S1 found it, 22 Dec 2026).
        this.engine.flushFramebuffer();
      } finally {
        this.showSetUpMarks(true);
        if (this.leaving) this.leaving.layer.isEnabled = true;
        this.timeline.seek(now);
        this.show();
        poseSkins(scene);
      }
      const pixels = await target.readPixels();
      if (!pixels) throw new StageError('bad_argument', 'The picture could not be read back.');
      const bytes = new Uint8Array(pixels.buffer, pixels.byteOffset, width * k * height * k * 4);
      // Babylon.js reads a render target back bottom row first on WebGPU too, and red first.
      const data = smaller(bytes, width, height, k, { bottomUp: true, bgra: false });
      return { width, height, data };
    } finally {
      target.dispose();
    }
  }

  /** Keeps count of a load until it settles, for `dispose`. */
  private async building(work: Promise<void>): Promise<void> {
    this.underWay.add(work);
    try {
      await work;
    } finally {
      this.underWay.delete(work);
    }
  }

  /**
   * Lets everything go. A load still under way can't be stopped, and what it goes on to make needs
   * the engine: Babylon.js unpacks a picture for its shiny materials, and failed, uncaught, on one
   * that had gone (found by S2, S4 and S6). So the engine goes once the load has settled, or when
   * more than `MOST_CLOSING` are waiting, which is worse than that error.
   */
  dispose(): void {
    if (this.closed) return;
    this.closed = true;
    this.stopLive();
    this.viewer.dispose();
    this.listeners.clear();
    this.editListeners.clear();
    this.trackListeners.clear();
    this.tapListeners.clear();
    this.goneListeners.clear();
    this.editView?.dispose();
    this.editView = null;
    // A load still going is overtaken, so it drops what it was building.
    this.loads++;
    this.dropLeaving();
    this.dropScene(this.scene, this.library);
    this.scene = null;
    const close = () => {
      this.dropPreloaded();
      this.engine.dispose();
      this.forget();
    };
    if (this.underWay.size === 0) return close();
    const closeOnce = () => {
      if (closing.delete(closeOnce)) close();
    };
    closing.add(closeOnce);
    void settledWithin([...this.underWay], LONGEST_CLOSING).then(closeOnce);
    if (closing.size > MOST_CLOSING) [...closing][0]!();
  }

  private loaded(): Scene {
    if (!this.scene) throw new StageError('bad_argument', 'There is no scene loaded yet.');
    return this.scene;
  }

  private readonly touching: Touching = (a, b) => {
    const boxA = this.views.get(a.id)?.box;
    const boxB = this.views.get(b.id)?.box;
    return !!boxA && !!boxB && within(hullOf(boxA, a.transform), hullOf(boxB, b.transform));
  };

  private fire(event: StageEvent): void {
    for (const listener of [...this.listeners]) listener(event);
  }

  /**
   * Brings what's touching, near and in view up to date. With `announce`, fires an event for
   * each change; without, only remembers, so nothing fires for what was already so.
   */
  private notice(announce: boolean): void {
    if (this.listeners.size === 0) return;
    const at = this.time();
    const hulls = new Map(
      [...this.views].map(([id, view]) => [id, hullOf(view.box, this.timeline.transform(id))]),
    );
    const ids = [...hulls.keys()];
    const near = new Map<string, Near>();
    const wavering = new Set<string>();
    // Two things that came together in the viewer's hand stay so until there's a clear gap.
    const together = (pair: string, a: ObjectId, b: ObjectId, gap: number): boolean => {
      const [ha, hb] = [hulls.get(a)!, hulls.get(b)!];
      const wavers = this.wavering.has(pair) && within(ha, hb, gap + CLEAR_GAP);
      if (!wavers && !within(ha, hb, gap)) return false;
      if (wavers || this.viewer.moving(a) || this.viewer.moving(b)) wavering.add(pair);
      return true;
    };
    const touching = new Map<string, readonly [ObjectId, ObjectId]>();
    // A light is only light: nothing bumps into it, and it can ride inside a lantern.
    const solid = ids.filter((id) => !this.timeline.isLight(id));
    // Pairs far apart are left out first: 737 things make 271,000 (S2, 30 Dec 2026).
    const feet = solid.map((id) => {
      const hull = hulls.get(id)!;
      return { id, hull, reach: footReach(hull) };
    });
    feet.forEach((a, i) => {
      for (let j = i + 1; j < feet.length; j++) {
        const b = feet[j]!;
        if (farApart(a.hull, b.hull, a.reach + b.reach + CLEAR_GAP)) continue;
        const pair = `${a.id}\n${b.id}`;
        if (together(pair, a.id, b.id, 0)) touching.set(pair, [a.id, b.id]);
      }
    });
    for (const watch of this.watches) {
      if (watch.kind !== 'proximity') continue;
      for (const a of watch.a)
        for (const b of watch.b) {
          if (a === b || !hulls.has(a) || !hulls.has(b)) continue;
          // One event for a pair at a distance, whichever watches find it, whichever way round:
          // the runtime sends a watch for each listener, and matches a pair either way round.
          const pair = `${a < b ? `${a}\n${b}` : `${b}\n${a}`}\n${watch.distance}`;
          if (!near.has(pair) && together(pair, a, b, watch.distance))
            near.set(pair, { a, b, distance: watch.distance });
        }
    }
    const seen = this.visible(
      new Set(this.watches.flatMap((w) => (w.kind === 'view' ? w.objects : []))),
      announce ? this.inView : undefined,
    );
    if (announce) {
      for (const [pair, [a, b]] of touching)
        if (!this.touchingPairs.has(pair)) this.fire({ kind: 'collisionStart', a, b, at });
      for (const [pair, [a, b]] of this.touchingPairs)
        if (!touching.has(pair)) this.fire({ kind: 'collisionEnd', a, b, at });
      for (const [pair, p] of near)
        if (!this.nearPairs.has(pair)) this.fire({ kind: 'proximityEnter', ...p, at });
      for (const [pair, p] of this.nearPairs)
        if (!near.has(pair)) this.fire({ kind: 'proximityExit', ...p, at });
      for (const object of seen)
        if (!this.inView.has(object)) this.fire({ kind: 'viewEnter', object, at });
      for (const object of this.inView)
        if (!seen.has(object)) this.fire({ kind: 'viewExit', object, at });
    }
    this.touchingPairs = touching;
    this.nearPairs = near;
    this.wavering = wavering;
    this.inView = seen;
  }

  /** Which of these objects the camera can see any part of. Faded away is out of sight. */
  private visible(objects: ReadonlySet<ObjectId>, held?: ReadonlySet<ObjectId>): Set<ObjectId> {
    const out = new Set<ObjectId>();
    if (!this.camera || objects.size === 0) return out;
    // Never nearer than it's drawn: Look around may have it see further. When an object has gone
    // further since the last frame, the ground and sky grow with it, so the sky can't hide what's
    // called in view (S4's note on #1053).
    const reach = reachOf(this.timeline, this.views, this.camera.position);
    if (reach > this.camera.maxZ) {
      this.camera.maxZ = reach;
      this.showSky?.(this.timeline.sky(), reach);
    }
    this.camera.computeWorldMatrix();
    const planes = Frustum.GetPlanes(
      this.camera.getViewMatrix(true).multiply(this.camera.getProjectionMatrix(true)),
    );
    for (const id of objects) {
      const view = this.views.get(id);
      const drawn = view?.seen ?? [];
      if (!view || drawn.length === 0) continue;
      for (const m of drawn) m.computeWorldMatrix(true);
      const off = view.hipsOff();
      const seen =
        off && unlikeStanding(off) > 0
          ? showsInView(
              planes,
              () =>
                drawn.map((m) => {
                  const { centerWorld, radiusWorld } = m.getBoundingInfo().boundingSphere;
                  return { middle: centerWorld, radius: radiusWorld };
                }),
              view.jointBoxes(),
              off,
              held?.has(id),
            )
          : drawn.some((m) => m.isInFrustum(planes));
      if (seen) out.add(id);
    }
    return out;
  }

  private newScene(): Scene {
    const scene = new Scene(this.engine);
    scene.useRightHandedSystem = true;
    return scene;
  }

  private dropScene(scene: Scene | null, library: ModelLibrary | null): void {
    library?.dispose();
    // Its drawing order knows every object, and Babylon.js's compiled shaders keep a dropped scene.
    scene?.setRenderingOrder(0);
    scene?.dispose();
  }

  /**
   * Lets go of what a closed stage drew. A page can keep hold of the stage itself (React keeps a
   * component's last state), and Babylon.js of the last scene drawn: about 50 MB for seven people.
   */
  private forget(): void {
    this.pictures = new Map();
    this.library = null;
    this.camera = null;
    this.timeline = new Timeline();
    this.views = new Map();
    this.owners = new Map();
    this.shapes = new Map();
    this.cores.clear();
    this.overhead = [];
    this.watches = [];
    this.showSky = null;
    this.showFade = null;
    this.glow = null;
    this.shadows = null;
    this.lamps = null;
    this.particles = null;
    this.film = null;
    FloatingOriginCurrentScene.getScene = () => undefined;
  }

  private dropPreloaded(): void {
    if (!this.preloaded) return;
    this.dropScene(this.preloaded.scene, this.preloaded.library);
    this.preloaded = null;
  }

  private dropLeaving(): void {
    if (!this.leaving) return;
    const { target, layer, scene, library } = this.leaving;
    layer.dispose();
    target.dispose();
    this.dropScene(scene, library);
    this.leaving = null;
  }

  endCrossfade(): void {
    this.dropLeaving();
  }

  /**
   * The old scene of a crossfade, at the new scene's time: it moves on as far as the new one has
   * come, or holds still on a stage drawing at "low" quality, live, and fades out. Once the
   * crossfade is over, it goes.
   */
  private fadeLeaving(): void {
    const leaving = this.leaving;
    if (!leaving) return;
    const t = this.timeline.time();
    if (t >= leaving.duration) {
      this.dropLeaving();
      return;
    }
    const still = this.quality === 'low' && !this.offscreen;
    leaving.timeline.seek(still ? leaving.from : leaving.from + t);
    showScene(leaving);
    leaving.layer.color.a = 1 - t / leaving.duration;
  }

  /** Draws the scene of a crossfade that's leaving into its picture. */
  private drawLeaving(): void {
    const { leaving } = this;
    if (leaving?.camera) drawInto(leaving.target, leaving.scene, leaving.camera, leaving);
  }

  /** Before the canvas is drawn: halos kept round, and shadows and particles for the camera. */
  private readyEffects(): void {
    const width = this.engine.getRenderWidth();
    const height = this.engine.getRenderHeight();
    this.glow?.shape(width, height);
    const camera = this.scene?.activeCamera as FreeCamera | null | undefined;
    if (!camera) return;
    this.shadows?.fit(this.timeline, camera, width, height);
    this.particles?.fit(this.timeline, camera, width, height);
    // The looks are the film camera's, not Look around's.
    const { leaving, film } = this;
    if (!film || camera !== this.camera) {
      if (leaving) leaving.layer.isEnabled = true;
      return;
    }
    const over = leaving && { texture: leaving.target, amount: leaving.layer.color.a };
    const laid = film.fit(this.timeline, { width, height }, true, over);
    if (leaving) leaving.layer.isEnabled = !laid;
  }

  /** Copies the timeline's state onto the scene. */
  private show(): void {
    this.cores.clear();
    showScene({
      timeline: this.timeline,
      views: this.views,
      showSky: this.showSky,
      showFade: this.showFade,
      lamps: this.lamps,
      camera: this.camera,
    });
    this.fadeLeaving();
    this.showView();
  }

  // The scene view (07-ux section 7.2).

  editing(on: boolean): void {
    this.isEditing = on;
    this.gesture = null;
    if (on && this.scene) this.reset();
    this.touchAction();
    this.showView();
  }

  emptyBoards(words: string | null): void {
    this.emptyWords = words;
    this.showSetUpMarks(true);
  }

  /**
   * Shows what's only for the person setting up, or hides it while a frame is drawn: the handles and
   * markers, and an empty billboard's cross.
   */
  private showSetUpMarks(on: boolean): void {
    if (this.editView) this.editView.showing = on;
    const words = on && this.isEditing ? this.emptyWords : null;
    for (const view of this.views.values()) if (view instanceof BoardView) view.remind(words);
  }

  pick(x: number, y: number): Picked {
    const ray = this.rayAt(x, y);
    const ground = groundPoint(ray, this.timeline.ground());
    const pose = this.poseHandleAt(x, y);
    if (pose) return { target: { object: pose.object }, ground, pose: pose.handle };
    return { target: this.hit(ray)?.target ?? null, ground };
  }

  choose(target: EditTarget | null): void {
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
    this.gesture = null;
    this.showView();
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

  setObject(object: ObjectId, change: ObjectChange): void {
    this.timeline.setObject(object, change);
    this.show();
    this.notice(false);
  }

  setMarker(id: string, transform: Transform): void {
    this.timeline.setMarker(id, transform);
    this.showView();
  }

  setTrack(id: string, track: Omit<TrackSetup, 'id'>): void {
    this.timeline.setTrack(id, track);
    this.chosenTarget = stillChosen(this.chosenTarget, (t) => this.has(t));
    this.rails?.show(this.timeline.tracks());
    this.show();
    this.notice(false);
  }

  lookAround(on: boolean): void {
    this.around = on ? { view: this.timeline.transform(CAMERA), orbit: null } : null;
    if (on && !this.viewCamera && this.scene) this.viewCamera = this.newViewCamera();
    this.gesture = null;
    this.touchAction();
    this.showView();
  }

  viewTransform(): Transform {
    return this.around?.view ?? this.timeline.transform(CAMERA);
  }

  inShot(): readonly ObjectId[] {
    const objects = this.objects().filter((o) => o !== CAMERA);
    const seen = this.visible(new Set(objects));
    return objects.filter((o) => seen.has(o));
  }

  /**
   * A pointer pressed on the view, in CSS pixels from its top left: the canvas's listeners call
   * these, and so can a test. True if the stage takes the pointer (the canvas then captures it).
   */
  pointerDown(
    x: number,
    y: number,
    {
      id = 1,
      shift = false,
      ctrl = false,
      finger = false,
      button = 0,
    }: { id?: number; shift?: boolean; ctrl?: boolean; finger?: boolean; button?: number } = {},
  ): boolean {
    if (!this.scene) return false;
    // While a film plays, the viewer may be able to move things (spec 23).
    if (!(this.isEditing || this.around))
      return button === 0 && this.viewer.pointerDown(x, y, { id, finger, shift, ctrl });
    // The right button pans Look around's camera, and does nothing else.
    if (button === 2 && !this.around) return false;
    this.reach = finger ? FINGER_REACH : MOUSE_REACH;
    this.pointers.set(id, { x, y });
    if (this.pointers.size === 2 && this.around) {
      const [a, b] = [...this.pointers.values()];
      this.gesture = {
        kind: 'pinch',
        apart: Math.hypot(a!.x - b!.x, a!.y - b!.y),
        middle: { x: (a!.x + b!.x) / 2, y: (a!.y + b!.y) / 2 },
      };
      return true;
    }
    if (this.pointers.size > 1) return true;
    // A Shift-drag or a right-drag on Look around pans it, rather than grabbing what's there.
    const pan = !!this.around && (shift || button === 2);
    const held = pan
      ? null
      : (this.grabPose(x, y, id) ?? this.grabTrack(x, y, id, shift) ?? this.grab(x, y, id, shift));
    this.gesture = held ?? {
      kind: 'press',
      id,
      x0: x,
      y0: y,
      x,
      y,
      pan,
    };
    return true;
  }

  pointerMove(
    x: number,
    y: number,
    { id = 1, shift = false, ctrl = false, finger = false } = {},
  ): void {
    if (!(this.isEditing || this.around))
      this.viewer.pointerMove(x, y, { id, finger, shift, ctrl });
    if (!this.pointers.has(id)) return;
    this.pointers.set(id, { x, y });
    const g = this.gesture;
    if (!g) return;
    if (g.kind === 'pinch') {
      // Two fingers: apart or together zooms, and moving together pans.
      const [a, b] = [...this.pointers.values()];
      if (!a || !b) return;
      const apart = Math.hypot(a.x - b.x, a.y - b.y);
      const middle = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      const { height } = this.viewSize();
      const fov = this.viewFov();
      const from = g.middle;
      this.orbit((o) => {
        const zoomed = g.apart > 0 && apart > 0 ? orbitBy(o, 0, 0, apart / g.apart) : o;
        return orbitPanDrag(zoomed, middle.x - from.x, middle.y - from.y, height, fov);
      });
      g.apart = apart;
      g.middle = middle;
      return;
    }
    if (g.id !== id) return;
    if (g.kind === 'press') {
      if (Math.hypot(x - g.x0, y - g.y0) < TAP_SLOP) return;
      if (!this.around) return;
      this.gesture = g.pan
        ? { kind: 'pan', id, x: g.x, y: g.y }
        : { kind: 'orbit', id, x: g.x, y: g.y };
      this.pointerMove(x, y, { id, shift });
      return;
    }
    if (g.kind === 'orbit') {
      const { width, height } = this.viewSize();
      this.orbit((o) => orbitDrag(o, x - g.x, y - g.y, width, height));
      g.x = x;
      g.y = y;
      return;
    }
    if (g.kind === 'pan') {
      const { height } = this.viewSize();
      const fov = this.viewFov();
      this.orbit((o) => orbitPanDrag(o, x - g.x, y - g.y, height, fov));
      g.x = x;
      g.y = y;
      return;
    }
    if (!g.moved && Math.hypot(x - g.x0, y - g.y0) < TAP_SLOP) return;
    g.moved = true;
    if (g.kind === 'pose') {
      this.poseTo(g, x, y);
      return;
    }
    if (g.kind === 'track') {
      this.trackTo(g, x, y, shift);
      return;
    }
    this.dragTo(g, x, y, shift);
  }

  /** True if the viewer had dragged something, so this isn't a click. */
  pointerUp(x: number, y: number, { id = 1 } = {}): boolean {
    const dragged = this.viewer.pointerUp(id);
    if (!dragged) this.sceneViewUp(x, y, id);
    return dragged;
  }

  private sceneViewUp(x: number, y: number, id: number): void {
    if (!this.pointers.delete(id)) return;
    const g = this.gesture;
    if (!g) return;
    if (g.kind === 'pinch') {
      if (this.pointers.size === 0) this.gesture = null;
      return;
    }
    if (g.id !== id) return;
    this.gesture = null;
    if (g.kind === 'pose') {
      if (g.moved) this.firePose(g, true);
      else if (this.isEditing) {
        // A press that never moved is a tap on the hand or foot.
        const picked = this.pick(x, y);
        for (const l of [...this.tapListeners]) l(picked);
      }
      return;
    }
    if (g.kind === 'drag' && g.moved) {
      this.fireEdit({ target: g.target, transform: g.last, final: true });
      return;
    }
    if (g.kind === 'track' && g.moved) {
      this.fireTrack(g, true);
      return;
    }
    if (g.kind === 'press' && g.plus && this.isEditing) {
      this.addPoint(g.plus);
      return;
    }
    // A press that never became a drag is a tap; so is a press on the chosen object itself.
    // A press to pan (Shift or the right button) chooses nothing.
    if (!this.isEditing || (g.kind === 'press' && g.pan)) return;
    const picked = this.pick(x, y);
    // On the ring or the knob, it's a tap on whatever else shows there: they cross other things
    // (S5). Over bare ground, or its own object, nothing changes.
    const { target } = picked;
    const handle = g.kind === 'drag' && g.handle !== 'move';
    if (handle && (!target || sameTarget(target, g.target))) return;
    for (const l of [...this.tapListeners]) l(picked);
  }

  /** A pointer the browser took back: a drag ends where it got to. */
  pointerCancel(id = 1): void {
    this.viewer.pointerCancel(id);
    const g = this.gesture;
    this.pointers.delete(id);
    if (g && g.kind === 'drag' && g.id === id) {
      this.gesture = null;
      if (g.moved) this.fireEdit({ target: g.target, transform: g.last, final: true });
    } else if (g && g.kind === 'pose' && g.id === id) {
      this.gesture = null;
      if (g.moved) this.firePose(g, true);
    } else if (g && g.kind === 'track' && g.id === id) {
      this.gesture = null;
      if (g.moved) this.fireTrack(g, true);
    } else if (this.pointers.size === 0) this.gesture = null;
  }

  poseHandles(object: ObjectId): readonly PoseHandle[] {
    const view = this.views.get(object);
    if (!view) return [];
    return POSE_HANDLES.filter((handle) => {
      const { root, middle, end } = limbOf(handle);
      return [root, middle, end].every((joint) => view.jointPlace(joint));
    });
  }

  showPoseHandles(object: ObjectId | null): void {
    if (object !== null && !this.has({ object }))
      throw new StageError('unknown_object', `There is nothing called ${object} in this scene.`);
    this.posing = object;
    if (['pose', 'drag', 'track'].includes(this.gesture?.kind ?? '')) this.gesture = null;
    this.showView();
  }

  onPose(listener: (event: PoseEvent) => void): () => void {
    this.poseListeners.add(listener);
    return () => this.poseListeners.delete(listener);
  }

  cancelDrag(): boolean {
    const g = this.gesture;
    if (g?.kind === 'pose') {
      this.gesture = null;
      this.timeline.setObject(g.object, { joints: g.start });
      this.show();
      return true;
    }
    if (g?.kind === 'drag') {
      this.gesture = null;
      const { target, first } = g;
      if ('object' in target) this.timeline.setObject(target.object, { transform: first });
      else this.timeline.setMarker(target.marker, first);
      this.show();
      return true;
    }
    if (g?.kind === 'track') {
      this.gesture = null;
      this.setTrack(g.target.track, g.first);
      return true;
    }
    return false;
  }

  poseHandleJoints(object: ObjectId, handle: PoseHandle): readonly JointName[] {
    this.limbPlaces(object, handle);
    const { root, middle, end } = limbOf(handle);
    return [root, middle, end];
  }

  handlePlace(object: ObjectId, handle: PoseHandle): Vec3 {
    return this.limbPlaces(object, handle).end;
  }

  posedReaching(
    object: ObjectId,
    handle: PoseHandle,
    target: Vec3,
  ): { readonly [joint: JointName]: Quat } {
    const limb = limbOf(handle);
    const places = this.limbPlaces(object, handle);
    const pole = poleFor(handle, places, this.timeline.transform(object).rotation);
    const turns = this.views.get(object)!.reachingTurns(limb, target, pole)!;
    return { ...this.timeline.setupJoints(object), ...Object.fromEntries(turns) };
  }

  /** The wheel, while looking around: nearer or further. True if the stage used it. */
  wheel(deltaY: number): boolean {
    if (!this.around || !this.scene) return false;
    this.orbit((o) => orbitBy(o, 0, 0, Math.exp(-deltaY * WHEEL)));
    return true;
  }

  /**
   * Look around's keys, while the canvas has focus: the arrows circle and tilt it, Shift and the
   * arrows pan it, + and - zoom. True if the stage used the key.
   */
  viewKey(key: string, { shift = false }: { shift?: boolean } = {}): boolean {
    const step = (shift ? PAN_KEYS[key] : undefined) ?? VIEW_KEYS[key];
    return step ? this.viewStep(step) : false;
  }

  viewStep(step: ViewStep): boolean {
    if (!this.around || !this.scene) return false;
    this.orbit((o) => orbitStep(o, step));
    return true;
  }

  steppedCamera(step: ViewStep, around?: Vec3): { transform: Transform; around: Vec3 } {
    const camera = this.timeline.transform(CAMERA);
    const subjects = around ? [] : this.subjects();
    return stepCamera(camera, this.timeline.ground(), subjects, step, around, this.furthest());
  }

  /** What the scene view draws over the scene, for a test: none of it is in a frame. */
  editMeshes(): number {
    return this.editView?.showing ? this.editView.meshes().length : 0;
  }

  /**
   * Brings what can be picked up to date: every place, and each character's skin in the pose it's
   * drawn in. Babylon.js picks a skinned mesh in its rest pose otherwise, a T-pose for most, so a
   * tap beside a character's arm chose it and a tap on the arm missed (found on KayKit's knight).
   */
  private placeForPicking(scene: Scene, ray?: Ray): void {
    placeAll(scene);
    // Skinning on the CPU costs about 30 ms a character, so it's done again only when the scene
    // has changed, and, for a ray, only for what the ray passes near.
    const now = `${this.timeline.time()} ${this.timeline.stateHash()}`;
    for (const [mesh, id] of this.owners) {
      if (!mesh.skeleton || !mesh.isEnabled() || this.skinned.get(mesh) === now) continue;
      const box = this.views.get(id)?.box;
      if (ray && box && rayHitsBox(ray, grown(box), this.timeline.drawn(id)) === null) continue;
      mesh.skeleton.prepare(true);
      mesh.refreshBoundingInfo({ applySkeleton: true, applyMorph: true });
      this.skinned.set(mesh, now);
    }
  }

  private has(target: EditTarget): boolean {
    return 'object' in target
      ? this.objects().includes(target.object)
      : 'marker' in target
        ? this.timeline.markerPlaces().has(target.marker)
        : hasTrack(this.timeline.tracks(), target);
  }

  /** Where a limb's three joints are now; throws if the object can't be posed by `handle`. */
  private limbPlaces(
    object: ObjectId,
    handle: PoseHandle,
  ): { root: Vec3; middle: Vec3; end: Vec3 } {
    const view = this.views.get(object);
    if (!view)
      throw new StageError('unknown_object', `There is nothing called ${object} in this scene.`);
    const limb = limbOf(handle);
    const root = view.jointPlace(limb.root);
    const middle = view.jointPlace(limb.middle);
    const end = view.jointPlace(limb.end);
    if (!root || !middle || !end)
      throw new StageError('unknown_joint', `${object} can’t be posed by its ${handle}.`);
    return { root, middle, end };
  }

  /** The shown pose handle at a point of the view, the nearest within reach, or null. */
  private poseHandleAt(
    x: number,
    y: number,
  ): { object: ObjectId; handle: PoseHandle; at: Vec3 } | null {
    const object = this.posing;
    if (!this.isEditing || !object || !this.views.has(object)) return null;
    const view = this.viewing();
    let best: { handle: PoseHandle; at: Vec3; off: number } | null = null;
    for (const handle of this.poseHandles(object)) {
      const at = this.handlePlace(object, handle);
      const seen = toView(view.pose, view.lens, view.width, view.height, at);
      if (!seen) continue;
      const off = Math.hypot(seen.x - x, seen.y - y);
      if (off <= POSE_REACH && (!best || off < best.off)) best = { handle, at, off };
    }
    return best ? { object, handle: best.handle, at: best.at } : null;
  }

  /** A press on one of the shown pose handles, or null. */
  private grabPose(x: number, y: number, id: number): Gesture | null {
    const found = this.poseHandleAt(x, y);
    if (!found) return null;
    return {
      kind: 'pose',
      id,
      object: found.object,
      handle: found.handle,
      start: this.timeline.setupJoints(found.object),
      through: found.at,
      x0: x,
      y0: y,
      moved: false,
    };
  }

  /** A pose handle dragged to a point of the view: the limb follows it, and listeners hear. */
  private poseTo(g: PoseDrag, x: number, y: number): void {
    const forward = rotate(this.viewTransform().rotation, v(0, 0, 1));
    const target = onFacingPlane(this.rayAt(x, y), g.through, forward);
    if (!target) return;
    const joints = this.posedReaching(g.object, g.handle, target);
    this.timeline.setObject(g.object, { joints });
    this.show();
    this.firePose(g, false);
  }

  private firePose(g: PoseDrag, final: boolean): void {
    const event: PoseEvent = {
      object: g.object,
      handle: g.handle,
      joints: this.timeline.setupJoints(g.object),
      final,
    };
    for (const l of [...this.poseListeners]) l(event);
  }

  private fireEdit(event: EditEvent): void {
    for (const l of [...this.editListeners]) l(event);
  }

  /** The view's size in CSS pixels: the canvas's on the page, or what's drawn. */
  private viewSize(): { width: number; height: number } {
    const canvas = this.engine.getRenderingCanvas();
    if (canvas && canvas.clientWidth > 0 && canvas.clientHeight > 0)
      return { width: canvas.clientWidth, height: canvas.clientHeight };
    return { width: this.engine.getRenderWidth(), height: this.engine.getRenderHeight() };
  }

  private viewing(): Viewing {
    return { pose: this.viewTransform(), lens: this.timeline.lens(), ...this.viewSize() };
  }

  private rayAt(x: number, y: number): Ray {
    const { pose, lens, width, height } = this.viewing();
    return viewRay(pose, lens, width, height, x, y);
  }

  /**
   * What a ray lands on, by what's drawn: while editing, the chosen track's handles, a lamp and
   * then a marker, as they're drawn over everything, and otherwise the nearest object, or a track's
   * line with nothing in front of it. `past` the markers and lines for the objects alone.
   */
  private hit(ray: Ray, past = false): { target: EditTarget; distance: number } | null {
    let nearest: { target: EditTarget; distance: number } | null = null;
    const handle = past ? null : this.trackHandle(ray);
    if (handle) {
      const { track, kind, index, place } = handle;
      const target = kind === 'point' ? { track, point: index } : { track };
      return { target, distance: length(sub(place, ray.origin)) };
    }
    // The lamps first: they're drawn over everything, so one inside a lantern can be chosen.
    if (this.isEditing)
      for (const { object, position, rotation } of this.timeline.lampsInSetUp()) {
        const distance = rayHitsBox(ray, LAMP_BOX, { position, rotation, scale: v(1, 1, 1) });
        if (distance !== null && (!nearest || distance < nearest.distance))
          nearest = { target: { object }, distance };
      }
    if (nearest) return nearest;
    const on = this.isEditing && !past ? nearestMarker(ray, this.markersShown()) : null;
    if (on) return { target: { marker: on.marker }, distance: on.distance };
    const line = this.isEditing && !past ? this.lineHit(ray, this.timeline.tracks()) : null;
    if (line) return { target: { track: line.track }, distance: line.distance };
    const hit = this.objectHit(ray);
    return hit && { target: { object: hit.object }, distance: hit.distance };
  }

  private objectHit(ray: Ray): { object: ObjectId; distance: number } | null {
    if (!this.scene) return null;
    this.placeForPicking(this.scene, ray);
    return this.meshHit(this.scene, ray);
  }

  private lineHit(ray: Ray, tracks: readonly TrackSetup[]) {
    const { x, y } = placeOnView(ray, this.viewing());
    const blocked = (to: Ray) => this.objectHit(to)?.distance ?? null;
    return trackAt(tracks, this.viewing(), ray, x, y, this.trackReach(), blocked);
  }

  /** The chosen track, while its handles show. */
  private chosenTrack(): TrackSetup | null {
    const target = this.chosenTarget;
    if (!this.isEditing || this.posing || !target || !('track' in target)) return null;
    return this.timeline.tracks().find((t) => t.id === target.track) ?? null;
  }

  /** The chosen track's point or plus that a ray goes near. */
  private trackHandle(ray: Ray) {
    const track = this.chosenTrack();
    if (!track) return null;
    const { x, y } = placeOnView(ray, this.viewing());
    const found = trackHandleAt(trackHandles(track, this.viewing()), x, y, this.trackReach());
    return found && { ...found, track: track.id };
  }

  private trackReach(): TrackReach {
    return this.reach === FINGER_REACH ? TRACK_FINGER : TRACK_MOUSE;
  }

  /** A press on the chosen track's handles or its line, or null. */
  private grabTrack(x: number, y: number, id: number, shift: boolean): Gesture | null {
    const track = this.chosenTrack();
    if (!track) return null;
    const ray = this.rayAt(x, y);
    const handle = this.trackHandle(ray);
    if (handle?.kind === 'add') {
      const plus = { track: track.id, point: handle.index };
      return { kind: 'press', id, x0: x, y0: y, x, y, pan: false, plus };
    }
    const at = handle?.place ?? this.lineHit(ray, [track])?.at;
    if (!at) return null;
    const point = handle ? { point: handle.index } : {};
    return {
      kind: 'track',
      id,
      target: { track: track.id, ...point },
      first: track,
      from: track,
      now: track,
      start: at,
      last: at,
      stopped: null,
      ray,
      view: this.viewing(),
      x0: x,
      y0: y,
      shift,
      moved: false,
    };
  }

  /** The straight length of the scene's other tracks, which this one has to leave room for. */
  private otherTracks(id: string): number {
    const others = this.timeline.tracks().filter((t) => t.id !== id);
    return others.reduce((n, t) => n + trackMetres(t), 0);
  }

  /** A track's point or line that has been dragged: the set-up follows, and listeners hear of it. */
  private trackTo(g: TrackDrag, x: number, y: number, shift: boolean): void {
    const ray = this.rayAt(x, y);
    const { track, point } = g.target;
    if (shift !== g.shift) {
      // Shift pressed or let go part-way: carry on from here, the other way.
      g.from = g.now;
      g.start = point === undefined ? g.last : g.now.points[point]!.position;
      g.ray = ray;
      g.shift = shift;
    }
    const start = asTransform({ position: g.start, rotation: { x: 0, y: 0, z: 0, w: 1 } });
    const next = g.shift
      ? moveUpDown(start, g.start, g.ray, ray)
      : moveAlongGround(start, g.start, g.ray, ray, levelAhead(g.view.pose.rotation));
    if (!next) return;
    const change: TrackChange =
      point === undefined
        ? { track: slideTrack(g.from, sub(next.position, g.start)), stopped: null }
        : moveTrackPoint(g.from, point, next.position, this.otherTracks(track));
    g.last = next.position;
    g.now = { ...g.from, ...change.track };
    g.stopped = change.stopped;
    this.setTrack(track, g.now);
    this.fireTrack(g, false);
  }

  /** A press on a plus: a new point after this one, unless a limit stops it. */
  private addPoint({ track, point }: { track: string; point: number }): void {
    const was = this.timeline.tracks().find((t) => t.id === track);
    if (!was) return;
    const change = addTrackPoint(was, point, this.otherTracks(track));
    const now: TrackSetup = { ...was, ...change.track };
    const target = change.stopped ? { track } : { track, point: point + 1 };
    if (!change.stopped) {
      this.chosenTarget = target;
      this.setTrack(track, now);
    }
    const { stopped } = change;
    this.sendTrack({ did: 'addedPoint', target, track: now, stopped, final: true });
  }

  private fireTrack({ target, now, stopped }: TrackDrag, final: boolean): void {
    const did = target.point === undefined ? 'movedTrack' : 'movedPoint';
    this.sendTrack({ did, target, track: now, stopped, final });
  }

  private sendTrack(event: TrackEvent): void {
    for (const l of [...this.trackListeners]) l(event);
  }

  /**
   * How far along a ray a press takes hold of the chosen thing, or null if it isn't on it. The
   * chosen marker is held wherever it shows, and the chosen object through a marker over it, so
   * somebody standing on their marker can still be dragged by the feet.
   */
  private holds(ray: Ray, chosen: PlacedTarget): number | null {
    if ('marker' in chosen) {
      const marker = this.markersShown().get(chosen.marker);
      return marker ? rayHitsMarker(ray, marker) : null;
    }
    const hit = this.hit(ray, true);
    return hit && sameTarget(hit.target, chosen) ? hit.distance : null;
  }

  /** The markers there are to see and to pick: not one that would fill the view. */
  private markersShown(): ReadonlyMap<string, Pose> {
    const { pose: view, lens } = this.viewing();
    return new Map(
      [...this.timeline.markerPlaces()].filter(([, m]) => !markerFillsView(view, lens, m.position)),
    );
  }

  /**
   * Where the chosen object or marker is in the set-up, its box, and its handles. Null for a
   * marker that isn't shown, so nothing of it is drawn or taken hold of.
   */
  private chosenPlace(): { transform: Transform; box: Box; places: HandlePlaces } | null {
    const target = this.chosenTarget;
    if (!target) return null;
    if ('marker' in target) {
      const pose = this.markersShown().get(target.marker);
      if (!pose) return null;
      const transform = asTransform(pose);
      const places = handlePlaces(MARKER_BOX, transform, false, this.viewing(), this.reach);
      return { transform, box: MARKER_BOX, places };
    }
    if ('track' in target) return null;
    const view = this.views.get(target.object);
    if (!view) return null;
    const transform = this.timeline.drawn(target.object);
    // A light has no size of its own to change.
    const light = this.timeline.isLight(target.object);
    const at = light ? { ...transform, scale: v(1, 1, 1) } : transform;
    const places = handlePlaces(view.box, at, !light, this.viewing(), this.reach);
    return { transform: at, box: view.box, places };
  }

  /** A press on one of the chosen thing's handles, or on it, starts a drag. */
  private grab(x: number, y: number, id: number, shift: boolean): Gesture | null {
    // While posing, only the hands and feet are taken hold of (`grabPose`).
    if (!this.isEditing || !this.chosenTarget || this.posing) return null;
    const chosen = this.chosenPlace();
    if (!chosen) return null;
    const view = this.viewing();
    const ray = this.rayAt(x, y);
    const target = this.chosenTarget;
    if ('track' in target) return null;
    const start = 'object' in target ? this.timeline.placeInSetUp(target.object) : chosen.transform;
    const heights = boxPoints(chosen.box, chosen.transform).map((p) => p.y);
    const foot = Math.min(...heights) - chosen.transform.position.y;
    const begin = (handle: Handle, grab: Vec3): Gesture => ({
      kind: 'drag',
      id,
      handle,
      target,
      first: start,
      start,
      last: start,
      grab: sub(grab, start.position),
      foot,
      ray,
      x0: x,
      y0: y,
      shift,
      places: chosen.places,
      view,
      moved: false,
    });
    // The knob as drawn, then the thing itself, then the handles' reach, from outside the thing.
    if (onKnob(chosen.places, view, x, y)) return begin('resize', chosen.places.ring.centre);
    const held = this.holds(ray, target);
    if (held !== null) return begin('move', add(ray.origin, scale(ray.direction, held)));
    if (onSmall(chosen.box, chosen.transform, view, x, y, this.reach)) {
      const middle = boxPoints(chosen.box, chosen.transform)[8]!;
      const { x: dx, y: dy, z: dz } = sub(middle, ray.origin);
      return begin('move', add(ray.origin, scale(ray.direction, Math.hypot(dx, dy, dz))));
    }
    const handle = handleAt(chosen.places, view, x, y, this.reach);
    return handle && begin(handle, chosen.places.ring.centre);
  }

  /** A drag that has moved: the set-up follows it at once, and listeners hear of it. */
  private dragTo(g: Drag, x: number, y: number, shift: boolean): void {
    const ray = this.rayAt(x, y);
    if (g.handle === 'move' && shift !== g.shift) {
      // Shift pressed or let go part-way: carry on from here, the other way.
      g.start = g.last;
      g.ray = ray;
      g.shift = shift;
    }
    const grab = add(g.start.position, g.grab);
    const next =
      g.handle === 'move'
        ? g.shift
          ? moveUpDown(g.start, grab, g.ray, ray)
          : moveAlongGround(
              g.start,
              grab,
              g.ray,
              ray,
              levelAhead(g.view.pose.rotation),
              g.start.position.y + g.foot,
            )
        : g.handle === 'turn'
          ? turnAbout(g.start, g.places.ring, g.ray, ray)
          : resizeEvenly(g.start, g.places, g.view, g.x0, g.y0, x, y);
    if (!next) return;
    try {
      if ('object' in g.target) this.setObject(g.target.object, { transform: next });
      else this.setMarker(g.target.marker, next);
    } catch (e) {
      if (e instanceof StageError) return;
      throw e;
    }
    g.last = next;
    this.fireEdit({ target: g.target, transform: next, final: false });
  }

  /** How much of the scene Look around shows, top to bottom, in radians. */
  private viewFov(): number {
    return this.timeline.lens() * 2 * Math.PI;
  }

  /** Turns Look around's camera, which starts from wherever it is. */
  private orbit(change: (o: Orbit) => Orbit): void {
    const around = this.around;
    if (!around) return;
    // How far it may go is the scene's as it is now: an object may have grown since it began.
    const furthest = this.furthest();
    const orbit = change(
      around.orbit
        ? { ...around.orbit, furthest }
        : orbitFrom(around.view, this.timeline.ground(), this.subjects(), furthest),
    );
    this.around = { view: orbitView(orbit), orbit };
    this.showView();
  }

  /** How far Look around and the view buttons may take the camera: past 200 m for a big thing. */
  private furthest(): number {
    return furthestFor(
      [...this.views].map(([id, view]) => ({
        box: view.box,
        scale: this.timeline.transform(id).scale,
      })),
    );
  }

  /** The middles of what the scene's camera sees: Look around turns round them. */
  private subjects(): Vec3[] {
    return this.inShot().flatMap((id) => {
      const box = this.views.get(id)?.box;
      if (!box) return [];
      const t = this.timeline.transform(id);
      const middle = scale(add(box.min, box.max), 0.5);
      return [
        add(
          t.position,
          rotate(t.rotation, v(middle.x * t.scale.x, middle.y * t.scale.y, middle.z * t.scale.z)),
        ),
      ];
    });
  }

  private newViewCamera(): FreeCamera {
    const camera = new FreeCamera('look around', Vector3.Zero(), this.scene!, false);
    camera.minZ = NEAR;
    camera.maxZ = FAR;
    return camera;
  }

  /** Looks through Look around's camera or the scene's, and draws what's being edited. */
  private showView(): void {
    const scene = this.scene;
    if (!scene) return;
    const around = this.around;
    if (around && this.viewCamera) {
      const { position, rotation } = around.view;
      this.viewCamera.position.set(position.x, position.y, position.z);
      setRotation(this.viewCamera, mul(rotation, CAMERA_TURN));
      this.viewCamera.fov = this.timeline.lens() * 2 * Math.PI;
      // Look around may stand further off than the scene's camera: both see as far, and so do
      // the ground and sky, so a picture still taken through the scene's camera keeps its sky.
      const reach = Math.max(
        reachOf(this.timeline, this.views, position),
        this.camera?.maxZ ?? VIEW_FAR,
      );
      this.viewCamera.maxZ = reach;
      if (this.camera) this.camera.maxZ = reach;
      this.showSky?.(this.timeline.sky(), reach);
      scene.activeCamera = this.viewCamera;
    } else if (this.camera) scene.activeCamera = this.camera;
    this.showSetUpMarks(true);
    if (!this.isEditing) {
      this.editView?.draw(null);
      return;
    }
    this.editView ??= new EditView(scene);
    // While posing, the hands and feet have handles; the chosen object keeps its outline, but its
    // own handles are hidden (S5).
    const posing = this.posing && this.views.has(this.posing) ? this.posing : null;
    const place = this.chosenPlace();
    const chosen = place && posing ? { ...place, handles: false } : place;
    const target = this.chosenTarget;
    const track = this.chosenTrack();
    const held = this.gesture?.kind === 'track' ? this.gesture.target : target;
    const point = held && 'track' in held ? held.point : undefined;
    const drawing: EditDrawing = {
      view: this.viewing(),
      chosen,
      poseHandles: posing
        ? this.poseHandles(posing).map((handle) => this.handlePlace(posing, handle))
        : [],
      markers: [...this.markersShown()].map(([id, pose]) => ({
        id,
        position: pose.position,
        rotation: pose.rotation,
        chosen: !!target && 'marker' in target && target.marker === id,
      })),
      lamps: this.timeline.lampsInSetUp(),
      // Rails show where a track is, so only a hidden one needs its line, or one that's chosen.
      tracks: this.timeline.tracks().flatMap((t) => {
        const chosen = !!target && 'track' in target && target.track === t.id;
        return t.rails && !chosen ? [] : [{ id: t.id, path: drawnTrack(t).path, chosen }];
      }),
      trackHandles: track
        ? trackHandles(track, this.viewing()).map(({ kind, index, place }) => ({
            kind,
            place,
            chosen: kind === 'point' && index === point,
          }))
        : [],
    };
    this.editView.draw(drawing);
  }

  /** A hand over what the viewer can move, closed while it's held. */
  private showHand(): void {
    const canvas = this.engine.getRenderingCanvas();
    const hand = this.viewer.hand();
    if (canvas && 'style' in canvas)
      canvas.style.cursor = hand === null ? '' : hand === 'open' ? 'grab' : 'grabbing';
  }

  /**
   * The nearest object drawn at a point of the picture. A press needs it `exact`. As the mouse
   * passes over, a character counts by its box, as posing its mesh every frame would be slow.
   */
  private drawnAt(
    x: number,
    y: number,
    exact: boolean,
  ): { object: ObjectId; distance: number } | null {
    const ray = this.rayAt(x, y);
    if (exact) {
      const hit = this.hit(ray);
      return hit && 'object' in hit.target
        ? { object: hit.target.object, distance: hit.distance }
        : null;
    }
    if (!this.scene) return null;
    placeAll(this.scene);
    let nearest = this.meshHit(this.scene, ray, (m) => !m.skeleton);
    const posed = new Set([...this.owners].flatMap(([m, id]) => (m.skeleton ? [id] : [])));
    for (const object of posed) {
      const box = this.timeline.box(object);
      if (!box || this.timeline.current().get(object)!.opacity <= 0) continue;
      const distance = rayHitsBox(ray, box, this.timeline.transform(object));
      if (distance !== null && (!nearest || distance < nearest.distance))
        nearest = { object, distance };
    }
    return nearest;
  }

  private meshHit(
    scene: Scene,
    { origin: o, direction: d }: Ray,
    which: (mesh: AbstractMesh) => boolean = () => true,
  ): { object: ObjectId; distance: number } | null {
    let isDrawn: ReturnType<typeof drawnFrom>;
    const hit = scene.pickWithRay(
      new PickRay(
        new Vector3(o.x, o.y, o.z),
        new Vector3(d.x, d.y, d.z),
        scene.activeCamera?.maxZ ?? VIEW_FAR,
      ),
      (m) => {
        const counts =
          m.isEnabled() && m.isPickable && m.visibility > 0 && this.owners.has(m) && which(m);
        // Babylon.js asks for a mesh, and then for its triangles before the next.
        if (counts) isDrawn = drawnFrom(m);
        return counts;
      },
      false,
      (a, b, c, ray) => isDrawn(a, b, c, ray.direction),
    );
    return hit?.pickedMesh
      ? { object: this.owners.get(hit.pickedMesh)!, distance: hit.distance }
      : null;
  }

  /** Touch drags belong to the stage while it's editing or looking around, not to the page. */
  private touchAction(): void {
    const canvas = this.engine.getRenderingCanvas();
    if (canvas && 'style' in canvas)
      canvas.style.touchAction = this.isEditing || this.around ? 'none' : '';
  }
}

/** A box half as big again each way, round its middle: what a pose can reach beyond its rest. */
function grown(box: Box): Box {
  const middle = scale(add(box.min, box.max), 0.5);
  const half = scale(sub(box.max, box.min), 0.75);
  return { min: sub(middle, half), max: add(middle, half) };
}

/** How far a press can move and still be a tap, in CSS pixels. */
const TAP_SLOP = 6;
/**
 * How far apart, in metres, two things must be to count as apart again, if they came together while
 * the viewer was moving one (spec 23, section 3).
 */
const CLEAR_GAP = 0.05;
/** How much one notch of the wheel (100) brings Look around nearer: about a tenth. */
const WHEEL = 0.001;
/** Look around's keys, and the steps they take. */
const VIEW_KEYS: Readonly<Record<string, ViewStep>> = {
  ArrowLeft: 'circleLeft',
  ArrowRight: 'circleRight',
  ArrowUp: 'riseAndLookDown',
  ArrowDown: 'dropAndLookUp',
  '+': 'zoomIn',
  '=': 'zoomIn',
  '-': 'zoomOut',
};
/** With Shift held, the arrows pan. */
const PAN_KEYS: Readonly<Record<string, ViewStep>> = {
  ArrowLeft: 'panLeft',
  ArrowRight: 'panRight',
  ArrowUp: 'panUp',
  ArrowDown: 'panDown',
};

/** A handle being dragged. */
interface Drag {
  readonly kind: 'drag';
  readonly id: number;
  readonly handle: Handle;
  readonly target: PlacedTarget;
  /** Where it was when the whole drag began, for Esc. */
  readonly first: Transform;
  /** Where it was when this stretch of the drag began, and where it is now. */
  start: Transform;
  last: Transform;
  /** Where it was taken hold of, from its place. */
  readonly grab: Vec3;
  /** How much higher than its place its lowest part is. */
  readonly foot: number;
  /** The line of sight when this stretch began. */
  ray: Ray;
  readonly x0: number;
  readonly y0: number;
  shift: boolean;
  readonly places: HandlePlaces;
  readonly view: Viewing;
  moved: boolean;
}

/** A pose handle being dragged (5.9). */
interface PoseDrag {
  readonly kind: 'pose';
  readonly id: number;
  readonly object: ObjectId;
  readonly handle: PoseHandle;
  /** The pose when it began, for Esc. */
  readonly start: { readonly [joint: JointName]: Quat };
  /** Where the hand or foot was taken hold of: it moves in the plane through here facing the view. */
  readonly through: Vec3;
  readonly x0: number;
  readonly y0: number;
  moved: boolean;
}

/** A track's point, or all of it by its line, being dragged (spec 24). */
interface TrackDrag {
  readonly kind: 'track';
  readonly id: number;
  readonly target: TrackTarget;
  /** The track when the whole drag began, for Esc, when this stretch of it began, and now. */
  readonly first: TrackSetup;
  from: TrackSetup;
  now: TrackSetup;
  /** What was taken hold of, when this stretch began, and where the pointer has it now. */
  start: Vec3;
  last: Vec3;
  stopped: TrackStop | null;
  /** The line of sight when this stretch began. */
  ray: Ray;
  readonly view: Viewing;
  readonly x0: number;
  readonly y0: number;
  shift: boolean;
  moved: boolean;
}

/** What a pointer is doing on the view. */
type Gesture =
  | {
      readonly kind: 'press';
      readonly id: number;
      readonly x0: number;
      readonly y0: number;
      x: number;
      y: number;
      /** It pans once it moves (Shift or the right button), rather than circling. */
      readonly pan: boolean;
      /** The plus it's on, which adds a point after this one if it never moves. */
      readonly plus?: { readonly track: string; readonly point: number };
    }
  | { readonly kind: 'orbit'; readonly id: number; x: number; y: number }
  | { readonly kind: 'pan'; readonly id: number; x: number; y: number }
  | { readonly kind: 'pinch'; apart: number; middle: { x: number; y: number } }
  | PoseDrag
  | TrackDrag
  | Drag;

const sameTarget = (a: EditTarget, b: EditTarget) =>
  'object' in a
    ? 'object' in b && a.object === b.object
    : 'marker' in a
      ? 'marker' in b && a.marker === b.marker
      : 'track' in b && a.track === b.track;

/** A marker's place as a transform: its own size if the set-up gives one. */
function asTransform(pose: { readonly position: Vec3; readonly rotation: Quat }): Transform {
  const size = (pose as Partial<Transform>).scale;
  return { position: pose.position, rotation: pose.rotation, scale: size ?? v(1, 1, 1) };
}

/** Whether a learner's picture goes round it more than once if it's wide enough (`timesRound`). */
const goesRound = ({ model, frontPicture, pictureLayout }: SceneObjectSetup): boolean =>
  typeof model !== 'string' &&
  (model.shape === 'cylinder' || model.shape === 'cone') &&
  !!frontPicture &&
  !pictureLayout;

/** What a scene is built from: a load that changes nothing here keeps the scene (`loadInPlace`). */
function placement(setup: SceneSetup): string {
  return JSON.stringify([
    setup.shadows ?? true,
    hasRails(setup.tracks),
    setup.backdrop,
    setup.objects.map((o) => [
      ...[o.id, o.model, o.class, typeof o.model !== 'string' && isLight(o)],
      ...[o.frontPicture, o.backPicture, o.pictureLayout, o.pictureLight],
      // How many times its picture goes round something goes by its size.
      goesRound(o) ? o.transform.scale : null,
    ]),
  ]);
}

/** What a scene is drawn from: its timeline, and the views, sky, fade and camera it shows. */
interface Showing {
  readonly timeline: Timeline;
  readonly views: ReadonlyMap<ObjectId, ObjectView>;
  readonly showSky: ShowSky | null;
  readonly showFade: ((amount: number) => void) | null;
  readonly lamps: SceneLamps | null;
  readonly camera: FreeCamera | null;
}

/** A crossfade's old scene, drawn into `target` and laid over the new one by `layer`. */
interface Leaving extends Showing {
  readonly scene: Scene;
  readonly library: ModelLibrary;
  /** Its time when the new scene began, and how long the crossfade lasts. */
  readonly from: Micros;
  readonly duration: Micros;
  readonly target: RenderTargetTexture;
  readonly glow: SceneGlow | null;
  readonly shadows: Shadows | null;
  readonly particles: ParticleCloud | null;
  readonly film: FilmLooks | null;
  readonly layer: Layer;
}

const lit = (mesh: AbstractMesh) =>
  mesh.material instanceof StandardMaterial && !mesh.material.disableLighting;

const castersOf = (objects: ReadonlyMap<ObjectId, PlacedModel>): readonly Caster[] =>
  [...objects].flatMap(([id, { view, shape, glows }]): Caster[] => {
    if (glows || shape.light) return [];
    const { box } = view;
    const reach = shape.joints.length ? grown(box) : box;
    const casts = (mesh: AbstractMesh) => lit(mesh) || view.unlitCasters.includes(mesh);
    return [{ object: id, meshes: view.meshes.filter(casts), box, reach }];
  });

/**
 * The scene's shadows: every object, and a track's rails, casts one but a glowing item or a placed light, which are
 * lights themselves, and a stand-in's label. They fall on every object, the ground, and a room's walls and ceiling. A room
 * casts none, or the light from above would leave all of it in shadow.
 */
function castShadows(
  scene: Scene,
  objects: ReadonlyMap<ObjectId, PlacedModel>,
  quality: Quality,
  ground: boolean,
  rails: Still | null,
): Shadows | null {
  const casters = castersOf(objects);
  if (casters.length === 0 && !rails) return null;
  if (quality === 'low') return ground ? new SoftPatches(scene, casters, SHADOW) : null;
  const glowing = new Set([...objects.values()].flatMap((o) => (o.glows ? o.view.meshes : [])));
  const shaded = new Set([...objects.values()].flatMap((o) => o.view.unlitShaded));
  const surfaces = scene.meshes
    .filter((mesh) => (lit(mesh) || shaded.has(mesh)) && !glowing.has(mesh))
    .map((mesh) => mesh.material as StandardMaterial);
  return new MappedShadows(scene, casters, new Set(surfaces), SHADOW, rails);
}

/** Copies a timeline's state onto its scene. */
function showScene(s: Showing): void {
  const state = s.timeline.current();
  const { fromAbove } = s.timeline.sky();
  for (const [id, view] of s.views) {
    const shown = s.timeline.shown(id);
    view.lightFrom(fromAbove);
    view.show(state.get(id)!, s.timeline.drawn(id), {
      ...(shown.human ? { human: shown.human } : {}),
      ...(shown.turns ? { turns: shown.turns } : {}),
      ...(shown.joints ? { joints: shown.joints } : {}),
      clips: shown.own,
      face: shown.face,
      fading: shown.fading,
      blink: shown.blink,
    });
  }
  s.showFade?.(s.timeline.fade());
  s.lamps?.show(s.timeline.lamps());
  let reach: number | undefined;
  if (s.camera) {
    const { position, rotation } = s.timeline.transform(CAMERA);
    s.camera.position.set(position.x, position.y, position.z);
    setRotation(s.camera, mul(rotation, CAMERA_TURN));
    s.camera.fov = s.timeline.lens() * 2 * Math.PI;
    reach = reachOf(s.timeline, s.views, position);
    s.camera.maxZ = reach;
  }
  s.showSky?.(s.timeline.sky(), reach);
}

/** How far a camera at `from` sees: Alice's 256 m, or past every object when the scene reaches further. */
function reachOf(timeline: Timeline, views: ReadonlyMap<ObjectId, ObjectView>, from: Vec3): number {
  return reachFrom(
    from,
    [...views].flatMap(([id, view]) => boxPoints(view.box, timeline.drawn(id))),
  );
}

/**
 * Brings every node's place up to date without drawing, for picking. The camera goes first: a
 * stand-in's label turns to face it.
 */
function placeAll(scene: Scene): void {
  scene.activeCamera?.computeWorldMatrix();
  scene.activeCamera?.getViewMatrix(true);
  for (const node of scene.transformNodes) node.computeWorldMatrix(true);
  for (const mesh of scene.meshes) mesh.computeWorldMatrix(true);
}

/**
 * Draws a scene through `camera` into a picture, just as a frame is drawn: every node placed, and
 * the glow. A render target drawn by itself does neither, so a stand-in's label was missing from
 * a picture (found by S2 in Compare), and so was a glow (found by S4).
 */
function drawInto(
  target: RenderTargetTexture,
  scene: Scene,
  camera: FreeCamera,
  {
    glow,
    shadows,
    particles,
    film,
    timeline,
  }: Pick<Leaving, 'glow' | 'shadows' | 'particles' | 'film' | 'timeline'>,
): void {
  const view = scene.activeCamera;
  scene.activeCamera = camera;
  camera.outputRenderTarget = target;
  glow?.shape(target.getRenderWidth(), target.getRenderHeight());
  shadows?.fit(timeline, camera, target.getRenderWidth(), target.getRenderHeight());
  particles?.fit(timeline, camera, target.getRenderWidth(), target.getRenderHeight());
  const size = { width: target.getRenderWidth(), height: target.getRenderHeight() };
  film?.fit(timeline, size, false, null);
  try {
    scene.render();
  } finally {
    camera.outputRenderTarget = null;
    scene.activeCamera = view;
  }
}

/**
 * Puts each skin in its skeleton's pose now. Drawing a frame does it, once a frame, so after a
 * picture of another moment the skins go back to the pose at the scene's own.
 */
function poseSkins(scene: Scene): void {
  for (const skeleton of scene.skeletons) skeleton.prepare(true);
}

/**
 * Waits until a scene is ready to draw, or is dropped. Babylon.js never settles `whenReadyAsync`
 * for a scene disposed before it's ready, which left a load overtaken by a newer one waiting for
 * ever (found by S2).
 */
function readyOrGone(scene: Scene): Promise<void> {
  if (scene.isDisposed) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const gone = scene.onDisposeObservable.addOnce(() => resolve());
    scene.whenReadyAsync().then(
      () => {
        scene.onDisposeObservable.remove(gone);
        resolve();
      },
      (e: unknown) => {
        scene.onDisposeObservable.remove(gone);
        reject(e instanceof Error ? e : new Error(String(e)));
      },
    );
  });
}

/** Waits until all of `work` has settled, or for `ms` milliseconds, whichever comes first. */
async function settledWithin(work: readonly Promise<unknown>[], ms: number): Promise<void> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const long = new Promise<void>((done) => (timer = setTimeout(done, ms)));
  await Promise.race([Promise.allSettled(work), long]);
  clearTimeout(timer);
}

/** How long `drawn` waits for a graphics card, in milliseconds. */
const LONGEST_DRAWING = 10_000;

/** Settles once the graphics card has done all it's been given so far. */
async function finished(engine: AbstractEngine): Promise<void> {
  // Neither is in Babylon.js's own types.
  const { _device: device, _gl: gl } = engine as unknown as {
    readonly _device?: { readonly queue: { onSubmittedWorkDone(): Promise<unknown> } };
    readonly _gl?: WebGL2RenderingContext;
  };
  if (device) await device.queue.onSubmittedWorkDone();
  const sync = gl?.fenceSync?.(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
  if (!gl || !sync) return;
  gl.flush();
  const until = performance.now() + LONGEST_DRAWING;
  while (gl.clientWaitSync(sync, 0, 0) === gl.TIMEOUT_EXPIRED && performance.now() < until)
    await new Promise((done) => setTimeout(done, 4));
  gl.deleteSync(sync);
}

/**
 * Waits until a scene's camera looks are ready to draw, or the scene is dropped. If they never are,
 * as on a device that can't, the film goes on without them.
 */
async function looksReady(scene: Scene, film: FilmLooks | null): Promise<void> {
  const until = performance.now() + LONGEST_READYING;
  while (film && !scene.isDisposed && !film.ready()) {
    if (performance.now() > until) {
      Logger.Error('The camera looks never got ready to draw.');
      return;
    }
    await new Promise((ok) => setTimeout(ok, 4));
  }
}

/** A stand-in has its class's joints, so code written for the real model still runs. */
function place(
  object: SceneObjectSetup,
  library: ModelLibrary,
  scene: Scene,
  missing: Missing[],
  pictures: ScenePictures,
  unwanted: () => boolean,
): PlacedModel | Promise<PlacedModel> {
  const on = (side: 'front' | 'back') => pictures.get(object[`${side}Picture`] ?? '');
  const standIn = (label: string, size?: Vec3, shape: StandInShape | null = null): PlacedModel => {
    if (isLight(object)) return placeLight(object.id, PLAIN_LIGHT, scene);
    const skeleton = skeletonOf(object.class);
    const box = standInBox(size, shape);
    // By its class, as 3D text from an Alice world or an older film has no shape.
    const isText = object.class === 'Text';
    const view = isText
      ? buildWords(object.id, label, scene, box)
      : shape === 'billboard'
        ? buildBoard(object.id, scene, box, { front: on('front'), back: on('back') })
        : shape && shape !== 'text'
          ? buildShape(object.id, shape, scene, box, on('front'), {
              layout: object.pictureLayout,
              light: object.pictureLight,
              scale: object.transform.scale,
            })
          : buildStandIn(object.id, label, scene, box);
    return {
      view,
      shape: standInShape(skeleton ? jointsOf(skeleton).map((d) => d.id) : [], size, shape),
    };
  };
  if (typeof object.model !== 'string')
    return standIn(object.model.standIn, object.model.size, shapeOf(object.model));
  const model = object.model;
  // A model that can't be had, or can't be placed, shows as a stand-in with its name, and the
  // scene plays on: one model never takes the rest of the scene with it.
  return library.place(object.id, model, object.class, unwanted).catch((e: unknown) => {
    if (unwanted()) throw e;
    // Not having a model is ordinary. Anything else is a fault in the file or in the stage.
    if (!(e instanceof StageError && e.code === 'unknown_model'))
      Logger.Error(`The stage couldn't place ${model}: ${e instanceof Error ? e.message : e}`);
    missing.push({ kind: 'model', object: object.id, model });
    return standIn(model.split('/').pop() || model);
  });
}
