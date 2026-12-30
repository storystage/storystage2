import { describe, expect, it } from 'vitest';
import { storedClassFolders } from './class-folders.ts';
import { BinChangedError, FileError } from './files.ts';
import type { Progress } from './progress.ts';
import { checkPath, isSafePart, type FileStore } from './store.ts';
import { memoryStore } from './testing/memory-files.ts';

const bytes = (text: string) => new TextEncoder().encode(text);
const text = (data: Uint8Array) => new TextDecoder().decode(data);

/** A memory store whose writes fail from the `failAt`th one on, as a full disk or a crash would. */
function failingStore(): FileStore & {
  failAt: number;
  readonly files: ReadonlyMap<string, Uint8Array>;
} {
  const inner = memoryStore();
  let writes = 0;
  const store = {
    ...inner,
    files: inner.files,
    failAt: Infinity,
    async write(path: readonly string[], data: Uint8Array) {
      writes += 1;
      if (writes >= store.failAt) throw new FileError('full');
      return inner.write(path, data);
    },
  };
  return store;
}

describe('a save is atomic (spec 05 section 6.3)', () => {
  const setUp = async () => {
    const store = failingStore();
    const folders = storedClassFolders(store);
    const folder = await folders.open((await folders.addPupil('Ava')).id);
    const { key } = await folder.write(null, 'Film', bytes('whole'));
    return { store, folder, key, writesSoFar: store.files.size };
  };

  it.each([
    ['writing the new version', 1],
    ['writing meta.json', 2],
  ])('a failure while %s leaves the last whole version', async (_step, nth) => {
    const { store, folder, key } = await setUp();
    // class.json, the first version and its meta.json are the first three writes.
    store.failAt = 3 + nth;
    await expect(folder.write(key, 'Film', bytes('half'))).rejects.toMatchObject({ code: 'full' });
    expect(text(await folder.read(key))).toBe('whole');
    expect(await folder.backups(key)).toEqual([]);
  });

  it('the next save removes what a failed one left behind', async () => {
    const { store, folder, key } = await setUp();
    store.failAt = 5;
    await expect(folder.write(key, 'Film', bytes('half'))).rejects.toThrow();
    store.failAt = Infinity;
    await folder.write(key, 'Film', bytes('next'), { backup: false });
    const kept = [...store.files.keys()].filter((name) => name.includes(key));
    expect(kept.length).toBe(2);
    expect(text(await folder.read(key))).toBe('next');
  });

  it('a folder with no whole meta.json isn’t listed', async () => {
    const store = failingStore();
    const folders = storedClassFolders(store);
    const folder = await folders.open((await folders.addPupil('Ava')).id);
    store.failAt = 3;
    await expect(folder.write(null, 'Film', bytes('x'))).rejects.toThrow();
    expect(await folder.list()).toEqual([]);
  });
});

describe('first saves that never finished (S4’s review of #194)', () => {
  const setUp = async () => {
    let time = Date.parse('2026-11-08T10:00:00Z');
    const store = failingStore();
    const folders = storedClassFolders(store, { clock: () => new Date(time) });
    const pupil = await folders.addPupil('Ava');
    const folder = await folders.open(pupil.id);
    store.failAt = 3; // the meta.json of the first save
    await expect(folder.write(null, 'Film', bytes('x'))).rejects.toThrow();
    store.failAt = Infinity;
    const left = () => [...store.files.keys()].filter((name) => name.startsWith('pupils/'));
    return { folders, pupil, left, later: (ms: number) => (time += ms) };
  };

  it('are swept away when the pupil’s folder is next opened, a minute on', async () => {
    const { folders, pupil, left, later } = await setUp();
    expect(left()).toHaveLength(1);
    later(61_000);
    await folders.open(pupil.id);
    expect(left()).toEqual([]);
  });

  it('are left alone while they could still be another window’s save in progress', async () => {
    const { folders, pupil, left, later } = await setUp();
    later(10_000);
    await folders.open(pupil.id);
    expect(left()).toHaveLength(1);
  });

  it('leave whole productions, and files the folders didn’t write, alone', async () => {
    const store = memoryStore();
    const folders = storedClassFolders(store, { clock: () => new Date(0) });
    const pupil = await folders.addPupil('Ava');
    const { key } = await (await folders.open(pupil.id)).write(null, 'Film', bytes('x'));
    await store.write(['pupils', pupil.id, 'production-stranger', 'notes.txt'], bytes('?'));
    const later = storedClassFolders(store);
    expect(text(await (await later.open(pupil.id)).read(key))).toBe('x');
    expect(
      await store.read(['pupils', pupil.id, 'production-stranger', 'notes.txt']),
    ).not.toBeNull();
  });
});

