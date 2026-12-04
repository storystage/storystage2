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
  // The click's own figures: its LAME delay is 576 samples.
  const base = { sampleRate: 44_100, expectedLength: 10_000, expectedOnset: 300, delay: 576 };

  it('is on time when the click starts where Chrome and Edge start it', () => {
    const v = verdict({ ...base, decodedLength: 10_000, onset: 300 });
    expect(v.onTime).toBe(true);
    expect(v.words).toMatch(/^On time\b/);
  });

  it('allows the start a few samples either way, as decoders differ slightly (S3)', () => {
    expect(verdict({ ...base, decodedLength: 10_000, onset: 303 }).onTime).toBe(true);
    expect(verdict({ ...base, decodedLength: 10_000, onset: 284 }).onTime).toBe(true);
    const off = verdict({ ...base, decodedLength: 10_000, onset: 317 });
    expect(off.onTime).toBe(false);
    expect(off.words).toMatch(/^Late by 0\.4 ms \(17 samples\)/);
  });

  it('allows the length only a sample either way, as it is a count', () => {
    expect(verdict({ ...base, decodedLength: 10_001, onset: 300 }).onTime).toBe(true);
    const shorter = verdict({ ...base, decodedLength: 9_990, onset: 300 });
    expect(shorter.onTime).toBe(false);
    expect(shorter.words).toBe(
      'Starts on time, at sample 300. The sound is 10 samples shorter than its listed length.',
    );
  });

  it('names a kept encoder delay', () => {
    const v = verdict({ ...base, decodedLength: 11_750, onset: 876 });
    expect(v).toMatchObject({ onTime: false, lateSamples: 576, extraSamples: 1750 });
    expect(v.words).toMatch(
      /^Late by 13\.1 ms \(576 samples\): it keeps the MP3's encoder delay \(576 samples\)\./,
    );
    expect(v.words).toContain('1750 samples longer');
  });

  it("names a kept encoder delay with the decoder's own (S3: 529 samples)", () => {
    const v = verdict({ ...base, decodedLength: 11_605, onset: 1405 });
    expect(v).toMatchObject({ onTime: false, lateSamples: 1105 });
    expect(v.words).toMatch(
      /^Late by 25\.1 ms \(1105 samples\): it keeps the MP3's encoder delay and the decoder's own \(576 \+ 529 samples\)\./,
    );
  });

  it('says plainly when it is late by something else', () => {
    const v = verdict({ ...base, decodedLength: 10_000, onset: 700 });
    expect(v.words).toBe(
      "Late by 9.1 ms (400 samples), which isn't the MP3's delay. The sound is its listed length.",
    );
  });

  it('says how early, when it starts early', () => {
    const v = verdict({ ...base, decodedLength: 10_000, onset: 200 });
    expect(v.onTime).toBe(false);
    expect(v.words).toMatch(/^Early by 2\.3 ms \(100 samples\)\./);
  });

  it('says so when it heard nothing', () => {
    const v = verdict({ ...base, decodedLength: 10_000, onset: null });
    expect(v.onTime).toBe(false);
    expect(v.words).toMatch(/^No sound\b/);
  });
});
