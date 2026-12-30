import { describe, expect, it } from 'vitest';
import {
  filmBackstage,
  openClassBackstage,
  type ClassModelStore,
  type ObjectUrls,
} from './blob-backstage.ts';
import { backstageFrom, combineBackstages } from './loader.ts';
import { MANIFEST_VERSION, type BackstageItem } from './manifest.ts';

const record = (id: string, extra: Partial<BackstageItem> = {}): BackstageItem =>
  ({
    id,
    section: 'props',
    class: 'Prop',
    displayName: id.split('/').pop()!,
    themes: [],
    files: { model: 'model.glb', thumbnail: 'thumbnail.webp' },
    joints: 'prop-only',
    defaultSize: { height: 1 },
    budget: { triangles: 12, textureMaxPx: 0 },
    licence: 'own-work',
    credit: `${id.split('/').pop()}, made by our class`,
    origin: 'imported',
    sketches: [],
    ...extra,
  }) as BackstageItem;

/** Stand-in object URLs: numbered, with what each was made from, and which were revoked. */
function fakeUrls() {
  const made: { url: string; type: string; size: number }[] = [];
  const revoked: string[] = [];
  const urls: ObjectUrls = {
    create(blob) {
      const url = `blob:test/${made.length + 1}`;
      made.push({ url, type: blob.type, size: blob.size });
      return url;
    },
    revoke: (url) => void revoked.push(url),
  };
  return { urls, made, revoked };
}

const bytes = (n: number) => new Uint8Array(n).fill(7);

describe('filmBackstage (decision 0049)', () => {
  const crate = record('class/Prop/crate');
  const files = new Map([
    ['models/prop-crate/model.glb', bytes(10)],
    ['models/prop-crate/thumbnail.webp', bytes(3)],
  ]);

  it('gives the stage a film’s own bytes for its packed models, and blob: URLs for pictures only', () => {
    const { urls, made } = fakeUrls();
    const { backstage } = filmBackstage([{ folder: 'prop-crate', item: crate }], files, {
      checked: ['prop-crate'],
      urls,
    });
    expect(made).toEqual([]);
    const model = files.get('models/prop-crate/model.glb')!;
    expect(backstage.find(crate.id)).toEqual({ url: '', bytes: model, joints: 'prop-only' });
    // The same bytes each time, not a copy of them.
    expect(backstage.find(crate.id)!.bytes).toBe(model);
    // The app's security policy refuses to read from a blob: address, so a model never has one.
    expect(made).toEqual([]);
    expect(backstage.thumbnail(crate.id)).toBe('blob:test/1');
    expect(backstage.thumbnail(crate.id)).toBe('blob:test/1');
    expect(made.map((m) => [m.type, m.size])).toEqual([['image/webp', 3]]);
    expect(backstage.items.map((i) => i.id)).toEqual([crate.id]);
    expect(backstage.credits()[0]!.lines[0]!.text).toBe('crate, made by our class');
  });

  it('gives a packed model’s sketches as SVG blob: URLs, standing when the pose wasn’t drawn', () => {
    const { urls, made } = fakeUrls();
    const drawn = record('class/Prop/crate', {
      sketches: [{ facing: 'front', file: 'sketches/front.svg' }],
    });
    const { backstage } = filmBackstage(
      [{ folder: 'prop-crate', item: drawn }],
      new Map([...files, ['models/prop-crate/sketches/front.svg', bytes(5)]]),
      { checked: ['prop-crate'], urls },
    );
    expect(backstage.sketch(drawn.id, 'front', 'walk')).toBe('blob:test/1');
    expect(backstage.sketch(drawn.id, 'front')).toBe('blob:test/1');
    expect(backstage.sketch(drawn.id, 'side')).toBeNull();
    expect(made).toEqual([{ url: 'blob:test/1', type: 'image/svg+xml', size: 5 }]);
  });

  it('shows only the models that passed the check, as a film is untrusted (spec 03, 1.3)', () => {
    const { urls } = fakeUrls();
    const unchecked = filmBackstage([{ folder: 'prop-crate', item: crate }], files, {
      checked: [],
      urls,
    });
    expect(unchecked.backstage.items).toEqual([]);
    expect(unchecked.backstage.find(crate.id)).toBeNull();
  });

  it('revokes every URL it made, and finds nothing after', () => {
    const { urls, revoked } = fakeUrls();
    const film = filmBackstage([{ folder: 'prop-crate', item: crate }], files, {
      checked: ['prop-crate'],
      urls,
    });
    film.backstage.find(crate.id);
    film.backstage.thumbnail(crate.id);
    film.dispose();
    expect(revoked).toEqual(['blob:test/1']);
    expect(film.backstage.find(crate.id)).toBeNull();
  });

  it('leaves out records that aren’t imported models, and finds none for a missing file', () => {
    const { urls } = fakeUrls();
    const { backstage } = filmBackstage(
      [
        { folder: 'a', item: { ...crate, origin: 'shipped' } },
        { folder: 'b', item: { not: 'a record' } },
        { folder: 'c', item: record('class/Prop/lost') },
      ],
      files,
      { checked: ['a', 'b', 'c'], urls },
    );
    expect(backstage.items.map((i) => i.id)).toEqual(['class/Prop/lost']);
    expect(backstage.find('class/Prop/lost' as BackstageItem['id'])).toBeNull();
  });
});

