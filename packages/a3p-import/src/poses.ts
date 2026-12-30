/**
 * Poses made in Alice's scene editor (spec 19, section 4.4). Alice saves which way each joint is
 * turned within the one before it. A film's set-up holds how far each is turned from rest. How a
 * model's joints rest is only in its file, so the page, which has those, finishes the import here.
 *
 * It works for Alice's own models, whose bones are the ones Alice posed. Somebody who takes a Sims 2
 * person's place has other bones, so that pose stays in the report.
 *
 * Light: the page can load it (`@storystage/a3p-import/poses`) without the importer.
 */
import { isTurnedRound, jointFromAlice, skeletonOf } from '@storystage/backstage';
import { ZIP_LAYOUT } from '@storystage/production';
import type { BackstageId, JointName, Quat, SceneObjectSetup } from '@storystage/story-api';
import type { ImportGap } from './gaps.ts';
import type { ImportResult } from './import.ts';

/** How one object was posed in Alice. */
export interface AlicePose {
  readonly object: SceneObjectSetup['id'];
  /** Which way each joint is turned within the one before it, by Alice's name for the joint. */
  readonly turns: ReadonlyMap<string, Quat>;
  /** What the report says of it, which goes once it's in. */
  readonly gap: ImportGap;
}

type Imported = Extract<ImportResult, { ok: true }>;

/** Each named bone's turn at rest, or null for a file that can't be read. */
function restIn(bytes: Uint8Array): { turns: Map<string, Quat>; turnedRound: boolean } | null {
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
  const nodes = Array.isArray(json?.nodes) ? (json.nodes as unknown[]) : [];
  for (const n of nodes) {
    const node = n as { name?: unknown; rotation?: unknown; matrix?: unknown } | null;
    if (typeof node?.name !== 'string' || node.matrix !== undefined) continue;
    const r: unknown = node.rotation ?? [0, 0, 0, 1];
    if (!Array.isArray(r) || r.length !== 4 || !r.every((v) => Number.isFinite(v))) continue;
    const [x, y, z, w] = r as [number, number, number, number];
    turns.set(node.name, { x, y, z, w });
  }
  return { turns, turnedRound: isTurnedRound(json) };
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

const PART =
  'Some of its joints were turned in Alice’s scene editor, and some of those turns couldn’t come across. You can finish its pose on the Production stage.';

/**
 * The world with each pose in its set-up, and out of the report. `backstage` gives the file of one
 * of Backstage's models, or null: then its pose stays in the report, as it does where a bone isn't
 * there. The world's own models' files came with it.
 */
export async function withPoses(
  result: Imported,
  backstage: (id: BackstageId) => Promise<Uint8Array | null>,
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
  const files = new Map<BackstageId, ReturnType<typeof restIn>>();
  const gaps = new Map<ImportGap, ImportGap | null>();
  for (const { object, turns, gap } of result.poses) {
    const posed = objects.get(object);
    const skeleton = posed && skeletonOf(posed.class);
    if (!posed || typeof posed.model !== 'string' || !skeleton) continue;
    const id = posed.model;
    if (!files.has(id)) {
      const bytes = await file(id);
      files.set(id, bytes && restIn(bytes));
    }
    const rest = files.get(id);
    if (!rest) continue;
    const joints: Record<JointName, Quat> = {};
    let missed = 0;
    for (const [alice, to] of turns) {
      const at = rest.turns.get(alice);
      const q = at ? from(at, to) : null;
      if (!q) missed++;
      // A model turned round to face the front has its joints' axes half a turn about (issue 1441).
      else if (Math.abs(q.w) < AT_REST)
        joints[jointFromAlice(skeleton, alice)] = plain(
          rest.turnedRound ? { x: -q.x, y: q.y, z: -q.z, w: q.w } : q,
        );
    }
    if (missed === turns.size) continue;
    if (Object.keys(joints).length > 0) objects.set(object, { ...posed, joints });
    gaps.set(gap, missed > 0 ? { ...gap, why: PART } : null);
  }
  const left = result.report.gaps.flatMap((g) => {
    const now = gaps.get(g);
    return now === undefined ? [g] : now ? [now] : [];
  });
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
