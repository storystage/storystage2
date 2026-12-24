import { describe, expect, it } from 'vitest';
import { DictationError } from './dictation.ts';
import { WHISPER_RATE } from './resample.ts';
import {
  FULL_WINDOW,
  ownScript,
  WhisperCore,
  WhisperError,
  windowFor,
  type WhisperModule,
} from './whisper-core.ts';
import type { FromWhisper, ToWhisper } from './whisper-protocol.ts';
import { APP_HEARING, whisperRecogniser, type WorkerLike } from './worker-recogniser.ts';

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

/** whisper.cpp's example, as far as the core sees it: it prints what it heard, on its own time. */
function fakeWhisper(heard = ' Make the owl fly.', init = 1) {
  const calls: { audio: Float32Array; threads: number }[] = [];
  const files = new Map<string, Uint8Array>();
  let core: WhisperCore | null = null;
  const module: WhisperModule = {
    FS: {
      writeFile: (path, data) => files.set(path, data.slice()),
      unlink: (path) => {
        if (!files.delete(path)) throw new Error('no file');
      },
    },
    init: () => init,
    free: () => {},
    full_default: (_instance, audio, _lang, threads) => {
      calls.push({ audio: audio.slice(), threads });
      setTimeout(() => {
        core?.print('whisper_full: processing');
        core?.print(`[00:00:00.000 --> 00:00:02.000]${heard}`);
        core?.print('whisper_print_timings:    total time =  1234.56 ms');
      }, 0);
      return 0;
    },
  };
  return { module, calls, files, attach: (c: WhisperCore) => (core = c) };
}

