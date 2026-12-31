import { describe, expect, it } from 'vitest';
import {
  collectClass,
  handBackClass,
  type CollectClass,
  type CollectFolder,
  type CollectPicker,
  type CollectedFile,
  type UnopenedState,
} from './collect.ts';
import { exampleProduction } from './example.ts';
import { readArchive } from './archive.ts';
import { KEPT_SOUNDS, saveProduction } from './file.ts';
import { withSound } from './sound.ts';
import { plainName } from './saving.ts';
import type { Production } from './types.ts';

const NO_FILES = { audio: new Map(), models: new Map() };
const titled = (title: string): Production => {
  const p = exampleProduction();
  return { ...p, manifest: { ...p.manifest, title } };
};
const film = (title: string) => saveProduction(titled(title), NO_FILES);

/** A class as the host keeps it, with `folder(id)` that never changes the current pupil. */
function fakeClass(pupils: { id: string; name: string; films: string[] }[]) {
  const folders = new Map<
    string,
    Map<string, { name: string; bytes: Uint8Array; sounds?: Map<string, Uint8Array> }>
  >();
  let next = 1;
  for (const p of pupils)
    folders.set(p.id, new Map(p.films.map((t) => [`k${next++}`, { name: t, bytes: film(t) }])));
  const opened: string[] = [];
  const classes: CollectClass = {
    async pupils() {
      return pupils.map(({ id, name }) => ({ id, name }));
    },
    async folder(id) {
      opened.push(id);
      const store = folders.get(id);
      if (!store) throw Object.assign(new Error('Files: not_found'), { code: 'not_found' });
      const folder: CollectFolder = {
        async list() {
          return [...store].map(([key, { name }]) => ({ key, name }));
        },
        async unread() {
          return [];
        },
        async read(key) {
          return store.get(key)!.bytes;
        },
        async readBackup() {
          throw Object.assign(new Error('Files: not_found'), { code: 'not_found' });
        },
        async kept(key) {
          return [...(store.get(key)?.sounds?.keys() ?? [])].sort();
        },
        async readKept(key, name) {
          const bytes = store.get(key)?.sounds?.get(name);
          if (!bytes) throw Object.assign(new Error('Files: not_found'), { code: 'not_found' });
          return bytes;
        },
        async write(key, name, bytes, options) {
          // As the host's checkName: a name over 80 characters is refused.
          if (name.trim().length > 80)
            throw Object.assign(new Error('Files: invalid'), { code: 'invalid' });
          const k = key ?? `k${next++}`;
          const sounds = new Map((options?.kept?.add ?? []).map((a) => [a.name, a.bytes]));
          store.set(k, { name, bytes, sounds });
          return { key: k, savedAt: '2026-11-08T12:00:00Z', kept: [...sounds.keys()].sort() };
        },
        async keepOriginal() {},
      };
      return folder;
    },
  };
  return { classes, folders, opened };
}

function fakePicker(handedBack: CollectedFile[] = []) {
  const collected: CollectedFile[] = [];
  const picker: CollectPicker = {
    async collect(files) {
      collected.push(...files);
      return files.length;
    },
    async handBack() {
      return handedBack;
    },
  };
  return { picker, collected };
}