describe('a film that can’t be read is kept until the bin is emptied (spec 05 section 6.2)', () => {
  /** Ava has a film that's fine, and one with two versions whose meta.json is damaged by `how`. */
  const setUp = async (how: 'cut short' | 'empty' | 'missing' | 'held') => {
    const inner = memoryStore();
    let held = '';
    /** Refuses a file another program holds, and its folder if `folderToo`, as Windows does. */
    const check = (path: readonly string[], folderToo: boolean) => {
      if (held === '') return;
      const name = path.join('/');
      const inIt = [...inner.files.keys()].some(
        (f) => f.startsWith(`${name}/`) && f.endsWith(held),
      );
      if (name.endsWith(held) || (folderToo && inIt)) throw new FileError('locked');
    };
    const store: FileStore = {
      ...inner,
      read: async (path) => (check(path, false), inner.read(path)),
      write: async (path, data) => (check(path, false), inner.write(path, data)),
      remove: async (path) => (check(path, true), inner.remove(path)),
      move: async (from, to) => (check(from, folderHeld), inner.move(from, to)),
    };
    let folderHeld = false;
    const folders = storedClassFolders(store);
    const device = await folders.openDevice();
    const own = await device.write(null, 'Device film', bytes('device'));
    const ava = await folders.addPupil('Ava');
    const folder = await folders.open(ava.id);
    await folder.write(null, 'Fine', bytes('fine'));
    const { key } = await folder.write(null, 'Damaged', bytes('one'));
    await folder.write(key, 'Damaged', bytes('two'));
    const damage = async (owner: string, film: string) => {
      const meta = ['pupils', owner, film, 'meta.json'];
      if (how === 'cut short') await inner.write(meta, bytes('{"layout":2,"na'));
      if (how === 'empty') await inner.write(meta, new Uint8Array());
      if (how === 'missing') await inner.remove(meta);
      if (how === 'held') held = `${film}/meta.json`;
    };
    /** What's kept of a film, wherever it is: its place, and its versions' bytes. */
    const where = (film: string) => {
      const files = [...inner.files].filter(([name]) => name.includes(`/${film}/`));
      return {
        places: [...new Set(files.map(([name]) => name.split('/').slice(0, 2).join('/')))],
        versions: files
          .filter(([name]) => name.endsWith('.storystage'))
          .map(([, data]) => text(data))
          .sort(),
      };
    };
    const letGo = () => (held = '');
    /** Another program holds a file, by the end of its path, and its folder can't be moved. */
    const hold = (end: string) => {
      held = end;
      folderHeld = true;
    };
    return { store: inner, folders, ava, key, own, damage, where, hold, letGo };
  };

  describe.each(['cut short', 'empty', 'missing', 'held'] as const)('its meta.json %s', (how) => {
    it('goes to the bin with its pupil, comes back with them, and is deleted with the bin', async () => {
      const { store, folders, ava, key, damage, where, letGo } = await setUp(how);
      await damage(ava.id, key);
      await folders.open(ava.id);

      await folders.removePupil(ava.id);
      expect((await folders.bin()).map((film) => film.name)).toEqual(['Fine']);
      const kept = { places: [`bin/${ava.id}`], versions: ['one', 'two'] };
      expect(where(key)).toEqual(kept);

      await folders.restorePupil(ava.id);
      expect(where(key)).toEqual({ ...kept, places: [`pupils/${ava.id}`] });

      await folders.removePupil(ava.id);
      if (how === 'held') letGo();
      await folders.emptyBin(await folders.unreadInBin());
      expect([...store.files.keys()].filter((name) => name.startsWith('bin'))).toEqual([]);
      expect(where(key)).toEqual({ places: [], versions: [] });
    });
  });

  it('leaves the pupil, the class list and every film in place if it can’t be moved', async () => {
    const { store, folders, ava, key, hold, letGo } = await setUp('cut short');
    const folder = await folders.open(ava.id);
    const other = await folder.write(null, 'Also damaged', bytes('also'));
    // One that can't be read goes to the bin before the one that won't move.
    for (const film of [other.key, key])
      await store.write(['pupils', ava.id, film, 'meta.json'], bytes('{'));
    const before = new Map(store.files);
    for (const film of [other.key, key]) {
      hold(`${film}/meta.json`);
      await expect(folders.removePupil(ava.id)).rejects.toMatchObject({ code: 'locked' });
      expect(new Map(store.files)).toEqual(before);
    }
    letGo();
    expect((await folders.pupils()).map((pupil) => pupil.name)).toEqual(['Ava']);
    expect(await folders.bin()).toEqual([]);
  });

  it('goes back if anything after it fails, so it’s never in the bin unknown', async () => {
    const { folders, ava, key, damage, where, hold } = await setUp('cut short');
    await damage(ava.id, key);
    hold('class.json');
    const reading = folders.removePupil(ava.id);
    await expect(reading).rejects.toMatchObject({ code: 'locked' });
    hold('binned-pupils.json');
    await expect(folders.removePupil(ava.id)).rejects.toMatchObject({ code: 'locked' });
    expect(where(key).places).toEqual([`pupils/${ava.id}`]);
  });

  it('says so when a file in the bin is held, and the bin still lists the film', async () => {
    const { store, folders, ava, key, hold, letGo } = await setUp('held');
    await folders.removePupil(ava.id);
    const version = [...store.files.keys()].find(
      (name) => name.includes(key) && name.endsWith('.storystage'),
    );
    hold(version ?? '');
    await expect(folders.emptyBin(await folders.unreadInBin())).rejects.toMatchObject({
      code: 'locked',
    });
    expect((await folders.bin()).map((film) => film.name)).toContain('Damaged');
    expect((await folders.binnedPupils()).map(({ pupil }) => pupil.name)).toEqual(['Ava']);
    letGo();
    await folders.emptyBin(await folders.unreadInBin());
    expect([...store.files.keys()].filter((name) => name.startsWith('bin'))).toEqual([]);
  });

  it('goes with the device’s other films to a pupil', async () => {
    const { folders, ava, own, damage, where } = await setUp('cut short');
    await damage('device', own.key);
    // Counted, so the teacher isn't told that nothing moved.
    expect(await folders.moveDeviceFilms(ava.id)).toBe(1);
    expect(where(own.key)).toEqual({ places: [`pupils/${ava.id}`], versions: ['device'] });
  });

  it('is kept beside what a cut-off move left in its place, and deletes neither', async () => {
    const { folders, ava, key, damage, where, store } = await setUp('cut short');
    await damage(ava.id, key);
    await store.write(['bin', ava.id, key, 'v-mabc-x.storystage'], bytes('left'));
    await folders.removePupil(ava.id);
    expect(where(key).versions).toEqual(['left']);
    const all = [...store.files].filter(([name]) => name.startsWith(`bin/${ava.id}/`));
    expect(all.map(([, data]) => text(data))).toEqual(expect.arrayContaining(['one', 'two']));
  });

  it('is listed again once another program lets go of it', async () => {
    const { folders, ava, key, damage, letGo } = await setUp('held');
    await damage(ava.id, key);
    await folders.removePupil(ava.id);
    letGo();
    expect((await folders.bin()).map((film) => film.name).sort()).toEqual(['Damaged', 'Fine']);
    await folders.restorePupil(ava.id);
    await folders.restore(ava.id, key);
    expect(text(await (await folders.open(ava.id)).read(key))).toBe('two');
  });

  it('isn’t swept away as a first save that never finished, however old', async () => {
    let time = Date.parse('2026-12-27T10:00:00Z');
    const store = memoryStore();
    const folders = storedClassFolders(store, { clock: () => new Date(time) });
    const ava = await folders.addPupil('Ava');
    const folder = await folders.open(ava.id);
    const { key } = await folder.write(null, 'Film', bytes('one'));
    await folder.write(key, 'Film', bytes('two'));
    await store.remove(['pupils', ava.id, key, 'meta.json']);
    time += 3_600_000;
    await folders.open(ava.id);
    expect([...store.files.keys()].filter((name) => name.includes(key))).toHaveLength(2);
  });

  it.each([
    ['no meta.json', null],
    ['an empty one', new Uint8Array()],
  ])('a first save that never finished, with %s, still goes with its pupil', async (_, meta) => {
    const store = memoryStore();
    const folders = storedClassFolders(store);
    const ava = await folders.addPupil('Ava');
    const film = ['pupils', ava.id, 'production-a'];
    await store.write([...film, 'v-mabc-x.storystage'], bytes('half'));
    if (meta) await store.write([...film, 'meta.json'], meta);
    await folders.removePupil(ava.id);
    expect([...store.files.keys()].filter((name) => name.includes('production-a'))).toEqual([]);
  });
});

