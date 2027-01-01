import { BASE_VOICES } from '@storystage/production/voices';
import { describe, expect, it } from 'vitest';
import { level, VOICE_LEVELS } from './loudness.ts';
import { changeVoice } from './voice-change.ts';

const RATE = 24_000;
const tone = (height: number, seconds = 0.5) =>
  Float32Array.from(
    { length: RATE * seconds },
    (_, i) => height * Math.sin((2 * Math.PI * 200 * i) / RATE),
  );
const peak = (s: Float32Array) => s.reduce((m, x) => Math.max(m, Math.abs(x)), 0);
const db = (a: Float32Array, b: Float32Array) => 20 * Math.log10(peak(a) / peak(b));

describe('VOICE_LEVELS', () => {
  it('names only voices StoryStage ships, and moves none by more than 3 dB', () => {
    const shipped = Object.values(BASE_VOICES).flatMap((v) => [...v.woman, ...v.man]);
    for (const [voice, amount] of Object.entries(VOICE_LEVELS)) {
      expect(shipped).toContain(voice);
      expect(Math.abs(amount)).toBeLessThanOrEqual(3);
    }
  });

  it('leaves Learn’s voices alone, so its recordings stay as they are', () => {
    const t = tone(0.9);
    expect(level(t, RATE, 'bf_emma')).toBe(t);
    expect(level(t, RATE, 'af_heart')).toBe(t);
    expect(level(t, RATE, undefined)).toBe(t);
    expect(level(t, RATE, 'constructor')).toBe(t);
  });
});

describe('level', () => {
  it.each(['bf_isabella', 'bm_george', 'bm_lewis'])('turns %s by its amount', (voice) => {
    const t = tone(0.4);
    expect(db(level(t, RATE, voice), t)).toBeCloseTo(VOICE_LEVELS[voice]!, 3);
  });

  it('comes in once, whether or not the preset changes the pitch', () => {
    const t = tone(0.4);
    const plain = { pitch: 1, formant: 1, speed: 1 };
    const big = { pitch: 0.8, formant: 0.8, speed: 0.9 };
    for (const shape of [plain, big]) {
      const without = changeVoice(t, RATE, shape);
      const out = changeVoice(t, RATE, { ...shape, base: 'bm_george' });
      expect(out.length).toBe(without.length);
      expect(db(out, without)).toBeCloseTo(VOICE_LEVELS.bm_george!, 3);
    }
  });

  it('never clips, and turns a loud moment down smoothly', () => {
    const t = tone(0.3, 1);
    for (let i = 12_000; i < 12_240; i++) t[i]! *= 3.5; // 10 ms, well over the top once turned up
    const out = level(t, RATE, 'bm_lewis');
    expect(peak(out)).toBeLessThanOrEqual(0.97);
    // Far from it nothing else is touched; near it, how far it's turned moves a little at a time.
    const gain = 10 ** (VOICE_LEVELS.bm_lewis! / 20);
    expect(out[6_030]!).toBeCloseTo(t[6_030]! * gain, 5);
    const turned = Array.from(t, (x, i) => (Math.abs(x) > 0.05 ? out[i]! / x : NaN));
    for (let i = 1; i < t.length; i++) {
      const step = Math.abs(turned[i]! - turned[i - 1]!);
      if (!Number.isNaN(step)) expect(step).toBeLessThan(0.02);
    }
  });
});