describe('collectClass', () => {
  it("copies every pupil's productions as saved, one folder per pupil", async () => {
    const { classes } = fakeClass([
      { id: 'a', name: 'Amara', films: ['The Ice', 'Lost'] },
      { id: 'b', name: 'Kai', films: ['Space'] },
    ]);
    const { picker, collected } = fakePicker();
    expect(await collectClass(classes, picker)).toEqual({
      ok: true,
      count: 3,
      unopened: [],
      unchecked: false,
    });
    expect(collected.map((f) => `${f.folder}/${f.file}`)).toEqual([
      'Amara/The Ice.storystage',
      'Amara/Lost.storystage',
      'Kai/Space.storystage',
    ]);
    expect(collected[2]!.bytes).toEqual(film('Space'));
  });

  it('gives pupils and productions with the same name their own names, ignoring case', async () => {
    const { classes } = fakeClass([
      { id: 'a', name: 'Sam', films: ['Pip', 'pip', 'Pip'] },
      { id: 'b', name: 'sam', films: [] },
      { id: 'c', name: 'Sam', films: ['Pip'] },
    ]);
    const { picker, collected } = fakePicker();
    await collectClass(classes, picker);
    expect(collected.map((f) => `${f.folder}/${f.file}`)).toEqual([
      'Sam/Pip.storystage',
      'Sam/pip (2).storystage',
      'Sam/Pip (3).storystage',
      'Sam (3)/Pip.storystage',
    ]);
  });

  it('makes names safe for every system', async () => {
    const { classes } = fakeClass([{ id: 'a', name: 'CON', films: ['a/b: c?'] }]);
    const { picker, collected } = fakePicker();
    await collectClass(classes, picker);
    expect(`${collected[0]!.folder}/${collected[0]!.file}`).toBe('CON_/a b c.storystage');
  });

  // The host's Collect refuses a name `safeFileName` would cut at 80 characters (#211).
  it('keeps every name, with its "(2)" and its extension, within 80 characters', async () => {
    const long = 'A very long title about a penguin who drifts away on the ice and finds a fox';
    const { classes } = fakeClass([
      { id: 'a', name: 'x'.repeat(100), films: [long, long, `${'y'.repeat(79)} z`] },
      { id: 'b', name: 'x'.repeat(100), films: [] },
    ]);
    const { picker, collected } = fakePicker();
    await collectClass(classes, picker);
    const names = collected.flatMap((f) => [f.folder, f.file]);
    for (const name of names) {
      expect(name.length).toBeLessThanOrEqual(80);
      expect(plainName(name, 'x')).toBe(name); // what safeFileName would leave as it is
    }
    expect(collected[1]!.file).toMatch(/ \(2\)\.storystage$/);
    const handedBack = await handBackClass(
      classes,
      fakePicker([{ folder: collected[0]!.folder, file: collected[0]!.file, bytes: film('Back') }])
        .picker,
    );
    expect(handedBack).toMatchObject({ written: 1 });
  });

  // Issue 1496: a film that can't be opened was left behind without a word.
  it("says which films it left because they can't be opened, and collects the rest", async () => {
    const { classes } = fakeClass([
      { id: 'a', name: 'Amara', films: ['The Ice'] },
      { id: 'b', name: 'Kai', films: ['Space'] },
      { id: 'c', name: 'Mei', films: ['Lost'] },
    ]);
    const listed = (await (await classes.folder('a')).list())[0]!.key;
    const wrapped: CollectClass = {
      ...classes,
      async folder(id) {
        const folder = await classes.folder(id);
        if (id === 'c') return { ...folder, unread: () => Promise.reject(new Error('locked')) };
        if (id === 'b') return folder;
        return {
          ...folder,
          // The second can be opened by the time the films are listed, so it's collected.
          unread: async () => [
            { key: 'gone', state: 'damaged' },
            { key: listed, state: 'held' },
          ],
        };
      },
    };
    const { picker, collected } = fakePicker();
    expect(await collectClass(wrapped, picker)).toEqual({
      ok: true,
      count: 3,
      unopened: [{ pupil: 'Amara', state: 'damaged' }],
      unchecked: true,
    });
    expect(collected).toHaveLength(3);
  });

  // S8's review of #1519: another program can take a film as well as let one go.
  it('says so when a film is taken between looking for such films and listing them', async () => {
    const { classes } = fakeClass([{ id: 'a', name: 'Amara', films: ['The Ice', 'Lost'] }]);
    let looks = 0;
    const wrapped: CollectClass = {
      ...classes,
      async folder(id) {
        const folder = await classes.folder(id);
        const [first] = await folder.list();
        return {
          ...folder,
          unread: async () => (++looks === 1 ? [] : [{ key: first!.key, state: 'held' }]),
          list: async () => (await folder.list()).filter((film) => film.key !== first!.key),
        };
      },
    };
    expect(await collectClass(wrapped, fakePicker().picker)).toEqual({
      ok: true,
      count: 1,
      unopened: [{ pupil: 'Amara', state: 'held' }],
      unchecked: false,
    });
  });

  /** The class, with these pupils' folders changed. */
  const changed = (
    classes: CollectClass,
    how: (id: string, folder: CollectFolder) => Partial<CollectFolder> | Error,
  ): CollectClass => ({
    ...classes,
    async folder(id) {
      const folder = await classes.folder(id);
      const change = how(id, folder);
      if (change instanceof Error) throw change;
      return { ...folder, ...change };
    },
  });
  const hostError = (code: string) => Object.assign(new Error(`Files: ${code}`), { code });

  // One film that another program held stopped the whole class's Collect.
  it('collects the rest when a film fails as it is read, and says whose it was', async () => {
    const { classes } = fakeClass([
      { id: 'a', name: 'Amara', films: ['Pip', 'Pip', 'The Ice'] },
      { id: 'b', name: 'Kai', films: ['Space'] },
    ]);
    const [first] = await (await classes.folder('a')).list();
    const failing = (code: string, after: UnopenedState | null) =>
      changed(classes, (_id, folder) => {
        let tried = false;
        return {
          unread: async () => (tried && after ? [{ key: first!.key, state: after }] : []),
          read: (key) => {
            if (key !== first!.key) return folder.read(key);
            tried = true;
            return Promise.reject(hostError(code));
          },
        };
      });
    // What the folder says of it by then comes first. One that has gone isn't called damaged.
    for (const [code, after, state] of [
      ['locked', null, 'held'],
      ['unreadable', null, 'damaged'],
      ['internal', null, 'damaged'],
      ['unreadable', 'newer', 'newer'],
      // Its record can be read, so the folder lists it and doesn't count it as one that can't be.
      ['newer', null, 'newer'],
      ['not_found', 'held', 'held'],
      ['not_found', null, null],
    ] as const) {
      const { picker, collected } = fakePicker();
      expect(await collectClass(failing(code, after), picker)).toEqual({
        ok: true,
        count: 3,
        unopened: state ? [{ pupil: 'Amara', state }] : [],
        unchecked: false,
      });
      expect(collected.map((c) => `${c.folder}/${c.file}`)).toEqual([
        'Amara/Pip.storystage',
        'Amara/The Ice.storystage',
        'Kai/Space.storystage',
      ]);
    }
  });

  it("carries on past a pupil's folder that can't be opened or listed, and says so", async () => {
    const { classes } = fakeClass([
      { id: 'a', name: 'Amara', films: ['The Ice'] },
      { id: 'b', name: 'Kai', films: ['Space'] },
      { id: 'c', name: 'Mei', films: ['Lost'] },
    ]);
    const { picker, collected } = fakePicker();
    const outcome = await collectClass(
      changed(classes, (id) =>
        id === 'a'
          ? hostError('locked')
          : id === 'b'
            ? { list: () => Promise.reject(hostError('internal')) }
            : {},
      ),
      picker,
    );
    expect(outcome).toEqual({ ok: true, count: 1, unopened: [], unchecked: true });
    expect(collected.map((c) => c.folder)).toEqual(['Mei']);
  });

  it("doesn't ask for a folder when no film could be read", async () => {
    const { classes } = fakeClass([{ id: 'a', name: 'Amara', films: ['The Ice'] }]);
    const picker: CollectPicker = {
      collect: () => Promise.reject(new Error('asked')),
      handBack: async () => [],
    };
    const held = changed(classes, () => ({ read: () => Promise.reject(hostError('locked')) }));
    expect(await collectClass(held, picker)).toEqual({
      ok: true,
      count: 0,
      unopened: [{ pupil: 'Amara', state: 'held' }],
      unchecked: false,
    });
  });

  it("gives the host's error code back", async () => {
    const { classes } = fakeClass([{ id: 'a', name: 'Amara', films: ['x'] }]);
    const picker: CollectPicker = {
      collect: () => Promise.reject(Object.assign(new Error('Files: full'), { code: 'full' })),
      handBack: async () => [],
    };
    expect(await collectClass(classes, picker)).toEqual({ ok: false, code: 'full' });
  });
});

