import { describe, expect, it } from 'vitest';
import { report, tune, type Run } from './film.ts';

describe('the test film’s tune', () => {
  it('is one channel of the film’s length, loud enough to hear and never clipped', () => {
    const t = tune(2, 48_000);
    expect(t.length).toBe(96_000);
    const peak = t.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
    expect(peak).toBeGreaterThan(0.25);
    expect(peak).toBeLessThanOrEqual(0.35);
  });

  it('sounds from the start, so the check of the first half second hears it', () => {
    const t = tune(1, 48_000).subarray(0, 24_000);
    expect(t.reduce((m, v) => Math.max(m, Math.abs(v)), 0)).toBeGreaterThan(0.2);
  });
});

const run: Run = {
  seconds: 30,
  ms: 41_200,
  ourEncoder: true,
  bytes: 3_400_000,
  video: { width: 1280, height: 720, frames: 900 },
  audio: { codec: 'aac', channels: 1, sampleRate: 48_000, seconds: 30, peak: 0.3 },
  memoryMb: { before: 40, highest: 180 },
};

describe('the report', () => {
  it('says first whether the film has sound, and who made it', () => {
    const lines = report(run);
    expect(lines[0]).toBe('Passed: the 30-second film has sound.');
    expect(lines).toContain(
      "The sound was made by StoryStage's own encoder, as this browser has none of its own.",
    );
  });

  it('gives the time, the size and memory in plain words', () => {
    const lines = report(run);
    expect(lines).toContain('It took 41.2 s (0.73× real time).');
    expect(lines).toContain('The file is 3.4 MB: video 1280 × 720, 900 frames; sound AAC, 30.0 s.');
    expect(lines).toContain('Memory used by the page: 40 MB before, 180 MB at most.');
    expect(lines).toContain(
      'Sound checked: the loudest point in the first half second is 0.30 (silence is 0).',
    );
  });

  it('names the browser’s own encoder when it made the sound', () => {
    expect(report({ ...run, ourEncoder: false })).toContain(
      "The sound was made by this browser's own encoder.",
    );
  });

  it('says when the sound can’t be checked here, or memory isn’t reported', () => {
    const lines = report({ ...run, audio: { ...run.audio!, peak: null }, memoryMb: null });
    expect(lines[0]).toBe('Passed: the 30-second film has sound.');
    expect(lines).toContain(
      "This browser can't play AAC back to check it: play the film below and listen.",
    );
    expect(lines).toContain("Memory: this browser doesn't report it.");
  });

  it('fails a film with no sound track, a silent one, or one cut short', () => {
    expect(report({ ...run, audio: null })[0]).toBe(
      'Failed: the 30-second film has no sound track.',
    );
    expect(report({ ...run, audio: { ...run.audio!, peak: 0 } })[0]).toBe(
      'Failed: the 30-second film’s sound is silent.',
    );
    expect(report({ ...run, audio: { ...run.audio!, seconds: 12 } })[0]).toBe(
      'Failed: the 30-second film’s sound is 12.0 s long.',
    );
  });

  it('gives a long film’s length in minutes', () => {
    expect(report({ ...run, seconds: 300, audio: { ...run.audio!, seconds: 300 } })[0]).toBe(
      'Passed: the 5-minute film has sound.',
    );
  });
});