describe('openClassBackstage (decision 0066)', () => {
  function store(fail = new Set<string>()) {
    const reads: string[] = [];
    const s: ClassModelStore = {
      list: async () => [
        { id: 'class/Prop/crate', record: record('class/Prop/crate') },
        { id: 'class/Prop/duck', record: record('class/Prop/duck') },
        { id: 'class/Prop/odd', record: record('class/Prop/other') },
      ],
      read: async (id, path) => {
        reads.push(`${id} ${path}`);
        if (fail.has(id)) throw Object.assign(new Error('locked'), { code: 'locked' });
        return bytes(4);
      },
    };
    return { store: s, reads };
  }

  it('lists the records at once, and reads a model’s files only when it’s prepared', async () => {
    const { store: s, reads } = store();
    const { urls, made } = fakeUrls();
    const view = await openClassBackstage(s, urls);
    // A record whose id doesn't match its entry is left out.
    expect(view.backstage.items.map((i) => i.id)).toEqual(['class/Prop/crate', 'class/Prop/duck']);
    expect(view.backstage.find('class/Prop/crate' as BackstageItem['id'])).toBeNull();
    expect(reads).toEqual([]);
    await view.prepare(['class/Prop/crate', 'class/Prop/nowhere']);
    expect(reads.sort()).toEqual(['class/Prop/crate model.glb', 'class/Prop/crate thumbnail.webp']);
    const { bytes: model } = view.backstage.find('class/Prop/crate' as BackstageItem['id'])!;
    expect(model).toEqual(bytes(4));
    expect(view.backstage.find('class/Prop/duck' as BackstageItem['id'])).toBeNull();
    await view.prepare(['class/Prop/crate']);
    expect(reads).toHaveLength(2); // read once
    // Kept for the next stage that asks, until the view goes.
    expect(view.backstage.find('class/Prop/crate' as BackstageItem['id'])?.bytes).toBe(model);
    expect(made).toEqual([]);
    view.dispose();
    expect(view.backstage.find('class/Prop/crate' as BackstageItem['id'])).toBeNull();
  });

  it('reads a model once when two prepares overlap, as a load and a preload can (S2)', async () => {
    const { store: s, reads } = store();
    const view = await openClassBackstage(s, fakeUrls().urls);
    await Promise.all([view.prepare(['class/Prop/crate']), view.prepare(['class/Prop/crate'])]);
    expect(reads).toHaveLength(2); // the model and its thumbnail, once each
    expect(view.backstage.find('class/Prop/crate' as BackstageItem['id'])?.bytes).toEqual(bytes(4));
  });

  it('reads only a model’s picture for its card, once, and never the model (S5)', async () => {
    const { store: s, reads } = store();
    const view = await openClassBackstage(s, fakeUrls().urls);
    const crate = 'class/Prop/crate' as BackstageItem['id'];
    expect(view.backstage.thumbnail(crate)).toBeNull();
    const [one, two] = await Promise.all([view.picture(crate), view.picture(crate)]);
    expect(one).toMatch(/^blob:/);
    expect(two).toBe(one);
    expect(reads).toEqual(['class/Prop/crate thumbnail.webp']);
    expect(view.backstage.thumbnail(crate)).toBe(one);
    expect(view.backstage.find(crate)).toBeNull();
    // A film then uses it: only the rest is read.
    await view.prepare([crate]);
    expect(reads).toEqual(['class/Prop/crate thumbnail.webp', 'class/Prop/crate model.glb']);
    expect(await view.picture(crate)).toBe(one);
    expect(await view.picture('class/Prop/nowhere' as BackstageItem['id'])).toBeNull();
  });

  it('has no picture for a model it can’t read, and tries again when asked again', async () => {
    const fail = new Set(['class/Prop/duck']);
    const { store: s } = store(fail);
    const view = await openClassBackstage(s, fakeUrls().urls);
    const duck = 'class/Prop/duck' as BackstageItem['id'];
    expect(await view.picture(duck)).toBeNull();
    fail.clear();
    expect(await view.picture(duck)).toMatch(/^blob:/);
    view.dispose();
    expect(await view.picture(duck)).toBeNull();
  });

  it('reads nothing once disposed, and keeps nothing from a read under way', async () => {
    const { store: s, reads } = store();
    const view = await openClassBackstage(s, fakeUrls().urls);
    const under = view.prepare(['class/Prop/duck']);
    view.dispose();
    await under;
    await view.prepare(['class/Prop/crate']);
    expect(reads.filter((r) => r.startsWith('class/Prop/crate'))).toEqual([]);
    expect(view.backstage.find('class/Prop/duck' as BackstageItem['id'])).toBeNull();
  });

  it('finds a model imported since it was made, listing again only for a class id it doesn’t know', async () => {
    const stored = [{ id: 'class/Prop/crate', record: record('class/Prop/crate') }];
    let lists = 0;
    const s: ClassModelStore = {
      list: async () => {
        lists++;
        return [...stored];
      },
      read: async () => bytes(4),
    };
    const view = await openClassBackstage(s, fakeUrls().urls);
    await view.prepare(['class/Prop/crate']);
    const crate = view.backstage.find('class/Prop/crate' as BackstageItem['id'])!.bytes;
    expect(lists).toBe(1);
    // A teacher imports a duck in Settings while the tab stays mounted.
    stored.push({ id: 'class/Prop/duck', record: record('class/Prop/duck') });
    await view.prepare(['kaykit/Prop/mug', 'class/Prop/crate']);
    expect(lists).toBe(1); // a shipped id, and known ones: no listing
    await view.prepare(['class/Prop/duck']);
    expect(lists).toBe(2);
    expect(view.backstage.items.map((i) => i.id)).toEqual(['class/Prop/crate', 'class/Prop/duck']);
    expect(view.backstage.find('class/Prop/duck' as BackstageItem['id'])?.bytes).toEqual(bytes(4));
    // A class id the store doesn't have (a film's own packed model) lists once, not every time.
    await view.prepare(['class/Prop/only-in-a-film']);
    await view.prepare(['class/Prop/only-in-a-film']);
    expect(lists).toBe(3);
    // The one already read is kept.
    expect(view.backstage.find('class/Prop/crate' as BackstageItem['id'])!.bytes).toBe(crate);
  });

  it('lists the store again when asked, and still finds a model that has gone (S8, 27 Dec)', async () => {
    const crate = { id: 'class/Prop/crate', record: record('class/Prop/crate') };
    const duck = { id: 'class/Prop/duck', record: record('class/Prop/duck') };
    let stored = [crate];
    let broken = false;
    const s: ClassModelStore = {
      list: async () => {
        if (broken) throw new Error('locked');
        return [...stored];
      },
      read: async () => bytes(4),
    };
    const view = await openClassBackstage(s, fakeUrls().urls);
    const { items, item, find } = view.backstage;
    const shown = () => items.map((i) => i.id);
    await view.prepare([crate.id]);
    const model = find(crate.id as BackstageItem['id'])!.bytes;
    stored = [crate, duck];
    await view.relist();
    expect(shown()).toEqual([crate.id, duck.id]);
    // The crate goes to the bin. It leaves the list, and a film already open keeps it.
    stored = [duck];
    await view.relist();
    expect(shown()).toEqual([duck.id]);
    expect(item(crate.id as BackstageItem['id'])?.displayName).toBe('crate');
    expect(find(crate.id as BackstageItem['id'])!.bytes).toBe(model);
    // Back from the bin, as it was.
    stored = [crate, duck];
    await view.relist();
    expect(shown()).toEqual([crate.id, duck.id]);
    // A store that can't be read leaves what was listed.
    broken = true;
    await view.relist();
    expect(shown()).toEqual([crate.id, duck.id]);
  });

  it('reads a model’s sketches when it’s prepared; one it can’t read stays null, the model found', async () => {
    const drawn = record('class/Prop/crate', {
      sketches: [
        { facing: 'front', file: 'sketches/front.svg' },
        { facing: 'side', file: 'sketches/side.svg' },
      ],
    });
    const reads: string[] = [];
    const s: ClassModelStore = {
      list: async () => [{ id: drawn.id, record: drawn }],
      read: async (_id, path) => {
        reads.push(path);
        if (path === 'sketches/side.svg') throw new Error('locked');
        return bytes(4);
      },
    };
    const view = await openClassBackstage(s, fakeUrls().urls);
    expect(view.backstage.sketch(drawn.id, 'front')).toBeNull();
    await view.prepare([drawn.id]);
    expect(reads.sort()).toEqual([
      'model.glb',
      'sketches/front.svg',
      'sketches/side.svg',
      'thumbnail.webp',
    ]);
    expect(view.backstage.sketch(drawn.id, 'front')).toMatch(/^blob:/);
    expect(view.backstage.sketch(drawn.id, 'side')).toBeNull();
    expect(view.backstage.find(drawn.id)?.bytes).toEqual(bytes(4));
  });

  it('leaves a model it can’t read not found, so it shows as a stand-in', async () => {
    const { store: s } = store(new Set(['class/Prop/duck']));
    const view = await openClassBackstage(s, fakeUrls().urls);
    await view.prepare(['class/Prop/duck']);
    expect(view.backstage.find('class/Prop/duck' as BackstageItem['id'])).toBeNull();
  });

  it('combines as shipped, film, class: the shipped one first, the film’s copy before the class’s', async () => {
    const shippedItem = {
      ...record('kaykit/Prop/crate'),
      origin: 'shipped',
      licence: 'CC0-1.0',
      credit: 'Crate by Kay (CC0)',
      source: { url: 'https://example.org' },
    } as BackstageItem;
    const shipped = backstageFrom(
      { manifestVersion: MANIFEST_VERSION, items: [shippedItem], sounds: [] },
      '/b/',
    );
    const film = filmBackstage(
      [{ folder: 'prop-crate', item: record('class/Prop/crate') }],
      new Map([['models/prop-crate/model.glb', bytes(2)]]),
      { checked: ['prop-crate'], urls: fakeUrls().urls },
    );
    const { store: s, reads } = store();
    const cls = await openClassBackstage(s, fakeUrls().urls);
    const all = combineBackstages(shipped, film.backstage, cls.backstage);
    expect(all.find('kaykit/Prop/crate' as BackstageItem['id'])?.url).toBe('/b/model.glb');
    // The film's copy answers, with no read from the class.
    expect(all.find('class/Prop/crate' as BackstageItem['id'])?.bytes).toEqual(bytes(2));
    expect(reads).toEqual([]);
    // A class model the film doesn't carry needs preparing.
    expect(all.find('class/Prop/duck' as BackstageItem['id'])).toBeNull();
    await cls.prepare(['class/Prop/duck']);
    expect(all.find('class/Prop/duck' as BackstageItem['id'])?.bytes).toEqual(bytes(4));
  });
});
