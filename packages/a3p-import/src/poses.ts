/**
 * Poses made in Alice's scene editor (spec 19, section 4.4). Alice saves which way each joint is
 * turned within the one before it, and where it is. A film's set-up holds how far each is turned from
 * rest, and how far it was moved (spec 25). How a model's joints rest is only in its file, so the
 * page, which has those, finishes the import here.
 *
 * Alice's own models have the bones that Alice posed. Somebody who takes a Sims 2 person's place has
 * others, so the stage works that pose out (`Posed`, spec 25): each joint points as it did in Alice.
 *
 * Light: the page can load it (`@storystage/a3p-import/poses`) without the importer.
 */
import { isTurnedRound, jointFromAlice, skeletonOf } from '@storystage/backstage';
import { isJointPlace, ZIP_LAYOUT } from '@storystage/production';
import type { BackstageId, JointName, Quat, SceneObjectSetup, Vec3 } from '@storystage/story-api';
import type { ImportGap } from './gaps.ts';
import type { ImportResult } from './import.ts';

/** How one object was posed in Alice. */
export interface AlicePose {
  readonly object: SceneObjectSetup['id'];
  /** It has the model Alice posed, and not one of ours in its place, whose bones are others. */
  readonly own: boolean;
  /** Which way each joint is turned within the one before it, by Alice's name for the joint. */
  readonly turns: ReadonlyMap<string, Quat>;
  /** What the report says of its turns, which goes once they're in. Null if nothing was turned. */
  readonly gap: ImportGap | null;
  /** Where each joint is within the one before it, by Alice's name for the joint. */
  readonly places: ReadonlyMap<string, Vec3>;
  /** What the report says of a joint that was moved, not only turned, and couldn't come in. */
  readonly moved: ImportGap;
}

type Imported = Extract<ImportResult, { ok: true }>;

interface Rest {
  readonly turns: Map<string, Quat>;
  readonly places: Map<string, Vec3>;
  readonly turnedRound: boolean;
}

/** Each named bone's turn and place at rest, or null for a file that can't be read. */
function restIn(bytes: Uint8Array): Rest | null {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (bytes.length < 20 || view.getUint32(0, true) !== 0x46546c67) return null;
  const end = 20 + view.getUint32(12, true);
  if (view.getUint32(16, true) !== 0x4e4f534a || end > bytes.length) return null;
  let json: { readonly nodes?: unknown } | null;
  try {
    json = JSON.parse(new TextDecoder().decode(bytes.subarray(20, end))) as typeof json;
  } catch {
    return null;
  }
  const turns = new Map<string, Quat>();
  const places = new Map<string, Vec3>();
  const nodes = Array.isArray(json?.nodes) ? (json.nodes as unknown[]) : [];
  for (const n of nodes) {
    const node = n as {
      name?: unknown;
      rotation?: unknown;
      translation?: unknown;
      matrix?: unknown;
    } | null;
    if (typeof node?.name !== 'string' || node.matrix !== undefined) continue;
    const t: unknown = node.translation ?? [0, 0, 0];
    if (Array.isArray(t) && t.length === 3 && t.every((v) => Number.isFinite(v))) {
      const [x, y, z] = t as [number, number, number];
      places.set(node.name, { x, y, z });
    }
    const r: unknown = node.rotation ?? [0, 0, 0, 1];
    if (!Array.isArray(r) || r.length !== 4 || !r.every((v) => Number.isFinite(v))) continue;
    const [x, y, z, w] = r as [number, number, number, number];
    turns.set(node.name, { x, y, z, w });
  }
  return { turns, places, turnedRound: isTurnedRound(json) };
}

const long = ({ x, y, z }: Vec3) => Math.hypot(x, y, z);
/** How far out of its usual place a joint is before it's said to have moved, in metres. */
const MOVED = 0.05;

/**
 * How far each joint that was moved, not only turned, is from where it rests: in the axes it rests
 * in, at the model's own size (spec 25, section 2.2). Alice writes every joint's place, and making a
 * model bigger or smaller moves them all by the same share, so that share is found first: the middle
 * one.
 */
