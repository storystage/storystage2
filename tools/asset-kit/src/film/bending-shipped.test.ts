/**
 * The kit reads which words bend each joint from a model's file (`bending.ts`), by its own copy of
 * the stage's rule for finding joints. This stands every jointed model Backstage ships on the real
 * stage, and checks that each word bends its joint the way the kit says, so the two can't drift
 * apart. If the stage starts turning joints another way, this fails until the kit follows.
 *
 * It needs the fetched Backstage (`pnpm backstage:fetch`), which `BACKSTAGE_DIR` names: CI's
 * `check` sets it, and without it the test is skipped, and its name says why.
 */
import { isTurnedRound, validateManifest, type BackstageItem } from '@storystage/backstage';
import { turnedRoundIn } from '@storystage/production';
import { BabylonStage } from '@storystage/stage/babylon';
import { headlessEngine, quietEngine } from '@storystage/stage/headless';
import { IDENTITY, objectId, type Quat } from '@storystage/story-api';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';
import { bendingOf } from './bending.ts';
import { PLAIN } from './catalogue.ts';

/**
 * Joints with a word that goes the wrong way, each known and left. The list must match exactly, so
 * a new one fails the test, and so does one that comes right and is still listed.
 */
const WRONG_WAY: readonly string[] = [
  // It holds its wings bent, and the kit takes a person's arms to hang.
  'alice/Biped/bat leftLowerArm',
  'alice/Biped/bat rightLowerArm',
  // Its two claws aren't a pair: this one is a little over a quarter turn round.
  'alice/Biped/utahraptor rightClaw',
  // It holds its lower arms well up, where the kit takes them to hang.
  'alice/Biped/cheshire-cat-cheshire-cat-grin leftLowerArm',
  'alice/Biped/cheshire-cat-cheshire-cat-grin rightLowerArm',
  // The stage's fault, not the kit's: it takes the mesh called `Tail` for the bone called `tail`.
  'sketchfab/Quadruped/horse tail',
];

const folder = process.env.BACKSTAGE_DIR;

/**
 * Not tried: how a person holds their hands changes with the way they stand, which is improved now
 * and then, and the kit takes a hand to hang straight from its arm.
 */
const HANDS = /(Hand|Thumb|Index|Middle|Ring|Little)/;

/**
 * The cosine past which a word goes the wrong way: a degree over a quarter turn. The horse's tail is
 * at a quarter turn exactly, where rounding would decide.
 */
const WRONG = -0.02;

/**
 * How much better the best words may do than the kit's, out of 3: the sum of each word's cosine
 * squared. A word on the wrong axis twists a joint or tips it sideways, which isn't backward. Two
 * axes a quarter turn out lose 2, and arms a body holds away from its sides about 1.
 */
const LOST = 1.2;
const ORDERS = [
  [0, 1, 2],
  [0, 2, 1],
  [1, 0, 2],
  [1, 2, 0],
  [2, 0, 1],
  [2, 1, 0],
];

type V = readonly [number, number, number];
/** The words' own axes, as `bending.ts` has them: forward, a tilt to the right, a turn left. */
const WANTED: readonly V[] = [
  [1, 0, 0],
  [0, 0, 1],
  [0, 1, 0],
];

/** The parts of the stage this looks inside. */
interface Inside {
  readonly views: ReadonlyMap<
    string,
    {
      readonly jointNodes: ReadonlyMap<
        string,
        { computeWorldMatrix(force: boolean): { readonly m: ArrayLike<number> } }
      >;
      inOwnAxes(turn: Quat): Quat;
    }
  >;
}

/**
 * A model without its own animations, for the stage to stand it as it was made, which is what the
 * kit reads. Animals that move by themselves hold some joints another way, and the kit's notes say so.
 */
function withoutClips(file: Buffer): Buffer {
  const json = file.subarray(0, 20 + file.readUInt32LE(12));
  const at = json.indexOf('"animations"');
  // A name of the same length that nothing reads, so the file's own lengths stay right.
  if (at >= 0) json.write('"animationz"', at);
  return file;
}

