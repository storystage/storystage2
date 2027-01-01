import {
  ExportError,
  FilmRefused,
  type ExportProgress,
  type FilmExport,
  type FilmMade,
} from '@storystage/export';
import { describe, expect, it, vi } from 'vitest';
import { ExportJob, type ExportRun, type FilmPlace } from './export-job.ts';

const FILM: FilmExport = {
  mp4: new ArrayBuffer(8),
  vtt: 'WEBVTT\n',
  srt: '',
  name: 'The Lost Penguin',
  capped: false,
  seconds: 12,
  sound: null,
};

/** A run the test moves on by hand. */
function controlled<F extends FilmMade = FilmExport>() {
  let report: ((p: ExportProgress) => void) | null = null;
  let finish: ((film: F) => void) | null = null;
  let fail: ((e: unknown) => void) | null = null;
  let signal: AbortSignal | null = null;
  const run: ExportRun<F> = (s, onProgress) => {
    signal = s;
    report = onProgress;
    return new Promise<F>((resolve, reject) => {
      finish = resolve;
      fail = reject;
      s.addEventListener('abort', () => reject(new ExportError('cancelled')));
    });
  };
  return {
    run,
    progress: (p: ExportProgress) => report!(p),
    finish: (film = FILM as unknown as F) => finish!(film),
    fail: (e: unknown) => fail!(e),
    signal: () => signal!,
  };
}

const settle = async () => {
  for (let i = 0; i < 10; i++) await Promise.resolve();
};

