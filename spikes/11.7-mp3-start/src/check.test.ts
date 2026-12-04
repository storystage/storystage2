import { describe, expect, it } from 'vitest';
import { gaplessSamples, onsetOf, verdict } from './check.ts';

describe('gaplessSamples', () => {
  it('is the frames times the samples in each, less the delay and padding', () => {
    // MPEG-1 (44.1 kHz): 1152 samples a frame.
    expect(gaplessSamples({ frames: 10, sampleRate: 44_100, delay: 1105, padding: 500 })).toBe(
      10 * 1152 - 1105 - 500,
    );
    // MPEG-2 (24 kHz): 576.
    expect(gaplessSamples({ frames: 10, sampleRate: 24_000, delay: 0, padding: 0 })).toBe(5760);
  });
});

describe('onsetOf', () => {
  it('is the first sample at a tenth of the loudest, or louder, either way up', () => {
    const samples = new Float32Array(100);
    samples[40] = 0.01;
    samples[50] = -0.2;
    samples[60] = 1;
    expect(onsetOf(samples)).toBe(50);
  });

  it('is null for silence', () => {
    expect(onsetOf(new Float32Array(10))).toBeNull();
  });
});

describe('verdict', () => {
  const base = { sampleRate: 44_100, expectedLength: 10_000, expectedOnset: 300 };

  it('is on time when the click starts where Chrome and Edge start it', () => {
    const v = verdict({ ...base, decodedLength: 10_000, onset: 300 });
    expect(v.onTime).toBe(true);
    expect(v.words).toMatch(/^On time\b/);
  });

  it('says how late, in samples and milliseconds, when the delay is kept', () => {
    const v = verdict({ ...base, decodedLength: 11_605, onset: 1405 });
    expect(v).toMatchObject({ onTime: false, lateSamples: 1105, extraSamples: 1605 });
    expect(v.words).toMatch(/^Late by 25\.1 ms \(1105 samples\)/);
    expect(v.words).toContain('1605 samples longer');
  });

  it('allows a sample either way for rounding', () => {
    expect(verdict({ ...base, decodedLength: 10_001, onset: 301 }).onTime).toBe(true);
  });

  it('says so when it heard nothing', () => {
    const v = verdict({ ...base, decodedLength: 10_000, onset: null });
    expect(v.onTime).toBe(false);
    expect(v.words).toMatch(/^No sound\b/);
  });
});
