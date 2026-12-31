import type { ImportWorker } from '@storystage/backstage-import/worker-client';
import { browserHost, type HostInterface } from '@storystage/host';
import {
  exampleProduction,
  type FilmPicture,
  type Production,
  type ProductionFiles,
} from '@storystage/production';
import type { BackstageId } from '@storystage/story-api';
import { act, renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { servingShelf, shelfSound, SHELF_DOOR, SHELF_WAVES } from '../sound/testing.ts';

const SHELF_RAIN = shelfSound('kenney/Effect/rain', 'Rain', 4);
import { FilmPictures } from '../picture/filmPictures.ts';
import { useModelSource } from './useModelSource.ts';

const host: HostInterface = {
  ...browserHost,
  backstageFolder: '',
  classes: {
    ...browserHost.classes,
    backstage: () => {
      throw new Error('No class open.');
    },
  },
};
const NO_FILES: ProductionFiles = { audio: new Map(), models: new Map() };

/** A film carrying one packed model, and an import worker that counts its checks. */
function filmWithModel() {
  const p = exampleProduction();
  const gran = {
    folder: 'gran',
    item: { displayName: 'Gran' },
  } as unknown as Production['manifest']['models'][number];
  const production: Production = { ...p, manifest: { ...p.manifest, models: [gran] } };
  let checks = 0;
  const startWorker = (): ImportWorker => {
    checks++;
    let answer: ((event: { data: unknown }) => void) | null = null;
    return {
      postMessage: () =>
        queueMicrotask(() =>
          answer?.({
            data: {
              type: 'filmChecked',
              result: {
                checked: [],
                refused: [{ folder: 'gran', name: 'Gran', reason: 'Damaged.' }],
              },
            },
          }),
        ),
      addEventListener: (type: string, listener: (event: { data: unknown }) => void) => {
        if (type === 'message') answer = listener;
      },
      terminate: () => undefined,
    } as ImportWorker;
  };
  return { production, startWorker, checks: () => checks };
}

describe('useModelSource', () => {
  it("checks a film's packed models only once a stage asks, and once per film", async () => {
    const f = filmWithModel();
    const { result } = renderHook(() =>
      useModelSource(host, f.production, NO_FILES, { startWorker: f.startWorker }),
    );
    // A lesson that never opens the Screening room never pays for the check.
    expect(f.checks()).toBe(0);
    await result.current.prepare([]);
    await result.current.prepare(['class/Biped/gran']);
    expect(f.checks()).toBe(1);
    await waitFor(() => expect(result.current.refused.map((r) => r.name)).toEqual(['Gran']));
  });

  it('keeps what it checked when a model’s licence changes, and checks another film’s', async () => {
    const f = filmWithModel();
    const relisted = (change: object): Production => {
      const { manifest } = f.production;
      const models = manifest.models.map((m) => ({ ...m, item: { ...m.item, ...change } }));
      return { ...f.production, manifest: { ...manifest, models } as Production['manifest'] };
    };
    const { result, rerender } = renderHook(
      ({ p }) => useModelSource(host, p, NO_FILES, { startWorker: f.startWorker }),
      { initialProps: { p: f.production } },
    );
    await result.current.prepare([]);
    rerender({ p: relisted({ licence: 'own-work' }) });
    await result.current.prepare([]);
    expect(f.checks()).toBe(1);
    rerender({ p: relisted({ id: 'class/Biped/another' }) });
    await result.current.prepare([]);
    expect(f.checks()).toBe(2);
  });

  it('holds a film’s models for an export while another film is opened, then lets them go', async () => {
    const id = 'class/Prop/crate' as BackstageId;
    const item = {
      id,
      section: 'props',
      class: 'Prop',
      displayName: 'Crate',
      themes: [],
      files: { model: 'model.glb', thumbnail: 'thumb.webp' },
      joints: 'prop-only',
      defaultSize: { height: 1 },
      budget: { triangles: 12, textureMaxPx: 0 },
      licence: 'own-work',
      credit: 'Crate, made by our class',
      source: { author: 'our class' },
      origin: 'imported',
      sketches: [],
    };
    const other = exampleProduction();
    const p = {
      ...other,
      manifest: { ...other.manifest, models: [{ folder: 'crate', item }] },
    } as unknown as Production;
    const files: ProductionFiles = {
      audio: new Map(),
      models: new Map([['models/crate/model.glb', new Uint8Array([1])]]),
    };
    const startWorker = (): ImportWorker => {
      let answer: ((event: { data: unknown }) => void) | null = null;
      const data = { type: 'filmChecked', result: { checked: ['crate'], refused: [] } };
      return {
        postMessage: () => queueMicrotask(() => answer?.({ data })),
        addEventListener: (type: string, listener: (event: { data: unknown }) => void) => {
          if (type === 'message') answer = listener;
        },
        terminate: () => undefined,
      } as ImportWorker;
    };
    const { result, rerender } = renderHook(
      ({ film, given }) => useModelSource(host, film, given, { startWorker }),
      { initialProps: { film: p, given: files } },
    );
    const first = result.current.hold();
    const second = result.current.hold();
    // Another film is opened before the first one's models have even been checked.
    rerender({ film: other, given: NO_FILES });
    await first.prepare([id]);
    expect(first.source.find(id)).toMatchObject({ bytes: new Uint8Array([1]) });
    expect(first.item(id)?.displayName).toBe('Crate');
    // They aren't the film's that's open now.
    await result.current.prepare([id]);
    expect(result.current.source.find(id)).toBeNull();

    first.release();
    first.release();
    expect(second.source.find(id)).not.toBeNull();
    second.release();
    expect(second.source.find(id)).toBeNull();
  });

  it('holds a film’s pictures for an export while another film is opened', () => {
    const [sea, sky] = [new Uint8Array([1]), new Uint8Array([2])];
    const pictures = new FilmPictures();
    pictures.reset(new Map([['pictures/sea.png', sea]]));
    const { result } = renderHook(() =>
      useModelSource(host, exampleProduction(), NO_FILES, { pictures }),
    );
    const held = result.current.hold();
    expect(held.source.picture('sea')).toBe(sea);
    pictures.reset(new Map([['pictures/sky.png', sky]]));
    expect(held.source.picture('sea')).toBe(sea);
    // Nor has it the other film's.
    expect(held.source.picture('sky')).toBeNull();
    expect(result.current.source.picture!('sea')).toBeNull();
    held.release();
    expect(held.source.picture('sea')).toBeNull();
  });

  it('gives a stage the film’s pictures, one just added too, and one taken off, by their ids', () => {
    const picture = (id: string): FilmPicture => ({
      ...{ id, label: 'A picture', file: `${id}.png`, bytes: 1, width: 1, height: 1 },
      ...{ licence: 'own-work', credit: 'Our class' },
    });
    const filmWith = (...ids: string[]): Production => {
      const p = exampleProduction();
      return { ...p, manifest: { ...p.manifest, pictures: ids.map(picture) } };
    };
    const pictures = new FilmPictures();
    pictures.reset(new Map([['pictures/sea.png', new Uint8Array([1])]]));
    const { result, rerender } = renderHook(
      ({ p }) => useModelSource(host, p, NO_FILES, { pictures }),
      { initialProps: { p: filmWith('sea') } },
    );
    const { source } = result.current;
    expect(source.picture!('sea')).toEqual(new Uint8Array([1]));
    expect(source.picture!('sky')).toBeNull();
    pictures.add(picture('sky'), new Uint8Array([2]));
    rerender({ p: filmWith('sea', 'sky', 'lost') });
    expect(source.picture!('sky')).toEqual(new Uint8Array([2]));
    expect(source.picture!('lost')).toBeNull();
    // Only a whole id is a picture's.
    expect(source.picture!('se')).toBeNull();
    // An export that began before it was taken off still shows it.
    rerender({ p: filmWith('sky') });
    expect(source.picture!('sea')).toEqual(new Uint8Array([1]));
    // The same source, so no stage starts again.
    expect(result.current.source).toBe(source);
  });

  it('lists the shipped sound shelf, and reads a shelf sound’s file once (spec 17 section 2b)', async () => {
    const folder = '/shelf-test';
    const served = servingShelf(folder, [SHELF_WAVES, SHELF_DOOR]);
    const { result } = renderHook(() =>
      useModelSource({ ...host, backstageFolder: folder }, exampleProduction(), NO_FILES, {
        fetch: served.fetch,
      }),
    );
    expect(result.current.shelf).toEqual([]);
    await waitFor(() =>
      expect(result.current.shelf.map((s) => s.id)).toEqual([SHELF_WAVES.id, SHELF_DOOR.id]),
    );
    const bytes = await result.current.shelfBytes(SHELF_DOOR.id);
    expect([...(bytes ?? [])]).toEqual([1, 2, 3]);
    await result.current.shelfBytes(SHELF_DOOR.id);
    expect(served.fetched.get(`${folder}/sounds/door-creak.mp3`)).toBe(1);
    // One the shelf hasn't got plays as silence.
    expect(await result.current.shelfBytes('kenney/Effect/nothing')).toBeNull();
  });

  it('gives the shipped Backstage’s credits for the About screen, once it opens', async () => {
    const folder = '/credits-test';
    const served = servingShelf(folder, [SHELF_WAVES, SHELF_DOOR]);
    const { result } = renderHook(() =>
      useModelSource({ ...host, backstageFolder: folder }, exampleProduction(), NO_FILES, {
        fetch: served.fetch,
      }),
    );
    expect(result.current.credits).toEqual({ models: [], sounds: [] });
    await waitFor(() =>
      expect(result.current.credits.sounds.map((s) => s.title)).toEqual(['Music', 'Sound effects']),
    );
    expect(result.current.credits.sounds[0]!.lines.map((l) => l.id)).toEqual([SHELF_WAVES.id]);
    expect(result.current.credits.models).toEqual([]);
  });

  it('says when Carnegie Mellon’s Alice models are among them, for About to credit (0096)', async () => {
    const model = {
      id: 'alice/Prop/terrain-hill',
      section: 'props',
      class: 'Prop',
      displayName: 'Terrain, hill',
      themes: [],
      files: { model: 'models/terrain.glb', thumbnail: 'thumbs/terrain.webp' },
      joints: 'prop-only',
      defaultSize: { height: 0.5 },
      budget: { triangles: 100, textureMaxPx: 16 },
      licence: 'permission',
      permission: 'docs/legal/permissions/cmu-alice-models.md',
      alice: { key: 'Prop/Terrain', variant: 'HILL' },
      credit: 'Terrain from Alice 3, Carnegie Mellon University, changed for StoryStage',
      source: { url: 'https://www.alice.org/', retrieved: '2026-12-25' },
      origin: 'shipped',
      sketches: [],
    };
    const backstageFolder = '/alice-credits-test';
    const fetch = async () =>
      Response.json({ manifestVersion: '2.5.0', items: [model], sounds: [] });
    const { result } = renderHook(() =>
      useModelSource({ ...host, backstageFolder }, exampleProduction(), NO_FILES, { fetch }),
    );
    await waitFor(() => expect(result.current.credits.models).toHaveLength(1));
    expect(result.current.credits.alice).toBe(true);
    expect([...result.current.credits.permitted!]).toEqual([model.id]);
  });

  it('is opening until the shipped Backstage and the class’s have both opened, or can’t (S1)', async () => {
    const folder = '/opening-test';
    const served = servingShelf(folder, [SHELF_WAVES]);
    /** A class whose list of models is read only when the test says. */
    const classOf = (list: () => Promise<never[]>): HostInterface => ({
      ...host,
      backstageFolder: folder,
      classes: {
        ...host.classes,
        backstage: () => ({ list }) as unknown as ReturnType<HostInterface['classes']['backstage']>,
      },
    });
    const opened = (from: HostInterface) =>
      renderHook(() => useModelSource(from, exampleProduction(), NO_FILES, { fetch: served.fetch }))
        .result;
    let listed = (_: never[]) => {};
    let refuse = (_: Error) => {};
    const slow = opened(classOf(() => new Promise((resolve) => (listed = resolve))));
    const broken = opened(classOf(() => new Promise((_, reject) => (refuse = reject))));
    // The shipped one is open, and the class's isn't yet.
    await waitFor(() => expect(slow.current.shelf).toHaveLength(1));
    await waitFor(() => expect(broken.current.shelf).toHaveLength(1));
    expect(slow.current.opening).toBe(true);
    expect(broken.current.opening).toBe(true);
    listed([]);
    refuse(new Error('Damaged.'));
    await waitFor(() => expect(slow.current.opening).toBe(false));
    await waitFor(() => expect(broken.current.opening).toBe(false));
    // With no class open, only the shipped one is waited for.
    const alone = opened({ ...host, backstageFolder: folder });
    expect(alone.current.opening).toBe(true);
    await waitFor(() => expect(alone.current.opening).toBe(false));
  });

  it('keeps only the most recently played shelf files, up to its cap (S4: a 4 GB Chromebook)', async () => {
    const folder = '/shelf-cap-test';
    const served = servingShelf(folder, [SHELF_WAVES, SHELF_DOOR, SHELF_RAIN]);
    const { result } = renderHook(() =>
      useModelSource({ ...host, backstageFolder: folder }, exampleProduction(), NO_FILES, {
        fetch: served.fetch,
        // Two 3-byte files.
        shelfKept: 6,
      }),
    );
    await waitFor(() => expect(result.current.shelf).toHaveLength(3));
    const times = (id: string) => served.fetched.get(`${folder}/sounds/${id}.mp3`) ?? 0;
    await result.current.shelfBytes(SHELF_WAVES.id);
    await result.current.shelfBytes(SHELF_DOOR.id);
    // Waves played again is the most recent, so Door creak goes when Rain comes.
    await result.current.shelfBytes(SHELF_WAVES.id);
    await result.current.shelfBytes(SHELF_RAIN.id);
    await result.current.shelfBytes(SHELF_WAVES.id);
    expect(times('waves')).toBe(1);
    await result.current.shelfBytes(SHELF_DOOR.id);
    expect(times('door-creak')).toBe(2);
  });

  it('lists the class’s models again when asked: one added, and one removed that a film still uses (S8, 27 Dec)', async () => {
    const model = (name: string) => {
      const id = `class/Prop/${name}`;
      const record = {
        id,
        section: 'props',
        class: 'Prop',
        displayName: name,
        themes: [],
        files: { model: 'model.glb', thumbnail: 'thumb.webp' },
        joints: 'prop-only',
        defaultSize: { height: 1 },
        budget: { triangles: 12, textureMaxPx: 0 },
        licence: 'own-work',
        credit: `${name}, made by our class`,
        source: { author: 'our class' },
        origin: 'imported',
        sketches: [],
      };
      return { id, record };
    };
    const [crate, duck] = [model('crate'), model('duck')];
    let stored = [crate];
    const read = vi.fn(async (_id: string, _path: string) => new Uint8Array([1]));
    const store = { list: async () => stored, read };
    const from = {
      ...host,
      classes: { ...host.classes, backstage: () => store },
    } as unknown as HostInterface;
    const { result } = renderHook(() => useModelSource(from, exampleProduction(), NO_FILES));
    const shown = () => result.current.catalogue.map((i) => i.id);
    await waitFor(() => expect(shown()).toEqual([crate.id]));
    // Its card's picture, with no film using it: the model itself isn't read.
    const crateId = crate.id as BackstageId;
    expect(result.current.thumbnail(crateId)).toBeNull();
    const picture = await result.current.readThumbnail!(crateId);
    expect(picture).toMatch(/^blob:/);
    expect(result.current.thumbnail(crateId)).toBe(picture);
    expect(read.mock.calls).toEqual([[crate.id, 'thumb.webp']]);
    // The film open now has the crate on its stage.
    await result.current.prepare([crate.id]);
    const found = () => result.current.source.find(crate.id as BackstageId);
    const before = found();
    expect(before).toMatchObject({ url: '', bytes: new Uint8Array([1]) });

    stored = [crate, duck];
    await act(() => result.current.relistClass());
    expect(shown()).toEqual([crate.id, duck.id]);

    stored = [duck];
    await act(() => result.current.relistClass());
    expect(shown()).toEqual([duck.id]);
    expect(result.current.item(crate.id as BackstageId)?.displayName).toBe('crate');
    expect(found()).toEqual(before);

    // Nothing changed, so nothing is drawn again.
    const handle = result.current;
    await act(() => handle.relistClass());
    expect(result.current).toBe(handle);
  });

  it('answers from the shipped Backstage first, and finds nothing it has not got', () => {
    const { result } = renderHook(() => useModelSource(host, exampleProduction(), NO_FILES));
    expect(result.current.source.find('nowhere/Prop/thing' as never)).toBeNull();
    expect(result.current.item('nowhere/Prop/thing' as never)).toBeUndefined();
  });
});