/** A sound to keep, named by its bytes' SHA-256 (spec 03 1.4.1). */
const sound = async (content: string) => {
  const data = bytes(content);
  const digest = new Uint8Array(await globalThis.crypto.subtle.digest('SHA-256', data));
  const hex = [...digest.subarray(0, 16)].map((b) => b.toString(16).padStart(2, '0')).join('');
  return { name: `sound-${hex}.mp3`, bytes: data };
};

describe('sounds kept once, on disk (spec 03 1.4.1, spec 05 sections 6.2 and 6.3)', () => {
  it('writes the version file first, then each sound, then meta.json', async () => {
    const store = memoryStore();
    const writes: string[] = [];
    const counting: FileStore = {
      ...store,
      write: (path, data) => (writes.push(path[path.length - 1] ?? ''), store.write(path, data)),
    };
    const folders = storedClassFolders(counting);
    const folder = await folders.open((await folders.addPupil('Ava')).id);
    const owl = await sound('hoot');
    const cat = await sound('miaow');
    writes.length = 0;
    await folder.write(null, 'Film', bytes('v1'), {
      kept: { uses: [owl.name, cat.name], add: [owl, cat] },
    });
    expect(writes).toEqual([expect.stringMatching(/^v-/), owl.name, cat.name, 'meta.json']);
  });

  it('a first save that crashes among its sounds is swept away with them, a minute on', async () => {
    let time = Date.parse('2026-11-26T10:00:00Z');
    const store = failingStore();
    const folders = storedClassFolders(store, { clock: () => new Date(time) });
    const pupil = await folders.addPupil('Ava');
    const folder = await folders.open(pupil.id);
    const owl = await sound('hoot');
    const cat = await sound('miaow');
    // class.json, the version file and the first sound: the second sound fails.
    store.failAt = 4;
    await expect(
      folder.write(null, 'Film', bytes('v1'), {
        kept: { uses: [owl.name, cat.name], add: [owl, cat] },
      }),
    ).rejects.toMatchObject({ code: 'full' });
    store.failAt = Infinity;
    const left = () => [...store.files.keys()].filter((name) => name.startsWith('pupils/'));
    expect(left()).toHaveLength(2);
    time += 10_000;
    await folders.open(pupil.id);
    expect(left()).toHaveLength(2);
    time += 61_000;
    await folders.open(pupil.id);
    expect(left()).toEqual([]);
  });

  it('a folder of sounds alone, which StoryStage never leaves, isn’t swept', async () => {
    const store = memoryStore();
    const folders = storedClassFolders(store, { clock: () => new Date(Date.now() + 3_600_000) });
    const pupil = await folders.addPupil('Ava');
    const owl = await sound('hoot');
    await store.write(['pupils', pupil.id, 'production-strayed', owl.name], owl.bytes);
    await folders.open(pupil.id);
    expect(await store.read(['pupils', pupil.id, 'production-strayed', owl.name])).not.toBeNull();
  });

  it('lists each version’s sounds and their sizes in meta.json, at layout 2', async () => {
    const store = memoryStore();
    const folders = storedClassFolders(store);
    const pupil = await folders.addPupil('Ava');
    const folder = await folders.open(pupil.id);
    const owl = await sound('hoot');
    const { key } = await folder.write(null, 'Film', bytes('v1'), {
      kept: { uses: [owl.name], add: [owl] },
    });
    await folder.write(key, 'Film', bytes('v2'));
    const meta = JSON.parse(
      text((await store.read(['pupils', pupil.id, key, 'meta.json'])) ?? bytes('')),
    );
    expect(meta.layout).toBe(2);
    expect(meta.current.kept).toEqual([]);
    expect(meta.backups[0].kept).toEqual([{ file: owl.name, bytes: 4 }]);
    const names = [...store.files.keys()].filter((name) => name.includes(key));
    expect(names).toHaveLength(4);
    expect(names.every((name) => name.split('/').every(isSafePart))).toBe(true);
  });

  it('reads a folder from before layout 2, whose versions keep no sounds', async () => {
    const store = memoryStore();
    const folders = storedClassFolders(store);
    const pupil = await folders.addPupil('Ava');
    const folder = await folders.open(pupil.id);
    const { key } = await folder.write(null, 'Film', bytes('old'));
    const path = ['pupils', pupil.id, key, 'meta.json'];
    const meta = JSON.parse(text((await store.read(path)) ?? bytes('')));
    delete meta.layout;
    meta.current = { file: meta.current.file, savedAt: meta.current.savedAt, bytes: 3 };
    await store.write(path, bytes(JSON.stringify(meta)));
    expect(await folder.kept(key)).toEqual([]);
    expect((await folder.list())[0]?.bytes).toBe(3);
    await folder.write(key, 'Film', bytes('new'));
    expect(text(await folder.readBackup(key, 0))).toBe('old');
  });

  it('lists a production in a layout it doesn’t know, but never reads or writes it', async () => {
    const store = memoryStore();
    const folders = storedClassFolders(store);
    const pupil = await folders.addPupil('Ava');
    const folder = await folders.open(pupil.id);
    const owl = await sound('hoot');
    const { key } = await folder.write(null, 'Film', bytes('v1'), {
      kept: { uses: [owl.name], add: [owl] },
    });
    const path = ['pupils', pupil.id, key, 'meta.json'];
    const meta = JSON.parse(text((await store.read(path)) ?? bytes('')));
    await store.write(path, bytes(JSON.stringify({ ...meta, layout: 4, future: true })));
    expect((await folder.list()).map((info) => info.key)).toEqual([key]);
    for (const action of [
      () => folder.read(key),
      () => folder.readBackup(key, 0),
      () => folder.kept(key),
      () => folder.readKept(key, owl.name),
      () => folder.readOriginal(key),
      () => folder.keepOriginal(key, bytes('x')),
      () => folder.write(key, 'Film', bytes('v2')),
    ]) {
      await expect(action()).rejects.toMatchObject({ code: 'unreadable' });
    }
    // Nothing was tidied away, and the bin and back keep what this build doesn't know.
    expect(await store.read(['pupils', pupil.id, key, owl.name])).not.toBeNull();
    await folder.remove(key);
    await folders.restore(pupil.id, key);
    const restored = JSON.parse(text((await store.read(path)) ?? bytes('')));
    expect(restored).toMatchObject({ layout: 4, future: true });
    expect(restored.binnedAt).toBeUndefined();
  });

  it('lists only the kept files it has, so one deleted outside a save is added again', async () => {
    const store = memoryStore();
    const folders = storedClassFolders(store);
    const pupil = await folders.addPupil('Ava');
    const folder = await folders.open(pupil.id);
    const owl = await sound('hoot');
    const { key } = await folder.write(null, 'Film', bytes('v1'), {
      kept: { uses: [owl.name], add: [owl] },
    });
    // Another window's tidy, or something outside StoryStage, deletes it.
    await store.remove(['pupils', pupil.id, key, owl.name]);
    expect(await folder.kept(key)).toEqual([]);
    // Opening the version finds its sound missing: damaged, not an unreadable folder.
    await expect(folder.readKept(key, owl.name)).rejects.toMatchObject({ code: 'not_found' });
    await expect(
      folder.write(key, 'Film', bytes('v2'), { kept: { uses: [owl.name] } }),
    ).rejects.toMatchObject({ code: 'not_found' });
    const saved = await folder.write(key, 'Film', bytes('v2'), {
      kept: { uses: [owl.name], add: [owl] },
    });
    expect(saved.kept).toEqual([owl.name]);
    expect(text(await folder.readKept(key, owl.name))).toBe('hoot');
  });

  it('sweeps an empty folder with no meta.json, as it always has', async () => {
    const store = memoryStore();
    const folders = storedClassFolders(store);
    const pupil = await folders.addPupil('Ava');
    const removed: string[] = [];
    const listing: FileStore = {
      ...store,
      list: async (path) =>
        path.length === 2 && path[0] === 'pupils'
          ? [...(await store.list(path)), 'production-empty']
          : store.list(path),
      remove: async (path) => {
        removed.push(path.join('/'));
        return store.remove(path);
      },
    };
    await storedClassFolders(listing).open(pupil.id);
    expect(removed).toEqual([`pupils/${pupil.id}/production-empty`]);
  });

  it('refuses a sound larger than the limit, writing nothing', async () => {
    const store = memoryStore();
    const folders = storedClassFolders(store, { limit: 4 });
    const folder = await folders.open((await folders.addPupil('Ava')).id);
    const big = await sound('miaow');
    await expect(
      folder.write(null, 'Film', bytes('v1'), { kept: { uses: [big.name], add: [big] } }),
    ).rejects.toMatchObject({ code: 'too_big' });
    expect([...store.files.keys()].filter((name) => name.startsWith('pupils/'))).toEqual([]);
  });
});

