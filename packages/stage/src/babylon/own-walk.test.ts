import { Scene } from '@babylonjs/core/scene.js';
import { IDENTITY, backstageId, jointName, micros, objectId } from '@storystage/story-api';
import type { BackstageManifest } from '@storystage/backstage';
import { describe, expect, it } from 'vitest';
import { loadHumanLibrary } from '../humanoid/library.ts';
import { v } from '../math.ts';
import { cmd } from '../testing/conformance.ts';
import { Timeline } from '../timeline.ts';
import { headlessEngine } from './headless.ts';
import { ModelLibrary, modelsFromManifest, type ModelFile } from './models.ts';
import { tinyHumanUrl, type TinyClip } from './tiny-model.ts';

/** A humanoid that walks with its file's own `walk` (S4's chimpanzee, 25 Dec 2026). */
const chimp = objectId('chimp');
const spot = objectId('spot');
const id = backstageId('test/Biped/chimp');
const hip = jointName('leftUpperLeg');
/** A leg swinging forward by a tenth of a turn in a second. */
const WALK: TinyClip = { name: 'walk', bone: 'leftUpperLeg', axis: [1, 0, 0], turns: -0.1 };
const RUN: TinyClip = { name: 'run', bone: 'leftUpperLeg', axis: [1, 0, 0], turns: -0.2 };

async function timeline(clips: readonly TinyClip[], gait?: ModelFile['gait']) {
  const file: ModelFile = {
    url: tinyHumanUrl({ clips }),
    joints: [hip],
    ...(gait ? { gait } : {}),
  };
  const scene = new Scene(headlessEngine());
  const library = new ModelLibrary(scene, { find: () => file });
  const { shape } = await library.place(chimp, id, 'Biped');
  const t = new Timeline();
  t.load(
    {
      backdrop: {},
      objects: [{ id: chimp, model: id, class: 'Biped', transform: IDENTITY }],
      camera: { transform: { ...IDENTITY, position: v(0, 1.5, -8) } },
      markers: [{ id: spot, transform: { ...IDENTITY, position: v(0, 0, 4) } }],
    },
    () => shape,
  );
  t.useHumanoids(await loadHumanLibrary(), null);
  const turn = scene.getTransformNodeByName('leftUpperLeg')!.rotationQuaternion!.asArray();
  return { t, shape, turn };
}
const go = (over: object = {}) =>
  ({ object: chimp, kind: 'walk', to: spot, gait: 'walk', ...over }) as const;
const clipsAt = (t: Timeline, at: number) => {
  t.seek(micros(at));
  return t
    .current()
    .get(chimp)!
    .body!.layers.filter((l) => l.weight > 0)
    .map((l) => l.clip);
};

describe("a humanoid's own walk", () => {
  it("is read from its file as a person's clip, at the speed its feet carry it", async () => {
    const { shape } = await timeline([WALK], 'own');
    const { walk, run } = shape.ownWalk!;
    expect(run).toBeNull();
    expect(walk).toMatchObject({ name: 'ownWalk', duration: 1, loop: true });
    expect(walk.keys).toHaveLength(31);
    // At the end its left leg is a tenth of a turn forward, from rest at the start.
    const turned = (i: number) => {
      const q = walk.keys[i]!.pose.turns.get(hip);
      return q ? Math.acos(Math.min(1, Math.abs(q.w))) / Math.PI : 0;
    };
    expect(turned(0)).toBeCloseTo(0, 5);
    expect(turned(30)).toBeCloseTo(0.1, 3);
    // One foot swings 0.87 m x sin 36° and the other stays: their mean, twice, a second.
    const hips = shape.jointPlaces.get(jointName('hips'))!.y;
    expect(walk.speed).toBeCloseTo((0.87 * Math.sin(0.2 * Math.PI)) / hips, 2);
  });

  it('is what it goes with as usual, and the shared ones otherwise', async () => {
    for (const [over, clip] of [
      [{}, 'ownWalk'],
      [{ way: 'usual' }, 'ownWalk'],
      [{ way: 'sneaking' }, 'sneak'],
      [{ way: 'backwards' }, 'walkBackwards'],
      [{ gait: 'run' }, 'run'],
    ] as const) {
      const each = await timeline([WALK], 'own');
      each.t.schedule([{ ...cmd(0, 1, go(over)), style: 'beginAndEndAbruptly' }]);
      expect(clipsAt(each.t, 0.5)).toEqual([clip]);
      // What it shows is a pose, so reaching and holding go on top.
      expect(each.t.shown(chimp).human).not.toBeNull();
    }
  });

  it('runs with its own run, if it has one, never slower than it walks', async () => {
    const { t } = await timeline([WALK, RUN], 'own');
    const seconds = (gait: 'walk' | 'run') =>
      Number(t.answer({ kind: 'naturalDuration', action: go({ gait }), at: 0 }, () => false).value);
    expect(seconds('run')).toBeLessThan(seconds('walk'));
    t.schedule([{ ...cmd(0, 1, go({ gait: 'run' })), style: 'beginAndEndAbruptly' }]);
    expect(clipsAt(t, 0.5)).toEqual(['ownRun']);
  });

  it("isn't used unless its Backstage entry says so: a learner's own model walks as it did", async () => {
    const { t, shape } = await timeline([WALK]);
    expect(shape.ownWalk).toBeUndefined();
    t.schedule([{ ...cmd(0, 1, go()), style: 'beginAndEndAbruptly' }]);
    expect(clipsAt(t, 0.5)).toEqual(['walk']);
    // Nor by one that says so with no walk in its file.
    expect((await timeline([], 'own')).shape.ownWalk).toBeUndefined();
  });

  it('is read without leaving the model posed, and each of two keeps its own', async () => {
    const one = await timeline([WALK], 'own');
    const other = await timeline([{ ...WALK, turns: -0.2 }], 'own');
    // At rest again: its leg is as in a model that had no clip to read.
    expect(one.turn).toEqual((await timeline([])).turn);
    const two = objectId('two');
    const t = new Timeline();
    t.load(
      {
        backdrop: {},
        objects: [chimp, two].map((o, i) => ({
          id: o,
          model: id,
          class: 'Biped',
          transform: { ...IDENTITY, position: v(i * 2, 0, 0) },
        })),
        camera: { transform: { ...IDENTITY, position: v(0, 1.5, -8) } },
        markers: [{ id: spot, transform: { ...IDENTITY, position: v(0, 0, 4) } }],
      },
      (o) => (o.id === two ? other : one).shape,
    );
    t.useHumanoids(await loadHumanLibrary(), null);
    // Both walk in the same second, each with the walk in its own file.
    t.schedule([chimp, two].map((object, i) => ({ ...cmd(0, 1, go({ object })), seq: i + 1 })));
    t.seek(micros(0.5));
    const leg = (o: typeof chimp) => t.shown(o).human!.turns.get(hip)!;
    expect(leg(chimp)).not.toEqual(leg(two));
  });

  it("comes through from the manifest's gait", async () => {
    const manifest = {
      items: [{ id, joints: [hip], files: { model: 'chimp.glb' }, gait: 'own' }],
    } as unknown as BackstageManifest;
    expect(await modelsFromManifest(manifest, '/b').find(id)).toMatchObject({ gait: 'own' });
  });
});
