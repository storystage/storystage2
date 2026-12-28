import { describe, expect, it } from 'vitest';
import type {
  AudioChunk,
  AudioCodecChoice,
  EncoderBackend,
  Frame,
  SessionConfig,
  FilmTarget,
} from './backend.ts';
import { ExportError, exportMp4, probeExport } from './export-mp4.ts';

/** A backend that records what it's given, with switches for what the "device" can do. */
function fakeBackend(
  can: {
    video?: boolean;
    audio?: AudioCodecChoice[];
    failOnFrame?: number;
    /** Bytes the encoder makes of each frame, and of the whole file. */
    frameBytes?: number;
    fileBytes?: number;
  } = {},
) {
  const log = {
    config: null as SessionConfig | null,
    frames: [] as number[],
    audio: [] as AudioChunk[],
    finished: false,
    cancelled: false,
  };
  const backend: EncoderBackend = {
    canEncodeVideo: async () => can.video ?? true,
    canEncodeAudio: async (codec) => (can.audio ?? ['aac']).includes(codec),
    open: async (config) => {
      log.config = config;
      return {
        addFrame: async (_frame: Frame, index: number) => {
          if (index === can.failOnFrame) throw new Error('encoder crashed');
          log.frames.push(index);
          await config.write?.(index * 10, new Uint8Array(10));
        },
        addAudio: async (chunk) => {
          log.audio.push(chunk);
        },
        bytes: () => log.frames.length * (can.frameBytes ?? 0),
        finish: async () => {
          log.finished = true;
          if (!config.write) return new ArrayBuffer(can.fileBytes ?? 8);
          // Its tables, back at the start.
          await config.write(0, new Uint8Array(4));
          return null;
        },
        cancel: async () => {
          log.cancelled = true;
        },
      };
    },
  };
  return { backend, log };
}

const rgba = (w = 1280, h = 720): Frame => ({
  kind: 'rgba',
  width: w,
  height: h,
  data: new Uint8ClampedArray(w * h * 4),
});
const error = async (p: Promise<unknown>) => {
  try {
    await p;
  } catch (e) {
    return e as ExportError;
  }
  throw new Error('expected an ExportError');
};

