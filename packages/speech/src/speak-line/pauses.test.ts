import { describe, expect, it } from 'vitest';
import { joinWithPauses, PAUSE_SECONDS, pausedParts, PAUSES_MAX } from './pauses.ts';

const RATE = 24_000;

describe('pausedParts', () => {
  it.each([
    ['Crunch! I mean… nothing.', ['Crunch! I mean…', 'nothing.']],
    ['Crunch! I mean... nothing.', ['Crunch! I mean...', 'nothing.']], // as most people type it
    ['It was… Granny!', ['It was…', 'Granny!']], // whatever letter comes next
    ['Well… I don’t know.', ['Well…', 'I don’t know.']],
    ['Wait…what?', ['Wait…', 'what?']],
    ['She said… “boo!”', ['She said…', '“boo!”']],
    ['Lift-off in… 3!', ['Lift-off in…', '3!']],
    ['Ah... ah... atishoo!', ['Ah...', 'ah...', 'atishoo!']],
  ])('pauses in “%s”', (text, parts) => expect(pausedParts(text)).toEqual(parts));

  it.each([
    'Sniff, sniff…', // the end of a line
    'Lift-off in...',
    '…and then it was gone.', // or the start
    'What…?!',
    'No pause. Or two.. dots, or 1.5 m',
    '…',
    '',
  ])('says “%s” in one', (text) => expect(pausedParts(text)).toEqual([text]));

  it('pauses twice at most, and runs through the rest', () => {
    const parts = pausedParts('I… I… don’t… know…');
    expect(parts).toEqual(['I…', 'I…', 'don’t… know…']);
    expect((parts.length - 1) * PAUSE_SECONDS).toBeLessThanOrEqual(0.8);
    expect(parts).toHaveLength(PAUSES_MAX + 1);
  });
});

describe('joinWithPauses', () => {
  /** `quiet` s of silence, `said` s of sound, `quiet` s of silence. */
  const sound = (quiet: number, said: number, level = 0.5) => {
    const q = Math.round(quiet * RATE);
    const n = Math.round(said * RATE);
    return Float32Array.from({ length: 2 * q + n }, (_, i) => (i >= q && i < q + n ? level : 0));
  };
  /** How long each quiet stretch and each sound lasts, in seconds. */
  const runs = (s: Float32Array) => {
    const out: number[] = [];
    for (let i = 0, from = 0; i <= s.length; i++)
      if (i === s.length || (i > 0 && (s[i] !== 0) !== (s[i - 1] !== 0))) {
        out.push((i - from) / RATE);
        from = i;
      }
    return out;
  };

  it.each([
    ['longer', 0.5],
    ['shorter', 0.05],
  ])('makes the pause its own length, where the engine left a %s one', (_, quiet) => {
    const out = joinWithPauses([sound(quiet, 1), sound(quiet, 0.5), sound(quiet, 0.3)], RATE);
    const expected = [quiet, 1, PAUSE_SECONDS, 0.5, PAUSE_SECONDS, 0.3, quiet];
    const got = runs(out);
    expect(got).toHaveLength(expected.length);
    got.forEach((seconds, i) => expect(seconds).toBeCloseTo(expected[i]!, 3));
  });

  it('takes no notice of a faint tick after the words, but keeps how they die away', () => {
    const first = sound(0.6, 1);
    const end = 1.6 * RATE;
    first.fill(0.02, end, end + 0.05 * RATE); // dying away
    first.fill(0.03, end + 0.35 * RATE, end + 0.37 * RATE); // the tick
    const got = runs(joinWithPauses([first, sound(0.6, 0.3)], RATE));
    const expected = [0.6, 1.05, PAUSE_SECONDS, 0.3, 0.6];
    expect(got).toHaveLength(expected.length);
    got.forEach((seconds, i) => expect(seconds).toBeCloseTo(expected[i]!, 3));
  });

  it('keeps a part with no sound in it', () => {
    const out = joinWithPauses([new Float32Array(100), sound(0, 0.1)], RATE);
    expect(out.length).toBe(100 + Math.round((0.1 + PAUSE_SECONDS / 2) * RATE));
  });
});
