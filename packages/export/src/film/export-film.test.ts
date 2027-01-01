import { nodeId, type ListenerDecl, type Statement } from '@storystage/ast';
import {
  exampleProduction,
  withFilmKind,
  withSceneMusic,
  withSound,
  type FilmPicture,
  type Production,
} from '@storystage/production';
import {
  inMemoryPorts,
  serve,
  type FromRuntime,
  type Port,
  type Timers,
  type ToRuntime,
} from '@storystage/runtime';
import type { Stage } from '@storystage/stage';
import { FakeStage } from '@storystage/stage/testing';
import { measure } from '@storystage/playback';
import {
  STORY_LIBRARY,
  micros,
  objectId,
  type BackstageId,
  type SceneObjectSetup,
} from '@storystage/story-api';
import { describe, expect, it, vi } from 'vitest';
import type {
  AudioChunk,
  EncoderBackend,
  FilmTarget,
  Frame,
  SessionConfig,
} from '../encoder/backend.ts';
import { ExportError } from '../encoder/export-mp4.ts';
import {
  FilmRefused,
  distributionProblems,
  exportFilm,
  heardIn,
  measureForExport,
  type ExportFilmOptions,
  type ExportProgress,
  type FilmModel,
} from './export-film.ts';
import { usedModels } from './credits.ts';
import type { FramePart } from './overlay.ts';
import { FILM_FILE_LIMIT, LONGEST_4K, longestFilm } from './size.ts';
import type { FilmSounds } from './mix.ts';
import type { FilmVoices, VoicedLine } from './soundtrack.ts';

const settle = async () => {
  for (let i = 0; i < 50; i++) await Promise.resolve();
};

/** A frame that isn't checked for its size, so no test makes 33 MB of pixels for one. */
/** A stage whose pictures say they're this size; a real 4K one is 33 MB a frame. */
const drawnAt = (stage: Stage, width: number, height: number): Stage => {
  stage.renderFrame = async () => ({ width, height, data: new Uint8ClampedArray(4) });
  return stage;
};

const BLANK_4K = {
  frame: (): Frame => ({ kind: 'canvas', canvas: {} as OffscreenCanvas }),
};

/** A backend that keeps nothing but counts: what the "device" encodes. */
function backend(canAudio = true) {
  const log = {
    config: null as SessionConfig | null,
    frames: 0,
    opened: 0,
    cancelled: false,
    audio: [] as AudioChunk[],
  };
  const b: EncoderBackend = {
    canEncodeVideo: async () => true,
    canEncodeAudio: async () => canAudio,
    open: async (config) => {
      log.config = config;
      log.opened++;
      return {
        addFrame: async () => {
          log.frames++;
        },
        addAudio: async (chunk) => {
          log.audio.push(chunk);
        },
        finish: async () => new ArrayBuffer(8),
        cancel: async () => {
          log.cancelled = true;
        },
      };
    },
  };
  return { backend: b, log };
}

const PENGUIN: FilmModel = {
  id: 'example/Flyer/penguin' as BackstageId,
  section: 'cast',
  licence: 'CC0-1.0',
  credit: 'Penguin by Kenney (CC0)',
  origin: 'shipped',
  displayName: 'Penguin',
};

function setup(over: Partial<ExportFilmOptions> = {}, model: FilmModel = PENGUIN, canAudio = true) {
  let started = 0;
  let ended = 0;
  const parts: FramePart[] = [];
  const encoder = backend(canAudio);
  const options: ExportFilmOptions = {
    production: exampleProduction(),
    find: (id) => (id === model.id ? model : undefined),
    stage: new FakeStage(),
    startWorker: () => {
      started++;
      const { main, worker } = inMemoryPorts();
      const timers: Timers = { now: () => 0, every: () => () => undefined };
      serve(worker, STORY_LIBRARY, timers);
      const port: Port<ToRuntime, FromRuntime> = main;
      return { port, terminate: () => ended++ };
    },
    seed: 1,
    compositor: (size) => {
      // One frame-sized buffer, reused: the encoder checks every frame is the film's size.
      const frame: Frame = {
        kind: 'rgba',
        width: size.width,
        height: size.height,
        data: new Uint8ClampedArray(size.width * size.height * 4),
      };
      return {
        frame: (part) => {
          parts.push(part);
          return frame;
        },
      };
    },
    backend: encoder.backend,
    ...over,
  };
  return { options, parts, encoder, workers: () => ({ started, ended }) };
}