describe('exportMp4', () => {
  it('renders every frame in order at 1280×720, 30 fps by default, and reports progress', async () => {
    const { backend, log } = fakeBackend();
    const times: number[] = [];
    const progress: number[] = [];
    const result = await exportMp4({
      seconds: 2,
      backend,
      renderFrame: (_i, t) => {
        times.push(t);
        return rgba();
      },
      onProgress: (p) => progress.push(p.fraction),
    });
    expect(log.config).toMatchObject({ width: 1280, height: 720, fps: 30, audio: null });
    expect(log.frames).toEqual([...Array(60).keys()]);
    expect(times[1]).toBeCloseTo(1 / 30);
    expect(progress).toHaveLength(60);
    expect(progress.at(-1)).toBe(1);
    expect(progress.every((p, i) => i === 0 || p > progress[i - 1]!)).toBe(true);
    expect(result).toMatchObject({ videoCodec: 'avc', audioCodec: null, frames: 60, seconds: 2 });
    expect(log.finished).toBe(true);
  });

  it('adds the soundtrack in one-second chunks, all of it', async () => {
    const { backend, log } = fakeBackend();
    const sampleRate = 48_000;
    const left = new Float32Array(sampleRate * 2.5);
    const right = new Float32Array(sampleRate * 2.5);
    const result = await exportMp4({
      seconds: 2.5,
      backend,
      renderFrame: () => rgba(),
      audio: { channels: [left, right], sampleRate },
    });
    expect(result.audioCodec).toBe('aac');
    expect(log.config?.audio).toEqual({ codec: 'aac', channels: 2, sampleRate });
    expect(log.audio.map((c) => c.start)).toEqual([0, 1, 2]);
    expect(log.audio.reduce((n, c) => n + c.channels[0]!.length, 0)).toBe(left.length);
  });

  it('has each second of the sound made as the picture gets there, and the rest at the end', async () => {
    const { backend, log } = fakeBackend();
    const made: unknown[] = [];
    await exportMp4({
      seconds: 2,
      fps: 2,
      backend,
      renderFrame: (i) => (made.push(`frame ${i}`), rgba()),
      audio: {
        channels: 1,
        sampleRate: 100,
        length: 350,
        piece: (from, count) => (made.push([from, count]), [new Float32Array(count).fill(from)]),
      },
    });
    expect(made).toEqual([
      [0, 100],
      'frame 0',
      'frame 1',
      [100, 100],
      'frame 2',
      'frame 3',
      [200, 100],
      [300, 50],
    ]);
    expect(log.config?.audio).toEqual({ codec: 'aac', channels: 1, sampleRate: 100 });
    expect(log.audio.map((c) => [c.start, c.channels[0]![0]])).toEqual([
      [0, 0],
      [1, 100],
      [2, 200],
      [3, 300],
    ]);
  });

  it('refuses before drawing anything when the device has no H.264 encoder', async () => {
    const { backend, log } = fakeBackend({ video: false });
    let drawn = 0;
    const e = await error(exportMp4({ seconds: 1, backend, renderFrame: () => (drawn++, rgba()) }));
    expect(e.code).toBe('no_video_encoder');
    expect(e.message).toMatch(/can't make video files/);
    expect(drawn).toBe(0);
    expect(log.config).toBeNull();
  });

  it('refuses when there is sound but no AAC, unless another codec is allowed', async () => {
    const audio = { channels: [new Float32Array(48_000)], sampleRate: 48_000 };
    const noAac = fakeBackend({ audio: ['opus'] });
    expect(
      (
        await error(
          exportMp4({ seconds: 1, backend: noAac.backend, renderFrame: () => rgba(), audio }),
        )
      ).code,
    ).toBe('no_audio_encoder');
    const allowed = await exportMp4({
      seconds: 1,
      backend: noAac.backend,
      renderFrame: () => rgba(),
      audio,
      audioCodecs: ['aac', 'opus'],
    });
    expect(allowed.audioCodec).toBe('opus');
  });

  it('stops when cancelled, throws away the file, and says nothing was saved', async () => {
    const { backend, log } = fakeBackend();
    const abort = new AbortController();
    const e = await error(
      exportMp4({
        seconds: 2,
        backend,
        signal: abort.signal,
        renderFrame: (i) => {
          if (i === 10) abort.abort();
          return rgba();
        },
      }),
    );
    expect(e.code).toBe('cancelled');
    expect(e.message).toBe('Export stopped. Nothing was saved.');
    expect(log.cancelled).toBe(true);
    expect(log.finished).toBe(false);
    expect(log.frames.length).toBe(11);
  });

  it('refuses a frame of the wrong size, and an encoder that fails', async () => {
    const wrong = fakeBackend();
    const e1 = await error(
      exportMp4({
        seconds: 1,
        backend: wrong.backend,
        renderFrame: (i) => (i === 3 ? rgba(640, 360) : rgba()),
      }),
    );
    expect(e1.code).toBe('bad_frame');
    expect(e1.detail).toMatch(/frame 3 is 640×360/);
    expect(wrong.log.cancelled).toBe(true);
    const crash = fakeBackend({ failOnFrame: 5 });
    const e2 = await error(
      exportMp4({ seconds: 1, backend: crash.backend, renderFrame: () => rgba() }),
    );
    expect(e2.code).toBe('encode_failed');
    expect(e2.detail).toBe('encoder crashed');
    expect(crash.log.cancelled).toBe(true);
  });

  describe('written as it’s made (11.11)', () => {
    /** As the host gives one: its code says why. */
    const full = Object.assign(new Error('disk full'), { code: 'full' });

    function place(failAt = Infinity) {
      const calls: unknown[] = [];
      let writes = 0;
      const file: FilmTarget = {
        write: async (at, bytes) => {
          if (writes++ === failAt) throw full;
          calls.push([at, bytes.byteLength]);
        },
        discard: async () => void calls.push('discard'),
      };
      return { file, calls };
    }

    it('writes each piece where it goes, keeps nothing, and leaves finishing to the caller', async () => {
      const { backend } = fakeBackend();
      const { file, calls } = place();
      const result = await exportMp4({
        seconds: 0.1,
        backend,
        renderFrame: () => rgba(),
        file,
      });
      expect(calls).toEqual([
        [0, 10],
        [10, 10],
        [20, 10],
        [0, 4],
      ]);
      expect(result).toMatchObject({ bytes: null, size: 30, frames: 3 });
    });

    it('discards it, once, if the export is cancelled, fails or grows too big', async () => {
      const abort = new AbortController();
      const all = [
        { renderFrame: (i: number) => (i === 2 && abort.abort(), rgba()), signal: abort.signal },
        { renderFrame: () => rgba(1, 1) },
        { renderFrame: () => rgba(), maxBytes: 5 },
        { renderFrame: () => rgba(), backend: fakeBackend({ video: false }).backend },
      ];
      const codes = [];
      for (const options of all) {
        const { file, calls } = place();
        const e = await error(
          exportMp4({ seconds: 1, backend: fakeBackend().backend, file, ...options }),
        );
        codes.push(e.code);
        expect(calls.filter((c) => typeof c === 'string')).toEqual(['discard']);
      }
      expect(codes).toEqual(['cancelled', 'bad_frame', 'too_big', 'no_video_encoder']);
    });

    it('stops as soon as a piece can’t be written, and says so', async () => {
      const { backend, log } = fakeBackend();
      const { file, calls } = place(2);
      const e = await error(exportMp4({ seconds: 1, backend, renderFrame: () => rgba(), file }));
      expect(e.code).toBe('not_written');
      expect(e.detail).toContain('disk full');
      // So the studio can say what to do about it.
      expect(e.cause).toBe(full);
      expect(log.frames).toHaveLength(3);
      expect(calls).toEqual([[0, 10], [10, 10], 'discard']);
    });
  });

  it('uses plain words in every message', () => {
    for (const code of [
      'no_video_encoder',
      'no_audio_encoder',
      'bad_frame',
      'cancelled',
      'encode_failed',
      'not_written',
    ] as const) {
      const m = new ExportError(code).message;
      for (const word of ['codec', 'H.264', 'WebCodecs', 'encoder', 'API'])
        expect(m).not.toContain(word);
    }
  });
});

describe('a file that grows too big to save', () => {
  const MB = 1024 * 1024;

  it('stops the export as soon as it does, in plain words, and keeps nothing', async () => {
    const { backend, log } = fakeBackend({ frameBytes: MB });
    // 2 MB is kept back for the file's own tables.
    const e = await error(
      exportMp4({ seconds: 2, backend, renderFrame: () => rgba(), maxBytes: 12 * MB }),
    );
    expect(e.code).toBe('too_big');
    expect(e.message).toMatch(/too big to save.*Choose a smaller picture size/);
    expect(log.frames).toHaveLength(11);
    expect([log.cancelled, log.finished]).toEqual([true, false]);
  });

  it('counts what the encoder was still holding at the end', async () => {
    const { backend } = fakeBackend({ fileBytes: 3 * MB });
    const run = (maxBytes: number) =>
      exportMp4({ seconds: 0.1, backend, renderFrame: () => rgba(), maxBytes });
    expect((await error(run(3 * MB - 1))).code).toBe('too_big');
    expect((await run(3 * MB)).bytes.byteLength).toBe(3 * MB);
  });

  it('lets the encoder go when the drawing stops it, keeping the reason', async () => {
    const { backend, log } = fakeBackend();
    const e = await error(
      exportMp4({
        seconds: 1,
        backend,
        renderFrame: () => Promise.reject(new ExportError('bad_frame', 'small', 'Choose 1080p.')),
      }),
    );
    expect([e.code, e.message]).toEqual(['bad_frame', 'Choose 1080p.']);
    expect([log.cancelled, log.finished]).toEqual([true, false]);
  });

  it('has no limit unless it’s given one', async () => {
    const { backend } = fakeBackend({ frameBytes: 1024 * MB });
    const { frames } = await exportMp4({ seconds: 1, backend, renderFrame: () => rgba() });
    expect(frames).toBe(30);
  });
});

describe('probeExport', () => {
  it('reports what the device can make', async () => {
    const { backend } = fakeBackend({ audio: [] });
    expect(await probeExport({ backend, audio: { channels: 2, sampleRate: 48_000 } })).toEqual({
      video: true,
      audioCodec: null,
    });
  });
});