describe('WhisperCore (spec 06, section 1.2)', () => {
  it('loads a model, zeroing the bytes it was given', () => {
    const { module, files, attach } = fakeWhisper();
    const core = new WhisperCore(module, 2);
    attach(core);
    const model = Uint8Array.of(1, 2, 3);
    core.load(model);
    expect(files.get('/model.bin')).toEqual(Uint8Array.of(1, 2, 3));
    expect([...model]).toEqual([0, 0, 0]);
  });

  it("says the model failed when whisper can't start with it", () => {
    const { module } = fakeWhisper('', 0);
    expect(() => new WhisperCore(module, 2).load(Uint8Array.of(1))).toThrow(WhisperError);
  });

  it('hears audio at 16 kHz, gives back the words, and zeroes the audio', async () => {
    const { module, calls, attach } = fakeWhisper();
    const core = new WhisperCore(module, 3);
    attach(core);
    core.load(Uint8Array.of(1));
    const audio = new Float32Array(48_000).fill(0.2);
    expect(await core.transcribe(audio, 48_000)).toBe('Make the owl fly.');
    expect(calls[0]!.audio).toHaveLength(WHISPER_RATE);
    expect(calls[0]!.threads).toBe(3);
    expect(audio.every((s) => s === 0)).toBe(true);
  });

  it("sizes whisper's window to the take when asked, in a build that can", async () => {
    const { module, attach } = fakeWhisper();
    const windows: number[] = [];
    const lines: string[] = [];
    const core = new WhisperCore(
      { ...module, set_audio_ctx: (frames) => windows.push(frames) },
      4,
      (line) => lines.push(line),
      { fitWindow: true },
    );
    attach(core);
    core.load(Uint8Array.of(1));
    await core.transcribe(new Float32Array(WHISPER_RATE * 4), WHISPER_RATE);
    await core.transcribe(new Float32Array(WHISPER_RATE * 60), WHISPER_RATE);
    // 4 s is 200 steps of 20 ms, and 2 s of margin; a minute is capped at whisper's own 30 s.
    expect(windows).toEqual([300, FULL_WINDOW]);
    expect(lines).toContain('window: 300 of 1500 (6.0 s)');
  });

  it("keeps whisper's own window when not asked, and in the apps' build", async () => {
    const trial = fakeWhisper();
    const windows: number[] = [];
    const core = new WhisperCore({ ...trial.module, set_audio_ctx: (f) => windows.push(f) }, 4);
    trial.attach(core);
    core.load(Uint8Array.of(1));
    await core.transcribe(new Float32Array(WHISPER_RATE), WHISPER_RATE);
    expect(windows).toEqual([0]);

    const apps = fakeWhisper();
    const lines: string[] = [];
    const fitting = new WhisperCore(apps.module, 4, (line) => lines.push(line), {
      fitWindow: true,
      fallback: false,
    });
    apps.attach(fitting);
    fitting.load(Uint8Array.of(1));
    expect(await fitting.transcribe(new Float32Array(WHISPER_RATE), WHISPER_RATE)).toBe(
      'Make the owl fly.',
    );
    expect(lines).toContain("window: this build can't size it, so whisper's 30 s");
    expect(lines).toContain("fallback: this build can't turn it off");
  });

  it("turns whisper's fallback off for each take only when asked", async () => {
    const trial = fakeWhisper();
    const set: boolean[] = [];
    const module = {
      ...trial.module,
      set_audio_ctx: () => {},
      set_fallback: (on: boolean) => set.push(on),
    };
    const keeping = new WhisperCore(module, 4);
    trial.attach(keeping);
    keeping.load(Uint8Array.of(1));
    await keeping.transcribe(new Float32Array(WHISPER_RATE), WHISPER_RATE);
    const once = new WhisperCore(module, 4, () => {}, {
      fitWindow: true,
      floorSeconds: 10,
      fallback: false,
    });
    trial.attach(once);
    once.load(Uint8Array.of(1));
    await once.transcribe(new Float32Array(WHISPER_RATE), WHISPER_RATE);
    expect(set).toEqual([true, false]);
  });

  it('sizes a window from the samples at 16 kHz', () => {
    expect(windowFor(0)).toBe(100);
    // A floor keeps a one-word take's window from being the shortest.
    expect(windowFor(WHISPER_RATE, 5)).toBe(250);
    expect(windowFor(WHISPER_RATE * 8, 5)).toBe(500);
    expect(windowFor(WHISPER_RATE * 3.7)).toBe(285);
    expect(windowFor(WHISPER_RATE * 28)).toBe(FULL_WINDOW);
  });

  it('refuses to hear before a model is loaded', async () => {
    const { module } = fakeWhisper();
    await expect(
      new WhisperCore(module, 1).transcribe(new Float32Array(10), 16_000),
    ).rejects.toThrow(WhisperError);
  });
});

/** A worker in the same thread, speaking the protocol. */
function fakeWorker(answer: (message: ToWhisper, post: (m: FromWhisper) => void) => void) {
  const sent: { message: ToWhisper; transfer: Transferable[] }[] = [];
  let terminated = 0;
  const worker: WorkerLike = {
    onmessage: null,
    onerror: null,
    postMessage(message, transfer) {
      sent.push({ message, transfer });
      setTimeout(() => answer(message, (m) => worker.onmessage?.({ data: m })), 0);
    },
    terminate: () => {
      terminated += 1;
    },
  };
  return { worker, sent, terminated: () => terminated };
}

const happy = (message: ToWhisper, post: (m: FromWhisper) => void) =>
  post(
    message.type === 'load'
      ? { type: 'ready' }
      : { type: 'text', id: message.id, text: 'Hello there.' },
  );

