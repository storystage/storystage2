import { packModels } from '@storystage/backstage-import/pack';
import {
  exampleProduction,
  type Production,
  type ProductionFiles,
  type ProductionSaver,
} from '@storystage/production';
import { backstageId } from '@storystage/story-api';
import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AUTOSAVE_AFTER_MS, useSaving, type OpenFilm, type Pack } from './useSaving.ts';

// Packing a film's class models before each save (S4's packModels, #261; decision 0049).

const OPENED: ProductionFiles = { audio: new Map(), models: new Map() };

function fakeSaver() {
  const save = vi.fn(async (_p: Production, _files: ProductionFiles, _kind: string) => ({
    ok: true as const,
    key: 'film-1',
    savedAt: '2026-11-08T12:00:00.000Z',
  }));
  return { saver: { save } as unknown as ProductionSaver, save };
}

function titled(title: string) {
  const p = exampleProduction();
  return { ...p, manifest: { ...p.manifest, title } };
}

describe('useSaving with packing', () => {
  it('writes what packing gives, and the next save starts from the files it grew', async () => {
    const { saver, save } = fakeSaver();
    const film: OpenFilm = { saver, files: OPENED };
    const calls: ProductionFiles[] = [];
    // Each save packs one more model file, and gives back a production for saving only.
    const pack: Pack = async (p, files) => {
      calls.push(files);
      const models = new Map(files.models);
      models.set(`models/m${models.size}/model.glb`, new Uint8Array([models.size]));
      return {
        production: titled(`${p.manifest.title} (packed)`),
        files: { ...files, models },
        missing: [],
      };
    };
    const { result, rerender } = renderHook(
      ({ production }) => useSaving(production, film, null, pack),
      { initialProps: { production: titled('Kite') } },
    );
    await act(() => result.current.save('asked'));
    expect(calls[0]).toBe(OPENED);
    expect(save.mock.calls[0]![0].manifest.title).toBe('Kite (packed)');
    expect([...save.mock.calls[0]![1].models.keys()]).toEqual(['models/m0/model.glb']);

    rerender({ production: titled('Kite 2') });
    await act(() => result.current.save('asked'));
    expect([...calls[1]!.models.keys()]).toEqual(['models/m0/model.glb']);
    expect([...save.mock.calls[1]![1].models.keys()]).toEqual([
      'models/m0/model.glb',
      'models/m1/model.glb',
    ]);
  });

  it('counts the class models this device can’t find', async () => {
    const { saver } = fakeSaver();
    const film: OpenFilm = { saver, files: OPENED };
    const pack: Pack = async (production, files) => ({
      production,
      files,
      missing: ['class/owl', 'class/kite'],
    });
    const { result } = renderHook(() => useSaving(titled('Kite'), film, null, pack));
    await act(() => result.current.save('asked'));
    expect(result.current.status).toMatchObject({
      kind: 'saved',
      missing: ['class/owl', 'class/kite'],
    });
  });

  it('still saves when the class Backstage can’t be read', async () => {
    const { saver, save } = fakeSaver();
    const film: OpenFilm = { saver, files: OPENED };
    const pack: Pack = async () => {
      throw new Error('unreadable');
    };
    const { result } = renderHook(() => useSaving(titled('Kite'), film, null, pack));
    await act(() => result.current.save('asked'));
    expect(save).toHaveBeenCalledTimes(1);
    expect(save.mock.calls[0]![1]).toBe(OPENED);
    expect(result.current.status).toMatchObject({ kind: 'saved', missing: [] });
  });

  it('packs from the models the last save packed, not the ones the film opened with', async () => {
    const { saver, save } = fakeSaver();
    const film: OpenFilm = { saver, files: OPENED };
    const given: string[][] = [];
    const crate = { folder: 'prop-crate', item: { id: 'class/Prop/crate' } } as never;
    // Packing adds the crate the first time; after that it only keeps what it's given.
    const pack: Pack = async (p, files) => {
      given.push(p.manifest.models.map((m) => m.item.id));
      const models = given.length === 1 ? [crate] : p.manifest.models;
      return { production: { ...p, manifest: { ...p.manifest, models } }, files, missing: [] };
    };
    const { result, rerender } = renderHook(
      ({ production }) => useSaving(production, film, null, pack),
      { initialProps: { production: titled('Kite') } },
    );
    await act(() => result.current.save('asked'));
    rerender({ production: titled('Kite 2') });
    await act(() => result.current.save('asked'));
    expect(given[1]).toEqual(['class/Prop/crate']);
    expect(save.mock.calls[1]![0].manifest.models.map((m) => m.item.id)).toEqual([
      'class/Prop/crate',
    ]);
  });

  it('falls back to the packed models and their files together', async () => {
    const { saver, save } = fakeSaver();
    const film: OpenFilm = { saver, files: OPENED };
    const crate = { folder: 'prop-crate', item: { id: 'class/Prop/crate' } } as never;
    const crateFiles = {
      audio: new Map(),
      models: new Map([['models/prop-crate/model.glb', new Uint8Array([1])]]),
    };
    let calls = 0;
    const pack: Pack = async (p) => {
      calls++;
      if (calls > 1) throw new Error('unreadable');
      return {
        production: { ...p, manifest: { ...p.manifest, models: [crate] } },
        files: crateFiles,
        missing: [],
      };
    };
    const { result, rerender } = renderHook(
      ({ production }) => useSaving(production, film, null, pack),
      { initialProps: { production: titled('Kite') } },
    );
    await act(() => result.current.save('asked'));
    rerender({ production: titled('Kite 2') });
    await act(() => result.current.save('asked'));
    const [written, files] = save.mock.calls[1]!;
    expect(written.manifest.models.map((m) => m.item.id)).toEqual(['class/Prop/crate']);
    expect(files).toBe(crateFiles);
  });

  it('keeps a model only the film has through a save without it, for Undo to bring back', async () => {
    const { saver, save } = fakeSaver();
    // An Alice world's own robot: in the film, and not in the class Backstage.
    const id = 'class/Prop/robot';
    const robot = {
      folder: 'robot',
      item: { id, files: { model: 'model.glb', thumbnail: 'thumbnail.webp' }, sketches: [] },
    } as never;
    const bytes = new Uint8Array([1]);
    const paths = ['models/robot/model.glb', 'models/robot/thumbnail.webp'];
    const film: OpenFilm = {
      saver,
      files: { audio: new Map(), models: new Map(paths.map((path) => [path, bytes])) },
    };
    const none = { list: async () => [], read: async () => bytes };
    const pack: Pack = (p, files) => packModels(p, files, none);
    const p = titled('Robot film');
    const cast = (models: readonly string[]): Production => ({
      ...p,
      manifest: { ...p.manifest, models: [robot] },
      scenes: p.scenes.map((scene, i) =>
        i > 0
          ? scene
          : {
              ...scene,
              setup: {
                ...scene.setup,
                objects: [
                  ...scene.setup.objects,
                  ...models.map((model) => ({
                    ...scene.setup.objects[0]!,
                    model: backstageId(model),
                  })),
                ],
              },
            },
      ),
    });
    const withRobot = cast([id]);
    const { result, rerender } = renderHook(
      ({ production }) => useSaving(production, film, null, pack),
      { initialProps: { production: withRobot } },
    );
    // The robot is taken out, and the film saves itself without it.
    rerender({ production: cast([]) });
    await act(() => result.current.save('asked'));
    expect(save.mock.calls[0]![1].models.size).toBe(0);
    // Undo: it's back in the scene, so it's back in the file, with its files.
    rerender({ production: withRobot });
    await act(() => result.current.save('asked'));
    const [written, files] = save.mock.calls[1]!;
    expect(written.manifest.models.map((m) => m.item.id)).toEqual([id]);
    expect([...files.models.keys()]).toEqual(paths);
    expect(result.current.status).toMatchObject({ kind: 'saved', missing: [] });
  });

  it('writes a model’s new licence, though the model itself was packed at an earlier save', async () => {
    const { saver, save } = fakeSaver();
    const film: OpenFilm = { saver, files: OPENED };
    const robot = (licence: string) =>
      ({ folder: 'robot', item: { id: 'class/Prop/robot', licence } }) as never;
    const p = titled('Robot film');
    const withRobot = (licence: string): Production => ({
      ...p,
      manifest: { ...p.manifest, models: [robot(licence)] },
    });
    const { result, rerender } = renderHook(({ production }) => useSaving(production, film, null), {
      initialProps: { production: withRobot('not-sure') },
    });
    await act(() => result.current.save('asked'));
    rerender({ production: withRobot('own-work') });
    await act(() => result.current.save('asked'));
    expect(save.mock.calls[1]![0].manifest.models[0]!.item.licence).toBe('own-work');
    expect((await result.current.packed()).production.manifest.models[0]!.item.licence).toBe(
      'own-work',
    );
  });

  it('gives Save a copy the packed film', async () => {
    const { saver } = fakeSaver();
    const film: OpenFilm = { saver, files: OPENED };
    const pack: Pack = async (p, files) => ({
      production: titled(`${p.manifest.title} (packed)`),
      files,
      missing: [],
    });
    const { result } = renderHook(() => useSaving(titled('Kite'), film, null, pack));
    const copy = await result.current.packed();
    expect(copy.production.manifest.title).toBe('Kite (packed)');
  });
});

