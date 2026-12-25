import { nodeId, type NodeId } from '@storystage/ast';
import type { MeasuredBlock, MeasuredScene } from '@storystage/playback';
import { frameId, sceneId, type Frame } from '@storystage/production';
import { micros } from '@storystage/story-api';
import { describe, expect, it } from 'vitest';
import { frameSpans, ownSpans, planFromRun } from './spans.ts';

const S = sceneId('s1');
const scene: MeasuredScene = {
  scene: S,
  transition: null,
  start: micros(10),
  length: micros(12),
  own: micros(12),
  waits: false,
};

const frame = (id: string, order: number, seconds: number, links: NodeId[] = []): Frame => ({
  id: frameId(id),
  scene: S,
  order,
  caption: id,
  shot: 'wide',
  lengthSeconds: seconds,
  sketches: [],
  links,
});
const A = nodeId('blockA');
const B = nodeId('blockB');
const C = nodeId('blockC');
const ran = (node: NodeId, at: number): MeasuredBlock => ({ scene: S, node, at: micros(at) });

const seconds = (spans: ReturnType<typeof frameSpans>) =>
  [...spans].map(([id, s]) => [id, s.start / 1e6, s.end / 1e6]);

describe('ownSpans', () => {
  it('ends the last frame where the scene’s own blocks do, not after its wait for the viewer', () => {
    const waits = { ...scene, own: micros(8), waits: true };
    const frames = [frame('f1', 0, 3, [A]), frame('f2', 1, 3, [B])];
    const blocks = [ran(A, 10), ran(B, 14)];
    expect(seconds(frameSpans(waits, frames, blocks))).toEqual([
      ['f1', 10, 14],
      ['f2', 14, 22],
    ]);
    expect(seconds(ownSpans(waits, frames, blocks))).toEqual([
      ['f1', 10, 14],
      ['f2', 14, 18],
    ]);
  });
});

describe('frameSpans', () => {
  it('starts each frame when its linked blocks first run, and ends it where the next starts', () => {
    const spans = frameSpans(
      scene,
      [frame('f1', 0, 3, [A]), frame('f2', 1, 3, [B]), frame('f3', 2, 3, [C])],
      [ran(A, 10), ran(B, 14), ran(A, 15), ran(C, 19)],
    );
    expect(seconds(spans)).toEqual([
      ['f1', 10, 14],
      ['f2', 14, 19],
      ['f3', 19, 22],
    ]);
  });

  it('starts a frame with no linked block where the one before was planned to end', () => {
    const spans = frameSpans(
      scene,
      [frame('f1', 0, 3, [A]), frame('f2', 1, 4), frame('f3', 2, 2, [C])],
      [ran(A, 11), ran(C, 20)],
    );
    expect(seconds(spans)).toEqual([
      ['f1', 11, 14],
      ['f2', 14, 20],
      ['f3', 20, 22],
    ]);
  });

  it('starts the first frame with the scene when it has no linked block', () => {
    const spans = frameSpans(scene, [frame('f1', 0, 3), frame('f2', 1, 3)], []);
    expect(seconds(spans)).toEqual([
      ['f1', 10, 13],
      ['f2', 13, 22],
    ]);
  });

  it('keeps frames in storyboard order, whatever order they come in', () => {
    const spans = frameSpans(
      scene,
      [frame('f2', 1, 3, [B]), frame('f1', 0, 3, [A])],
      [ran(A, 10), ran(B, 12)],
    );
    expect([...spans.keys()]).toEqual(['f1', 'f2']);
  });

  it("ends a frame at its planned length when the next one's blocks ran before it", () => {
    const spans = frameSpans(
      scene,
      [frame('f1', 0, 3, [A]), frame('f2', 1, 3, [B])],
      [ran(B, 10), ran(A, 12)],
    );
    expect(seconds(spans)).toEqual([
      ['f1', 12, 15],
      ['f2', 15, 22],
    ]);
  });

  it('keeps every span inside the scene', () => {
    const spans = frameSpans(scene, [frame('f1', 0, 20), frame('f2', 1, 5)], []);
    expect(seconds(spans)).toEqual([
      ['f1', 10, 22],
      ['f2', 22, 22],
    ]);
  });

  it("ignores runs outside the scene's play", () => {
    const spans = frameSpans(scene, [frame('f1', 0, 3, [A])], [ran(A, 5), ran(A, 12), ran(A, 30)]);
    expect(seconds(spans)).toEqual([['f1', 12, 22]]);
  });
});

/** The plan for frames of these planned seconds, each linked to `block<i>` or not, and `own` s. */
const plan = (
  made: readonly (readonly [seconds: number, linked: boolean])[],
  own: number,
  ran: readonly MeasuredBlock[] = [],
) => {
  const frames = made.map(
    ([lengthSeconds, linked], order) =>
      ({
        id: `t${order}`,
        order,
        lengthSeconds,
        links: linked ? [`block${order}`] : [],
      }) as unknown as Frame,
  );
  // It then waits for the viewer, which is never in the plan.
  const scene = {
    scene: 'plan',
    transition: null,
    start: micros(4),
    length: micros(own + 5),
    own: micros(own),
    waits: true,
  } as unknown as MeasuredScene;
  const { frames: each, now, total, tooLong } = planFromRun(scene, frames, ran);
  expect(now).toBe(Math.ceil(own));
  return { total, each: [...each.values()], tooLong };
};
/** Block `i` starts `at[i]` seconds into the scene, which starts 4 s into the film. */
const starts = (...at: readonly (number | null)[]) =>
  at.flatMap((s, i) =>
    s === null
      ? []
      : [{ scene: 'plan', node: `block${i}`, at: micros(4 + s) } as unknown as MeasuredBlock],
  );

