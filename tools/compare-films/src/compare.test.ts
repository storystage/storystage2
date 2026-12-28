import { describe, expect, test } from 'vitest';
import { GRID, type FilmRun } from '../page/run.ts';
import { compare, report } from './compare.ts';

const FRAMES = 60;
const still = (x: number, turn = 0) => [
  x,
  0,
  0,
  0,
  Math.sin(turn / 2),
  0,
  Math.cos(turn / 2),
  1,
  1,
  1,
  1,
];

/** A two-second film with a fox that stands still. */
function film(over: Partial<FilmRun> = {}): FilmRun {
  return {
    opened: 'open',
    problems: [],
    length: 2e6,
    end: 'ended',
    scenes: [{ scene: 's1', start: 0, length: 2e6, own: 2e6 }],
    blocks: [
      { scene: 's1', node: 'n1', at: 0 },
      { scene: 's1', node: 'n2', at: 1e6 },
    ],
    missing: [],
    places: [{ scene: 's1', times: [0, 1e6], things: { fox: [...still(0), ...still(1)] } }],
    checks: [
      { frame: 'f1', id: 'onScreen:fox', outcome: 'passed', words: 'The fox is on screen.' },
    ],
    pictures: pictures(),
    ...over,
  };
}
/** Grey pictures, with one block changed by `by` in each of `frames`. */
function pictures(frames: readonly number[] = [], by = 0): FilmRun['pictures'] {
  const grids = new Uint8Array(FRAMES * GRID).fill(100);
  for (const f of frames) grids[f * GRID + 30] = 100 + by;
  return {
    hashes: Array.from({ length: FRAMES }, (_, f) =>
      frames.includes(f) ? `changed${by}` : 'same',
    ),
    grids: Buffer.from(grids).toString('base64'),
  };
}
const words = (after: Partial<FilmRun>, before: Partial<FilmRun> = {}) =>
  compare(film(before), film(after)).differences.map((d) => d.words);

describe('compare', () => {
  test('the same film twice has no differences', () => {
    const result = compare(film(), film());
    expect(result).toEqual({ differences: [], same: FRAMES, pictures: FRAMES });
    expect(report('Fox', result)).toContain('No difference anybody could see.');
  });

  test('a film that drew nothing is never reported as the same', () => {
    const none = film({ pictures: { hashes: [], grids: '' } });
    expect(report('Fox', compare(none, none))).toContain('wasn’t compared');
  });

  test('a film that no longer opens', () => {
    expect(words({ opened: 'broken', problems: ['It’s damaged.'] })).toContain(
      'Doesn’t open (It’s damaged.). It was: opens.',
    );
  });

  test('a scene that lasts longer, and the block that starts late', () => {
    expect(
      words({
        length: 2.5e6,
        scenes: [{ scene: 's1', start: 0, length: 2.5e6, own: 2.5e6 }],
        blocks: [
          { scene: 's1', node: 'n1', at: 0 },
          { scene: 's1', node: 'n2', at: 1.5e6 },
        ],
      }),
    ).toEqual([
      'The film lasts 2.50 s. It was 2.00 s.',
      'Scene 1 lasts 2.50 s. It was 2.00 s.',
      '1 block starts at another time. The most: 0.50 s later, in scene 1 at 1.00 s.',
    ]);
  });

  test('something that stands or faces elsewhere, and nothing for a hair’s breadth', () => {
    const at = (second: number[]) => ({
      places: [{ scene: 's1', times: [0, 1e6], things: { fox: [...still(0), ...second] } }],
    });
    expect(words(at(still(1.005)))).toEqual([]);
    expect(words(at(still(1.5, Math.PI / 2)))).toEqual([
      'Scene 1: fox is up to 0.50 m away, at 1.00 s; turned up to 90° away, at 1.00 s.',
    ]);
    expect(words(at([...still(1).slice(0, 10), 0]))).toEqual([
      'Scene 1: fox is showing in one version and not the other, from 1.00 s.',
    ]);
  });

  test('a note that’s new, gone or changed, but not a new pass', () => {
    const [fox] = film().checks;
    const note = {
      frame: 'f1',
      id: 'overlap:fox',
      outcome: 'note',
      words: 'The fox is in the hen.',
    };
    expect(words({ checks: [fox!, note] })).toEqual([
      'Storyboard frame 1: a new note, “The fox is in the hen.”',
    ]);
    expect(words({}, { checks: [fox!, note] })).toEqual([
      'Storyboard frame 1: no longer has the note “The fox is in the hen.”',
    ]);
    expect(
      words({ checks: [{ ...fox!, outcome: 'flag', words: 'The fox is off screen.' }] }),
    ).toEqual([
      'Storyboard frame 1: flag “The fox is off screen.”. It was passed “The fox is on screen.”',
    ]);
    expect(words({ checks: [fox!, { ...note, outcome: 'passed' }] })).toEqual([]);
  });

  test('pictures: joined when close together, and only if somebody could see it', () => {
    const faint = compare(film(), film({ pictures: pictures([3, 4], 3) }));
    expect(faint.differences).toEqual([]);
    expect(faint.same).toBe(FRAMES - 2);
    const seen = compare(film(), film({ pictures: pictures([3, 5, 40], 50) }));
    expect(seen.differences.map((d) => d.frames)).toEqual([
      { from: 3, to: 5, most: 3 },
      { from: 40, to: 40, most: 40 },
    ]);
  });
});
