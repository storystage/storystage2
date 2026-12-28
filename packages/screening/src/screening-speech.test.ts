import type { FilmVoices, SpokenLine } from '@storystage/export';
import { sceneId } from '@storystage/production';
import { micros } from '@storystage/story-api';
import { describe, expect, it, vi } from 'vitest';
import { ScreeningSpeech, type SpeechOut } from './screening-speech.ts';

// The rough cut speaks its lines as the export does (the owner's choice of 29 Nov 2026): each
// voiced line at its start on the film's clock, cut where the next starts or its scene ends.

const S1 = sceneId('s1');
const line = (start: number, seconds: number, text = `Line at ${start}`): SpokenLine => ({
  scene: S1,
  object: 'owl',
  text,
  kind: 'caption',
  start: micros(start),
  duration: micros(seconds),
});

/** Voices at 10 samples a second, so lengths are easy: each line as long as its block. */
function voices(lengths: Record<string, number | undefined> = {}) {
  const prepared: unknown[][] = [];
  const v: FilmVoices = {
    sampleRate: 10,
    prepare: async (lines) => void prepared.push([...lines]),
    sound: (l) => {
      const seconds = l.text in lengths ? lengths[l.text] : l.seconds;
      return seconds === undefined ? undefined : new Float32Array(Math.round(seconds * 10));
    },
  };
  return { voices: v, prepared };
}

/** A fake context, at `now` seconds, recording what's scheduled on each gain and source. */
function out(now = 100) {
  const log: unknown[][] = [];
  const speech = { gain: param('speech'), connect: () => null, disconnect: () => undefined };
  function param(name: string) {
    return {
      value: 1,
      setValueAtTime: (v: number, t: number) => void log.push([name, 'set', v, r(t)]),
      linearRampToValueAtTime: (v: number, t: number) => void log.push([name, 'ramp', v, r(t)]),
      cancelScheduledValues: (t: number) => void log.push([name, 'cancel', r(t)]),
    };
  }
  const r = (t: number) => Math.round(t * 1000) / 1000;
  let n = 0;
  const o: SpeechOut = {
    context: {
      currentTime: now,
      createBuffer: (_c: number, length: number, rate: number) => ({
        copyToChannel: () => void log.push(['buffer', length, rate]),
      }),
      createGain: () => ({
        gain: param(`gain${n}`),
        connect: (to: unknown) => void log.push([`gain${n}`, 'to', to === speech ? 'speech' : to]),
        disconnect: () => undefined,
      }),
      createBufferSource: () => {
        const id = ++n;
        return {
          buffer: null,
          loop: false,
          loopStart: 0,
          loopEnd: 0,
          playbackRate: param('rate'),
          onended: null,
          connect: () => null,
          disconnect: () => undefined,
          start: (when = 0, offset = 0) =>
            void log.push([`source${id}`, 'start', r(when), r(offset)]),
          stop: (when = 0) => void log.push([`source${id}`, 'stop', r(when)]),
        };
      },
    } as unknown as SpeechOut['context'],
    track: (t) => {
      if (t !== 'speech') throw new Error(`Speech plays on Speech, not ${t}.`);
      return speech;
    },
  };
  return { out: o, log };
}

const speechOf = (o: SpeechOut, v: FilmVoices, lines: readonly SpokenLine[]) =>
  new ScreeningSpeech({ out: o, voices: v, lines });

const starts = (log: readonly unknown[][]) =>
  log.filter((e) => e[1] === 'start' || e[1] === 'stop').map((e) => [e[0], e[1], ...e.slice(2)]);