describe('two windows saving the same production (spec 05 section 6.3, step 3)', () => {
  it('a save’s tidying keeps what another window’s save, made meanwhile, lists', async () => {
    const store = memoryStore();
    const first = storedClassFolders(store);
    const pupil = await first.addPupil('Ava');
    const mine = await first.open(pupil.id);
    const owl = await sound('hoot');
    const { key } = await mine.write(null, 'Film', bytes('v1'));

    // The other window saves between this window's steps 2 and 3.
    const other = await storedClassFolders(store).open(pupil.id);
    let raced = false;
    const racing: FileStore = {
      ...store,
      async write(path, data) {
        await store.write(path, data);
        if (!raced && path[path.length - 1] === 'meta.json' && path.includes(key)) {
          raced = true;
          await other.write(key, 'Film', bytes('theirs'), {
            kept: { uses: [owl.name], add: [owl] },
          });
        }
      },
    };
    const racer = await storedClassFolders(racing).open(pupil.id);
    await racer.write(key, 'Film', bytes('mine'), { backup: false });
    expect(raced).toBe(true);
    // The other window's save is the last, and nothing it lists was tidied away.
    expect(text(await mine.read(key))).toBe('theirs');
    expect(text(await mine.readKept(key, owl.name))).toBe('hoot');
  });
});

