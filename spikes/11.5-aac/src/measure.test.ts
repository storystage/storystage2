import { describe, expect, it } from 'vitest';
import { FAST_ENOUGH, RATE, signal, speedOf, words } from './measure.ts';

describe('signal', () => {
  it('is the length asked for, within full scale, and the same every time', () => {
    const s = signal(2);
    expect(s.length).toBe(2 * RATE);
    expect(Math.max(...s.map(Math.abs))).toBeLessThanOrEqual(0.5);
    expect(signal(2)).toEqual(s);
  });

  it('has gaps between words', () => {
    const s = signal(1);
    // The fourth syllable (0.75 s to 1 s) is silent.
    expect(s.subarray(0.76 * RATE, 0.99 * RATE).every((v) => v === 0)).toBe(true);
    expect(s.subarray(0.1 * RATE, 0.15 * RATE).some((v) => v !== 0)).toBe(true);
  });
});

describe('words', () => {
  const run = {
    encoder: 'wasm' as const,
    seconds: 600,
    bytes: 1,
    codec: 'aac',
    decodedSeconds: 600,
  };

  it('is fast enough at 10× real time or more', () => {
    expect(speedOf({ seconds: 600, encodeMs: 30_000 })).toBe(20);
    expect(words({ ...run, encodeMs: 30_000 })).toBe(
      "Fast enough: the fallback encodes sound at 20.0× real time, so a 10-minute film's sound takes about 30 s.",
    );
    expect(words({ ...run, encodeMs: (600 / FAST_ENOUGH) * 1000 })).toMatch(/^Fast enough/);
  });

  it('is too slow under 10× real time', () => {
    expect(words({ ...run, encodeMs: 120_000 })).toMatch(/^Too slow: .* 5\.0× .* about 120 s\.$/);
  });

  it('says so when the file does not read back as the sound', () => {
    expect(words({ ...run, encodeMs: 1000, codec: null, decodedSeconds: null })).toMatch(
      /doesn't read back as 600 s of AAC \(it read no audio/,
    );
    expect(words({ ...run, encodeMs: 1000, decodedSeconds: 590 })).toMatch(/it read aac, 590 s/);
  });
});