describe('exportFilm', () => {
  it('keeps the screen on while it runs, and lets go however it ends', async () => {
    await settle();
    let held = 0;
    const request = async () => {
      held++;
      return { released: false, release: async () => void held-- };
    };
    vi.stubGlobal('navigator', { wakeLock: { request } });
    vi.stubGlobal('document', Object.assign(new EventTarget(), { visibilityState: 'visible' }));
    try {
      const during: number[] = [];
      const onProgress = () => void during.push(held);
      await exportFilm(setup({ onProgress }).options);
      expect(new Set(during)).toEqual(new Set([1]));
      expect(held).toBe(0);
      const stop = new AbortController();
      const stopped = setup({ signal: stop.signal, onProgress: () => stop.abort() });
      await expect(exportFilm(stopped.options)).rejects.toThrow();
      expect(held).toBe(0);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('holds a lock while it runs, and lets go when it ends, is stopped or fails', async () => {
    await settle();
    let held = 0;
    const request = async (_name: string, hold: () => Promise<void>) => {
      held++;
      await hold();
      held--;
    };
    vi.stubGlobal('navigator', { locks: { request } });
    try {
      const during: number[] = [];
      await exportFilm(setup({ onProgress: () => void during.push(held) }).options);
      await settle();
      expect(new Set(during)).toEqual(new Set([1]));
      expect(held).toBe(0);
      const stop = new AbortController();
      const stopped = setup({
        signal: stop.signal,
        onProgress: () => {
          during.push(held);
          stop.abort();
        },
      });
      await expect(exportFilm(stopped.options)).rejects.toThrow();
      await settle();
      const failing = setup({
        onProgress: () => {
          during.push(held);
          throw new Error('It broke');
        },
      });
      await expect(exportFilm(failing.options)).rejects.toThrow('Something went wrong');
      await settle();
      expect(new Set(during)).toEqual(new Set([1]));
      expect(held).toBe(0);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('draws the title card, the film and the credits, frame by frame at 30 a second', async () => {
    await settle();
    const { options, parts, encoder, workers } = setup();
    const film = await exportFilm(options);
    expect(encoder.log.frames).toBe(parts.length);
    expect(parts.length).toBe(Math.round(film.seconds * 30));
    const kinds = parts.map((p) => p.kind);
    expect(kinds.slice(0, 120).every((k) => k === 'title')).toBe(true);
    expect(kinds[120]).toBe('film');
    expect(kinds.at(-1)).toBe('credits');
    // In order: title, then film, then credits, never back.
    const order = kinds.filter((k, i) => k !== kinds[i - 1]);
    expect(order).toEqual(['title', 'film', 'credits']);
    expect(workers().ended).toBe(workers().started);
  });

  it('starts with the film when the title card is off', async () => {
    await settle();
    const { options, parts } = setup({ titleCard: false });
    await exportFilm(options);
    expect(parts[0]!.kind).toBe('film');
  });

  it('puts the captions on the picture and in the files, timed from the film start', async () => {
    await settle();
    const { options, parts } = setup();
    const film = await exportFilm(options);
    const withWords = parts.filter((p) => p.kind === 'film' && p.captions.length > 0);
    expect(withWords.length).toBeGreaterThan(0);
    expect(withWords[0]).toMatchObject({ captions: [{ text: 'PIP: Oh no, the ice is moving!' }] });
    expect(film.vtt).toContain('00:00:04.000 --> ');
    expect(film.vtt).toContain('PIP: Oh no, the ice is moving!');
    expect(film.srt).toContain('00:00:04,000 --> ');
  });

  it('leaves the captions off the picture when asked, and still writes the files', async () => {
    await settle();
    const { options, parts } = setup({ captionsOnPicture: false });
    const film = await exportFilm(options);
    expect(parts.some((p) => p.kind === 'film' && p.captions.length > 0)).toBe(false);
    expect(film.vtt).toContain('PIP: Oh no, the ice is moving!');
  });

  it('makes 720p by default, and 1080p when asked', async () => {
    await settle();
    const small = setup();
    await exportFilm(small.options);
    expect(small.encoder.log.config).toMatchObject({ width: 1280, height: 720, fps: 30 });
    const big = setup({ resolution: '1080p' });
    await exportFilm(big.options);
    expect(big.encoder.log.config).toMatchObject({ width: 1920, height: 1080 });
  });

  it('makes 4K at a steady bitrate, within the size a file can be', async () => {
    await settle();
    const { options, encoder } = setup({ resolution: '4k', compositor: () => BLANK_4K });
    drawnAt(options.stage, 3840, 2160);
    await exportFilm(options);
    expect(encoder.log.config).toMatchObject({ width: 3840, height: 2160, steadyBitrate: true });
    const small = setup();
    await exportFilm(small.options);
    expect(small.encoder.log.config).not.toHaveProperty('steadyBitrate');
  });

  it.each([
    ['while it’s measured', 1],
    ['only while it’s drawn', 2],
  ])(
    'refuses, and never saves a film that stops, when the stage breaks %s (S4)',
    async (_, run) => {
      const { options, encoder } = setup();
      const stage = new FakeStage();
      const schedule = stage.schedule.bind(stage);
      const load = stage.load.bind(stage);
      let loads = 0;
      stage.load = async (...args) => {
        loads++;
        await load(...args);
      };
      // The example has three scenes, so the drawing's first load is the fourth.
      stage.schedule = (commands) => {
        if (loads > (run - 1) * 3 && commands.some((c) => c.kind === 'say'))
          throw new TypeError('Cannot read the shot.');
        schedule(commands);
      };
      vi.stubGlobal('reportError', vi.fn());
      const refused = await exportFilm({ ...options, stage }).catch((e: unknown) => e);
      vi.unstubAllGlobals();
      expect(refused).toBeInstanceOf(FilmRefused);
      expect((refused as FilmRefused).reasons[0]).toMatch(/went wrong inside StoryStage/);
      // For the self-test's report, which gives its kind and place.
      expect((refused as FilmRefused).cause).toBeInstanceOf(TypeError);
      expect(encoder.log.cancelled).toBe(run === 2);
    },
  );

  it('refuses a film too long for 4K before drawing it, and makes it at 1080p', async () => {
    await settle();
    // Its credits count too: 3 seconds for every 12 names.
    const p = exampleProduction();
    const names = Array.from({ length: 600 }, (_, i) => `Learner ${i}`);
    const production = {
      ...p,
      manifest: { ...p.manifest, ownCredits: { above: [{ heading: 'By', names }], below: [] } },
    };
    const { options, encoder } = setup({ production, resolution: '4k' });
    const refused = await exportFilm(options).catch((e: unknown) => e);
    expect(refused).toBeInstanceOf(FilmRefused);
    expect((refused as FilmRefused).reasons[0]).toMatch(
      /too long for 4K\. A 4K film can be up to 2 and a half minutes.*Choose 1080p/,
    );
    expect(encoder.log.opened).toBe(0);
    expect(LONGEST_4K).toBe(150);
  });

  it('stops when the file grows past what can be saved: 4K always, other sizes when told', async () => {
    await settle();
    const grown = async (over: Partial<ExportFilmOptions>, bytes: number) => {
      const { options } = setup({ compositor: () => BLANK_4K, ...over });
      drawnAt(options.stage, 3840, 2160);
      const own = options.backend!;
      const e = await exportFilm({
        ...options,
        backend: { ...own, open: async (c) => ({ ...(await own.open(c)), bytes: () => bytes }) },
      }).catch((e: unknown) => e);
      return e instanceof ExportError ? e.code : 'made';
    };
    expect(await grown({ resolution: '4k' }, FILM_FILE_LIMIT)).toBe('too_big');
    expect(await grown({ resolution: '1080p' }, FILM_FILE_LIMIT)).toBe('made');
    expect(await grown({ resolution: '1080p', maxBytes: 1e8 }, 1e8)).toBe('too_big');
  });

  it('says to shorten a film too big at 720p, as there’s no smaller size', async () => {
    await settle();
    const { options } = setup();
    const own = options.backend!;
    const e = await exportFilm({
      ...options,
      maxBytes: 1e6,
      backend: { ...own, open: async (c) => ({ ...(await own.open(c)), bytes: () => 1e6 }) },
    }).catch((err: unknown) => err);
    expect((e as Error).message).toMatch(/grew too big to save.*Make the film shorter/);
  });

  it('stops when the graphics card draws 4K smaller than it was asked to', async () => {
    await settle();
    const { options, encoder } = setup({ resolution: '4k', compositor: () => BLANK_4K });
    drawnAt(options.stage, 2048, 1152);
    const e = await exportFilm(options).catch((err: unknown) => err);
    expect((e as Error).message).toMatch(
      /couldn’t make the film in 4K, so the export stopped.*Choose 1080p/,
    );
    expect(encoder.log.cancelled).toBe(true);
  });

  it('names the files after the title', async () => {
    await settle();
    const p = exampleProduction();
    const { options } = setup({
      production: { ...p, manifest: { ...p.manifest, title: 'Pip: the "Lost" Penguin?' } },
    });
    expect((await exportFilm(options)).name).toBe('Pip the Lost Penguin');
  });

  it('refuses before it starts when a model may not leave the school, naming it', async () => {
    await settle();
    const { options, encoder, workers } = setup({}, { ...PENGUIN, licence: 'CC-BY-NC-4.0' });
    const refused = await exportFilm(options).catch((e: unknown) => e);
    expect(refused).toBeInstanceOf(FilmRefused);
    expect((refused as FilmRefused).reasons[0]).toMatch(
      /Penguin may only be used for non-commercial work/,
    );
    expect(encoder.log.opened).toBe(0);
    expect(workers().started).toBe(0);
  });

  it('says where to set a model’s licence, when the film’s own item offers it', async () => {
    await settle();
    const unsure = { ...PENGUIN, licence: 'not-sure' as const };
    const reasons = async (settableModels?: ReadonlySet<string>) => {
      const { options, workers } = setup(settableModels ? { settableModels } : {}, unsure);
      const refused = await exportFilm(options).catch((e: unknown) => e);
      expect(refused).toBeInstanceOf(FilmRefused);
      expect(workers().started).toBe(0);
      return (refused as FilmRefused).reasons;
    };
    expect((await reasons(new Set([PENGUIN.id])))[0]).toBe(
      'We don’t know where Penguin came from, so this film can’t be shared outside school. If you find out, choose Where the models came from in the Film menu, then export again.',
    );
    // A class model, or a read-only film: the words that were there before.
    const before = await reasons();
    expect(before[0]).not.toMatch(/Film menu/);
    expect(await reasons(new Set(['class/Prop/another']))).toEqual(before);
  });

  it('keeps a non-commercial model’s words, even where its licence can be set', () => {
    const p = exampleProduction();
    const [reason] = distributionProblems(
      p,
      () => ({ ...PENGUIN, licence: 'CC-BY-NC-4.0' }),
      new Set(usedModels(p)),
    );
    expect(reason).toMatch(/Penguin may only be used for non-commercial work/);
  });

  it('refuses a film that stops with an error, in plain words', async () => {
    await settle();
    const p = exampleProduction();
    const [first, ...rest] = p.program.types;
    const method = first!.methods[0]!;
    const bad = {
      ...method,
      body: [
        {
          id: 'badbad',
          kind: 'call',
          target: {
            id: 'badtgt',
            kind: 'fieldRef',
            target: { id: 'badslf', kind: 'this' },
            field: 'scene1p',
          },
          callee: { kind: 'story', name: 'say' },
          args: { text: { id: 'badnum', kind: 'number', value: 3 } },
          details: {},
        },
      ],
    } as unknown as typeof method;
    const broken: Production = {
      ...p,
      program: { ...p.program, types: [{ ...first!, methods: [bad] }, ...rest] },
    };
    const { options, encoder } = setup({ production: broken });
    const refused = await exportFilm(options).catch((e: unknown) => e);
    expect(refused).toBeInstanceOf(FilmRefused);
    expect((refused as FilmRefused).reasons[0]).toMatch(/can’t use/);
    expect(encoder.log.opened).toBe(0);
  });

  it('stops at once when cancelled, keeps nothing, and ends its workers', async () => {
    await settle();
    const controller = new AbortController();
    const { options, workers } = setup({
      signal: controller.signal,
      onProgress: (p) => {
        if (p.step === 'frames' && p.fraction > 0.2) controller.abort();
      },
    });
    const stopped = await exportFilm(options).catch((e: unknown) => e);
    expect(stopped).toBeInstanceOf(ExportError);
    expect((stopped as ExportError).code).toBe('cancelled');
    expect(workers().ended).toBe(workers().started);
  });

  it('reports progress in three steps: frames, credits, then saving', async () => {
    await settle();
    const seen: ExportProgress[] = [];
    const { options } = setup({ onProgress: (p) => seen.push(p) });
    await exportFilm(options);
    const steps = seen.map((p) => p.step).filter((s, i, all) => s !== all[i - 1]);
    expect(steps).toEqual(['frames', 'credits', 'saving']);
    expect(seen.at(-1)!.fraction).toBe(1);
  });

  describe('written to the disk as it’s made (11.11)', () => {
    const place = () => {
      const calls: string[] = [];
      const file: FilmTarget = {
        write: async () => void calls.push('write'),
        discard: async () => void calls.push('discard'),
      };
      return { file, calls };
    };

    it('gives the film’s file to the encoder, and leaves it for the caller to finish', async () => {
      await settle();
      const { file, calls } = place();
      const { options, encoder } = setup({ file });
      const film = await exportFilm(options);
      await encoder.log.config!.write!(0, new Uint8Array(4));
      expect(calls).toEqual(['write']);
      expect(film.srt).not.toBe('');
    });

    it('may be 15 minutes long, not 10', () => {
      expect(longestFilm({ toDisk: true })).toBe(micros(900));
      expect(longestFilm({ toDisk: false })).toBe(micros(600));
      expect(longestFilm({ toDisk: true }, '1080p')).toBe(micros(900));
      expect(longestFilm({ toDisk: true, computer: 'mac' }, '1080p')).toBe(micros(900));
      // On a Chromebook, 10 until a real one passes there (S1, 29 Dec), then 15 at 720p alone.
      for (const resolution of ['720p', '1080p'] as const)
        expect(longestFilm({ toDisk: true, computer: 'chromebook' }, resolution)).toBe(micros(600));
      // In the Windows app 15, at either size: real ones were made there (31 Dec).
      for (const resolution of ['720p', '1080p'] as const)
        expect(longestFilm({ toDisk: true, computer: 'windowsApp' }, resolution)).toBe(micros(900));
    });

    it('discards the file once, whatever stops it', async () => {
      await settle();
      const abort = new AbortController();
      const stops: Partial<ExportFilmOptions>[] = [
        // Refused before anything is drawn.
        { resolution: '4k', limit: micros(200), production: neverEnding() },
        { signal: abort.signal, onProgress: () => abort.abort() },
      ];
      for (const over of stops) {
        const { file, calls } = place();
        await expect(exportFilm(setup({ ...over, file }).options)).rejects.toThrow();
        expect(calls).toEqual(['discard']);
      }
    });
  });

  it('stops at the length cap and says so', async () => {
    await settle();
    const { options } = setup({ limit: micros(1) });
    const film = await exportFilm(options);
    expect(film.capped).toBe(true);
  });

  it('has every scene in the film, where one waits for a click with a timer going (#1293)', async () => {
    await settle();
    const p = exampleProduction();
    const [type1, ...types] = p.program.types;
    const heard = (id: string, over: Partial<ListenerDecl>): ListenerDecl => ({
      id: nodeId(id),
      kind: 'listener',
      event: 'clickOnScreen',
      args: {},
      details: {},
      params: [],
      body: [],
      ...over,
    });
    const tick: Statement = {
      id: nodeId('waitsblk'),
      kind: 'call',
      target: {
        id: nodeId('waitsref'),
        kind: 'fieldRef',
        target: { id: nodeId('waitsthi'), kind: 'this' },
        field: nodeId('scene1p'),
      },
      callee: { kind: 'story', name: 'say' },
      args: { text: { id: nodeId('waitstxt'), kind: 'text', value: 'Tick.' } },
      details: {},
    };
    // More often than the 5 seconds a waiting scene goes on for, so it was never quiet.
    const listeners = [
      heard('waitsclk', {}),
      heard('waitstim', {
        event: 'timer',
        args: { seconds: { id: nodeId('waitsnum'), kind: 'number', value: 2 } },
        body: [tick],
      }),
    ];
    const production: Production = {
      ...withFilmKind(p, 'interactive'),
      program: { ...p.program, types: [{ ...type1!, listeners }, ...types] },
    };
    const { options } = setup({ production, limit: micros(60) });
    const timeline = await measureForExport(options);
    expect(timeline.scenes.map((s) => s.scene)).toEqual(['s1', 's2', 's3']);
    const film = await exportFilm(options);
    expect(film.capped).toBe(false);
    expect(film.vtt).toContain('Home! Thank you, Fox.');
  });
});

/** The example with the penguin speaking a line at the end of scene 1 (spec 06, 4.7). */
function speaking(): Production {
  const p = exampleProduction();
  const [type1, ...types] = p.program.types;
  const [method, ...methods] = type1!.methods;
  const speak: Statement = {
    id: nodeId('speakexb'),
    kind: 'call',
    target: {
      id: nodeId('speakexr'),
      kind: 'fieldRef',
      target: { id: nodeId('speakexs'), kind: 'this' },
      field: nodeId('scene1p'),
    },
    callee: { kind: 'story', name: 'speakLine' },
    args: { text: { id: nodeId('speakexx'), kind: 'text', value: 'Wait for me!' } },
    details: { duration: { id: nodeId('speakexd'), kind: 'number', value: 2 } },
  };
  return {
    ...p,
    program: {
      ...p.program,
      types: [
        { ...type1!, methods: [{ ...method!, body: [...method!.body, speak] }, ...methods] },
        ...types,
      ],
    },
  };
}

/** The same, but the penguin says it over and over, for as long as the film lasts. */
function neverEnding(): Production {
  const p = speaking();
  const [type1, ...types] = p.program.types;
  const [method, ...methods] = type1!.methods;
  const over: Statement = {
    id: nodeId('foreverw'),
    kind: 'while',
    condition: { id: nodeId('foreverc'), kind: 'boolean', value: true },
    body: [method!.body.at(-1)!],
  };
  const body = [...method!.body.slice(0, -1), over];
  return {
    ...p,
    program: {
      ...p.program,
      types: [{ ...type1!, methods: [{ ...method!, body }, ...methods] }, ...types],
    },
  };
}

/** Voices that give each line a steady 0.5 for its time, or nothing for the words in `silent`. */
function fakeVoices(silent: readonly string[] = []) {
  const prepared: VoicedLine[][] = [];
  const voices: FilmVoices = {
    sampleRate: 24_000,
    prepare: async (lines) => void prepared.push([...lines]),
    sound: (l) =>
      silent.includes(l.text)
        ? undefined
        : new Float32Array(Math.round(l.seconds * 24_000)).fill(0.5),
  };
  return { voices, prepared };
}

describe('exportFilm: what goes missing part-way', () => {
  const film = exampleProduction();
  const model = 'film/penguin' as BackstageId;
  /** A stage that can't find the second scene's penguin from that scene's `from`th load on. */
  const losing = (from: number): Stage => {
    const stage = new FakeStage();
    const load = stage.load.bind(stage);
    let loads = 0;
    let gone = false;
    stage.load = async (setup, options) => {
      const second = setup === film.scenes[1]!.setup;
      if (second) loads++;
      gone = second && loads >= from;
      await load(setup, options);
    };
    stage.missing = () => (gone ? [{ kind: 'model', object: objectId('penguin'), model }] : []);
    return stage;
  };

  it('stops the export when a model was there as the film was measured, and isn’t now', async () => {
    const { options, parts, encoder } = setup({
      production: film,
      stage: losing(2),
      titleCard: false,
    });
    const refused = await exportFilm(options).catch((e: unknown) => e);
    expect(refused).toBeInstanceOf(FilmRefused);
    expect((refused as FilmRefused).reasons).toEqual([
      'StoryStage can’t find the model for penguin in scene 2 any more, so the export stopped. No video was saved. Open your film, then export it again.',
    ]);
    expect(encoder.log.cancelled).toBe(true);
    // Before the second scene's first picture.
    const { scenes } = await measureForExport({ ...options, stage: new FakeStage() });
    const drawn = parts.flatMap((p) => (p.kind === 'film' ? [p.at] : []));
    expect(drawn.length).toBeGreaterThan(0);
    expect(Math.max(...drawn)).toBeLessThan(scenes[1]!.start);
  });

  it('still exports a film whose model was missing all along', async () => {
    const { options } = setup({ production: film, stage: losing(1) });
    const { file, ...held } = options;
    expect(file).toBeUndefined();
    expect((await exportFilm(held)).mp4.byteLength).toBeGreaterThan(0);
  });
});

describe('exportFilm: the speak lines’ sound (spec 08 section 4)', () => {
  it('prepares the voices first, as its own step, then encodes one track at 48 kHz', async () => {
    await settle();
    const seen: ExportProgress[] = [];
    const { voices, prepared } = fakeVoices();
    const { options, encoder } = setup({
      production: speaking(),
      voices,
      onProgress: (p) => seen.push(p),
    });
    const film = await exportFilm(options);
    expect(prepared).toEqual([[expect.objectContaining({ text: 'Wait for me!', seconds: 2 })]]);
    expect(seen[0]!.step).toBe('voices');
    expect(encoder.log.config?.audio).toEqual({ codec: 'aac', channels: 1, sampleRate: 48_000 });
    const samples = encoder.log.audio.reduce((n, c) => n + c.channels[0]!.length, 0);
    expect(samples).toBe(Math.round(film.seconds * 48_000));
    expect(encoder.log.audio.some((c) => c.channels[0]!.some((s) => s > 0.4))).toBe(true);
    expect(film.sound).toEqual({ voiced: 1, silent: 0, unencoded: false, unplayed: 0 });
  });

  it('leaves a line with no sound silent, with no track when no line is voiced', async () => {
    await settle();
    const { voices } = fakeVoices(['Wait for me!']);
    const { options, encoder } = setup({ production: speaking(), voices });
    const film = await exportFilm(options);
    expect(encoder.log.config?.audio).toBeNull();
    expect(film.sound).toEqual({ voiced: 0, silent: 1, unencoded: false, unplayed: 0 });
    expect(film.vtt).toContain('Wait for me!');
  });

  it('credits the voices when they speak the film’s lines, and not without them (spec 06 section 4.6)', async () => {
    await settle();
    const voicesIn = async (voices?: FilmVoices) => {
      const { options, parts } = setup({ production: speaking(), ...(voices ? { voices } : {}) });
      await exportFilm(options);
      const credits = parts.find((p) => p.kind === 'credits');
      return (credits?.kind === 'credits' ? credits.blocks : []).find(
        (b) => b.heading === 'Voices',
      );
    };
    const lines = (await voicesIn(fakeVoices().voices))?.lines.map((l) => l.text);
    expect(lines?.[0]).toBe('Kokoro-82M by hexgrad');
    // Then the CC BY recordings it was trained on (the owner's choice of 4 Dec 2026).
    expect(lines?.slice(1).map((t) => /Koniwa|SIWIS/.exec(t)?.[0])).toEqual(['Koniwa', 'SIWIS']);
    // Without the studio's voices the lines are silent, so there's nothing to credit.
    expect(await voicesIn()).toBeUndefined();
    // Nor when the voices give no line a sound: the browser version before they're downloaded.
    expect(await voicesIn(fakeVoices(['Wait for me!']).voices)).toBeUndefined();
  });

  it('saves the film silent, and says so, on a device that can’t encode AAC', async () => {
    await settle();
    const { voices } = fakeVoices();
    const { options, encoder } = setup({ production: speaking(), voices }, PENGUIN, false);
    const film = await exportFilm(options);
    expect(encoder.log.config?.audio).toBeNull();
    expect(film.sound).toEqual({ voiced: 1, silent: 0, unencoded: true, unplayed: 0 });
  });

  it('counts speak lines as silent when the studio has no voices', async () => {
    await settle();
    const { options } = setup({ production: speaking() });
    expect((await exportFilm(options)).sound).toEqual({
      voiced: 0,
      silent: 1,
      unencoded: false,
      unplayed: 0,
    });
  });

  it('has no sound to speak of for a film with no speak lines, and prepares nothing', async () => {
    await settle();
    const { voices, prepared } = fakeVoices();
    const { options, encoder } = setup({ voices });
    const film = await exportFilm(options);
    expect(prepared).toEqual([]);
    expect(film.sound).toBeNull();
    expect(encoder.log.config?.audio).toBeNull();
  });
});

/** The example with a knock played at the start of scene 1, and the same clip as its music. */
function playing(): Production {
  const clip = {
    id: 'sn1',
    file: 'sn1.wav',
    label: 'Knock',
    length: 4,
    bytes: 1000,
    trim: { start: 0, end: 1 },
    licence: 'own-work' as const,
    credit: 'Knock, made for this film',
  };
  const p = withSound(exampleProduction(), clip);
  const [type1, ...types] = p.program.types;
  const [method, ...methods] = type1!.methods;
  const play: Statement = {
    id: nodeId('knockexb'),
    kind: 'call',
    target: { id: nodeId('knockexs'), kind: 'this' },
    callee: { kind: 'story', name: 'playAudio' },
    args: { audioSource: { id: nodeId('knockexx'), kind: 'text', value: 'sn1' } },
    details: {},
  };
  const withPlay: Production = {
    ...p,
    program: {
      ...p.program,
      types: [
        { ...type1!, methods: [{ ...method!, body: [play, ...method!.body] }, ...methods] },
        ...types,
      ],
    },
  };
  const scene = p.manifest.runningOrder[0]!.scene;
  return withSceneMusic(withPlay, scene, [
    {
      sound: 'sn1',
      start: 0,
      from: 0,
      to: 1,
      fadeIn: 0,
      fadeOut: 0,
      loop: true,
      volume: 1,
      carriesOn: false,
    },
  ]);
}

/** Decoded files: each a steady 0.5 for 4 seconds at 44.1 kHz. */
function fakeSounds() {
  const prepared: string[][] = [];
  const sounds: FilmSounds = {
    prepare: async (names) => void prepared.push([...names]),
    sound: () => ({ samples: new Float32Array(4 * 44_100).fill(0.5), sampleRate: 44_100 }),
  };
  return { sounds, prepared };
}

describe('exportFilm: Sound FX and music (decision 0076)', () => {
  it('prepares the film’s sound files, then mixes them into the track at 48 kHz', async () => {
    await settle();
    const { sounds, prepared } = fakeSounds();
    const { options, encoder } = setup({ production: playing(), sounds });
    const film = await exportFilm(options);
    expect(prepared).toEqual([['sn1']]);
    expect(encoder.log.config?.audio).toEqual({ codec: 'aac', channels: 1, sampleRate: 48_000 });
    expect(encoder.log.audio.some((c) => c.channels[0]!.some((v) => v > 0.3))).toBe(true);
    expect(film.sound).toEqual({ voiced: 0, silent: 0, unencoded: false, unplayed: 0 });
  });

  it('has no track when the studio gives no files, as nothing is heard', async () => {
    await settle();
    const { options, encoder } = setup({ production: playing() });
    const film = await exportFilm(options);
    expect(encoder.log.config?.audio).toBeNull();
    // The knock and the music cue, both silent.
    expect(film.sound).toEqual({ voiced: 0, silent: 0, unencoded: false, unplayed: 2 });
  });

  it('plays a shelf sound by the shelf’s length, so its file is prepared for the mix', async () => {
    await settle();
    const door = 'kenney/Effect/door-creak';
    const p = playing();
    const shelfPlay: Production = {
      ...p,
      manifest: { ...p.manifest, sounds: [] },
      scenes: p.scenes.map((s) => ({ ...s, music: [] })),
      program: JSON.parse(JSON.stringify(p.program).replaceAll('"sn1"', JSON.stringify(door))),
    };
    const without = fakeSounds();
    await exportFilm(setup({ production: shelfPlay, sounds: without.sounds }).options);
    // Without the shelf, the film hasn't got it: nothing to prepare.
    expect(without.prepared).toEqual([]);
    const { sounds, prepared } = fakeSounds();
    const { options, parts } = setup({
      production: shelfPlay,
      sounds,
      shelf: [{ id: door, length: 0.5, licence: 'CC0-1.0', credit: 'Door creak by Kenney (CC0)' }],
    });
    await exportFilm(options);
    expect(prepared).toEqual([[door]]);
    // And it's credited, as the film plays it.
    const credits = parts.find((p) => p.kind === 'credits');
    const blocks = credits?.kind === 'credits' ? credits.blocks : [];
    expect(blocks.find((b) => b.heading === 'Sound effects')?.lines).toEqual([
      { text: 'Door creak by Kenney (CC0)' },
    ]);
  });

  it('credits the sounds it plays, with the models', async () => {
    await settle();
    const { options, parts } = setup({ production: playing() });
    await exportFilm(options);
    const credits = parts.find((p) => p.kind === 'credits');
    const blocks = credits?.kind === 'credits' ? credits.blocks : [];
    // The knock is a Sound FX and the music cue, so it's credited once, as music.
    expect(blocks.find((b) => b.heading === 'Music')?.lines).toEqual([
      { text: 'Knock, made for this film', imported: true },
    ]);
    expect(blocks.some((b) => b.heading === 'Sound effects')).toBe(false);
  });

  it('credits what heardIn finds in the export’s own measuring run (WP11.8)', async () => {
    await settle();
    // Scene 1 waits for a click, and its music starts just after its last block ends: the export
    // goes on for 5 more seconds, so it plays it; the rough cut's run ends before it.
    const p = playing();
    const [type1, ...types] = p.program.types;
    const click: ListenerDecl = {
      id: nodeId('clickexa'),
      kind: 'listener',
      event: 'clickOnScreen',
      args: {},
      details: {},
      params: [],
      body: [],
    };
    const waiting: Production = {
      ...withFilmKind(p, 'interactive'),
      program: { ...p.program, types: [{ ...type1!, listeners: [click] }, ...types] },
    };
    const { options: first } = setup({ production: waiting });
    const worker = first.startWorker();
    const rough = await measure({ production: waiting, stage: first.stage, seed: 1, ...worker });
    const scene = rough.scenes[0]!;
    expect(scene.waits).toBe(true);
    const late = withSceneMusic(waiting, scene.scene, [
      { ...waiting.scenes[0]!.music![0]!, start: scene.length / 1_000_000 + 1 },
    ]);
    const theme: Production = {
      ...late,
      // Planned long enough for the music to be reached (rule 11).
      frames: late.frames.map((f) => ({ ...f, lengthSeconds: 20 })),
      // Only the music plays it: the knock block goes.
      program: {
        ...late.program,
        types: late.program.types.map((t, i) =>
          i === 0
            ? {
                ...t,
                methods: t.methods.map((m, j) => (j === 0 ? { ...m, body: m.body.slice(1) } : m)),
              }
            : t,
        ),
      },
    };
    expect(heardIn(theme, { ...rough, sounds: [] }).played.music).toEqual([]);
    const { options, parts, workers } = setup({ production: theme });
    const timeline = await measureForExport(options);
    expect(workers()).toEqual({ started: 1, ended: 1 });
    expect(heardIn(theme, timeline)).toEqual({
      played: { music: ['sn1'], effects: [] },
      voiced: false,
    });
    await exportFilm(options);
    const credits = parts.find((c) => c.kind === 'credits');
    const blocks = credits?.kind === 'credits' ? credits.blocks : [];
    expect(blocks.find((b) => b.heading === 'Music')?.lines).toEqual([
      { text: 'Knock, made for this film', imported: true },
    ]);
  });

  it('refuses a sound that may not leave the school, naming it, before it starts', async () => {
    await settle();
    const p = playing();
    const unsure: Production = {
      ...p,
      manifest: {
        ...p.manifest,
        sounds: p.manifest.sounds!.map((c) => ({
          ...c,
          label: 'Birdsong',
          licence: 'not-sure' as const,
          credit: 'Birdsong, source not checked',
        })),
      },
    };
    const { options, workers } = setup({ production: unsure });
    const refused = await exportFilm(options).catch((e: unknown) => e);
    expect(refused).toBeInstanceOf(FilmRefused);
    expect((refused as FilmRefused).reasons).toEqual([
      'We don’t know where Birdsong came from, so this film can’t be shared outside school. If you find out, set it in Sound, then export again.',
    ]);
    expect(workers().started).toBe(0);
  });
});

describe('distributionProblems: sounds (decision 0076, format 1.11.0)', () => {
  const withLicence = (licence: 'CC-BY-NC-4.0' | 'not-sure' | 'CC0-1.0') => {
    const p = playing();
    return {
      ...p,
      manifest: {
        ...p.manifest,
        sounds: p.manifest.sounds!.map((c) => ({ ...c, licence, credit: 'Knock' })),
      },
    } satisfies Production;
  };
  const find = (): FilmModel | undefined => PENGUIN;

  it('names a non-commercial sound the film uses, as a model is named', () => {
    expect(distributionProblems(withLicence('CC-BY-NC-4.0'), find)).toEqual([
      'Knock may only be used for non-commercial work, so this film can be shown in school but not shared outside it.',
    ]);
  });

  it('lets a sound with a licence that allows it go, and one the film doesn’t use', () => {
    expect(distributionProblems(withLicence('CC0-1.0'), find)).toEqual([]);
    const unused = withSound(exampleProduction(), {
      ...withLicence('not-sure').manifest.sounds![0]!,
    });
    expect(distributionProblems(unused, find)).toEqual([]);
  });
});

describe('distributionProblems: pictures (format 1.21.0; the owner, 30 Dec 2026)', () => {
  const find = (): FilmModel | undefined => PENGUIN;
  const picture = (id: string, licence: FilmPicture['licence']): FilmPicture => ({
    id,
    file: `${id}.jpg`,
    label: 'Ana at the seaside',
    width: 64,
    height: 64,
    bytes: 100,
    licence,
    credit: 'Picture, source not checked',
  });
  /** The example with these in its scenes, by scene number. */
  function placing(
    pictures: readonly FilmPicture[],
    placed: Readonly<Record<number, readonly Partial<SceneObjectSetup>[]>>,
  ): Production {
    const p = exampleProduction();
    return {
      ...p,
      manifest: { ...p.manifest, pictures },
      scenes: p.scenes.map((s) => {
        const n = p.manifest.runningOrder.findIndex((r) => r.scene === s.id) + 1;
        const base = p.scenes[0]!.setup.objects[0]!;
        const added = (placed[n] ?? []).map((o) => ({ ...base, ...o }));
        const objects = [...s.setup.objects, ...added] as SceneObjectSetup[];
        return { ...s, setup: { ...s.setup, objects } };
      }),
    };
  }
  const sign = { id: objectId('sign'), class: 'Billboard' } as const;
  const crate = { id: objectId('crate'), class: 'Prop' } as const;

  it('refuses one nobody is sure of, by its billboard, side and scene, never its description', () => {
    const p = placing([picture('p1', 'not-sure')], { 2: [{ ...sign, frontPicture: 'p1' }] });
    expect(distributionProblems(p, find)).toEqual([
      'We don’t know where the picture on the front of sign in scene 2 came from, so this film can’t be shared outside school. If you find out, choose Where it came from beside the picture on the Production stage, then export again.',
    ]);
  });

  it('says which shape, by its name and scene', () => {
    const p = placing([picture('p1', 'not-sure')], { 1: [{ ...crate, frontPicture: 'p1' }] });
    expect(distributionProblems(p, find)).toEqual([
      'We don’t know where the picture on crate in scene 1 came from, so this film can’t be shared outside school. If you find out, choose Where it came from beside the picture on the Production stage, then export again.',
    ]);
  });

  it('gives one reason for a picture shown in several places', () => {
    const p = placing([picture('p1', 'CC-BY-NC-4.0')], {
      1: [{ ...crate, frontPicture: 'p1' }],
      2: [{ ...sign, frontPicture: 'p1', backPicture: 'p1' }],
      3: [{ ...sign, backPicture: 'p1' }],
    });
    expect(distributionProblems(p, find)).toEqual([
      'The picture on crate in scene 1, the front of sign in scene 2 and 2 other places may only be used for non-commercial work, so this film can be shown in school but not shared outside it.',
    ]);
  });

  it('gives one reason for all with the same problem, as an Alice world can bring 50', () => {
    const many = Array.from({ length: 50 }, (_, i) => picture(`p${i}`, 'not-sure'));
    const p = placing([...many, picture('n1', 'CC-BY-NC-4.0'), picture('n2', 'CC-BY-NC-4.0')], {
      // Added in another order from the scenes they're in.
      1: [{ ...crate, frontPicture: 'p49' }],
      2: [
        { ...sign, frontPicture: 'p0', backPicture: 'n1' },
        ...many
          .slice(1, 49)
          .map(({ id }) => ({ ...crate, id: objectId(`box${id}`), frontPicture: id })),
      ],
      3: [{ ...sign, frontPicture: 'n2' }],
    });
    expect(distributionProblems(p, find)).toEqual([
      'We don’t know where the pictures on crate in scene 1, the front of sign in scene 2 and 48 other places came from, so this film can’t be shared outside school. If you find out, choose Where it came from beside each picture on the Production stage, then export again.',
      'The pictures on the back of sign in scene 2 and the front of sign in scene 3 may only be used for non-commercial work, so this film can be shown in school but not shared outside it.',
    ]);
  });

  it('lets the maker’s own picture go, and one nothing shows', () => {
    const p = placing([picture('p1', 'own-work'), picture('p2', 'not-sure')], {
      1: [{ ...sign, frontPicture: 'p1' }],
    });
    expect(distributionProblems(p, find)).toEqual([]);
  });
});