describe('a read alongside a save (S4’s review of #194)', () => {
  it('waits for the save, so it never finds a file the save has just tidied away', async () => {
    const folders = storedClassFolders(memoryStore());
    const folder = await folders.open((await folders.addPupil('Ava')).id);
    const { key } = await folder.write(null, 'Film', bytes('one'));
    const saves = Array.from({ length: 5 }, (_, n) => folder.write(key, 'Film', bytes(`v${n}`)));
    const reads = Array.from({ length: 5 }, () => folder.read(key));
    await Promise.all(saves);
    for (const read of await Promise.all(reads)) expect(text(read)).toMatch(/^v\d$/);
  });
});

describe('what goes on disk (spec 05 section 6.2)', () => {
  it('keeps names out of every path, and ids random and safe', async () => {
    const store = memoryStore();
    const folders = storedClassFolders(store);
    const pupil = await folders.addPupil('Zoë O’Brien');
    const folder = await folders.open(pupil.id);
    await folder.write(null, 'The Owl & the Cat', bytes('x'));
    for (const path of store.files.keys()) {
      expect(path).not.toMatch(/Zo|Brien|Owl|Cat/);
      expect(path.split('/').every(isSafePart)).toBe(true);
    }
    expect(pupil.id).toMatch(/^pupil-[a-z0-9]{12}$/);
  });

  it('refuses to read a class list that isn’t one', async () => {
    const store = memoryStore();
    await store.write(['class.json'], bytes('{ "pupils": "nobody" }'));
    await expect(storedClassFolders(store).pupils()).rejects.toMatchObject({ code: 'unreadable' });
  });

  describe('a list left empty by a page that closed during its first write', () => {
    const empty = new Uint8Array();

    it('is no class yet: films without a class open, and names can be added', async () => {
      const store = memoryStore();
      const device = await storedClassFolders(store).openDevice();
      const { key } = await device.write(null, 'Owl Night', bytes('a film'));
      await store.write(['class.json'], empty);

      const folders = storedClassFolders(store);
      expect(await folders.pupils()).toEqual([]);
      const again = await folders.openDevice();
      expect((await again.list()).map((film) => film.name)).toEqual(['Owl Night']);
      expect(text(await again.read(key))).toBe('a film');
      await folders.addPupils(['Ava', 'Ben']);
      expect((await folders.pupils()).map((pupil) => pupil.name)).toEqual(['Ava', 'Ben']);
    });

    it.each(['pupils', 'bin'])(
      'is damaged where %s has a pupil’s folder: there was a class, so it isn’t opened without one',
      async (area) => {
        const store = memoryStore();
        await store.write(['class.json'], empty);
        await store.write([area, 'pupil-a', 'production-a', 'meta.json'], bytes('{}'));
        const folders = storedClassFolders(store);
        await expect(folders.pupils()).rejects.toMatchObject({ code: 'unreadable' });
        await expect(folders.openDevice()).rejects.toMatchObject({ code: 'unreadable' });
        await expect(folders.addPupil('Ava')).rejects.toMatchObject({ code: 'unreadable' });
        expect(store.files.get('class.json')).toEqual(empty);
      },
    );

    it('is no removed pupils yet: one can still be removed and put back', async () => {
      const store = memoryStore();
      const folders = storedClassFolders(store);
      const ava = await folders.addPupil('Ava');
      await store.write(['binned-pupils.json'], empty);
      expect(await folders.binnedPupils()).toEqual([]);
      await folders.removePupil(ava.id);
      expect((await folders.restorePupil(ava.id)).name).toBe('Ava');
    });

    it('is no emptied Backstage items yet: the bin can still be emptied', async () => {
      const store = memoryStore();
      await store.write(['backstage', 'retired.json'], empty);
      await storedClassFolders(store).backstage().emptyBin();
      expect(text(store.files.get('backstage/retired.json') ?? empty).trim()).toBe('[]');
    });
  });

  it('a film’s own empty file is still damaged, never missing without a word', async () => {
    const store = memoryStore();
    const folders = storedClassFolders(store);
    const folder = await folders.open((await folders.addPupil('Ava')).id);
    const { key } = await folder.write(null, 'Film', bytes('whole'));
    const version = [...store.files.keys()].find((name) => name.endsWith('.storystage')) ?? '';
    await store.write(version.split('/'), new Uint8Array());
    expect((await folder.list()).map((film) => film.name)).toEqual(['Film']);
    expect((await folder.read(key)).length).toBe(0);
  });

  it('runs changes one at a time, so two at once both land', async () => {
    const folders = storedClassFolders(memoryStore());
    await Promise.all([folders.addPupil('Ava'), folders.addPupil('Ben'), folders.addPupil('Cai')]);
    expect((await folders.pupils()).map((pupil) => pupil.name).sort()).toEqual([
      'Ava',
      'Ben',
      'Cai',
    ]);
  });

  it('adds a pasted class list in one save of the list, or not at all', async () => {
    const store = memoryStore();
    const writes: string[] = [];
    const counting: FileStore = {
      ...store,
      write: (path, data) => (writes.push(path.join('/')), store.write(path, data)),
    };
    const folders = storedClassFolders(counting);
    await folders.addPupil('Ava');
    writes.length = 0;
    const added = await folders.addPupils(['Ben', 'Cai', 'Dee']);
    expect(added.map((p) => p.name)).toEqual(['Ben', 'Cai', 'Dee']);
    expect(writes).toEqual(['class.json']);
    expect((await folders.pupils()).map((p) => p.name)).toEqual(['Ava', 'Ben', 'Cai', 'Dee']);
    // One name refused: none of them added.
    await expect(folders.addPupils(['Eve', ''])).rejects.toBeInstanceOf(FileError);
    expect((await folders.pupils()).map((p) => p.name)).toEqual(['Ava', 'Ben', 'Cai', 'Dee']);
  });

  it('treats a key that isn’t a safe part as not there (threat PS1)', async () => {
    const folders = storedClassFolders(memoryStore());
    const folder = await folders.open((await folders.addPupil('Ava')).id);
    for (const key of ['..', '../pupil-x/production-y', 'A', '']) {
      await expect(folder.read(key)).rejects.toMatchObject({ code: 'not_found' });
    }
  });
});

