/**
 * WP3's done-when (spec 17, section 8): every shipped model loads in Babylon.js with its mapped
 * joints. It places each model of the Backstage that `backstage.lock.json` pins with the stage's
 * own loader. Backdrops aren't models, so they aren't here.
 *
 * It needs the fetched Backstage (`pnpm backstage:fetch`), which `BACKSTAGE_DIR` names: CI's
 * `check` sets it, and without it the test is skipped.
 */
import { Scene } from '@babylonjs/core/scene.js';
import { validateManifest, type BackstageItem } from '@storystage/backstage';
import { IDENTITY, inLimb, micros, objectId } from '@storystage/story-api';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { loadHumanLibrary } from '../humanoid/library.ts';
import { v } from '../math.ts';
import { cmd } from '../testing/conformance.ts';
import { Timeline } from '../timeline.ts';
import { headlessEngine } from './headless.ts';
import { ModelLibrary } from './models.ts';

/**
 * The lists must match exactly, reasons included, so a new fault fails the test, and so does a
 * fixed one still listed: take it out with the fix.
 */
const CANT_BE_PLACED: Readonly<Record<string, string>> = {};
/** Listed joints the stage doesn't find, and how many. */
const JOINTS_NOT_FOUND: Readonly<Record<string, number>> = {};

/**
 * Every joint Backstage's models have, without its side and number: "point at" goes by whether one
 * is in a limb (`inLimb`). A new model's new joint goes in the list that's right for it.
 */
const words = (list: string) => list.trim().split(/\s+/);
const IN_LIMBS = words(`
  clavicle shoulder upperArm elbow lowerArm wrist hand claw tentacle
  thumb thumbKnuckle thumbMetacarpal thumbProximal thumbDistal thumbTip
  indexFinger indexFingerKnuckle indexProximal indexIntermediate indexDistal
  middle middleFinger middleFingerKnuckle middleProximal middleIntermediate middleDistal
  ring ringFinger ringFingerKnuckle ringProximal ringIntermediate ringDistal
  pinky pinkyFinger pinkyFingerKnuckle littleProximal littleIntermediate littleDistal
  hip upperLeg knee lowerLeg ankle foot hindfoot toe toes
  frontClavicle frontShoulder frontKnee frontAnkle frontFoot frontToe
  backHip backKnee backHock backAnkle backFoot backToe
  frontFin frontFinMiddle frontFinTip backFin backFinMiddle backFinTip
  wing wingBase wingClavicle wingShoulder wingElbow wingWrist wingTip
  topWing topWingTip bottomWing bottomWingTip tail tailTip trunk`);
const NOT_IN_LIMBS = words(`
  hips pelvis spine spineBase spineMiddle spineUpper chest upperChest neck upperNeck head headTop
  eye eyelid ear earMiddle earTip horn hornTip jaw jawTip jawTop jawTopTip lowerLip tongue
  beard hair hairTop hairBottom plumage plumageBase plumageCenter bell shell
  cape capeTop cloak skirt skirtBase skirtFront skirtBack`);

const folder = process.env.BACKSTAGE_DIR;

function shippedModels(dir: string): readonly BackstageItem[] {
  const checked = validateManifest(JSON.parse(readFileSync(join(dir, 'backstage.json'), 'utf8')));
  if (!checked.ok) throw new Error(`${dir}/backstage.json isn't a valid manifest.`);
  return checked.manifest.items.filter((item) => item.section !== 'backdrops');
}

/**
 * Walks a model 6 m as the stage draws it, and follows its ankles. For each time it stood on one
 * foot: how far that foot slid along the ground, and how far the body went meanwhile, in metres.
 */