describe('saving everything before the app closes', () => {
  function slow() {
    const finish: (() => void)[] = [];
    const written: string[] = [];
    let ok = true;
    const save = (p: Production) =>
      new Promise((resolve) =>
        finish.push(() => {
          written.push(p.manifest.title);
          resolve(
            ok
              ? { ok, key: 'film-1', savedAt: '2026-12-26T12:00:00.000Z' }
              : { ok, problem: { message: 'No room.' } },
          );
        }),
      );
    const film: OpenFilm = { saver: { save } as unknown as ProductionSaver, files: OPENED };
    const hook = renderHook(({ production }) => useSaving(production, film, null), {
      initialProps: { production: titled('Kite') },
    });
    const next = () => act(async () => finish.shift()!());
    return { hook, finish, written, next, fail: () => (ok = false) };
  }

  it('saves again when the film changes during a slow save', async () => {
    const { hook, finish, written, next } = slow();
    hook.rerender({ production: titled('Kite 2') });
    let done: boolean | null = null;
    await act(async () => void hook.result.current.saveAll().then((saved) => (done = saved)));
    // The first save is still being written, and someone goes on typing.
    hook.rerender({ production: titled('Kite 3') });
    await next();
    expect(done).toBeNull();
    await next();
    expect(done).toBe(true);
    expect(written).toEqual(['Kite 2', 'Kite 3']);
    expect(finish).toEqual([]);
  });

  // Undo and Redo give back the very same production, so what was last saved can come round again
  // while something else is being written (S1's review of #1418).
  it('saves again after an Undo during a save, though the film is as it was last saved', async () => {
    const { hook, written, next } = slow();
    const before = titled('Kite');
    hook.rerender({ production: before });
    await act(async () => void hook.result.current.save('auto'));
    await next();
    hook.rerender({ production: titled('Kite 2') });
    await act(async () => void hook.result.current.save('auto'));
    hook.rerender({ production: before });
    let done: boolean | null = null;
    await act(async () => void hook.result.current.saveAll().then((saved) => (done = saved)));
    expect(done).toBeNull();
    await next();
    await next();
    expect(done).toBe(true);
    expect(written).toEqual(['Kite', 'Kite 2', 'Kite']);
  });

  it('saves an Undo by itself too, and a Redo while the Undo is being saved', async () => {
    vi.useFakeTimers();
    try {
      const { hook, written, next } = slow();
      const wait = () => act(() => vi.advanceTimersByTimeAsync(AUTOSAVE_AFTER_MS));
      const [one, two] = [titled('Kite 1'), titled('Kite 2')];
      hook.rerender({ production: one });
      await wait();
      await next();
      hook.rerender({ production: two });
      await wait();
      // Undo while the second is being written, then Redo while the Undo is.
      hook.rerender({ production: one });
      await wait();
      await next();
      hook.rerender({ production: two });
      await wait();
      await next();
      await next();
      expect(written).toEqual(['Kite 1', 'Kite 2', 'Kite 1', 'Kite 2']);
      expect(await hook.result.current.saveAll()).toBe(true);
      expect(written).toHaveLength(4);
    } finally {
      vi.useRealTimers();
    }
  });

  it('never writes the next film over the one before, whose autosave was still waiting', async () => {
    vi.useFakeTimers();
    try {
      const { saver, save } = fakeSaver();
      const first: OpenFilm = { saver, files: OPENED };
      const { rerender } = renderHook(
        ({ production, film }: { production: Production; film: OpenFilm | null }) =>
          useSaving(production, film, null),
        { initialProps: { production: titled('Kite'), film: first as OpenFilm | null } },
      );
      rerender({ production: titled('Kite 2'), film: first });
      // A study task's film, which has no saver, and a first change to it.
      rerender({ production: titled('The task'), film: null });
      rerender({ production: titled('The task 2'), film: null });
      await act(() => vi.advanceTimersByTimeAsync(AUTOSAVE_AFTER_MS * 2));
      expect(save.mock.calls.map(([p]) => p.manifest.title)).toEqual([]);
    } finally {
      vi.useRealTimers();
    }
  });

  it('keeps the files of a film whose save ends late out of the film open by then', async () => {
    let finish = () => {};
    const late = {
      save: () =>
        new Promise((resolve) => {
          finish = () => resolve({ ok: true, key: 'film-1', savedAt: '2026-12-26T12:00:00.000Z' });
        }),
    } as unknown as ProductionSaver;
    const { saver, save } = fakeSaver();
    const theirs: ProductionFiles = {
      audio: new Map([['audio/theirs.mp3', new Uint8Array([1])]]),
      models: new Map([['models/theirs/model.glb', new Uint8Array([1])]]),
    };
    const { result, rerender } = renderHook(
      ({ production, film }: { production: Production; film: OpenFilm }) =>
        useSaving(production, film, null),
      { initialProps: { production: titled('Kite'), film: { saver: late, files: theirs } } },
    );
    await act(async () => void result.current.save('asked'));
    const next: OpenFilm = { saver, files: OPENED };
    rerender({ production: titled('Next'), film: next });
    await act(async () => finish());
    await act(() => result.current.save('asked'));
    const [production, files] = save.mock.calls[0]!;
    expect(production.manifest.title).toBe('Next');
    expect([...files.audio.keys(), ...files.models.keys()]).toEqual([]);
    expect(await result.current.saveAll()).toBe(true);
    expect(save).toHaveBeenCalledTimes(1);
  });

  it('writes nothing when nothing has changed, and says when a save fails', async () => {
    const { hook, written, next, fail } = slow();
    expect(await hook.result.current.saveAll()).toBe(true);
    expect(written).toEqual([]);
    fail();
    hook.rerender({ production: titled('Kite 2') });
    let done: boolean | null = null;
    await act(async () => void hook.result.current.saveAll().then((saved) => (done = saved)));
    await next();
    expect(done).toBe(false);
  });
});