function movedFrom(places: AlicePose['places'], rest: Rest): Map<string, Vec3> {
  const both = [...places].flatMap(([joint, to]) => {
    const at = rest.places.get(joint);
    if (!at) return [];
    return [{ joint, at, to }];
  });
  const shares = both
    .filter(({ at }) => long(at) > 0.005)
    .map(({ at, to }) => long(to) / long(at))
    .sort((a, b) => a - b);
  const share = shares[Math.floor(shares.length / 2)] ?? 1;
  const moved = new Map<string, Vec3>();
  for (const { joint, at, to } of both) {
    const by = { x: to.x - at.x * share, y: to.y - at.y * share, z: to.z - at.z * share };
    if (long(by) <= MOVED) continue;
    const { x, y, z } = turnedBack(rest.turns.get(joint) ?? { x: 0, y: 0, z: 0, w: 1 }, by);
    // A model turned round to face the front has its joints' axes half a turn about, as for turns.
    const front = rest.turnedRound ? -1 : 1;
    moved.set(joint, { x: (x / share) * front, y: y / share, z: (z / share) * front });
  }
  return moved;
}

/** `v`, out of the axes that `q` turns things into. */
function turnedBack({ x, y, z, w }: Quat, v: Vec3): Vec3 {
  const t = { x: 2 * (z * v.y - y * v.z), y: 2 * (x * v.z - z * v.x), z: 2 * (y * v.x - x * v.y) };
  return {
    x: v.x + w * t.x + z * t.y - y * t.z,
    y: v.y + w * t.y + x * t.z - z * t.x,
    z: v.z + w * t.z + y * t.x - x * t.y,
  };
}

/** `rest`, undone, then `to`: how far a joint is turned from rest, in its own axes. */
function from(rest: Quat, to: Quat): Quat | null {
  const [x, y, z, w] = [-rest.x, -rest.y, -rest.z, rest.w];
  const q = {
    x: w * to.x + x * to.w + y * to.z - z * to.y,
    y: w * to.y - x * to.z + y * to.w + z * to.x,
    z: w * to.z + x * to.y - y * to.x + z * to.w,
    w: w * to.w - x * to.x - y * to.y - z * to.z,
  };
  const n = Math.hypot(q.x, q.y, q.z, q.w);
  return n > 1e-6 ? { x: q.x / n, y: q.y / n, z: q.z / n, w: q.w / n } : null;
}
/** `-0` can't be saved, and what's imported is what's saved. */
const plain = ({ x, y, z, w }: Quat): Quat => ({ x: x + 0, y: y + 0, z: z + 0, w: w + 0 });

/** Less than half a degree: Alice writes joints that nobody turned as well. */
const AT_REST = Math.cos((0.25 * Math.PI) / 180);
const turned = (q: Quat): boolean => Math.abs(q.w) < AT_REST;

/** `a`, then `b` in the axes that `a` leaves the joint with. */
const then = (a: Quat, b: Quat): Quat => ({
  x: a.w * b.x + a.x * b.w + a.y * b.z - a.z * b.y,
  y: a.w * b.y - a.x * b.z + a.y * b.w + a.z * b.x,
  z: a.w * b.z + a.x * b.y - a.y * b.x + a.z * b.w,
  w: a.w * b.w - a.x * b.x - a.y * b.y - a.z * b.z,
});

/** Each arm, from the collar bone to the hand. Legs aren't here: a whole one put back walks oddly. */
const ARMS = (['left', 'right'] as const).map((side) =>
  ['Shoulder', 'UpperArm', 'LowerArm', 'Hand'].map((part) => `${side}${part}` as JointName),
);

/**
 * For each joint of a model, the turn that takes it from how StoryStage stands somebody back to how
 * the model rests, in the axes a set-up's `joints` go by. Null for a model that's drawn as it rests.
 */
export type Standing = (
  file: Uint8Array,
  cls: SceneObjectSetup['class'],
) => Promise<ReadonlyMap<JointName, Quat> | null>;

/**
 * The same pose for somebody StoryStage stands its own way. Alice turns joints from how the model
 * rests, and the stage turns them from how it stands, so each posed joint is first put back to rest.
 * With any of an arm posed, all of it is, so that the hand is where Alice had it.
 */