describe('whisperRecogniser (spec 06, sections 1.2, 1.8)', () => {
  it('loads the model in the worker, then hears, moving the bytes rather than copying them', async () => {
    const { worker, sent } = fakeWorker(happy);
    const recogniser = await whisperRecogniser({
      script: '/whisper/main.js',
      makeWorker: () => worker,
      threads: 2,
    })(new ArrayBuffer(4));
    expect(sent[0]!.message).toMatchObject({
      type: 'load',
      script: '/whisper/main.js',
      threads: 2,
    });
    expect(sent[0]!.transfer).toHaveLength(1);
    // Asked for nothing, it sends nothing: the apps ask with APP_HEARING.
    expect(sent[0]!.message).not.toHaveProperty('fitWindow');
    const audio = new Float32Array(8);
    expect(await recogniser.transcribe(audio, 48_000)).toBe('Hello there.');
    expect(sent[1]!.transfer).toEqual([audio.buffer]);
  });

  it("asks the worker for the apps' hearing: a window sized to the take, at least 10 s", async () => {
    const sent: { message: unknown }[] = [];
    const { worker } = fakeWorker((message, post) => {
      sent.push({ message });
      if ((message as { type: string }).type === 'load') post({ type: 'ready' });
    });
    await whisperRecogniser({ script: 's', makeWorker: () => worker, ...APP_HEARING })(
      new ArrayBuffer(1),
    );
    expect(APP_HEARING).toEqual({ fitWindow: true, windowFloor: 10 });
    expect(sent[0]!.message).toMatchObject({ type: 'load', fitWindow: true, windowFloor: 10 });
    // whisper's fallback stays on: without it a 9 s take looped (#1241).
    expect(sent[0]!.message).not.toHaveProperty('fallback');
  });

  it('says the model failed when the worker could not load it', async () => {
    const { worker, terminated } = fakeWorker((_message, post) =>
      post({ type: 'error', id: null, code: 'model_failed' }),
    );
    await expect(
      whisperRecogniser({ script: 's', makeWorker: () => worker })(new ArrayBuffer(1)),
    ).rejects.toMatchObject({ code: 'model_failed' });
    expect(terminated()).toBe(1);
  });

  it('passes on an error hearing, and carries on', async () => {
    let n = 0;
    const { worker } = fakeWorker((m, post) => {
      if (m.type === 'load') post({ type: 'ready' });
      else if (n++ === 0) post({ type: 'error', id: m.id, code: 'internal' });
      else post({ type: 'text', id: m.id, text: 'Second time.' });
    });
    const recogniser = await whisperRecogniser({ script: 's', makeWorker: () => worker })(
      new ArrayBuffer(1),
    );
    await expect(recogniser.transcribe(new Float32Array(1), 16_000)).rejects.toMatchObject({
      code: 'internal',
    });
    expect(await recogniser.transcribe(new Float32Array(1), 16_000)).toBe('Second time.');
  });

  it('treats a worker the system ended for lack of memory as gone', async () => {
    const { worker, terminated } = fakeWorker((m, post) => {
      if (m.type === 'load') post({ type: 'ready' });
    });
    const recogniser = await whisperRecogniser({ script: 's', makeWorker: () => worker })(
      new ArrayBuffer(1),
    );
    const hearing = recogniser.transcribe(new Float32Array(1), 16_000);
    worker.onerror?.({ message: 'RangeError: Out of memory' });
    await expect(hearing).rejects.toMatchObject({ code: 'out_of_memory' });
    await expect(recogniser.transcribe(new Float32Array(1), 16_000)).rejects.toBeInstanceOf(
      DictationError,
    );
    expect(terminated()).toBe(1);
  });

  it('ends the worker when dictation is done with it', async () => {
    const { worker, terminated } = fakeWorker(happy);
    const recogniser = await whisperRecogniser({ script: 's', makeWorker: () => worker })(
      new ArrayBuffer(1),
    );
    recogniser.end();
    await flush();
    expect(terminated()).toBe(1);
  });
});

describe('ownScript (spec 06, section 7)', () => {
  const location = { href: 'https://app.local/studio/index.html', origin: 'https://app.local' };
  it("loads whisper's script from the app's own origin", () => {
    expect(ownScript('/whisper/whisper.js', location)).toBe('https://app.local/whisper/whisper.js');
    expect(ownScript('whisper.js', location)).toBe('https://app.local/studio/whisper.js');
  });
  it('refuses a script from anywhere else, or not a script', () => {
    expect(ownScript('https://elsewhere.example/whisper.js', location)).toBeNull();
    expect(ownScript('data:text/javascript,1', location)).toBeNull();
    expect(ownScript('/whisper/model.bin', location)).toBeNull();
  });
});
