/**
 * The examples' plans match their films (decision 0097, workplan 10.11): the Storyboard shows
 * "Planned 7 s, now 9 s" where they differ, and a first-time learner would take that for a mistake
 * in an example. When this fails, correct the frames' `seconds` in the film's spec, to the ones the
 * test gives, and run `pnpm starters:build`. The blocks stay as they are.
 */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { planFromRun } from '@storystage/check';
import { measure } from '@storystage/playback';
import type { Production } from '@storystage/production';
import { inMemoryPorts, serve } from '@storystage/runtime';
import { BabylonStage, modelsFromManifest, type ModelSource } from '@storystage/stage/babylon';
import { headlessEngine, quietEngine } from '@storystage/stage/headless';
import { FakeStage } from '@storystage/stage/testing';
import { STORY_LIBRARY } from '@storystage/story-api';
import { describe, expect, it } from 'vitest';
import { buildStarter } from './build.ts';
import { LISTS } from './lists.ts';

/** How long each shelf sound the films' blocks play lasts, as Backstage measured it (seconds). */
const SOUNDS: Readonly<Record<string, number>> = {
  'freesound/Effect/wolf-howling': 8.057,
  'kenney/Effect/a-force-field-1': 0.954,
  'kenney/Effect/a-heavy-bell-1': 1.48,
  'kenney/Effect/a-low-engine-rumble': 5,
  'kenney/Effect/a-pluck-2': 0.162,
  'kenney/Effect/a-right-answer': 0.29,
  'kenney/Effect/a-soft-thump-a-fall-a-landing-1': 0.527,
  'kenney/Effect/a-wooden-thud-1': 0.31,
  'kenney/Effect/a-wrong-answer': 0.162,
};
const shelf = Object.entries(SOUNDS).map(([id, length]) => ({ id, length }));

/**
 * Backstage's own files, if `BACKSTAGE_DIR` names them (`pnpm backstage:fetch`), as it does in
 * CI's `check`. Then the walks are measured with the real models.
 */
const BACKSTAGE = process.env.BACKSTAGE_DIR;
const fetched = !!BACKSTAGE && existsSync(join(BACKSTAGE, 'backstage.json'));
const shipped = fetched
  ? (JSON.parse(readFileSync(join(BACKSTAGE, 'backstage.json'), 'utf8')) as Parameters<
      typeof modelsFromManifest
    >[0])
  : null;

/** The shipped models as the studio finds them, each from its own file. */
const models: ModelSource = {
  async find(id) {
    const found = shipped && (await modelsFromManifest(shipped, BACKSTAGE!).find(id));
    if (!found) return null;
    const file = readFileSync(found.url).toString('base64');
    return { ...found, url: `data:model/gltf-binary;base64,${file}` };
  },
};
quietEngine();

/**
 * Scenes where somebody walks ("walk to"), with the real models: a walk's pace comes from the
 * model's own legs, which the stand-in stage hasn't. Without Backstage's files, the plans are only
 * compared with these; with them, these are measured again too.
 */
const WALKS: Readonly<Record<string, readonly number[]>> = {
  'owl-and-the-key lost': [7, 4, 5],
  'grannys-visitor path': [4, 12, 7],
  'grannys-visitor door': [16, 11],
  'who-took-the-apple suspects': [7, 5, 6, 5],
  'splashdown moon': [6, 5, 8, 5],
  'three-little-pigs farm': [3, 7, 7],
  'three-little-pigs wood': [6, 4],
  'three-little-pigs straw': [3, 12, 14, 3],
  'three-little-pigs sticks': [10, 9, 5],
  'three-little-pigs bricks': [5, 10, 10],
  'fox-and-rabbit meadow': [3, 9, 3],
  'fox-and-rabbit chase': [6, 8],
  'fox-and-rabbit-bug-turn meadow': [3, 9, 3],
  'fox-and-rabbit-bug-turn chase': [6, 8],
  'fox-and-rabbit-bug-sound meadow': [3, 9, 3],
  'fox-and-rabbit-bug-sound chase': [6, 8],
  'the-gate-local-count arrival': [4, 6],
  'the-gate-local-count inside': [6, 5],
  'the-gate arrival': [4, 6],
  'the-gate inside': [6, 5],
};
/** The blocks whose pace is the model's own. */
const WALKING = new Set(['walkTo', 'runTo', 'enterFrom', 'exitTo']);

/** The scenes only the viewer's click or key goes to: an exported film never plays them. */
const CHOSEN = ['balloon-or-boat sea'];

const SPECS = LISTS.flatMap((list) => list.specs);
const planned = (film: Production) =>
  film.scenes.map((s) =>
    film.frames
      .filter((f) => f.scene === s.id)
      .sort((a, b) => a.order - b.order)
      .map((f) => f.lengthSeconds),
  );