function fromStanding(
  joints: Readonly<Record<JointName, Quat>>,
  back: ReadonlyMap<JointName, Quat>,
): Record<JointName, Quat> {
  const whole = new Set(Object.keys(joints) as JointName[]);
  for (const arm of ARMS) if (arm.some((j) => whole.has(j))) for (const j of arm) whole.add(j);
  const out: Record<JointName, Quat> = {};
  for (const joint of whole) {
    const [rest, turn] = [back.get(joint), joints[joint]];
    const q = rest && turn ? then(rest, turn) : (turn ?? rest);
    if (q && turned(q)) out[joint] = plain(q);
  }
  return out;
}

/**
 * The same pose for somebody who has one of our models, given each joint's turn within the one above
 * it, or from where it is (`onItself`), in the axes StoryStage has Alice's joints in. Null where it
 * can't be told.
 */
export type Posed = (
  file: Uint8Array,
  cls: SceneObjectSetup['class'],
  turns: ReadonlyMap<JointName, { readonly turn: Quat; readonly onItself?: boolean }>,
) => Promise<ReadonlyMap<JointName, Quat> | null>;

/** A turn in Alice's axes, where forwards is -Z, in StoryStage's, where it's +Z. */
const facingFront = ({ x, y, z, w }: Quat): Quat => ({ x: -x, y, z: -z, w });

/**
 * How the root of The Sims 2's people is turned in Alice: a quarter turn back, so that its forward is
 * up. The root of Alice's own goes as the whole person does. The worlds people made tell it: the
 * joints saved there are up the back along forward, and a straight back isn't turned within its root.
 */
const SIMS_ROOT: Quat = { x: Math.SQRT1_2, y: 0, z: 0, w: Math.SQRT1_2 };

/** A posed person's turns, as `Posed` takes them. A wrist and its hand are one joint here. */
function forOurs(turns: AlicePose['turns']): Parameters<Posed>[2] {
  const out = new Map<JointName, { turn: Quat; onItself?: boolean }>();
  for (const [alice, q] of turns) {
    const onRoot = alice === 'PELVIS_LOWER_BODY' || alice === 'SPINE_BASE';
    const turn = facingFront(onRoot ? then(SIMS_ROOT, q) : q);
    const wrist = /^(LEFT|RIGHT)_HAND$/.test(alice) ? alice.replace('HAND', 'WRIST') : null;
    const above = wrist && turns.get(wrist);
    const joint = jointFromAlice('biped', alice);
    if (above) out.set(joint, { turn: then(facingFront(above), turn) });
    else if (wrist) out.set(joint, { turn, onItself: true });
    else if (!/_WRIST$/.test(alice) || !out.has(joint)) out.set(joint, { turn });
  }
  return out;
}

const PART =
  'Some of its joints were turned in Alice’s scene editor, and some of those turns couldn’t come across. You can finish its pose on the Production stage.';

const PARTS =
  'Some of its parts were moved in Alice’s scene editor. StoryStage couldn’t bring that in, so they’re in their usual places.';

/**
 * The world with each pose in its set-up, and out of the report. `backstage` gives the file of one
 * of Backstage's models, or null: then its pose stays in the report, as it does where a bone isn't
 * there. The world's own models' files came with it. `standing` is the stage's, as only that knows
 * how it stands people; without it, or for a joint it doesn't give, a pose goes on top of that.
 * `ours` is the stage's too, for somebody in a Sims 2 person's place.
 */