describe('ExportJob', () => {
  it('starts idle, then reports each step with the time left', async () => {
    let now = 0;
    const r = controlled();
    const job = new ExportJob({ run: r.run, save: async () => undefined, now: () => now });
    expect(job.state).toEqual({ kind: 'idle' });
    job.start();
    expect(job.state).toMatchObject({
      kind: 'running',
      step: 'frames',
      fraction: 0,
      secondsLeft: null,
    });
    now = 10_000;
    r.progress({ step: 'frames', fraction: 0.25 });
    expect(job.state).toEqual({ kind: 'running', step: 'frames', fraction: 0.25, secondsLeft: 30 });
    r.progress({ step: 'credits', fraction: 0.9 });
    expect(job.state).toMatchObject({ step: 'credits' });
  });

  it('saves the film when it is made, and says it is done', async () => {
    const r = controlled();
    const saved: FilmExport[] = [];
    const job = new ExportJob({ run: r.run, save: async (f) => void saved.push(f) });
    job.start();
    r.finish();
    await settle();
    expect(saved).toEqual([FILM]);
    expect(job.state).toEqual({
      kind: 'done',
      name: 'The Lost Penguin',
      capped: false,
      sound: null,
      captions: false,
    });
  });

  it('says whether the film has captions, made and saved', async () => {
    const r = controlled();
    const job = new ExportJob({ run: r.run, save: async () => undefined, saveOnClick: true });
    job.start();
    r.finish({ ...FILM, srt: '1\n' });
    await settle();
    expect(job.state).toMatchObject({ kind: 'unsaved', captions: true });
    await job.saveAgain();
    expect(job.state).toMatchObject({ kind: 'done', captions: true });
  });

  it('stops at once and keeps nothing', async () => {
    const r = controlled();
    const saved: FilmExport[] = [];
    const job = new ExportJob({ run: r.run, save: async (f) => void saved.push(f) });
    job.start();
    job.stop();
    await settle();
    expect(r.signal().aborted).toBe(true);
    expect(job.state).toEqual({ kind: 'idle' });
    expect(saved).toEqual([]);
  });

  it('gives the reasons when the film is refused', async () => {
    const r = controlled();
    const job = new ExportJob({ run: r.run, save: async () => undefined });
    job.start();
    r.fail(new FilmRefused(['Owl may only be used for non-commercial work.']));
    await settle();
    expect(job.state).toEqual({
      kind: 'refused',
      reasons: ['Owl may only be used for non-commercial work.'],
    });
  });

  it("says what went wrong in plain words when it can't be made", async () => {
    const r = controlled();
    const job = new ExportJob({ run: r.run, save: async () => undefined });
    job.start();
    r.fail(new ExportError('no_video_encoder'));
    await settle();
    expect(job.state).toEqual({
      kind: 'failed',
      words:
        'This device can’t make video files. Try exporting the film on another computer or tablet.',
    });
  });

  it('goes back to idle when the learner cancels the save, with the film kept to save again', async () => {
    const r = controlled();
    const cancelled = Object.assign(new Error('cancelled'), { code: 'cancelled' });
    let tries = 0;
    const job = new ExportJob({
      run: r.run,
      save: async () => {
        tries++;
        if (tries === 1) throw cancelled;
      },
    });
    job.start();
    r.finish();
    await settle();
    expect(job.state).toEqual({
      kind: 'unsaved',
      name: 'The Lost Penguin',
      captions: false,
    });
    await job.saveAgain();
    expect(job.state).toMatchObject({ kind: 'done' });
  });

  it('with saveOnClick, waits for Save it before saving the film', async () => {
    const r = controlled();
    const saved: FilmExport[] = [];
    const job = new ExportJob({
      run: r.run,
      save: async (f) => void saved.push(f),
      saveOnClick: true,
    });
    job.start();
    r.finish();
    await settle();
    expect(saved).toEqual([]);
    expect(job.state).toEqual({
      kind: 'unsaved',
      name: 'The Lost Penguin',
      captions: false,
    });
    await job.saveAgain();
    expect(saved).toEqual([FILM]);
    expect(job.state).toMatchObject({ kind: 'done', name: 'The Lost Penguin' });
  });

  it('ignores a second Save it, and a new export, while the film is being saved', async () => {
    const r = controlled();
    let opened = 0;
    let finishSave = () => {};
    const job = new ExportJob({
      run: r.run,
      save: () => {
        opened++;
        return new Promise<void>((resolve) => (finishSave = resolve));
      },
      saveOnClick: true,
    });
    job.start();
    r.finish();
    await settle();
    const first = job.saveAgain();
    void job.saveAgain();
    job.start();
    expect(opened).toBe(1);
    expect(job.state.kind).toBe('unsaved');
    finishSave();
    await first;
    expect(job.state).toMatchObject({ kind: 'done' });
    job.start();
    expect(job.state.kind).toBe('running');
  });

  it('keeps the film when saving it fails, so Save it saves the same film without making it again', async () => {
    const r = controlled();
    let runs = 0;
    const run: ExportRun = (signal, onProgress) => (runs++, r.run(signal, onProgress));
    const saved: FilmExport[] = [];
    let tries = 0;
    const job = new ExportJob({
      run,
      save: async (f) => {
        // Chrome's refusal of a folder picker opened long after the click.
        if (++tries === 1)
          throw new DOMException(
            'Must be handling a user gesture to show a file picker.',
            'SecurityError',
          );
        saved.push(f);
      },
    });
    job.start();
    r.finish();
    await settle();
    expect(job.state).toEqual({
      kind: 'unsaved',
      name: 'The Lost Penguin',
      captions: false,
      words: 'The film was made, but it could not be saved. Try saving it again.',
    });
    await job.saveAgain();
    expect(runs).toBe(1);
    expect(saved).toEqual([FILM]);
    expect(job.state).toMatchObject({ kind: 'done' });
  });

  it('tells its listeners, and starts again after it has finished', async () => {
    const r = controlled();
    const job = new ExportJob({ run: r.run, save: async () => undefined });
    let heard = 0;
    job.subscribe(() => heard++);
    job.start();
    job.start(); // already running: nothing new
    r.finish();
    await settle();
    expect(heard).toBeGreaterThanOrEqual(2);
    job.start();
    expect(job.state.kind).toBe('running');
  });
});