describe('safe path parts (spec 05 section 6.1)', () => {
  it.each(['class.json', 'pupil-abc123', 'v-x1.storystage', '0'])('allows %j', (part) => {
    expect(isSafePart(part)).toBe(true);
  });

  it.each(['', '.', '..', '.hidden', '-x', 'A', 'a/b', 'a\\b', 'x'.repeat(65), 'zoë'])(
    'refuses %j',
    (part) => {
      expect(isSafePart(part)).toBe(false);
    },
  );

  it('refuses an empty path', () => {
    expect(() => checkPath([])).toThrow(FileError);
  });
});

describe('counting films that can’t be read doesn’t hold up a save, or guess (issue 1496)', () => {
  /** A store whose writes, or moves part-way, wait while their gate is shut. */
  const setUp = async () => {
    const inner = memoryStore();
    const gates = { write: Promise.resolve(), move: Promise.resolve() };
    let halfMoved = () => {};
    const store: FileStore = {
      ...inner,
      write: async (path, data) => {
        await gates.write;
        return inner.write(path, data);
      },
      // The browser copies a folder file by file: for a moment its record isn't there yet.
      move: async (from, to) => {
        const meta = await inner.read([...from, 'meta.json']);
        await inner.remove([...from, 'meta.json']);
        await inner.move(from, to);
        halfMoved();
        await gates.move;
        if (meta) await inner.write([...to, 'meta.json'], meta);
      },
    };
    const folders = storedClassFolders(store);
    const folder = await folders.open((await folders.addPupil('Ava')).id);
    const { key } = await folder.write(null, 'Film', bytes('one'));
    await folder.write(key, 'Film', bytes('two'));
    const shut = (gate: keyof typeof gates) => {
      let open = () => {};
      gates[gate] = new Promise((resolve) => (open = resolve));
      return () => open();
    };
    const partWay = new Promise<void>((resolve) => (halfMoved = resolve));
    return { store: inner, folders, folder, key, shut, partWay };
  };

  it('answers while a save is still going on', async () => {
    const { folder, key, shut } = await setUp();
    const open = shut('write');
    const saving = folder.write(key, 'Film', bytes('three'));
    expect(await folder.unread()).toEqual([]);
    open();
    await saving;
  });

  it('doesn’t empty the bin of a film that was on its way there (S4’s review)', async () => {
    const { store, folders, folder, key, shut, partWay } = await setUp();
    await store.write(['pupils', folder.pupil.id, key, 'meta.json'], bytes('{'));
    const open = shut('move');
    const removing = folders.removePupil(folder.pupil.id);
    // Asked before the film arrives, so the teacher is told of none.
    expect(await folders.unreadInBin()).toEqual([]);
    const emptying = folders.emptyBin([]);
    await partWay;
    open();
    await removing;
    await expect(emptying).rejects.toBeInstanceOf(BinChangedError);
    expect(await folders.unreadInBin()).toMatchObject([{ key }]);
  });

  it('waits for a film that’s being moved, rather than call it damaged', async () => {
    const { folders, folder, key, shut, partWay } = await setUp();
    const open = shut('move');
    const removing = folder.remove(key);
    await partWay;
    const counting = folders.unreadInBin();
    // Time for its first look, which finds the half-moved film.
    await new Promise((resolve) => setTimeout(resolve, 5));
    open();
    await removing;
    expect(await counting).toEqual([]);
    expect((await folders.bin()).map((film) => film.name)).toEqual(['Film']);
  });
});

