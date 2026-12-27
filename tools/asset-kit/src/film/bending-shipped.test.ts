/**
 * The kit reads which words bend each joint from a model's file (`bending.ts`), by its own copy of
 * the stage's rule for finding joints. This stands every jointed model Backstage ships on the real
 * stage, and checks that each word bends its joint the way the kit says, so the two can't drift
 * apart. If the stage starts turning joints another way, this fails until the kit follows.
 *
 * It needs the fetched Backstage (`pnpm backstage:fetch`), which `BACKSTAGE_DIR` names: CI's
 * `check` sets it, and without it the test is skipped, and its name says why.
 */
import { validateManifest, type BackstageItem } from '@storystage/backstage';
import { BabylonStage } from '@storystage/stage/babylon';
import { headlessEngine, quietEngine } from '@storystage/stage/headless';
import { IDENTITY, objectId } from '@storystage/story-api';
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
  // It moves by itself, and holds the end of its tail off to one side.
  'styloo/Quadruped/giraffe tail4',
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
    }
  >;
}

/** The joints of these models that a word bends the wrong way, or the stage can't find. */
async function wrongWay(items: readonly BackstageItem[]): Promise<string[]> {
  const files = new Map(
    items.map((item) => [item.id as string, readFileSync(join(folder!, item.files.model))]),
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
    const words = bendingOf(gltf, item.class, item.joints, item.id);
    for (const joint of item.joints as readonly string[]) {
      if (item.class === 'Biped' && HANDS.test(joint)) continue;
      const node = views.get(`it${i}`)!.jointNodes.get(joint);
      if (!node) {
        out.push(`${item.id} ${joint} (not found)`);
        continue;
      }
      const { m } = node.computeWorldMatrix(true);
      // A joint's own axes in the scene are the rows of its matrix.
      const goes = (words[joint] ?? PLAIN).map((word, way) => {
        const row = (Math.abs(word) - 1) * 4;
        const axis = [m[row]!, m[row + 1]!, m[row + 2]!];
        const along = WANTED[way]!.reduce((sum, w, k) => sum + w * axis[k]!, 0);
        return (along * Math.sign(word)) / Math.hypot(...axis);
      });
      if (goes.some((g) => g < WRONG)) out.push(`${item.id} ${joint}`);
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