describe('saving as another app comes in front', () => {
  afterEach(() => vi.restoreAllMocks());
  const show = (state: DocumentVisibilityState) =>
    act(async () => {
      vi.spyOn(document, 'visibilityState', 'get').mockReturnValue(state);
      document.dispatchEvent(new Event('visibilitychange'));
    });
  const start = (readOnly: string | null = null, open = true) => {
    const { saver, save } = fakeSaver();
    const film: OpenFilm | null = open ? { saver, files: OPENED } : null;
    const hook = renderHook(({ production }) => useSaving(production, film, readOnly), {
      initialProps: { production: titled('Kite') },
    });
    return { save, change: () => hook.rerender({ production: titled('Kite 2') }) };
  };

  it('saves a change at once, and once', async () => {
    const { save, change } = start();
    await show('hidden');
    expect(save).not.toHaveBeenCalled();
    change();
    await show('visible');
    expect(save).not.toHaveBeenCalled();
    await show('hidden');
    await show('hidden');
    expect(save.mock.calls.map(([p, , kind]) => [p.manifest.title, kind])).toEqual([
      ['Kite 2', 'auto'],
    ]);
  });

  it('does nothing for a film open to read only, or in a study task, which has no film', async () => {
    for (const { save, change } of [start('Read only.'), start(null, false)]) {
      change();
      await show('hidden');
      expect(save).not.toHaveBeenCalled();
    }
  });
});