describe('where somebody had got to, on the device (spec 05 section 6.8)', () => {
  const place: Progress = {
    film: '0123456789abcdef0123456789abcdef',
    scene: 1,
    values: { scorevar: 7 },
    places: {},
  };
  const setUp = async () => {
    const store = memoryStore();
    const folders = storedClassFolders(store);
    const ava = await folders.addPupil('Ava');
    const folder = await folders.open(ava.id);
    const { key } = await folder.write(null, 'Film', bytes('one'));
    await folder.saveProgress(key, place);
    const saved = () => [...store.files.keys()].filter((name) => name.endsWith('/progress.json'));
    return { store, folders, ava, folder, key, saved };
  };

  it('is one file in the film’s own folder, with no words in it', async () => {
    const { store, ava, key, saved } = await setUp();
    expect(saved()).toEqual([`pupils/${ava.id}/${key}/progress.json`]);
    expect(JSON.parse(text(store.files.get(saved()[0]!)!))).toEqual({ version: 1, ...place });
  });

  it('is neither read nor written when saving is off, and nothing is deleted', async () => {
    const { store, ava, key, saved } = await setUp();
    const before = new Map(store.files);
    const off = await storedClassFolders(store, { saveProgress: false }).open(ava.id);
    expect(await off.progress(key)).toBeNull();
    expect(await off.saveProgress(key, { ...place, scene: 5 })).toBe(false);
    expect(new Map(store.files)).toEqual(before);
    // "Start again" still deletes it.
    await off.clearProgress(key);
    expect(saved()).toEqual([]);
  });

  it('is as if there were none when the file is damaged, and the film opens', async () => {
    const { store, folder, key, saved } = await setUp();
    await store.write(saved()[0]!.split('/'), bytes('{"version":1,"film'));
    expect(await folder.progress(key)).toBeNull();
    expect(text(await folder.read(key))).toBe('one');
  });

  it.each([
    ['of a later version', { version: 2, ...place, scene: 6 }],
    ['with no version', { ...place }],
  ])('is as if there were none when the file is %s, and stays as it was', async (_, other) => {
    const { store, folders, ava, key, saved } = await setUp();
    const name = saved()[0]!;
    await store.write(name.split('/'), bytes(JSON.stringify(other)));
    const before = new Map(store.files);
    // A newer StoryStage on this device could still read it, so only being asked to takes it away.
    const folder = await folders.open(ava.id);
    expect(await folder.progress(key)).toBeNull();
    expect(await folder.list()).toHaveLength(1);
    expect(text(await folder.read(key))).toBe('one');
    expect(store.files.get(name)).toEqual(before.get(name));

    // A save of the film tidies its folder, and keeps this too.
    await folder.write(key, 'Film', bytes('two'));
    expect(store.files.get(name)).toEqual(before.get(name));

    // "Start again" does delete it.
    await folder.clearProgress(key);
    expect(saved()).toEqual([]);
  });

  it('never keeps an unfinished film’s folder, or makes a film of one', async () => {
    const { store, folders, ava, key, saved } = await setUp();
    // The film's own files gone, as if it stopped part-way: only this file is left.
    for (const name of [...store.files.keys()])
      if (name.includes(`/${key}/`) && !name.endsWith('/progress.json'))
        await store.remove(name.split('/'));
    const folder = await folders.open(ava.id);
    expect(await folder.list()).toEqual([]);
    expect(await folder.unread()).toEqual([]);
    expect(saved()).toEqual([]);
  });

  it('stays with a damaged film, and goes when that becomes somebody else’s', async () => {
    const store = memoryStore();
    const folders = storedClassFolders(store);
    const device = await folders.openDevice();
    const { key } = await device.write(null, 'Film', bytes('one'));
    await device.write(key, 'Film', bytes('two'));
    await device.saveProgress(key, place);
    await store.write(['pupils', 'device', key, 'meta.json'], bytes('{'));
    const saved = () => [...store.files.keys()].filter((name) => name.endsWith('/progress.json'));

    await device.remove(key);
    expect(saved()).toHaveLength(1);
    await folders.restore('device', key);
    expect(saved()).toEqual([`pupils/device/${key}/progress.json`]);

    await folders.close();
    const ava = await folders.addPupil('Ava');
    expect(await folders.deviceFilmsHaveProgress()).toBe(true);
    expect(await folders.moveDeviceFilms(ava.id)).toBe(1);
    expect(store.files.has(`pupils/${ava.id}/${key}/meta.json`)).toBe(true);
    expect(saved()).toEqual([]);
  });

  it('does every film it can when one is held, then says so', async () => {
    const { store, ava, folder, key, saved } = await setUp();
    const { key: other } = await folder.write(null, 'Other', bytes('two'));
    await folder.saveProgress(other, place);
    let held = true;
    const holding: FileStore = {
      ...store,
      remove: async (path) => {
        if (held && path.includes(key)) throw new FileError('locked');
        await store.remove(path);
      },
    };
    const folders = storedClassFolders(holding);
    await expect(folders.clearAllProgress()).rejects.toMatchObject({ code: 'locked' });
    expect(saved()).toEqual([`pupils/${ava.id}/${key}/progress.json`]);
    held = false;
    await folders.clearAllProgress();
    expect(saved()).toEqual([]);
  });

  it('goes from everybody else’s films when one folder can’t be listed', async () => {
    const { store, folders, ava, key, saved } = await setUp();
    const ben = await folders.addPupil('Ben');
    const bens = await folders.open(ben.id);
    const { key: his } = await bens.write(null, 'Ben’s', bytes('two'));
    await bens.saveProgress(his, place);
    for (const bad of [ava.id, 'stray.txt']) {
      const listing: FileStore = {
        ...store,
        list: async (path) => {
          if (path.length === 1 && path[0] === 'pupils') return ['stray.txt', ava.id, ben.id];
          if (path[1] === bad) throw new FileError(bad === ava.id ? 'locked' : 'unreadable');
          return path[1] === 'stray.txt' ? [] : store.list(path);
        },
      };
      await expect(storedClassFolders(listing).clearAllProgress()).rejects.toBeInstanceOf(
        FileError,
      );
      expect(saved()).toEqual(bad === ava.id ? [`pupils/${ava.id}/${key}/progress.json`] : []);
    }
  });

  it('lets a film open while a big class’s are being cleared', async () => {
    const { store, folder } = await setUp();
    for (let i = 0; i < 40; i++) {
      const { key } = await folder.write(null, `Film ${i}`, bytes('x'));
      await folder.saveProgress(key, place);
    }
    const done: string[] = [];
    const slow: FileStore = {
      ...store,
      remove: async (path) => {
        await new Promise((wait) => setTimeout(wait, 1));
        await store.remove(path);
        done.push('deleted');
      },
    };
    const folders = storedClassFolders(slow);
    const clearing = folders.clearAllProgress();
    await folders.addPupil('Ben');
    expect(done.length).toBeLessThan(20);
    await clearing;
    expect(done.length).toBe(41);
  });

  it.each(['whole', 'damaged'])(
    'never stops a %s film coming back from the bin, saved from another window as it went',
    async (how) => {
      const { store, folders, ava, folder, key } = await setUp();
      await folder.write(key, 'Film', bytes('two'));
      if (how === 'damaged') await store.write(['pupils', ava.id, key, 'meta.json'], bytes('{'));
      await folder.remove(key);
      await store.write(['pupils', ava.id, key, 'progress.json'], bytes('{}'));

      await folders.restore(ava.id, key);
      expect(store.files.has(`pupils/${ava.id}/${key}/meta.json`)).toBe(true);
      expect([...store.files.keys()].filter((name) => name.startsWith('bin/'))).toEqual([]);
      if (how === 'whole') expect(await folder.progress(key)).toEqual(place);
    },
  );
});