/** The joints of these models that a word bends the wrong way, or the stage can't find. */
async function wrongWay(items: readonly BackstageItem[]): Promise<string[]> {
  const files = new Map(
    items.map((item) => [
      item.id as string,
      withoutClips(readFileSync(join(folder!, item.files.model))),
    ]),
  );
  const engine = headlessEngine();
  const stage = new BabylonStage(engine, {
    models: {
      find: (id) => {
        const item = items.find((i) => i.id === id);
        if (!item) return null;
        const url = `data:model/gltf-binary;base64,${files.get(id)!.toString('base64')}`;
        return { url, joints: item.joints, ...(item.gait ? { gait: item.gait } : {}) };
      },
    },
  });
  await stage.load({
    backdrop: {},
    objects: items.map((item, i) => ({
      id: objectId(`it${i}`),
      model: item.id,
      class: item.class,
      transform: { ...IDENTITY, position: { x: i * 20, y: 0, z: 0 } },
    })),
    camera: { transform: { ...IDENTITY, position: { x: 0, y: 1.5, z: -8 } } },
    markers: [],
  });
  const { views } = stage as unknown as Inside;
  const out: string[] = [];
  items.forEach((item, i) => {
    const file = files.get(item.id)!;
    const gltf: unknown = JSON.parse(file.toString('utf8', 20, 20 + file.readUInt32LE(12)));
    // An older film's joints are changed as it opens on just these models (`turned-round.ts`).
    if (turnedRoundIn([], () => undefined)(item.id) !== isTurnedRound(gltf))
      out.push(`${item.id} (turned round, or not, against its id)`);
    const words = bendingOf(gltf, item.class, item.joints, item.id);
    for (const joint of item.joints as readonly string[]) {
      if (item.class === 'Biped' && HANDS.test(joint)) continue;
      const view = views.get(`it${i}`)!;
      const node = view.jointNodes.get(joint);
      if (!node) {
        out.push(`${item.id} ${joint} (not found)`);
        continue;
      }
      const { m } = node.computeWorldMatrix(true);
      // How far each axis a word turns a joint about points each way: 1 is exactly. The stage puts
      // a word's axis in its bone's own, which are the rows of its matrix.
      const along = WANTED.map((want) =>
        (['x', 'y', 'z'] as const).map((word) => {
          const { x, y, z } = view.inOwnAxes({ x: 0, y: 0, z: 0, w: 0, [word]: 1 });
          const axis = [0, 1, 2].map((k) => x * m[k]! + y * m[k + 4]! + z * m[k + 8]!);
          return want.reduce((sum, w, k) => sum + w * axis[k]!, 0) / Math.hypot(...axis);
        }),
      );
      const said = words[joint] ?? PLAIN;
      const score = (axes: readonly number[]) =>
        axes.reduce((sum, axis, way) => sum + along[way]![axis]! ** 2, 0);
      const best = Math.max(...ORDERS.map(score));
      const lost = best - score(said.map((word) => Math.abs(word) - 1));
      const back = said.some(
        (word, way) => along[way]![Math.abs(word) - 1]! * Math.sign(word) < WRONG,
      );
      if (back || lost > LOST) out.push(`${item.id} ${joint}`);
    }
  });
  stage.dispose();
  engine.dispose();
  return out;
}

describe.skipIf(!folder)('the words, on the real stage (skipped without BACKSTAGE_DIR)', () => {
  test('bend every joint Backstage ships the way the kit says', { timeout: 240_000 }, async () => {
    quietEngine();
    const checked = validateManifest(
      JSON.parse(readFileSync(join(folder!, 'backstage.json'), 'utf8')),
    );
    if (!checked.ok) throw new Error(`${folder}/backstage.json isn't a valid manifest.`);
    const items = checked.manifest.items.filter((i) => Array.isArray(i.joints));
    expect(items.length).toBeGreaterThan(400);
    const wrong: string[] = [];
    // Sixty at a time: fewer takes longer, as each group sets up a stage of its own.
    for (let i = 0; i < items.length; i += 60)
      wrong.push(...(await wrongWay(items.slice(i, i + 60))));
    expect(wrong.sort()).toEqual([...WRONG_WAY].sort());
  });
});