/** Each block's name, by its id. */
function blockNames(node: unknown, names = new Map<string, string>()): Map<string, string> {
  if (node && typeof node === 'object') {
    const { id, callee } = node as { id?: string; callee?: { name?: string } };
    if (id && callee?.name) names.set(id, callee.name);
    for (const part of Object.values(node)) blockNames(part, names);
  }
  return names;
}

describe.each(SPECS.filter((s) => s.code !== 'none').map((s) => [s.id, s] as const))(
  "%s's plan",
  (_, spec) => {
    it('is as long as each frame lasts', { timeout: 60_000 }, async () => {
      const film = buildStarter(spec);
      const played = JSON.stringify(film.program).match(/[a-z-]+\/Effect\/[a-z0-9-]+/g) ?? [];
      expect(Object.keys(SOUNDS)).toEqual(expect.arrayContaining(played));

      const walks = Object.keys(WALKS).some((scene) => scene.startsWith(`${spec.id} `));
      const real = walks && fetched;
      const run = async (production: Production) => {
        const { main, worker } = inMemoryPorts();
        serve(worker, STORY_LIBRARY, { now: () => 0, every: () => () => undefined });
        const measured = await measure({
          production,
          stage: real ? new BabylonStage(headlessEngine(), { models }) : new FakeStage(),
          port: main,
          seed: 1,
          shelf,
        });
        expect(measured.end).toEqual({ kind: 'ended' });
        return measured;
      };
      // From the start with no viewer, as an exported film plays, then from each scene only a
      // viewer's click or key reaches.
      const whole = await run(film);
      const scenes = [...whole.scenes];
      const blocks = [...whole.blocks];
      expect(scenes[0]!.scene).toBe(film.scenes[0]!.id);
      for (const scene of film.scenes) {
        if (scenes.some((s) => s.scene === scene.id)) continue;
        expect(CHOSEN).toContain(`${spec.id} ${spec.scenes[film.scenes.indexOf(scene)]!.name}`);
        const { runningOrder } = film.manifest;
        const first = runningOrder.filter((r) => r.scene === scene.id);
        const rest = runningOrder.filter((r) => r.scene !== scene.id);
        const manifest = { ...film.manifest, runningOrder: [...first, ...rest] };
        const own = await run({ ...film, manifest });
        scenes.push(own.scenes.find((s) => s.scene === scene.id)!);
        blocks.push(...own.blocks.filter((b) => b.scene === scene.id));
      }
      const order = film.scenes.map((s) => s.id);
      scenes.sort((x, y) => order.indexOf(x.scene) - order.indexOf(y.scene));
      expect(scenes.map((s) => s.scene)).toEqual(order);

      const names = blockNames(film.program);
      const walking = new Set(
        blocks.filter((b) => WALKING.has(names.get(b.node) ?? '')).map((b) => b.scene),
      );
      const now = scenes.map((scene, i) => {
        const known = WALKS[`${spec.id} ${spec.scenes[i]!.name}`];
        expect(walking.has(scene.scene)).toBe(known !== undefined);
        if (known && !real) return known;
        const frames = film.frames.filter((f) => f.scene === scene.scene);
        const lasts = [...planFromRun(scene, frames, blocks).frames.values()];
        // A scene that waits for its viewer ends at its plan in an exported film, so its last
        // frame may be planned longer, for the viewer's turn.
        const last = planned(film)[i]!.at(-1)!;
        return scene.waits ? [...lasts.slice(0, -1), Math.max(last, lasts.at(-1)!)] : lasts;
      });
      expect(planned(film)).toEqual(now);
      for (const [i, s] of spec.scenes.entries()) {
        const known = WALKS[`${spec.id} ${s.name}`];
        if (known) expect(now[i]).toEqual(known);
      }
    });
  },
);

it.each(SPECS.filter((s) => s.code === 'none').map((s) => [s.id, s] as const))(
  '%s keeps the plan of the finished film, which the class codes towards',
  (id, spec) => {
    const finished = SPECS.find((s) => s.id === id.replace(/-to-code$/, ''))!;
    expect(finished.code).not.toBe('none');
    expect(planned(buildStarter(spec))).toEqual(planned(buildStarter(finished)));
  },
);

it.runIf(fetched)("has the shelf's own lengths for the sounds the films play", () => {
  const sounds = shipped!.sounds.filter((s) => s.id in SOUNDS);
  expect(Object.fromEntries(sounds.map((s) => [s.id, s.length]))).toEqual(SOUNDS);
  // A cue made with the wrong length would repeat with a gap, or before its end.
  const lengths = new Map(shipped!.sounds.map((s) => [s.id, s.length]));
  const cues = SPECS.flatMap((s) => s.scenes.flatMap((scene) => scene.background ?? []));
  expect(cues.map((c) => c.to)).toEqual(cues.map((c) => lengths.get(c.sound)));
});