describe('pictures kept once beside a film (spec 03 1.9)', () => {
  const picture = async (content: string) => {
    const { name, bytes: data } = await sound(content);
    return { name: name.replace('sound-', 'picture-').replace('.mp3', '.png'), bytes: data };
  };
  const setUp = async () => {
    const store = memoryStore();
    const folders = storedClassFolders(store);
    const pupil = await folders.addPupil('Ava');
    const folder = await folders.open(pupil.id);
    const meta = async (key: string, at = 'pupils') =>
      JSON.parse(text((await store.read([at, pupil.id, key, 'meta.json'])) ?? bytes('null')));
    const names = () => [...store.files.keys()].map((name) => name.split('/').at(-1)!);
    return { store, folders, pupil, folder, meta, names };
  };

  it('lists them apart from the sounds, at layout 3 while any version has one', async () => {
    const { folder, meta, names } = await setUp();
    const owl = await sound('hoot');
    const map = await picture('a map');
    const both = { uses: [map.name, owl.name], add: [map, owl] };
    const { key, kept } = await folder.write(null, 'Film', bytes('v1'), { kept: both });
    expect(kept).toEqual([map.name, owl.name]);
    const first = await meta(key);
    expect(first).toMatchObject({
      layout: 3,
      current: {
        kept: [{ file: owl.name, bytes: 4 }],
        pictures: [{ file: map.name, bytes: 5 }],
      },
    });
    expect((await folder.list())[0]?.bytes).toBe(2 + 4 + 5);
    expect(text(await folder.readKept(key, map.name))).toBe('a map');

    // Taken off, but still in an earlier version.
    await folder.write(key, 'Film', bytes('v2'), { kept: { uses: [owl.name] } });
    expect(await meta(key)).toMatchObject({ layout: 3 });
    expect((await meta(key)).current).not.toHaveProperty('pictures');
    expect(names()).toContain(map.name);

    // The last version with it goes: so does the picture, and an older build can use the film again.
    for (let n = 0; n < 5; n++)
      await folder.write(key, 'Film', bytes(`v${n + 3}`), { kept: { uses: [owl.name] } });
    expect(await meta(key)).toMatchObject({ layout: 2 });
    expect(names()).not.toContain(map.name);
    expect(names()).toContain(owl.name);
  });

  it('leaves the record of a film without pictures as it was', async () => {
    const { folder, meta } = await setUp();
    const { key } = await folder.write(null, 'Film', bytes('v1'));
    expect(await meta(key)).toMatchObject({ layout: 2 });
    expect(Object.keys((await meta(key)).current)).toEqual(['file', 'savedAt', 'bytes', 'kept']);
  });

  it('refuses one whose name isn’t its own, and one of another type', async () => {
    const { folder } = await setUp();
    const map = await picture('a map');
    for (const add of [
      { ...map, bytes: bytes('another') },
      { ...map, name: map.name.replace('.png', '.jpeg') },
      { ...map, name: map.name.replace('.png', '.mp3') },
    ])
      await expect(
        folder.write(null, 'Film', bytes('v1'), { kept: { uses: [add.name], add: [add] } }),
      ).rejects.toMatchObject({ code: 'invalid' });
  });

  it('never takes a record with a picture among its sounds, or a sound among its pictures', async () => {
    for (const [from, to] of [
      ['pictures', 'kept'],
      ['kept', 'pictures'],
    ] as const) {
      const { store, pupil, folder, meta } = await setUp();
      const each = from === 'kept' ? await sound('hoot') : await picture('a map');
      const { key } = await folder.write(null, 'Film', bytes('v1'), {
        kept: { uses: [each.name], add: [each] },
      });
      const record = await meta(key);
      record.current[to] = record.current[from];
      const at = ['pupils', pupil.id, key, 'meta.json'];
      await store.write(at, bytes(JSON.stringify(record)));
      await expect(folder.read(key)).rejects.toMatchObject({ code: 'unreadable' });
    }
  });

  it('goes to the bin and back, and to the bin with its pupil, with its picture', async () => {
    const { store, folders, pupil, folder, meta } = await setUp();
    const map = await picture('a map');
    const kept = { uses: [map.name], add: [map] };
    const { key } = await folder.write(null, 'Film', bytes('v1'), { kept });
    await folder.remove(key);
    expect(await store.read(['bin', pupil.id, key, map.name])).not.toBeNull();
    expect(await meta(key, 'bin')).toMatchObject({ layout: 3 });
    await folders.restore(pupil.id, key);
    expect(text(await folder.readKept(key, map.name))).toBe('a map');

    await folders.removePupil(pupil.id);
    expect(await store.read(['bin', pupil.id, key, map.name])).not.toBeNull();
  });

  it('moves from the device’s folder to a pupil’s with its picture', async () => {
    const folders = storedClassFolders(memoryStore());
    const map = await picture('a map');
    const device = await folders.openDevice();
    const kept = { uses: [map.name], add: [map] };
    const { key } = await device.write(null, 'Mine', bytes('v1'), { kept });
    const pupil = await folders.addPupil('Ava');
    expect(await folders.moveDeviceFilms(pupil.id)).toBe(1);
    expect(text(await (await folders.open(pupil.id)).readKept(key, map.name))).toBe('a map');
  });

  it('is swept away with a first save that never finished', async () => {
    let at = new Date('2026-12-30T12:00:00Z').getTime();
    const store = memoryStore();
    const folders = storedClassFolders(store, { clock: () => new Date(at) });
    const pupil = await folders.addPupil('Ava');
    const map = await picture('a map');
    const film = ['pupils', pupil.id, 'production-half'];
    await store.write([...film, `v-${at.toString(36)}-x.storystage`], bytes('half'));
    await store.write([...film, map.name], map.bytes);
    await folders.open(pupil.id);
    expect(await store.read([...film, map.name])).not.toBeNull();
    at += 2 * 60_000;
    await folders.open(pupil.id);
    expect(await store.read([...film, map.name])).toBeNull();
  });
});