// Written to the disk as it's made (11.11), where the learner chose before it started.
describe('ExportJob, with a place chosen first', () => {
  const CAPTIONED: FilmMade = {
    vtt: 'WEBVTT\n',
    srt: '1\n',
    name: 'The Lost Penguin',
    capped: false,
    seconds: 700,
    sound: null,
  };
  const failing = (code: string) => Object.assign(new Error(code), { code });

  /** A place, and what's done to it. `answers`: how each save goes, then as the last did. */
  function somewhere(...answers: (Partial<{ name: string; captions: boolean }> | Error)[]) {
    const done: string[] = [];
    const place: FilmPlace = {
      save: async () => {
        done.push('save');
        const answer = answers.length > 1 ? answers.shift()! : (answers[0] ?? {});
        if (answer instanceof Error) throw answer;
        return { name: 'The Lost Penguin', captions: true, ...answer };
      },
      discard: async () => void done.push('discard'),
    };
    return { place, done };
  }

  function begin(place: FilmPlace) {
    const r = controlled<FilmMade>();
    const job = new ExportJob({ save: async () => undefined, saveOnClick: true });
    job.startIn(
      async () => place,
      () => r.run,
    );
    return { job, r };
  }

  it('asks where at once, then makes the film, and saves it without another press', async () => {
    const { place, done } = somewhere({ name: 'The Lost Penguin (2)' });
    const asked = vi.fn(async () => place);
    const r = controlled<FilmMade>();
    const job = new ExportJob({ save: async () => undefined, saveOnClick: true });
    job.startIn(asked, () => r.run);
    // In the press itself: a browser opens its dialog only then.
    expect(asked).toHaveBeenCalledOnce();
    expect(job.state).toEqual({ kind: 'idle' });
    // Another press while the dialog is open asks nothing more.
    job.startIn(asked, () => r.run);
    expect(asked).toHaveBeenCalledOnce();
    await settle();
    expect(job.state).toMatchObject({ kind: 'running' });
    r.finish(CAPTIONED);
    await settle();
    // The name it was given: nothing there is replaced.
    expect(job.state).toMatchObject({
      kind: 'done',
      name: 'The Lost Penguin (2)',
      captions: true,
    });
    expect(job.state).not.toHaveProperty('captionsLeft');
    expect(done).toEqual(['save']);
  });

  it('makes nothing when the learner closes the dialog', async () => {
    const run = vi.fn();
    const job = new ExportJob({ save: async () => undefined });
    job.startIn(() => Promise.reject(failing('cancelled')), run);
    await settle();
    expect(job.state).toEqual({ kind: 'idle' });
    expect(run).not.toHaveBeenCalled();
  });

  it('says why a place can’t be used, and another can be chosen', async () => {
    const job = new ExportJob({ save: async () => undefined });
    const words = 'There may not be enough room there.';
    job.startIn(
      () => Promise.reject(new ExportError('not_written', 'room', words)),
      () => controlled<FilmMade>().run,
    );
    await settle();
    expect(job.state).toEqual({ kind: 'failed', words });
    job.startIn(
      () => Promise.reject(failing('unreadable')),
      () => controlled<FilmMade>().run,
    );
    await settle();
    expect(job.state).toEqual({ kind: 'failed', words: new ExportError('not_written').message });
    const { place } = somewhere();
    job.startIn(
      async () => place,
      () => controlled<FilmMade>().run,
    );
    await settle();
    expect(job.state).toMatchObject({ kind: 'running' });
  });

  it('takes away a place that’s chosen once the studio has closed', async () => {
    const { place, done } = somewhere();
    const run = vi.fn();
    const job = new ExportJob({ save: async () => undefined });
    job.startIn(async () => place, run);
    job.stop();
    await settle();
    expect(run).not.toHaveBeenCalled();
    expect(done).toEqual(['discard']);
  });

  it('keeps a film whose old copy is open in a player, for Save it', async () => {
    const { place, done } = somewhere(failing('locked'), {});
    const { job, r } = begin(place);
    await settle();
    r.finish(CAPTIONED);
    await settle();
    expect(job.state).toMatchObject({ kind: 'unsaved', name: 'The Lost Penguin' });
    expect((job.state as { words: string }).words).toContain('open in another program');
    expect(done).toEqual(['save']);
    await job.saveAgain();
    expect(job.state).toMatchObject({ kind: 'done' });
    expect(done).toEqual(['save', 'save']);
  });

  it('keeps that film until another place is chosen for a new one', async () => {
    const { place, done } = somewhere(failing('locked'));
    const { job, r } = begin(place);
    await settle();
    r.finish(CAPTIONED);
    await settle();
    job.startIn(
      () => Promise.reject(failing('cancelled')),
      () => r.run,
    );
    await settle();
    expect(job.state).toMatchObject({ kind: 'unsaved' });
    // Nor is it lost when the new place won't do, which is said.
    job.startIn(
      () => Promise.reject(new ExportError('not_written', null, 'No room.')),
      () => r.run,
    );
    await settle();
    expect(job.state).toMatchObject({ kind: 'unsaved', words: 'No room.' });
    expect(done).toEqual(['save']);
    job.startIn(
      async () => somewhere().place,
      () => r.run,
    );
    await settle();
    expect(job.state).toMatchObject({ kind: 'running' });
    expect(done).toEqual(['save', 'discard']);
  });

  it('takes away a film that can’t be put in its place, and says so', async () => {
    const { place, done } = somewhere(failing('unreadable'));
    const { job, r } = begin(place);
    await settle();
    r.finish(CAPTIONED);
    await settle();
    expect(job.state).toEqual({ kind: 'failed', words: new ExportError('not_written').message });
    expect(done).toEqual(['save', 'discard']);
  });

  it('says when the film is saved but its captions aren’t, and tries those again', async () => {
    const { place } = somewhere({ captions: false }, { captions: false }, { captions: true });
    const { job, r } = begin(place);
    await settle();
    r.finish(CAPTIONED);
    await settle();
    expect(job.state).toMatchObject({ kind: 'done', captions: true, captionsLeft: true });
    await job.saveAgain();
    expect(job.state).toMatchObject({ kind: 'done', captionsLeft: true });
    await job.saveAgain();
    expect(job.state).toMatchObject({ kind: 'done' });
    expect(job.state).not.toHaveProperty('captionsLeft');
  });

  it('takes the film away when Stop comes just as it’s made', async () => {
    const { place, done } = somewhere();
    const { job, r } = begin(place);
    await settle();
    r.finish(CAPTIONED);
    job.stop();
    await settle();
    expect(job.state).toEqual({ kind: 'idle' });
    expect(done).toEqual(['discard']);
  });

  it('takes a film that was never saved away when the studio closes', async () => {
    const { place, done } = somewhere(failing('locked'));
    const { job, r } = begin(place);
    await settle();
    r.finish(CAPTIONED);
    await settle();
    job.stop();
    await settle();
    expect(job.state).toEqual({ kind: 'idle' });
    expect(done).toEqual(['save', 'discard']);
  });

  it('never takes away a film twice, as another of its name may be there by then', async () => {
    // Stopped: the export takes it away, and the job doesn't when the next one starts.
    const stopped = somewhere();
    const { job, r } = begin(stopped.place);
    await settle();
    job.stop();
    await settle();
    const next = controlled<FilmMade>();
    const second = somewhere(failing('unreadable'));
    job.startIn(
      async () => second.place,
      () => next.run,
    );
    await settle();
    expect(job.state).toMatchObject({ kind: 'running' });
    expect(stopped.done).toEqual([]);
    // Taken away once when it couldn't be put in its place, and not again for the next.
    next.finish(CAPTIONED);
    await settle();
    expect(second.done).toEqual(['save', 'discard']);
    const saved = somewhere();
    const third = controlled<FilmMade>();
    job.startIn(
      async () => saved.place,
      () => third.run,
    );
    await settle();
    expect(second.done).toEqual(['save', 'discard']);
    // Nor is one that's in its place.
    third.finish(CAPTIONED);
    await settle();
    job.startIn(
      async () => somewhere().place,
      () => r.run,
    );
    await settle();
    expect(saved.done).toEqual(['save']);
  });

  it('stops at once, and leaves taking the film away to the export', async () => {
    const { place, done } = somewhere();
    const { job, r } = begin(place);
    await settle();
    job.stop();
    expect(r.signal().aborted).toBe(true);
    await settle();
    expect(job.state).toEqual({ kind: 'idle' });
    expect(done).toEqual([]);
  });
});