describe('planFromRun (0097): the plan that matches a scene as it played', () => {
  it('gives each frame the time it takes, from the blocks it’s linked to', () => {
    // prettier-ignore
    expect(plan([[3, true], [3, true], [3, true]], 9.5, starts(0, 2, 6)))
      .toEqual({ total: 10, each: [2, 4, 4], tooLong: false });
  });

  it('adds up to the scene, though each frame ends part-way through a second', () => {
    // Three of 2.3 s: each rounded up would be 9.
    // prettier-ignore
    expect(plan([[3, true], [3, true], [3, true]], 6.9, starts(0, 2.3, 4.6)))
      .toEqual({ total: 7, each: [2, 3, 2], tooLong: false });
  });

  it('gives a frame a second at least, and only as much more as that needs', () => {
    // Two that end in the same second (S2): the next one makes up for it.
    // prettier-ignore
    expect(plan([[3, true], [3, true], [3, true]], 5, starts(0, 0.2, 0.4)))
      .toEqual({ total: 5, each: [1, 1, 3], tooLong: false });
    // A scene shorter than its frames can be: the button says what they add up to.
    // prettier-ignore
    expect(plan([[3, true], [3, true], [3, true]], 1, starts(0, 0.2, 0.4)))
      .toEqual({ total: 3, each: [1, 1, 1], tooLong: false });
  });

  it('works where no frame is linked to a block', () => {
    expect(plan([[3, false], [3, false], [3, false]], 7).total).toBe(7); // prettier-ignore
    // Planned far longer than it runs: the later frames keep a second each.
    // prettier-ignore
    expect(plan([[10, false], [10, false], [10, false]], 7))
      .toEqual({ total: 7, each: [5, 1, 1], tooLong: false });
  });

  it('says so where a frame would need more than 30 seconds', () => {
    expect(plan([[3, false]], 40)).toEqual({ total: 30, each: [30], tooLong: true });
    // prettier-ignore
    expect(plan([[3, true], [3, true]], 40, starts(0, 5)).tooLong).toBe(true);
    expect(plan([[3, true], [3, true]], 40, starts(0, 15)).tooLong).toBe(false); // prettier-ignore
  });

  it('can plan the rest once a frame is added, as it says', () => {
    // The new frame has no blocks yet, so where it starts is free.
    expect(plan([[3, false], [3, false]], 40)).toEqual({ total: 40, each: [10, 30], tooLong: false }); // prettier-ignore
    // prettier-ignore
    expect(plan([[3, true], [3, true], [3, false]], 40, starts(0, 5)))
      .toEqual({ total: 40, each: [5, 5, 30], tooLong: false });
    // Added before the long one.
    // prettier-ignore
    expect(plan([[3, true], [3, false], [3, true]], 45, starts(0, null, 35)))
      .toEqual({ total: 45, each: [5, 30, 10], tooLong: false });
  });

  it('keeps to the scene where a frame plays only once the viewer acts', () => {
    // prettier-ignore
    expect(plan([[3, true], [3, true], [3, true]], 7, starts(0, 2, 20)))
      .toEqual({ total: 7, each: [2, 3, 2], tooLong: false });
  });

  it('gives itself back once it’s the plan (S2)', () => {
    const blocks = starts(1.1);
    expect(plan([[1, true], [6, false]], 7.4, blocks).each).toEqual([1, 7]); // prettier-ignore
    expect(plan([[1, true], [7, false]], 7.4, blocks).each).toEqual([1, 7]); // prettier-ignore
    // Any scene, from a fixed run of numbers so a failure can be seen again.
    let seed = 1;
    const random = (below: number) => (seed = (seed * 16807) % 2147483647) % below;
    for (let n = 0; n < 3000; n++) {
      const own = (1 + random(600)) / 10;
      const made = Array.from(
        { length: 1 + random(6) },
        () => [1 + random(30), random(2) === 0] as const,
      );
      const ran = starts(...made.map(() => (random(4) === 0 ? null : random(700) / 10)));
      const once = plan(made, own, ran);
      const again = plan(
        made.map(([, linked], i) => [once.each[i]!, linked] as const),
        own,
        ran,
      );
      expect(again, JSON.stringify({ made, own, ran })).toEqual(once);
      if (!once.tooLong) expect(once.total).toBe(Math.max(Math.ceil(own), made.length));
    }
  });

  it('isn’t set by a linked block that ran in another scene (S2)', () => {
    const elsewhere = starts(null, 5).map((b) => ({ ...b, scene: sceneId('other') }));
    expect(plan([[3, false], [3, true]], 40, elsewhere)).toEqual({ total: 40, each: [10, 30], tooLong: false }); // prettier-ignore
  });
});