async function standingFeet(item: BackstageItem) {
  const scene = new Scene(headlessEngine());
  scene.useRightHandedSystem = true;
  const it = objectId('it');
  const end = objectId('end');
  const model = readFileSync(join(folder!, item.files.model)).toString('base64');
  const { view, shape } = await new ModelLibrary(scene, {
    find: () => ({
      url: `data:model/gltf-binary;base64,${model}`,
      joints: item.joints,
      ...(item.gait ? { gait: item.gait } : {}),
    }),
  }).place(it, item.id, item.class);
  const t = new Timeline();
  t.load(
    {
      backdrop: {},
      objects: [{ id: it, model: item.id, class: item.class, transform: IDENTITY }],
      camera: { transform: { ...IDENTITY, position: v(0, 1.5, -8) } },
      markers: [{ id: end, transform: { ...IDENTITY, position: v(0, 0, 6) } }],
    },
    () => shape,
  );
  t.useHumanoids(await loadHumanLibrary(), null);
  const walk = { object: it, kind: 'walk', to: end, gait: 'walk' } as const;
  const seconds =
    Number(t.answer({ kind: 'naturalDuration', action: walk, at: 0 }, () => false).value) / 1e6;
  t.schedule([{ ...cmd(0, seconds, walk), style: 'beginAndEndAbruptly' }]);
  const foot = (side: string) => {
    const node = scene.getTransformNodeByName(`${side}Foot`)!;
    node.computeWorldMatrix(true);
    const { y, z } = node.getAbsolutePosition();
    return { y, z };
  };
  const stands: { side: string; feet: number[]; body: number[] }[] = [];
  let walked = '';
  // The middle of the walk, 100 times a second.
  for (let at = seconds * 0.2; at < seconds * 0.8; at += 0.01) {
    t.seek(micros(at));
    const { human, own } = t.shown(it);
    walked =
      t
        .current()
        .get(it)!
        .body!.layers.find((l) => l.weight > 0.9)?.clip ?? walked;
    view.show(t.current().get(it)!, t.transform(it), { human: human!, clips: own });
    for (const n of scene.getTransformNodeByName('it')!.getDescendants(false))
      n.computeWorldMatrix(true);
    const left = foot('left');
    const right = foot('right');
    const [side, down] = left.y < right.y ? ['left', left] : ['right', right];
    if (stands.at(-1)?.side !== side) stands.push({ side: side as string, feet: [], body: [] });
    stands.at(-1)!.feet.push((down as { z: number }).z);
    stands.at(-1)!.body.push(t.transform(it).position.z);
  }
  scene.dispose();
  // Whole stands only, without the moments when the weight goes from one foot to the other.
  const whole = stands.slice(1, -1).map(({ feet, body }) => {
    const trim = Math.ceil(feet.length * 0.15);
    return [feet, body]
      .map((zs) => zs.slice(trim, -trim))
      .map((zs) => Math.max(...zs) - Math.min(...zs));
  });
  return { walked, slips: whole.map(([slip]) => slip!), metres: whole.map(([, went]) => went!) };
}

describe.skipIf(!folder)('the shipped Backstage', () => {
  it('has only joints we know, in a limb or not', () => {
    const [inside, outside] = [new Set<string>(), new Set<string>()];
    for (const { joints } of shippedModels(folder!))
      for (const joint of joints === 'prop-only' ? [] : joints) {
        const plain = joint.replace(/^(left|right)|Left|Right|\d+$/g, '');
        (inLimb(joint) ? inside : outside).add(plain[0]!.toLowerCase() + plain.slice(1));
      }
    expect([...inside].sort()).toEqual([...IN_LIMBS].sort());
    expect([...outside].sort()).toEqual([...NOT_IN_LIMBS].sort());
  });

  it('loads every model with its mapped joints', { timeout: 300_000 }, async () => {
    const items = shippedModels(folder!);
    expect(items.length).toBeGreaterThan(0);
    const engine = headlessEngine();
    const failed: Record<string, string> = {};
    const short: Record<string, number> = {};
    for (const item of items) {
      const scene = new Scene(engine);
      const model = readFileSync(join(folder!, item.files.model)).toString('base64');
      const library = new ModelLibrary(scene, {
        find: () => ({ url: `data:model/gltf-binary;base64,${model}`, joints: item.joints }),
      });
      try {
        const { shape } = await library.place(objectId('model'), item.id, item.class);
        if (item.joints !== 'prop-only') {
          const lacks = item.joints.filter((joint) => !shape.jointPlaces.has(joint)).length;
          if (lacks > 0) short[item.id] = lacks;
        }
      } catch (e) {
        failed[item.id] = e instanceof Error ? e.message : String(e);
      } finally {
        scene.dispose();
      }
    }
    engine.dispose();
    expect(failed).toEqual(CANT_BE_PLACED);
    expect(short).toEqual(JOINTS_NOT_FOUND);
  });

  // S1's check of 25 Dec 2026, on the Chimpanzee: a foot that slides makes a walk look like skating.
  it('keeps a standing foot put in a humanoid’s own walk', async () => {
    const own = shippedModels(folder!).filter((item) => item.gait === 'own');
    expect(own.map((item) => item.id)).toContain('poly-google/Biped/chimpanzee');
    for (const item of own) {
      const { slips, metres, walked } = await standingFeet(item);
      // It walked with its own walk, and stood on each foot in turn, several times.
      expect(walked, item.id).toBe('ownWalk');
      expect(slips.length, item.id).toBeGreaterThan(3);
      // While it stood on a foot, the foot slid by less than a twentieth of the way its body went.
      slips.forEach((slip, i) => expect(slip, item.id).toBeLessThan(metres[i]! / 20));
    }
  });
});