describe('handBackClass', () => {
  // S5's cross-check (07-ux 9.7): Sam and sam, "Pip", "pip" and a title of the full 80.
  it('hands back every collected film, a title of the full 80 characters too', async () => {
    const long = 'L'.repeat(80);
    const { classes, folders } = fakeClass([
      { id: 'a', name: 'Sam', films: ['Pip', 'pip', long] },
      { id: 'b', name: 'sam', films: [] },
    ]);
    const { picker, collected } = fakePicker();
    expect(await collectClass(classes, picker)).toEqual({
      ok: true,
      count: 3,
      unopened: [],
      unchecked: false,
    });
    const back = fakePicker(collected.map((f) => ({ ...f }))).picker;
    expect(await handBackClass(classes, back)).toEqual({ written: 3, skipped: [] });
    const names = [...folders.get('a')!.values()].map((v) => v.name);
    expect(names).toContain(`${'L'.repeat(66)} (handed back)`);
    for (const name of names) expect(name.length).toBeLessThanOrEqual(80);
  });

  it("writes each checked file into its pupil's folder as a new production", async () => {
    const { classes, folders } = fakeClass([
      { id: 'a', name: 'Sam', films: ['Pip'] },
      { id: 'b', name: 'Sam', films: [] },
    ]);
    const { picker } = fakePicker([
      { folder: 'Sam', file: 'Pip.storystage', bytes: film('Pip') },
      { folder: 'sam (2)', file: 'Marked.storystage', bytes: film('Marked') },
    ]);
    expect(await handBackClass(classes, picker)).toEqual({ written: 2, skipped: [] });
    // The pupil's own "Pip" is untouched; the marked one is beside it.
    expect([...folders.get('a')!.values()].map((v) => v.name)).toEqual([
      'Pip',
      'Pip (handed back)',
    ]);
    expect([...folders.get('b')!.values()].map((v) => v.name)).toEqual(['Marked (handed back)']);
  });

  it('collects a film with its sounds put back, and hands it back with each kept once', async () => {
    const owl = new Uint8Array(64).fill(7);
    owl.set([0xff, 0xfb, 0x90, 0x44]);
    const clip = {
      id: 'sn1',
      file: 'sn1.mp3',
      label: 'Owl',
      length: 2,
      bytes: 64,
      licence: 'not-sure' as const,
      credit: 'Owl, source not checked',
    };
    const withOwl = withSound(titled('Owls'), { ...clip, trim: { start: 0, end: 2 } });
    const files = { ...NO_FILES, sounds: new Map([['sounds/sn1.mp3', owl]]) };
    const whole = saveProduction(withOwl, files);
    const { classes, folders } = fakeClass([{ id: 'a', name: 'Amara', films: [] }]);
    const { picker, collected } = fakePicker([
      { folder: 'Amara', file: 'Owls.storystage', bytes: whole },
    ]);
    expect(await handBackClass(classes, picker)).toEqual({ written: 1, skipped: [] });
    const [stored] = [...folders.get('a')!.values()];
    // In the folder: the film without its sound, and the sound once beside it.
    const read = readArchive(stored!.bytes, { wanted: () => false });
    expect(read.ok && read.names).toEqual(expect.arrayContaining([KEPT_SOUNDS]));
    expect(read.ok && read.names.filter((n) => n.startsWith('sounds/'))).toEqual([]);
    expect([...stored!.sounds!.values()]).toEqual([owl]);
    // Collect gives the whole film again, the same bytes.
    await collectClass(classes, picker);
    expect(collected.at(-1)!.bytes).toEqual(whole);

    // A film whose kept sound has gone is collected as saved: it's damaged there too.
    stored!.sounds!.clear();
    await collectClass(classes, picker);
    expect(collected.at(-1)!.bytes).toEqual(stored!.bytes);
  });

  it('skips files that fail the checks, or have no pupil, saying why', async () => {
    const { classes } = fakeClass([{ id: 'a', name: 'Amara', films: [] }]);
    const { picker } = fakePicker([
      { folder: 'Amara', file: 'Bad.storystage', bytes: new TextEncoder().encode('not a film') },
      { folder: 'Zed', file: 'Film.storystage', bytes: film('Film') },
    ]);
    const report = await handBackClass(classes, picker);
    expect(report).toMatchObject({ written: 0 });
    if ('skipped' in report)
      expect(report.skipped).toEqual([
        {
          folder: 'Amara',
          file: 'Bad.storystage',
          reason: 'This isn’t a file StoryStage can open.',
        },
        {
          folder: 'Zed',
          file: 'Film.storystage',
          reason: 'There’s no pupil called Zed in this class.',
        },
      ]);
  });

  it("returns the picker's code when the teacher closes it", async () => {
    const { classes } = fakeClass([]);
    const picker: CollectPicker = {
      collect: async () => 0,
      handBack: () =>
        Promise.reject(Object.assign(new Error('Files: cancelled'), { code: 'cancelled' })),
    };
    expect(await handBackClass(classes, picker)).toEqual({ ok: false, code: 'cancelled' });
  });
});

describe('plainName', () => {
  it('follows the host’s safeFileName rules', () => {
    expect(plainName('  Pip the penguin.  ', 'x')).toBe('Pip the penguin');
    expect(plainName('..', 'x')).toBe('x');
    expect(plainName('a .. b', 'x')).toBe('a b');
    // A device name before the first dot is still the device on Windows: the "_" goes after it.
    expect(plainName('aux.txt', 'x')).toBe('aux_.txt');
    expect(plainName('Con. notes', 'x')).toBe('Con_. notes');
    expect(plainName('nul.storystage', 'x')).toBe('nul_.storystage');
    expect(plainName('CON', 'x')).toBe('CON_');
    expect(plainName('Con .txt', 'x')).toBe('Con_.txt');
    expect(plainName('console', 'x')).toBe('console');
    expect(plainName('x'.repeat(100), 'x')).toHaveLength(80);
    expect(plainName('tab\there', 'x')).toBe('tab here');
  });
});
