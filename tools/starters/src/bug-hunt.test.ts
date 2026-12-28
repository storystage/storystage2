/**
 * The teacher pack's bug hunt (use case 2, Lesson 3): the check finds the fox's wrong turn and only
 * that, and not the thump that comes too soon, which learners must hear. The stand-in stage hasn't
 * the models' own walks and sizes, so each film is compared with the finished one, flag for flag.
 */
import { checkFilm } from '@storystage/check';
import { inMemoryPorts, serve } from '@storystage/runtime';
import { FakeStage } from '@storystage/stage/testing';
import { STORY_LIBRARY } from '@storystage/story-api';
import { describe, expect, it } from 'vitest';
import { buildStarter } from './build.ts';
import { LISTS } from './lists.ts';

/** Every flag of a class film's check: "f1-2 Fox faces left; …". */
async function flagsOf(name: string): Promise<string[]> {
  const spec = LISTS.flatMap((list) => list.specs).find((s) => s.id === name)!;
  const results = await checkFilm({
    production: buildStarter(spec),
    stage: new FakeStage(),
    startWorker: () => {
      const { main, worker } = inMemoryPorts();
      serve(worker, STORY_LIBRARY, { now: () => 0, every: () => () => undefined });
      return { port: main, terminate: () => undefined };
    },
  });
  return [...results].flatMap(([frame, { items }]) =>
    items.filter((i) => i.outcome === 'flag').map((i) => `${frame} ${i.words}`),
  );
}

describe("the bug hunt's films", () => {
  it('gives the wrong turn one flag more than the finished film, and the early thump none', async () => {
    const finished = await flagsOf('fox-and-rabbit');
    const turned = await flagsOf('fox-and-rabbit-bug-turn');
    expect(turned.filter((f) => !finished.includes(f))).toEqual([
      'f1-2 Fox faces left; your sketch has it facing right',
    ]);
    expect(finished.filter((f) => !turned.includes(f))).toEqual([]);
    expect(await flagsOf('fox-and-rabbit-bug-sound')).toEqual(finished);
  });
});