describe('ScreeningSpeech', () => {
  it('has the film’s lines made, as the export does', async () => {
    const v = voices();
    const o = out();
    await speechOf(o.out, v.voices, [line(1, 2), line(4, 1)]).prepare();
    expect(v.prepared).toEqual([
      [
        { scene: S1, object: 'owl', text: 'Line at 1', seconds: 2 },
        { scene: S1, object: 'owl', text: 'Line at 4', seconds: 1 },
      ],
    ]);
  });

  it('says how many lines are made, once the wait is long enough to see', async () => {
    vi.useFakeTimers();
    try {
      const kept = new Set<string>();
      let tell = () => {};
      let done = () => {};
      const v: FilmVoices = {
        sampleRate: 10,
        prepare: () => new Promise((r) => (done = r)),
        sound: (l) => (kept.has(l.text) ? new Float32Array(1) : undefined),
        subscribe: (l) => ((tell = l), () => (tell = () => {})),
      };
      const told: unknown[] = [];
      const speech = speechOf(out().out, v, [line(1, 2), line(4, 1)]);
      const making = speech.prepare((m) => told.push(m));
      vi.advanceTimersByTime(299);
      expect(told).toEqual([]);
      vi.advanceTimersByTime(1);
      expect(told).toEqual([{ made: 0, of: 2 }]);
      kept.add('Line at 1');
      tell();
      expect(told.at(-1)).toEqual({ made: 1, of: 2 });
      kept.add('Line at 4');
      tell();
      expect(told).toHaveLength(2);
      done();
      await making;
      // Made already: nothing to say.
      const again = speech.prepare((m) => told.push(m));
      done();
      await again;
      vi.advanceTimersByTime(1000);
      expect(told).toHaveLength(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it('says each voiced line at its start, on Speech, cut where the next starts', () => {
    const v = voices({ 'Line at 1': 3 });
    const o = out(100);
    const speech = speechOf(o.out, v.voices, [line(1, 3), line(2.5, 1)]);
    speech.from(0);
    expect(starts(o.log)).toEqual([
      // The first is cut at 2.5 s, where the second starts.
      ['source1', 'start', 101, 0],
      ['source1', 'stop', 102.5],
      ['source2', 'start', 102.5, 0],
      ['source2', 'stop', 103.5],
    ]);
    expect(o.log).toContainEqual(['gain1', 'to', 'speech']);
    // A cut line fades out over its last 10 ms, as the export's does; a whole one doesn't.
    expect(o.log).toContainEqual(['gain1', 'ramp', 0, 102.5]);
    expect(o.log.filter((e) => e[0] === 'gain2' && e[1] === 'ramp')).toEqual([]);
  });

  it('gives the lines heard, for the music to go down under, and leaves silent ones out', () => {
    const v = voices({ 'Line at 1': 3, 'Line at 6': undefined, 'Line at 8': 0.5 });
    const speech = speechOf(out().out, v.voices, [
      line(1, 3),
      line(2.5, 1),
      line(6, 1),
      line(8, 2),
    ]);
    expect(speech.heard()).toEqual([
      { scene: S1, start: micros(1), end: micros(2.5) },
      { scene: S1, start: micros(2.5), end: micros(3.5) },
      // Its sound is shorter than its block: heard for as long as it sounds.
      { scene: S1, start: micros(8), end: micros(8.5) },
    ]);
  });

  it('from part-way through a line, says the rest of it, fading in', () => {
    const v = voices();
    const o = out(100);
    const speech = speechOf(o.out, v.voices, [line(1, 2), line(5, 1)]);
    speech.from(micros(2));
    expect(starts(o.log)).toEqual([
      ['source1', 'start', 100, 1],
      ['source1', 'stop', 101],
      ['source2', 'start', 103, 0],
      ['source2', 'stop', 104],
    ]);
    expect(o.log).toContainEqual(['gain1', 'set', 0, 100]);
    expect(o.log).toContainEqual(['gain1', 'ramp', 1, 100.01]);
    // A line over by then isn't said.
    const later = out(100);
    speechOf(later.out, v.voices, [line(1, 2)]).from(micros(3));
    expect(starts(later.log)).toEqual([]);
  });

  it('makes each line’s buffer once, however often it’s said again', () => {
    // The line cache keeps a line's sound, so it gives the same one each time.
    const kept = new Map<string, Float32Array>();
    const v: FilmVoices = {
      sampleRate: 10,
      prepare: async () => undefined,
      sound: (l) => {
        if (!kept.has(l.text)) kept.set(l.text, new Float32Array(Math.round(l.seconds * 10)));
        return kept.get(l.text);
      },
    };
    const o = out(100);
    const speech = speechOf(o.out, v, [line(1, 2), line(5, 1)]);
    speech.from(0);
    speech.from(micros(2));
    speech.from(0);
    expect(o.log.filter((e) => e[0] === 'buffer')).toEqual([
      ['buffer', 20, 10],
      ['buffer', 10, 10],
    ]);
    expect(starts(o.log).filter((e) => e[1] === 'start')).toHaveLength(6);
  });

  it('stops what it’s saying over 10 ms, before saying it again from elsewhere', () => {
    const v = voices();
    const o = out(100);
    const speech = speechOf(o.out, v.voices, [line(1, 2)]);
    speech.from(0);
    o.log.splice(0);
    speech.stop();
    expect(o.log).toContainEqual(['gain1', 'cancel', 100]);
    expect(o.log).toContainEqual(['gain1', 'ramp', 0, 100.01]);
    expect(o.log).toContainEqual(['source1', 'stop', 100.01]);
    o.log.splice(0);
    speech.stop();
    expect(o.log).toEqual([]);
  });

  it('follows a film played live: says each new line once, cutting the one before', () => {
    const v = voices();
    const o = out(100);
    const speech = speechOf(o.out, v.voices, [line(9, 1, 'Measured, never said')]);
    const first = line(1, 3);
    speech.follow([first], null);
    expect(starts(o.log)).toEqual([]);
    speech.from(0);
    expect(starts(o.log)).toEqual(
      [
        ['source1', 'start', 101, 0],
        ['source1', 'stop', 104],
      ].map((e) => [e[0], e[1], ...e.slice(2)]),
    );
    o.log.splice(0);
    // At 1.5 s a click starts another line, at 2 s: the first is cut there, over 10 ms.
    speech.follow([first, line(2, 1)], micros(1.5));
    expect(o.log).toContainEqual(['source1', 'stop', 100.5]);
    expect(o.log).toContainEqual(['gain1', 'ramp', 0, 100.5]);
    expect(starts(o.log).filter((e) => e[1] === 'start')).toEqual([['source2', 'start', 100.5, 0]]);
    o.log.splice(0);
    speech.follow([first, line(2, 1)], micros(1.6));
    expect(o.log).toEqual([]);
  });

  it('stops a line where a click ends its scene', () => {
    const v = voices();
    const o = out(100);
    const speech = speechOf(o.out, v.voices, []);
    speech.follow([line(1, 3)], micros(1));
    o.log.splice(0);
    speech.follow([line(1, 1)], micros(2));
    expect(o.log).toContainEqual(['gain1', 'ramp', 0, 100.01]);
    expect(starts(o.log)).toEqual([['source1', 'stop', 100.01]]);
  });
});