export async function withPoses(
  result: Imported,
  backstage: (id: BackstageId) => Promise<Uint8Array | null>,
  standing: Standing = () => Promise.resolve(null),
  ours: Posed = () => Promise.resolve(null),
): Promise<Imported> {
  if (result.poses.length === 0) return result;
  const [scene, ...others] = result.production.scenes;
  const objects = new Map(scene!.setup.objects.map((o) => [o.id, o]));
  const own = new Map(result.production.manifest.models.map((m) => [m.item.id, m]));
  const file = async (id: BackstageId) => {
    const m = own.get(id);
    return m
      ? (result.modelFiles.get(ZIP_LAYOUT.model(m.folder, m.item.files.model)) ?? null)
      : backstage(id);
  };
  const files = new Map<BackstageId, { bytes: Uint8Array; rest: Rest } | null>();
  // Asked for once for each model, and only when somebody is posed. A pose still comes in without.
  const stands = new Map<BackstageId, ReturnType<Standing>>();
  const standsHow = (id: BackstageId, bytes: Uint8Array, cls: SceneObjectSetup['class']) => {
    const known = stands.get(id) ?? standing(bytes, cls).catch(() => null);
    stands.set(id, known);
    return known;
  };
  const gaps = new Map<ImportGap, ImportGap | null>();
  const shifted: ImportGap[] = [];
  for (const { object, own: alices, turns, gap, places, moved } of result.poses) {
    const posed = objects.get(object);
    const skeleton = posed && skeletonOf(posed.class);
    if (!posed || typeof posed.model !== 'string') continue;
    const id = posed.model;
    if (!alices) {
      const bytes = skeleton === 'biped' ? await file(id) : null;
      const saved = forOurs(turns);
      const pose = bytes && (await ours(bytes, posed.class, saved).catch(() => null));
      if (!pose || pose.size === 0) continue;
      const joints = [...pose].filter(([, q]) => turned(q)).map(([j, q]) => [j, plain(q)]);
      if (joints.length > 0)
        objects.set(object, {
          ...posed,
          joints: Object.fromEntries(joints) as typeof posed.joints,
        });
      const all = [...saved.keys()].every((joint) => pose.has(joint));
      if (gap) gaps.set(gap, all ? null : { ...gap, why: PART });
      continue;
    }
    if (!files.has(id)) {
      const bytes = await file(id);
      const rest = bytes && restIn(bytes);
      files.set(id, rest ? { bytes, rest } : null);
    }
    const read = files.get(id);
    if (!read) continue;
    const { bytes, rest } = read;
    const far = movedFrom(places, rest);
    // A prop has no joints here.
    if (!skeleton) {
      if (far.size > 0) shifted.push({ ...moved, why: PARTS });
      continue;
    }
    const jointPlaces: Record<JointName, Vec3> = {};
    for (const [alice, by] of far)
      // One further than the set-up can hold stays in the report.
      if (isJointPlace(by))
        jointPlaces[jointFromAlice(skeleton, alice)] = { x: by.x + 0, y: by.y + 0, z: by.z + 0 };
    const came = Object.keys(jointPlaces).length;
    if (came < far.size) shifted.push(moved);
    if (came > 0) objects.set(object, { ...posed, jointPlaces });
    if (!gap) continue;
    const joints: Record<JointName, Quat> = {};
    let missed = 0;
    for (const [alice, to] of turns) {
      const at = rest.turns.get(alice);
      const q = at ? from(at, to) : null;
      if (!q) missed++;
      // A model turned round to face the front has its joints' axes half a turn about (issue 1441).
      else if (turned(q))
        joints[jointFromAlice(skeleton, alice)] = plain(
          rest.turnedRound ? { x: -q.x, y: q.y, z: -q.z, w: q.w } : q,
        );
    }
    if (missed === turns.size) continue;
    if (Object.keys(joints).length > 0) {
      const back = await standsHow(id, bytes, posed.class);
      const pose = back ? fromStanding(joints, back) : joints;
      if (Object.keys(pose).length > 0)
        objects.set(object, { ...objects.get(object)!, joints: pose });
    }
    gaps.set(gap, missed > 0 ? { ...gap, why: PART } : null);
  }
  const left = result.report.gaps.flatMap((g) => {
    const now = gaps.get(g);
    return now === undefined ? [g] : now ? [now] : [];
  });
  left.push(...shifted);
  const counts = { ...result.report.counts, setUp: left.filter((g) => g.kind === 'setUp').length };
  return {
    ...result,
    production: {
      ...result.production,
      scenes: [
        { ...scene!, setup: { ...scene!.setup, objects: [...objects.values()] } },
        ...others,
      ],
    },
    report: { ...result.report, gaps: left, counts },
  };
}
