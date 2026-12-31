/**
 * WP5.3: glTF models. One copy of each model is loaded, and each object in a scene gets its own
 * clone of it. Its surfaces become plain ones, so they light as everything else does; the
 * textures are shared.
 *
 * A model's joints are found by its bone names, whatever naming it uses (`mapSkeleton`, WP3.3),
 * and a VRM's by its own bone table first (`useBoneTable`).
 * Bone-driven skinning works because the glTF loader ties each bone to a node, which is what
 * the stage turns.
 */
import type { AssetContainer, InstantiatedEntries } from '@babylonjs/core/assetContainer.js';
import { LoadAssetContainerAsync } from '@babylonjs/core/Loading/sceneLoader.js';
import { Material } from '@babylonjs/core/Materials/material.js';
import { Texture } from '@babylonjs/core/Materials/Textures/texture.js';
import type { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial.js';
import type { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial.js';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode.js';
import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh.js';
import type { Scene } from '@babylonjs/core/scene.js';
import { registerBuiltInLoaders } from '@babylonjs/loaders/dynamic.js';
import {
  jointsOf,
  mapSkeleton,
  normalizeBoneName,
  skeletonOf,
  isTurnedRound,
  vrmBoneTable,
  type BackstageItem,
  type BackstageManifest,
} from '@storystage/backstage';
import {
  StageError,
  type BackstageId,
  type JointName,
  type LightLook,
  type ObjectId,
  type Quat,
  type StoryClass,
  type Vec3,
} from '@storystage/story-api';
import { axisTurns, conjugate, IDENTITY_Q, mul } from '../math.ts';
import { LEG_SHARE } from '../coded-gait.ts';
import { gaitClipNames, strideSpeed, type Gaits } from '../gaits.ts';
import { Body } from '../humanoid/body.ts';
import { armHang } from './arm-room.ts';
import type { Box } from '../hull.ts';
import { jointFronts } from '../joint-places.ts';
import { lightShape, type Shape, type Wings } from '../timeline.ts';
import { modelLightness } from './main-colour.ts';
import { plainMaterial } from './materials.ts';
import {
  binaryFacesOf,
  faceShiftsOf,
  faceTargets,
  facesOf,
  type FaceShift,
  type FaceTexture,
} from './faces.ts';
import { ModelRods } from './rods.ts';
import { ModelTops } from './tops.ts';
import { dropUnseenPictures, type GltfMaterial } from './unseen-pictures.ts';
import { seatPlaces } from '../sitting.ts';
import { ObjectView, type WingFrames } from './view.ts';

registerBuiltInLoaders();

export interface ModelFile {
  /** Where its glTF file is. Empty for one that comes as its `bytes`. */
  readonly url: string;
  /**
   * The file itself, for a model with no address: a film's own, or a class's. The app's security
   * policy refuses to read one from a `blob:` address (spec 15). The stage never writes to them.
   */
  readonly bytes?: Uint8Array;
  /** Its joints, from its Backstage entry. */
  readonly joints: BackstageItem['joints'];
  /**
   * How it moves, if not as the stage would choose: `hop`s, as S4's frog does (manifest 2.4.0), or
   * a humanoid with its `own` walk, a clip called `walk` in its file (S4's chimpanzee).
   */
  readonly gait?: BackstageItem['gait'];
  /** Whether it lights itself and has a soft glow round it (manifest 2.5.0, `glow.ts`). */
  readonly glows?: true;
  /**
   * The parts of it that are in somebody's way, as boxes in its file's own metres, if that isn't
   * its whole box: a door frame's posts and top, so people walk between them.
   */
  readonly solid?: readonly Box[];
  /** For a placed light: what it gives out. Its file isn't read, as a light isn't seen. */
  readonly light?: LightLook;
}

/** Where the stage finds a model. The app gives it Backstage (`modelsFromManifest`). */
export interface ModelSource {
  find(id: BackstageId): ModelFile | null | Promise<ModelFile | null>;
  /**
   * The bytes of one of the open film's pictures (`manifest.pictures`), by its id. Without it, or
   * for one it hasn't got, what the picture is on shows its colour. The stage never writes to them.
   */
  picture?(id: string): Uint8Array | null | undefined | Promise<Uint8Array | null | undefined>;
}

/** Finds models through a manifest, with `folder` the address of the Backstage folder. */
export function modelsFromManifest(manifest: BackstageManifest, folder: string): ModelSource {
  const items = new Map(manifest.items.map((item) => [item.id, item]));
  return {
    find(id) {
      const item = items.get(id);
      if (!item) return null;
      return {
        url: `${folder}/${item.files.model}`,
        joints: item.joints,
        ...(item.gait ? { gait: item.gait } : {}),
        ...(item.glows ? { glows: item.glows } : {}),
        ...(item.light ? { light: item.light } : {}),
        ...(item.solid ? { solid: item.solid } : {}),
      };
    },
  };
}

/** What each model given as bytes is called, for as long as something holds those bytes. */
const names = new WeakMap<Uint8Array, string>();
let named = 0;

/**
 * What to load a model from: its address, or the stage's own copy of its bytes. Babylon.js keeps a
 * model's corners where they are in the bytes it's given, and a film is saved from these, so it
 * mustn't have them. The copy is also never shared memory, which text can't be read from.
 *
 * Its name does what an address does: the next scene's copy of the model finds the pictures this
 * one's has read already, and shares them. Babylon.js would make up a new name each time.
 */
function sourceOf({ url, bytes }: ModelFile): string | Uint8Array {
  if (!bytes) return url;
  const name = names.get(bytes) ?? `model-in-memory-${++named}.glb`;
  names.set(bytes, name);
  return Object.assign(bytes.slice(), { name });
}

const noModel = (id: BackstageId) =>
  new StageError('unknown_model', `There is no model called ${id}.`);

/** A scene's loaded models. They belong to the scene, and go when it does. */
export class ModelLibrary {
  private readonly scene: Scene;
  private readonly source: ModelSource;
  private readonly found = new Map<BackstageId, Promise<ModelFile | null>>();
  private readonly loaded = new Map<BackstageId, Promise<LoadedModel>>();

  constructor(scene: Scene, source: ModelSource) {
    this.scene = scene;
    this.source = source;
  }

  /** Starts fetching and reading a model, or a backdrop's item, for a scene that may come next. Never rejects. */
  prefetch(id: BackstageId): Promise<void> {
    return this.light(id)
      .then((light) => (light ? undefined : this.load(id)))
      .then(
        () => {},
        () => {},
      );
  }

  /** Where an item's file is, asked for once. */
  private find(id: BackstageId): Promise<ModelFile | null> {
    let file = this.found.get(id);
    if (!file) {
      file = Promise.resolve().then(() => this.source.find(id));
      this.found.set(id, file);
    }
    return file;
  }

  /** What an item gives out, if it's a placed light. */
  private async light(id: BackstageId): Promise<LightLook | undefined> {
    return (await this.find(id))?.light;
  }

  /** Whether Backstage has an item under `id`, without reading it. */
  async has(id: BackstageId): Promise<boolean> {
    try {
      return !!(await this.find(id));
    } catch {
      return false;
    }
  }

  /**
   * An item's file, read but not placed: a ground's texture or a picture sky (spec 17 section 2).
   * Rejects with `unknown_model` if it can't be had.
   */
  async asset(id: BackstageId): Promise<AssetContainer> {
    return (await this.load(id)).container;
  }

  private load(id: BackstageId): Promise<LoadedModel> {
    let model = this.loaded.get(id);
    if (!model) {
      model = this.fetch(id);
      this.loaded.set(id, model);
    }
    return model;
  }

  /**
   * Pictures are kept as their pixels are, in sRGB, as the stage's plain materials take a colour.
   * An sRGB buffer would hand them linear values, which show darker.
   */
  private async fetch(id: BackstageId): Promise<LoadedModel> {
    const file = await this.find(id);
    if (!file) throw noModel(id);
    try {
      let json: GltfJson = {};
      let table: BoneTable = NO_TABLE;
      const options = {
        pluginExtension: '.glb',
        pluginOptions: {
          gltf: {
            // Called before the loader makes any node, so the nodes get the names set here.
            onParsed: (data: { json: unknown }) => {
              json = data.json as GltfJson;
              table = useBoneTable(json);
              dropUnseenPictures(json.materials);
            },
            useSRGBBuffers: false,
            // A mesh on several nodes is a mesh for each. An instance can't be given its own
            // surface or opacity, so it could neither be lit, painted nor faded with its object.
            createInstances: false,
          },
        },
      };
      const container = await LoadAssetContainerAsync(sourceOf(file), this.scene, options);
      return { file, container, json, table, rods: new Map() };
    } catch {
      throw noModel(id);
    }
  }

  /** An object's own copy of a model. Rejects with `unknown_model` if it can't be had. */
  async place(
    object: ObjectId,
    id: BackstageId,
    cls: StoryClass,
    unwanted: () => boolean = () => false,
  ): Promise<PlacedModel> {
    const light = await this.light(id);
    if (light) return placeLight(object, light, this.scene);
    const model = await this.load(id);
    // Copying is the slow part of a big scene, so one that's no longer wanted isn't copied.
    if (unwanted()) throw new StageError('unknown_model', `Nobody wants ${object} now.`);
    const { container } = model;
    const copy = container.instantiateModelsToScene((name) => name, false, {
      doNotInstantiate: true,
    });
    const root = new TransformNode(object, this.scene);
    try {
      return this.setUp(object, id, cls, model, copy, root);
    } catch (e) {
      // Nothing half placed stays in the scene, beside the stand-in it becomes.
      copy.dispose();
      root.dispose();
      throw e;
    }
  }

  /** Makes a fresh copy the object's: under its root, with its surfaces, joints and gaits. */
  private setUp(
    object: ObjectId,
    id: BackstageId,
    cls: StoryClass,
    model: LoadedModel,
    copy: InstantiatedEntries,
    root: TransformNode,
  ): PlacedModel {
    const { file, json, table, rods: known } = model;
    root.rotationQuaternion = Quaternion.Identity();
    // VRM 0.x avatars face -Z (spec 17, section 3); everything on the stage faces +Z.
    const facing = json.extensions?.VRM ? new TransformNode(`${object} facing`, this.scene) : root;
    if (facing !== root) {
      facing.parent = root;
      facing.rotationQuaternion = Quaternion.RotationAxis(Vector3.Up(), Math.PI);
    }
    for (const node of copy.rootNodes) node.parent = facing;
    const meshes = root.getChildMeshes().filter((m) => m.getTotalVertices() > 0);
    const surfaces = plainSurfaces(object, meshes, this.scene);
    const paintable = [...surfaces.values()];
    const box = boxOf(root);
    const joints = jointNodes(root, cls, file.joints, table);
    // The root is still at the origin, unturned, so a joint's place in the scene is its rest.
    const jointPlaces = new Map(
      [...joints].map(([joint, node]) => {
        node.computeWorldMatrix(true);
        const { x, y, z } = node.getAbsolutePosition();
        return [joint, { x, y, z }] as const;
      }),
    );
    const rods = known.get(cls) ?? new ModelRods(root, meshes, joints, box);
    known.set(cls, rods);
    const tops = (model.tops ??= new ModelTops(meshes, seatPlaces(box)));
    const view = new ObjectView({
      root,
      meshes,
      box,
      paintable,
      rods,
      mainLightness: modelLightness(meshes),
      joints,
      animations: copy.animationGroups,
      faces: faceTargets(facesOf(json), root.getChildMeshes()),
      faceTextures: faceTextures(faceShiftsOf(json), surfaces),
      binaryFaces: binaryFacesOf(json),
      turnedRound: isTurnedRound(json),
    });
    // Its own clips, which the play animation block can name, and how long each is.
    const clips = new Map(
      copy.animationGroups.map((g) => {
        const fps = g.targetedAnimations[0]?.animation.framePerSecond ?? 60;
        return [g.name, (g.to - g.from) / fps] as const;
      }),
    );
    // A humanoid walks with the shared clips (WP4.6); anything else with its own, if it has them.
    const human = Body.of(jointPlaces);
    const ownWalk = human && file.gait === 'own' ? view.humanClip('walk', 'ownWalk') : null;
    const ownRun = ownWalk ? view.humanClip('run', 'ownRun') : null;
    const gaits = human ? undefined : gaitsOf(view, cls, clips, joints);
    // Spread and folded wings, from its own clips (the owner's choice, 3 Dec).
    // A dragon's too, to fly with (the owner's choice, 25 Dec).
    const winged = cls === 'Flyer' || cls === 'Quadruped';
    const wings = winged ? wingsOf(view, clips, joints, meshes) : undefined;
    // How low its arms can hang beside its body (owner's choice, 24 Nov).
    const hang = human ? armHang(meshes, joints, jointPlaces) : undefined;
    const turns = view.jointTurns();
    const parents = parentsOf(joints);
    return {
      view,
      shape: {
        joints: file.joints === 'prop-only' ? [] : file.joints,
        box,
        ...(file.solid ? { solid: file.solid } : {}),
        jointPlaces,
        jointTurns: turns,
        // Alice's own models have joints made to point: a hand's along its fingers.
        jointFronts: id.startsWith('alice/') ? turns : jointFronts(jointPlaces, parents),
        jointParents: parents,
        rods: () => rods.rods(),
        jointBoxes: () => rods.boxes(),
        clips,
        tops: () => tops.heights(),
        ...(human ? { thighs: () => rods.thighs() } : {}),
        ...(gaits ? { gaits } : {}),
        ...(ownWalk ? { ownWalk: { walk: ownWalk, run: ownRun } } : {}),
        ...(wings ? { wings } : {}),
        ...(file.gait === 'hop' ? { hop: true } : {}),
        ...(hang !== undefined ? { armHang: hang } : {}),
      },
      ...(file.glows ? { glows: file.glows } : {}),
    };
  }

  dispose(): void {
    for (const model of this.loaded.values())
      void model.then(
        ({ container }) => container.dispose(),
        () => {},
      );
    this.loaded.clear();
    this.found.clear();
  }
}

/** The joint each one hangs from, past any bones between that aren't joints. */
function parentsOf(
  joints: ReadonlyMap<JointName, TransformNode>,
): ReadonlyMap<JointName, JointName | null> {
  const at = new Map<unknown, JointName>([...joints].map(([joint, node]) => [node, joint]));
  return new Map(
    [...joints].map(([joint, node]) => {
      let above = node.parent;
      while (above && !at.has(above)) above = above.parent;
      return [joint, at.get(above) ?? null];
    }),
  );
}

/**
 * A model's own clips for walking, running and standing (`gaits.ts`), and how fast each carries
 * it, measured from its feet: its toes, or else its ankles or feet. None if it has no such clip.
 */
function gaitsOf(
  view: ObjectView,
  cls: StoryClass,
  clips: ReadonlyMap<string, number>,
  joints: ReadonlyMap<JointName, TransformNode>,
): Gaits | undefined {
  const named = (ends: RegExp) =>
    [...joints].filter(([j]) => ends.test(j)).map(([, node]) => ({ node }));
  const toes = named(/Toes?$/);
  const lower = toes.length > 0 ? toes : named(/(Ankle|Foot)$/);
  // Legs mapped only down to the knee (S4's savanna animals): each foot is where the ground is
  // straight below its knee at rest, carried by the knee as it turns.
  const feet =
    lower.length > 0
      ? lower
      : named(/Knee$/).map(({ node }) => {
          // At rest, the root at the origin: its joints' places were worked out just before.
          node.computeWorldMatrix(true);
          const at = node.getAbsolutePosition();
          const ground = new Vector3(at.x, view.box.min.y, at.z);
          return {
            node,
            reach: Vector3.TransformCoordinates(ground, node.getWorldMatrix().clone().invert()),
          };
        });
  // A bird whose walk is a waddle (`WADDLE`; birds only, the owner's choice, 4 Dec: a cat's short
  // stride, like Stripe's, is a stride) is timed as a model whose stride can't be measured is
  // (`actions.ts`), by its legs' length reckoned the same way.
  const legs = cls === 'Flyer' ? (view.box.max.y - view.box.min.y) * LEG_SHARE : 0;
  const gaits: Gaits = {};
  for (const gait of ['walk', 'run', 'idle', 'move'] as const) {
    const clip = gaitClipNames(gait, cls).find((name) => clips.has(name));
    if (!clip) continue;
    const speed =
      gait === 'walk' || gait === 'run'
        ? strideSpeed(view.sweeps(clip, feet), clips.get(clip)!, gait, legs)
        : null;
    gaits[gait] = { clip, speed };
  }
  return Object.keys(gaits).length > 0 ? gaits : undefined;
}

/**
 * A flyer's wings spread and folded (`Shape.wings`), from its own clips where they show it, and
 * turned in code where they don't (`SPREAD`, `FOLD`). Spread is its `fly` at its widest, if that
 * opens the wings; if its wings are open at rest and `fly` closes them (a butterfly's), the wings
 * at rest; otherwise `fly` where the wings are furthest from rest, the top of a beat (an owl's).
 * Folded is its `idle` at its narrowest, if that closes the wings; never a `fly`'s, which is a
 * moment of a beat, not wings at rest (a butterfly's would be half closed). Each wing is
 * followed by a point it carries at its end: out at the side of the model's box, carried by the
 * last joint the wing has (a tip, wrist, elbow or shoulder). None if it has no wing joints.
 */
export function wingsOf(
  view: ObjectView,
  clips: ReadonlyMap<string, number>,
  joints: ReadonlyMap<JointName, TransformNode>,
  meshes: readonly AbstractMesh[],
): Wings | undefined {
  const wings = [...joints.keys()].filter((j) => /^(left|right)Wing/.test(j));
  const end = (side: 'left' | 'right') => {
    const node = ['Tip', 'Wrist', 'Elbow', 'Shoulder']
      .map((part) => joints.get(`${side}Wing${part}` as JointName))
      .find((n) => n);
    if (!node) return null;
    // At rest, the root at the origin: the point out at the box's side, level with the joint.
    node.computeWorldMatrix(true);
    const at = node.getAbsolutePosition();
    const out = at.x >= 0 ? view.box.max.x : view.box.min.x;
    const reach = Vector3.TransformCoordinates(
      new Vector3(out, at.y, at.z),
      node.getWorldMatrix().clone().invert(),
    );
    return { node, reach };
  };
  const ends = [end('left'), end('right')];
  if (!ends[0] || !ends[1]) return undefined;
  const sampled = (name: string) =>
    clips.has(name) ? view.wingFrames(name, wings, ends as NonNullable<(typeof ends)[0]>[]) : null;
  const fly = sampled('fly');
  const idle = sampled('idle') ?? sampled('iddle');
  const closes = (s: WingFrames | null) =>
    s && s.narrowest.span < s.rest * CLIP.closes ? s.narrowest.turns : null;
  // Without a clip to take them from (most of Backstage's flyers have no `fly` or `idle`), each
  // wing turns at its shoulder, from wherever its middle is at rest: the middle of the mesh its
  // bones move. Spread swings it out to its side and raises it (`SPREAD`); folded lowers a wing
  // held out and down at its side, or raised higher than a spread, to lie along the body (`FOLD`).
  // Flying in code beats the wings from a spread, which raised ones come down to: any higher and
  // they'd pass through each other over its back.
  const coded = (want: 'spread' | 'folded' | 'flying') => {
    const turns = new Map<JointName, Quat>();
    for (const side of ['left', 'right'] as const) {
      const joint = `${side}WingShoulder` as JointName;
      const node = joints.get(joint);
      if (!node) continue;
      node.computeWorldMatrix(true);
      const shoulder = node.getAbsolutePosition().clone();
      const middle = meshMiddle(node, meshes);
      if (!middle) continue;
      // Folding goes by the wing's own joints where it has more than a shoulder: the mesh a
      // penguin's shoulder moves takes in some of its body, so its middle hangs lower than the
      // flipper does.
      const along =
        want === 'folded'
          ? ['Tip', 'Wrist', 'Elbow']
              .map((part) => joints.get(`${side}Wing${part}` as JointName))
              .find((n) => n)
          : undefined;
      along?.computeWorldMatrix(true);
      const point = (along?.getAbsolutePosition() ?? middle).clone();
      const carried = Vector3.TransformCoordinates(point, node.getWorldMatrix().clone().invert());
      const { x, y, z, w } = node.absoluteRotationQuaternion;
      const rest = { x, y, z, w };
      const r = node.rotationQuaternion ?? Quaternion.FromEulerVector(node.rotation);
      const still = { x: r.x, y: r.y, z: r.z, w: r.w };
      // A turn in the model's axes, as one in the joint's own: R⁻¹ q R, R its turn at rest.
      const own = (q: Quat) => mul(conjugate(rest), mul(q, rest));
      // Where the wing's point goes, from the shoulder, with the joint turned as the stage turns
      // it. The model's file can mirror an axis, which turns some turns the other way, so each
      // turn below is tried both ways and the one that does what's wanted is kept.
      const at = (q: Quat): Vec3 => {
        const t = mul(still, own(q));
        node.rotationQuaternion = new Quaternion(t.x, t.y, t.z, t.w);
        node.computeWorldMatrix(true);
        const p = Vector3.TransformCoordinates(carried, node.getWorldMatrix());
        node.rotationQuaternion = new Quaternion(still.x, still.y, still.z, still.w);
        node.computeWorldMatrix(true);
        return { x: p.x - shoulder.x, y: p.y - shoulder.y, z: p.z - shoulder.z };
      };
      const best = (qs: Quat[], score: (m: Vec3) => number) =>
        qs.reduce((a, b) => (score(at(b)) > score(at(a)) ? b : a));
      const out = shoulder.x >= 0 ? 1 : -1;
      let q = IDENTITY_Q;
      let m = at(q);
      const flat = Math.hypot(m.x, m.z);
      if (flat < 1e-4) continue;
      if (want !== 'folded' && Math.abs(m.x) < Math.abs(m.z)) {
        // A wing lying back along the body (a ladybird's wing cases) swings out about the model's
        // up axis first, to its side, where it can be seen from the front. One already out at
        // the side (a toy dragon's, held open like a fan) would only turn edge-on.
        const off = Math.acos(Math.min(Math.max((m.x * out) / flat, -1), 1)) / (2 * Math.PI);
        const swing = Math.min(off, SPREAD.swing);
        if (swing > 1e-3) {
          const ways = [1, -1].map((s) => axisTurns({ x: 0, y: s, z: 0 }, swing));
          q = best(ways, (p) => p.x * out);
          m = at(q);
        }
      } else if (want === 'folded' && Math.abs(m.x) < Math.abs(m.z)) {
        continue; // A wing lying back along the body is folded already.
      }
      // Raised or lowered about the model's front-to-back axis, so the wing keeps the way it
      // faces: from how high it is now, seen from the front, to `SPREAD.rise` above level, or
      // `FOLD.rise` below it. At most a quarter turn. A wing already held up and out (a toy
      // dragon's, open like a fan) is spread as it is: raising it further hides it.
      const now = Math.atan2(m.y, Math.abs(m.x)) / (2 * Math.PI);
      // A wing held out and down folds down, and so does one raised higher than a spread (GobKit's
      // seagull, bat and bee, the owner's choice of 4 Dec): one held about level (a butterfly's)
      // is folded as it is.
      if (want === 'folded' && now > FOLD.from && now <= SPREAD.rise) continue;
      const up = want === 'spread' || (want === 'flying' && now < SPREAD.rise);
      const by = up
        ? Math.min(Math.max(SPREAD.rise - now, 0), 0.25)
        : want === 'flying'
          ? Math.min(now - SPREAD.rise, 0.25)
          : Math.min(Math.max(now - FOLD.rise, 0), FOLD.most);
      if (by > 1e-3) {
        const ways = [1, -1].map((s) => mul(axisTurns({ x: 0, y: 0, z: 1 }, s * by), q));
        q = best(ways, (p) => (up ? p.y : -p.y));
      }
      if (q === IDENTITY_Q) continue;
      turns.set(joint, own(q));
    }
    return turns.size > 0 ? turns : null;
  };
  const atRest = new Map(wings.map((j) => [j, IDENTITY_Q] as const));
  const flown = !fly
    ? null
    : fly.widest.span > fly.rest * CLIP.opens
      ? fly.widest.turns
      : fly.narrowest.span < fly.rest * CLIP.closes
        ? atRest
        : fly.furthest.turns;
  const spread = flown ?? coded('spread');
  const folded = closes(idle) ?? coded('folded');
  // Wings already raised past a spread at rest (GobKit's seagull) are spread as they are.
  const flying = fly ? null : coded('flying');
  return spread || folded
    ? {
        spread: spread ?? atRest,
        folded: folded ?? atRest,
        ...(flying ? { flying } : {}),
      }
    : undefined;
}

/**
 * A spread wing, on a flyer without a `fly` clip: one lying back along the body is swung out
 * towards its side by up to an eighth of a turn (45°); then each is raised until its middle, seen
 * from the front, is a twelfth of a turn (30°) above level.
 */
export const SPREAD = { swing: 1 / 8, rise: 1 / 12 } as const;

/**
 * When a clip shows a flyer's wings spread or folded: it opens them if its widest is more than
 * this much wider than at rest, and closes them if its narrowest is less than this much of it.
 */
export const CLIP = { opens: 1.05, closes: 2 / 3 } as const;

/**
 * A folded wing, on a flyer whose clips don't fold it: one held out at its side more than a
 * twenty-fourth of a turn (15°) below level, or raised higher than a spread (`SPREAD.rise`), is
 * lowered until its end (or its middle, if it has only a shoulder), seen from the front, is a fifth
 * of a turn (72°) below level, by at most three eighths of a turn (135°): GobKit's seagull's wings,
 * raised 50°, fold down by 122° (the owner's choice, 4 Dec).
 */
export const FOLD = { from: -1 / 24, rise: -1 / 5, most: 3 / 8 } as const;

/**
 * The middle, at rest, of the mesh that `node` and the nodes under it move: the vertices whose
 * heaviest bone is one of them, and any mesh under `node` itself, in the scene (the model at the
 * origin, unturned). Null if none: Styloo's chicken has wing joints that move none of its mesh.
 */
function meshMiddle(node: TransformNode, meshes: readonly AbstractMesh[]): Vector3 | null {
  const under = new Set<TransformNode>(
    [node, ...node.getDescendants(false)].map((n) => n as TransformNode),
  );
  const sum = Vector3.Zero();
  let count = 0;
  for (const mesh of meshes) {
    const bones = mesh.skeleton?.bones;
    const positions = mesh.getVerticesData('position');
    const indices = mesh.getVerticesData('matricesIndices');
    const weights = mesh.getVerticesData('matricesWeights');
    if (!positions) continue;
    mesh.computeWorldMatrix(true);
    if (!bones || !indices || !weights) {
      // A mesh the joint carries whole, like a ladybird's wing case.
      if (!mesh.isDescendantOf(node)) continue;
      const world = mesh.getWorldMatrix();
      for (let v = 0; v < positions.length / 3; v++) {
        const p = new Vector3(positions[v * 3]!, positions[v * 3 + 1]!, positions[v * 3 + 2]!);
        sum.addInPlace(Vector3.TransformCoordinates(p, world));
        count++;
      }
      continue;
    }
    // A vertex names its bones by their place in the file's skin, which isn't always their place
    // in `bones`: Babylon makes a bone's parent first, so a skin listing a child before its parent
    // (GobKit's duck and bat) has them in another order.
    const mine = new Set(
      bones.flatMap((b) => {
        const t = b.getTransformNode();
        return t && under.has(t) ? [b.getIndex()] : [];
      }),
    );
    if (mine.size === 0) continue;
    const world = mesh.getWorldMatrix();
    // Where its bones hold each vertex at rest, not where the file wrote it before skinning. The
    // skeleton is read again from its nodes first, which are at rest here: a clip sampled for the
    // wings puts them back.
    mesh.skeleton?.prepare(true);
    const posed = mesh.getPositionData(true, false) ?? positions;
    for (let v = 0; v < positions.length / 3; v++) {
      let best = 0;
      for (let k = 1; k < 4; k++) if (weights[v * 4 + k]! > weights[v * 4 + best]!) best = k;
      if (!mine.has(indices[v * 4 + best]!)) continue;
      const p = new Vector3(posed[v * 3]!, posed[v * 3 + 1]!, posed[v * 3 + 2]!);
      sum.addInPlace(Vector3.TransformCoordinates(p, world));
      count++;
    }
  }
  return count > 0 ? sum.scale(1 / count) : null;
}

/** What the stage reads from a model's glTF itself: a VRM's nodes, and whether it's VRM 0.x. */
interface GltfJson {
  readonly nodes?: { name?: string }[];
  readonly materials?: readonly GltfMaterial[];
  readonly extensions?: { readonly VRM?: unknown };
}

/** A VRM's bone table, as `useBoneTable` left its nodes. Empty for any other model. */
interface BoneTable {
  /** The bones it names, by VRM 1.0's names, which their nodes now have. */
  readonly bones: ReadonlySet<string>;
  /** The name its maker gave each node that was renamed, by its name now. */
  readonly madeAs: ReadonlyMap<string, string>;
}

const NO_TABLE: BoneTable = { bones: new Set(), madeAs: new Map() };

/**
 * Names a VRM's nodes by its own bone table (`humanBones`), in VRM 1.0's names, whatever its
 * maker called them. Another node that had a bone's name gives it up: Seed-san has a mesh called
 * `head` beside its head bone, `head 1`.
 */
function useBoneTable(json: GltfJson): BoneTable {
  const { nodes } = json;
  // Read as the Backstage build and imports read it (S4's #653): VRM 0.x thumbs one bone along.
  const { bones: boneAt } = vrmBoneTable(json);
  if (!Array.isArray(nodes) || boneAt.size === 0) return NO_TABLE;
  const bones = new Set(boneAt.values());
  const madeAs = new Map<string, string>();
  nodes.forEach((node, i) => {
    const made = node.name;
    const bone = boneAt.get(i);
    if (bone !== undefined) node.name = bone;
    else if (made !== undefined && bones.has(made)) node.name = `${made} (node ${i})`;
    else return;
    if (made !== undefined) madeAs.set(node.name, made);
  });
  return { bones, madeAs };
}

interface LoadedModel {
  readonly file: ModelFile;
  readonly container: AssetContainer;
  readonly json: GltfJson;
  readonly table: BoneTable;
  /** Its rods for each class it's been placed as, shared by its copies (`rods.ts`). */
  readonly rods: Map<StoryClass, ModelRods>;
  /** What's on top of it, to sit on, once one has been placed; shared by its copies (`tops.ts`). */
  tops?: ModelTops;
}

export interface PlacedModel {
  readonly view: ObjectView;
  readonly shape: Shape;
  /** Whether Backstage marks it as glowing. */
  readonly glows?: true;
}

/** A placed light: a place in the scene, with nothing to see there (`lamps.ts`). */
export function placeLight(object: ObjectId, light: LightLook, scene: Scene): PlacedModel {
  const root = new TransformNode(object, scene);
  root.rotationQuaternion = Quaternion.Identity();
  const shape = lightShape(light);
  return { view: new ObjectView({ root, meshes: [], box: shape.box, paintable: [] }), shape };
}

/**
 * A glTF surface's own light (its emissive colour and picture), on its plain surface. glTF adds
 * that light to the lit colour, and so does a plain surface that uses it as illumination: the
 * Sun (S4's solar system) shows its picture however dark the scene. A plain surface adds its
 * emissive picture to its emissive colour, where glTF multiplies them, so with a picture the
 * colour's brightest part becomes the picture's level.
 */
export function glow(plain: StandardMaterial, source: PBRMaterial): void {
  const { r, g, b } = source.emissiveColor;
  const picture = source.emissiveTexture;
  if (Math.max(r, g, b) === 0) return;
  if (picture) {
    // The level is set on the glTF surface's own picture, which only the plain surface keeps:
    // the glTF surface is dropped once swapped. Anything that kept it would scale its light twice.
    picture.level = Math.max(r, g, b);
    plain.emissiveTexture = picture;
  } else plain.emissiveColor = source.emissiveColor.toGammaSpace();
  plain.useEmissiveAsIllumination = true;
}

/** Gives each mesh a plain surface in place of the glTF one, sharing its texture. */
function plainSurfaces(
  object: ObjectId,
  meshes: readonly AbstractMesh[],
  scene: Scene,
): Map<string, StandardMaterial> {
  const made = new Map<Material, StandardMaterial>();
  for (const mesh of meshes) {
    const source = mesh.material as PBRMaterial | null;
    if (!source) continue;
    let plain = made.get(source);
    if (!plain) {
      plain = plainMaterial(`${object} ${source.name}`, source.albedoColor.toGammaSpace(), scene);
      plain.diffuseTexture = source.albedoTexture;
      plain.alpha = source.alpha;
      plain.useAlphaFromDiffuseTexture = source.useAlphaFromAlbedoTexture;
      plain.backFaceCulling = source.backFaceCulling;
      plain.transparencyMode = source.transparencyMode;
      // The back of a two-sided surface is lit as facing back, as glTF has it. A see-through one
      // (Saturn's rings) lets the light through, so both its sides are lit as its front is.
      plain.twoSidedLighting =
        !source.backFaceCulling && source.transparencyMode !== Material.MATERIAL_ALPHABLEND;
      glow(plain, source);
      made.set(source, plain);
    }
    mesh.material = plain;
  }
  // By the glTF material's name, which the loader gave the source. Two materials of one name
  // would share an entry; Seed-san's, the only model with picture shifts, are all different.
  return new Map([...made].map(([source, plain]) => [source.name, plain]));
}

/**
 * The pictures each expression shifts, on this copy's surfaces. A shifted surface gets its own
 * copy of its picture, so another surface showing the same one stays as it is.
 */
function faceTextures(
  shifts: ReadonlyMap<string, readonly FaceShift[]>,
  surfaces: ReadonlyMap<string, StandardMaterial>,
): Map<string, FaceTexture[]> {
  const own = new Map<StandardMaterial, Texture>();
  const out = new Map<string, FaceTexture[]>();
  for (const [expression, list] of shifts) {
    const textures = list.flatMap(({ material, scale, offset }) => {
      const surface = surfaces.get(material);
      const picture = surface?.diffuseTexture;
      if (!surface || !(picture instanceof Texture)) return [];
      let texture = own.get(surface);
      if (!texture) {
        texture = picture.clone();
        // A whole turn across a picture that repeats shows the same picture, but sets the surface
        // up to shift it from the start. Otherwise Babylon.js does that only when it's first
        // shifted, after drawing that frame, so the first frame with a face showed none.
        if (texture.wrapU === Texture.WRAP_ADDRESSMODE) texture.uOffset += 1;
        surface.diffuseTexture = texture;
        own.set(surface, texture);
      }
      return [{ texture, scale, offset }];
    });
    if (textures.length) out.set(expression, textures);
  }
  return out;
}

/** The box round a model that's at the scene's origin, with no turn. */
function boxOf(root: TransformNode): Box {
  root.computeWorldMatrix(true);
  const { min, max } = root.getHierarchyBoundingVectors();
  return { min: { x: min.x, y: min.y, z: min.z }, max: { x: max.x, y: max.y, z: max.z } };
}

/**
 * Each joint's node. A VRM's table says first. Then the names its maker gave fill in what the
 * table leaves out (toes, or a finger's tip). Then the names the Backstage build saw, with the
 * table's bones renamed, find the chains it listed (a tail, a tongue). No node is two joints.
 */
function jointNodes(
  root: TransformNode,
  cls: StoryClass,
  listed: BackstageItem['joints'],
  { bones: table, madeAs }: BoneTable,
): ReadonlyMap<JointName, TransformNode> {
  const all = root.getDescendants(false).filter((n) => n instanceof TransformNode);
  const nodes = new Map<string, TransformNode>(all.map((node) => [node.name, node]));
  const out = new Map<JointName, TransformNode>();
  const used = new Set<TransformNode>();
  const take = (joint: string, node: TransformNode | undefined) => {
    if (!node || out.has(joint as JointName) || used.has(node)) return;
    out.set(joint as JointName, node);
    used.add(node);
  };
  const skeleton = skeletonOf(cls);
  if (skeleton) {
    for (const { id } of jointsOf(skeleton)) if (table.has(id)) take(id, nodes.get(id));
    // A bone the skin follows wins over anything else of its name, capitals aside: the horse has a
    // bone `tail` and a mesh `Tail`, and turning a skinned mesh does nothing (issue 1441).
    const bones = new Set<TransformNode | null>();
    for (const { skeleton: skin } of root.getChildMeshes())
      for (const bone of skin?.bones ?? []) bones.add(bone.getTransformNode());
    const taken = new Set(all.filter((n) => bones.has(n)).map((n) => normalizeBoneName(n.name)));
    const named = new Map<string, TransformNode>();
    for (const node of all)
      if (bones.has(node) || !taken.has(normalizeBoneName(node.name))) named.set(node.name, node);
    const made = new Map([...named].map(([name, node]) => [madeAs.get(name) ?? name, node]));
    for (const [joint, bone] of Object.entries(mapSkeleton([...made.keys()], skeleton).bones))
      take(joint, made.get(bone));
    // Only what the manifest lists: renamed, Seed-san's hair mesh would pass for a hair joint.
    if (madeAs.size > 0 && listed !== 'prop-only')
      for (const [joint, bone] of Object.entries(mapSkeleton([...named.keys()], skeleton).bones))
        if ((listed as readonly string[]).includes(joint)) take(joint, named.get(bone));
  }
  // A prop's moving parts are its own joints, under their own names.
  if (listed !== 'prop-only') for (const joint of listed) take(joint, nodes.get(joint));
  return out;
}
