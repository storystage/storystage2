import {
  FileError,
  browserHost,
  type ClassFolders,
  type HostInterface,
  type PupilFolder,
} from '@storystage/host';
import { memoryClassFolders, memoryFilePicker, memoryStore } from '@storystage/host/testing';
import {
  ProductionSaver,
  exampleProduction,
  openFromFolder,
  openProduction,
  withSound,
  type ProductionFiles,
} from '@storystage/production';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { App } from '../App.tsx';
import { sinceWords } from './LessonPages.tsx';

const NO_FILES: ProductionFiles = { audio: new Map(), models: new Map() };
const SLOW = { timeout: 4000 };

function hostWith(classes: ClassFolders, picker = memoryFilePicker()): HostInterface {
  // A Tauri app's host: no browser note, unless a test asks for one.
  return { ...browserHost, version: '1.0.0', classes, picker, storagePersistent: async () => true };
}

async function classOf(...names: string[]) {
  const classes = memoryClassFolders();
  const pupils = [];
  for (const name of names) pupils.push(await classes.addPupil(name));
  return { classes, pupils };
}

/** Saves the example production into the pupil's folder, titled `title`. */
async function saveFilm(classes: ClassFolders, pupil: string, title: string) {
  const folder = await classes.folder(pupil);
  const p = exampleProduction();
  const titled = { ...p, manifest: { ...p.manifest, title } };
  const saved = await new ProductionSaver(folder, { key: null }).save(titled, NO_FILES, 'asked');
  if (!saved.ok) throw new Error(saved.problem.message);
  return folder;
}

beforeEach(() => window.localStorage.clear());
afterEach(() => window.localStorage.clear());

describe('the name page (07-ux 9.1)', () => {
  it('lists the class by name, and finds a name as it is typed', async () => {
    const { classes } = await classOf('Sam', 'Ana', 'Pip');
    render(<App host={hostWith(classes)} />);
    const names = await screen.findByRole('grid', { name: 'Names' });
    // The grid shows before its rows load (S8 saw it empty on CI, 9 Dec): wait for them.
    expect((await within(names).findAllByRole('row')).map((r) => r.textContent)).toEqual([
      'Ana',
      'Pip',
      'Sam',
    ]);
    await userEvent.type(screen.getByRole('textbox', { name: 'Search names' }), 'p');
    expect(
      within(names)
        .getAllByRole('row')
        .map((r) => r.textContent),
    ).toEqual(['Pip']);
    await userEvent.type(screen.getByRole('textbox', { name: 'Search names' }), 'z');
    expect(screen.getByText(/No name matches/)).toBeTruthy();
  });

  it('opens a new film for a pupil with none, under the Film menu', async () => {
    const { classes } = await classOf('Sam');
    render(<App host={hostWith(classes)} />);
    await userEvent.click(await screen.findByRole('row', { name: 'Sam' }));
    const film = await screen.findByRole('button', { name: 'Film: Untitled film · Sam' });
    expect(film.textContent).toContain('Sam');
  });
});

describe('My films (07-ux 9.1)', () => {
  it('lists the films newest first, after New film, and opens one', async () => {
    const { classes, pupils } = await classOf('Sam');
    await saveFilm(classes, pupils[0]!.id, 'The Lost Kite');
    await saveFilm(classes, pupils[0]!.id, 'Moon Garden');
    await classes.close();
    render(<App host={hostWith(classes)} />);
    await userEvent.click(await screen.findByRole('row', { name: 'Sam' }));
    const films = await screen.findByRole('grid', { name: 'My films' });
    expect(screen.getByRole('heading', { name: 'Sam’s films' })).toBeTruthy();
    const rows = await within(films).findAllByRole('row');
    expect(rows.map((r) => r.querySelector('.ls-film-name')?.textContent)).toEqual([
      'New film or interactive experience',
      'Moon Garden',
      'The Lost Kite',
    ]);
    await userEvent.click(rows[2]!);
    expect(await screen.findByRole('button', { name: 'Film: The Lost Kite · Sam' })).toBeTruthy();
  });

  it('offers the earlier versions of a film that can’t be opened', async () => {
    const { classes, pupils } = await classOf('Sam');
    const folder = await saveFilm(classes, pupils[0]!.id, 'The Lost Kite');
    const [info] = await folder.list();
    // A later save that is not a production: the first version becomes a backup.
    await folder.write(info!.key, info!.name, new TextEncoder().encode('not a film'));
    await classes.close();
    render(<App host={hostWith(classes)} />);
    await userEvent.click(await screen.findByRole('row', { name: 'Sam' }));
    await userEvent.click(await screen.findByRole('row', { name: /The Lost Kite/ }));
    expect(
      await screen.findByRole('heading', { name: 'This film couldn’t be opened' }),
    ).toBeTruthy();
    expect(screen.getByRole('alert').textContent).not.toBe('');
    await userEvent.click(screen.getByRole('button', { name: /Open the version saved/ }));
    expect(await screen.findByRole('button', { name: 'Film: The Lost Kite · Sam' })).toBeTruthy();
    // The earlier version is the film now, before any change: the next lesson opens it.
    const now = openProduction(await folder.read(info!.key));
    expect(now.status === 'ok' && now.production.manifest.title).toBe('The Lost Kite');
  });

  // Its record can be read, so it's in the list like any other (spec 05 section 6.2).
  it.each([
    ['in a class', 'app', 'Update StoryStage, or ask your teacher to.'],
    ['at home', 'app', 'Update StoryStage.'],
    ['in a class', 'browser', 'Reload this page to get the newest one, then try again.'],
    ['at home', 'browser', 'Reload this page to get the newest one, then try again.'],
  ])(
    'says a listed film was made with a newer StoryStage, %s in the %s',
    async (where, build, update) => {
      const store = memoryStore();
      const classes = memoryClassFolders(undefined, undefined, store);
      const folder =
        where === 'at home'
          ? await classes.openDevice()
          : await classes.folder((await classes.addPupil('Sam')).id);
      // Saved twice, so it has an earlier version, which can't be opened either.
      const film = new TextEncoder().encode('any');
      const { key } = await folder.write(null, 'The Lost Kite', film);
      await folder.write(key, 'The Lost Kite', film);
      const path = ['pupils', folder.pupil.id, key, 'meta.json'];
      const record = JSON.parse(new TextDecoder().decode((await store.read(path))!));
      await store.write(path, new TextEncoder().encode(JSON.stringify({ ...record, layout: 99 })));
      await classes.close();
      const host = hostWith(classes);
      render(<App host={build === 'app' ? host : { ...host, version: null }} />);
      if (where !== 'at home')
        await userEvent.click(await screen.findByRole('row', { name: 'Sam' }));
      await userEvent.click(await screen.findByRole('row', { name: /The Lost Kite/ }));
      expect((await screen.findByRole('alert')).textContent).toBe(
        `This film was made with a newer StoryStage, and this one can’t open or change it. ${update}`,
      );
      expect(screen.queryByRole('button', { name: /Open the version saved/ })).toBeNull();
      expect(screen.queryByRole('heading', { name: 'Earlier versions' })).toBeNull();
      expect(screen.getByRole('button', { name: 'Back to my films' })).toBeTruthy();
    },
  );

  // As when another tab has loaded a newer StoryStage. Reloading this one loses its last changes.
  it('says to save a copy before reloading, when a newer StoryStage has saved the open film', async () => {
    const classes = memoryClassFolders();
    const device = await classes.openDevice();
    const film = exampleProduction();
    await new ProductionSaver(device, { key: null }).save(film, NO_FILES, 'asked');
    const newer = () => Promise.reject(new FileError('newer'));
    const picker = memoryFilePicker();
    const host = hostWith(
      { ...classes, openDevice: async () => ({ ...device, write: newer, kept: newer }) },
      picker,
    );
    render(<App host={{ ...host, version: null }} />);
    const title = film.manifest.title;
    await userEvent.click(await screen.findByRole('row', { name: new RegExp(title) }));
    await userEvent.type(await screen.findByRole('textbox', { name: 'Title' }), ' again');
    await screen.findByText(
      'This film was made with a newer StoryStage, and this one can’t change it. Save a copy of your film first, then reload this page to get the newest StoryStage.',
      {},
      SLOW,
    );
    // The copy is made from what's open, not from the folder.
    await userEvent.click(screen.getByRole('button', { name: /^Film: / }));
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Save a copy…' }));
    await waitFor(() => expect(picker.saved).toHaveLength(1));
    const copy = openProduction(picker.saved[0]!.bytes);
    expect(copy.status !== 'broken' && copy.production.manifest.title).toBe(`${title} again`);
  });

  describe('a film StoryStage can’t open (issue 1496, step 2)', () => {
    /** Sam's film The Lost Kite, saved twice, whose record is then damaged, held or newer. */
    async function withDamaged(record: string | 'held' = '{') {
      const store = memoryStore();
      const held = new Set<string>();
      const classes = memoryClassFolders(undefined, undefined, {
        ...store,
        read: (path) =>
          held.has(path.join('/')) ? Promise.reject(new Error('held')) : store.read(path),
      });
      const sam = await classes.addPupil('Sam');
      const folder = await saveFilm(classes, sam.id, 'The Lost Kite');
      const { key } = (await folder.list())[0]!;
      await folder.write(key, 'The Lost Kite', await folder.read(key));
      const home = ['pupils', sam.id, key];
      if (record === 'held') held.add([...home, 'meta.json'].join('/'));
      else await store.write([...home, 'meta.json'], new TextEncoder().encode(record));
      const versions = (await store.list(home)).filter((name) => name.startsWith('v-'));
      const spoil = (name: string) =>
        store.write([...home, name], new TextEncoder().encode('not a film'));
      await classes.close();
      return { classes, folder, key, spoil, versions, held, home };
    }
    const openIt = async (classes: ClassFolders, row = 'A film StoryStage can’t open') => {
      render(<App host={hostWith(classes)} />);
      await userEvent.click(await screen.findByRole('row', { name: 'Sam' }));
      await userEvent.click(await screen.findByRole('row', { name: row }));
      await screen.findByRole('heading', { name: 'StoryStage can’t open this film' });
    };
    const looks = () => screen.queryAllByRole('button', { name: /^Look at the version saved/ });

    it('shows a version, and keeps it as a new film only when asked', async () => {
      const { classes, folder, key } = await withDamaged();
      await openIt(classes);
      expect(looks()).toHaveLength(2);
      await userEvent.click(looks()[0]!);
      const title = await screen.findByRole('heading', { name: 'The Lost Kite' });
      await waitFor(() => expect(document.activeElement).toBe(title));
      expect(screen.getByText(/^Saved .+ at \d+:\d+ \(this minute\)$/)).toBeTruthy();
      expect(screen.getByText(/goes to the bin/)).toBeTruthy();
      expect(screen.getAllByRole('listitem').length).toBeGreaterThan(0);
      // Nothing yet.
      expect(await folder.list()).toEqual([]);
      expect(await folder.unread()).toHaveLength(1);
      await userEvent.click(screen.getByRole('button', { name: 'Choose another version' }));
      expect(looks()).toHaveLength(2);

      await userEvent.click(looks()[1]!);
      await userEvent.dblClick(await screen.findByRole('button', { name: 'Keep this version' }));
      expect(await screen.findByRole('button', { name: 'Film: The Lost Kite · Sam' })).toBeTruthy();
      expect(screen.getByText(/^This is your new film\./)).toBeTruthy();
      expect(await folder.list()).toHaveLength(1);
      expect((await folder.list())[0]!.key).not.toBe(key);
      expect(await folder.unread()).toEqual([]);
      expect(await classes.unreadInBin()).toMatchObject([{ key }]);
    });

    it('says so when a version is broken too, and when none can be opened', async () => {
      const { classes, spoil, versions } = await withDamaged();
      for (const name of versions) await spoil(name);
      await openIt(classes);
      await userEvent.click(looks()[0]!);
      await waitFor(() => expect(looks()).toHaveLength(1));
      expect(screen.getByRole('alert').textContent).toBe(
        'That version can’t be opened either. Choose another one.',
      );
      await userEvent.click(looks()[0]!);
      expect(
        await screen.findByText(
          'StoryStage can’t open any of its earlier versions either. Ask your teacher.',
        ),
      ).toBeTruthy();
      expect(screen.queryByRole('alert')).toBeNull();
    });

    it('offers no older version when one can’t be read just now, only another try', async () => {
      const { classes, held, home, versions } = await withDamaged();
      await openIt(classes);
      for (const name of versions) held.add([...home, name].join('/'));
      await userEvent.click(looks()[0]!);
      expect(await screen.findByText(/it’s probably fine/)).toBeTruthy();
      expect(looks()).toEqual([]);
      const another = () => screen.queryByRole('button', { name: 'Choose another version' });
      expect(another()).toBeNull();
      // Still not: it may be the disk, for good, so there's a way on (S4's and S8's review).
      await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
      await waitFor(() => expect(another()).not.toBeNull());
      expect(document.activeElement?.tagName).toBe('H1');
      await userEvent.click(another()!);
      expect(looks()).toHaveLength(2);
      await userEvent.click(looks()[0]!);
      expect(await screen.findByText(/it’s probably fine/)).toBeTruthy();
      expect(another()).toBeNull();
      held.clear();
      await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
      expect(await screen.findByRole('heading', { name: 'The Lost Kite' })).toBeTruthy();
    });

    it('offers no versions of a film that’s held, or from a newer StoryStage', async () => {
      const { classes, held } = await withDamaged('held');
      await openIt(classes, 'A film StoryStage can’t open just now');
      expect(screen.getByText(/it’s probably fine/)).toBeTruthy();
      expect(looks()).toEqual([]);
      // Let go, it's an ordinary film again.
      held.clear();
      await userEvent.click(screen.getByRole('button', { name: 'Back to my films' }));
      expect(await screen.findByRole('row', { name: /The Lost Kite/ })).toBeTruthy();
      cleanup();

      const newer = await withDamaged('{"layout":99}');
      await openIt(newer.classes, 'A film made with a newer StoryStage');
      expect(screen.getByText(/Ask your teacher to update StoryStage/)).toBeTruthy();
      expect(looks()).toEqual([]);
    });

    // D, 28 Dec: a learner at home may have no teacher.
    it('says to ask an adult when there’s no class list', async () => {
      const store = memoryStore();
      const classes = memoryClassFolders(undefined, undefined, store);
      const device = await classes.openDevice();
      const { key } = await device.write(null, 'Lost', new TextEncoder().encode('not a film'));
      await classes.close();
      const record = (text: string) =>
        store.write(['pupils', device.pupil.id, key, 'meta.json'], new TextEncoder().encode(text));
      await record('{');
      render(<App host={hostWith(classes)} />);
      // It's there to choose, and to move to the bin; no new film starts in its place.
      expect(
        await screen.findByRole('button', { name: /^Move to the bin: A film StoryStage/ }),
      ).toBeTruthy();
      await userEvent.click(screen.getByRole('row', { name: /^A film StoryStage can’t open/ }));
      await userEvent.click(looks()[0]!);
      expect(
        await screen.findByText(
          'StoryStage can’t open any of its earlier versions either. Ask an adult for help. They can email feedback@storystage.org.',
        ),
      ).toBeTruthy();
      await record('{"layout":99}');
      await userEvent.click(screen.getByRole('button', { name: 'Back to my films' }));
      await userEvent.click(
        await screen.findByRole('row', { name: 'A film made with a newer StoryStage' }),
      );
      expect(screen.getByText(/ Update StoryStage to open it\.$/)).toBeTruthy();
    });

    it('shows My films, not a new film, when it can’t check for them', async () => {
      const { classes } = await classOf('Sam');
      const open = async (id: string) => ({
        ...(await classes.open(id)),
        unread: () => Promise.reject(new Error('locked')),
      });
      render(<App host={hostWith({ ...classes, open })} />);
      await userEvent.click(await screen.findByRole('row', { name: 'Sam' }));
      expect(await screen.findByText(/^StoryStage couldn’t check all your films/)).toBeTruthy();
    });
  });

  it('opens an earlier version with its kept sounds (spec 03 1.4.1, S4’s #711)', async () => {
    const { classes, pupils } = await classOf('Sam');
    const folder = await classes.folder(pupils[0]!.id);
    const owl = new Uint8Array(2000).map((_, i) => (i * 37) % 256);
    owl.set([0xff, 0xfb, 0x90, 0x44]);
    const p = exampleProduction();
    const film = withSound(
      { ...p, manifest: { ...p.manifest, title: 'Night Owl' } },
      {
        id: 'sn1',
        file: 'sn1.mp3',
        label: 'Owl',
        length: 2,
        bytes: owl.length,
        trim: { start: 0, end: 2 },
        licence: 'not-sure' as const,
        credit: 'A sound, source not checked',
      },
    );
    const files = { ...NO_FILES, sounds: new Map([['sounds/sn1.mp3', owl]]) };
    const saver = new ProductionSaver(folder, { key: null });
    const saved = await saver.save(film, files, 'asked');
    if (!saved.ok) throw new Error(saved.problem.message);
    const [info] = await folder.list();
    await folder.write(info!.key, info!.name, new TextEncoder().encode('not a film'));
    await classes.close();
    render(<App host={hostWith(classes)} />);
    await userEvent.click(await screen.findByRole('row', { name: 'Sam' }));
    await userEvent.click(await screen.findByRole('row', { name: /Night Owl/ }));
    await userEvent.click(await screen.findByRole('button', { name: /Open the version saved/ }));
    expect(await screen.findByRole('button', { name: 'Film: Night Owl · Sam' })).toBeTruthy();
    // Saved at once as the film, with its sound still there.
    const now = await openFromFolder(folder, info!.key);
    expect(now.status).toBe('ok');
    if (now.status === 'ok') expect(now.files.sounds).toEqual(files.sounds);
  });
});

describe('saving (07-ux 9.2)', () => {
  it('saves a moment after a change, and says so', async () => {
    const { classes, pupils } = await classOf('Sam');
    render(<App host={hostWith(classes)} />);
    await userEvent.click(await screen.findByRole('row', { name: 'Sam' }));
    await userEvent.type(await screen.findByRole('textbox', { name: 'Title' }), 'Kite');
    expect(await screen.findByRole('status', {}, SLOW)).toBeTruthy();
    await waitFor(() => expect(screen.getByRole('status').textContent).toBe('Saved'), SLOW);
    const folder = await classes.folder(pupils[0]!.id);
    const [film] = await folder.list();
    const opened = openProduction(await folder.read(film!.key));
    expect(opened.status === 'ok' && opened.production.manifest.title).toBe('Kite');
  });

  it('saves now with Ctrl+S, without waiting', async () => {
    const { classes, pupils } = await classOf('Sam');
    render(<App host={hostWith(classes)} />);
    await userEvent.click(await screen.findByRole('row', { name: 'Sam' }));
    await userEvent.type(await screen.findByRole('textbox', { name: 'Title' }), 'K');
    await userEvent.keyboard('{Control>}s{/Control}');
    await waitFor(async () => {
      const folder = await classes.folder(pupils[0]!.id);
      expect(await folder.list()).toHaveLength(1);
    });
  });

  it('says why a save failed, in S4’s words, with Try again', async () => {
    const classes = memoryClassFolders(() => new Date(), 10);
    await classes.addPupil('Sam');
    render(<App host={hostWith(classes)} />);
    await userEvent.click(await screen.findByRole('row', { name: 'Sam' }));
    await userEvent.type(await screen.findByRole('textbox', { name: 'Title' }), 'K');
    await userEvent.keyboard('{Control>}s{/Control}');
    expect((await screen.findByRole('alert')).textContent).not.toBe('');
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy();
  });

  it('keeps a film open when it couldn’t be saved before leaving it', async () => {
    const classes = memoryClassFolders(() => new Date(), 10);
    await classes.addPupil('Sam');
    render(<App host={hostWith(classes)} />);
    await userEvent.click(await screen.findByRole('row', { name: 'Sam' }));
    await userEvent.type(await screen.findByRole('textbox', { name: 'Title' }), 'K');
    await userEvent.click(screen.getByRole('button', { name: 'Film: K · Sam' }));
    await userEvent.click(await screen.findByRole('menuitem', { name: 'My films' }));
    expect((await screen.findByRole('alert')).textContent).not.toBe('');
    expect(screen.queryByRole('grid', { name: 'My films' })).toBeNull();
    expect(screen.getByRole('textbox', { name: 'Title' })).toHaveProperty('value', 'K');
  });

  it('says once, in the browser, where the films are kept', async () => {
    const { classes } = await classOf('Sam');
    const host = { ...hostWith(classes), version: null };
    const first = render(<App host={host} />);
    await userEvent.click(await screen.findByRole('row', { name: 'Sam' }));
    expect(await screen.findByText(/kept in this browser on this device/)).toBeTruthy();
    first.unmount();
    await classes.close();
    render(<App host={host} />);
    await userEvent.click(await screen.findByRole('row', { name: 'Sam' }));
    await screen.findByRole('button', { name: /^Film:/ });
    expect(screen.queryByText(/kept in this browser on this device/)).toBeNull();
  });
});

describe('the Film menu (07-ux 9.3)', () => {
  it('goes back to My films, and to the name page', async () => {
    const { classes } = await classOf('Sam', 'Ana');
    render(<App host={hostWith(classes)} />);
    await userEvent.click(await screen.findByRole('row', { name: 'Sam' }));
    await userEvent.type(await screen.findByRole('textbox', { name: 'Title' }), 'Kite');
    await userEvent.click(screen.getByRole('button', { name: 'Film: Kite · Sam' }));
    await userEvent.click(await screen.findByRole('menuitem', { name: 'My films' }));
    const films = await screen.findByRole('grid', { name: 'My films' });
    // Leaving the film saved it.
    expect(await within(films).findByRole('row', { name: /Kite/ })).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Switch pupil' }));
    expect(await screen.findByRole('heading', { name: 'Who’s making films today?' })).toBeTruthy();
  });

  it('saves a copy through the picker', async () => {
    const { classes } = await classOf('Sam');
    const picker = memoryFilePicker();
    render(<App host={hostWith(classes, picker)} />);
    await userEvent.click(await screen.findByRole('row', { name: 'Sam' }));
    await userEvent.click(await screen.findByRole('button', { name: /^Film:/ }));
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Save a copy…' }));
    await waitFor(() => expect(picker.saved).toHaveLength(1));
  });

  it('offers Switch pupil with a class list', async () => {
    const { classes } = await classOf('Sam');
    render(<App host={hostWith(classes)} />);
    await userEvent.click(await screen.findByRole('row', { name: 'Sam' }));
    await userEvent.click(await screen.findByRole('button', { name: /^Film:/ }));
    expect(await screen.findByRole('menuitem', { name: 'Switch pupil' })).toBeTruthy();
  });
});

describe('without a class list', () => {
  it('opens the studio, with no name page', async () => {
    render(<App host={hostWith(memoryClassFolders())} />);
    expect(await screen.findByRole('textbox', { name: 'Title' })).toBeTruthy();
    expect(screen.queryByRole('heading', { name: 'Who’s making films today?' })).toBeNull();
  });

  // The owner's choice of 8 Dec: at home or in a club, a film can go to the bin from My films,
  // and comes back from Settings' bin. In a class, only the teacher bins films, as before (PS1).
  it('moves a film to the bin from My films, to come back from the bin', async () => {
    const classes = memoryClassFolders();
    const device = await classes.openDevice();
    for (const title of ['The Lost Kite', 'Moon Garden']) {
      const p = exampleProduction();
      const saved = await new ProductionSaver(device, { key: null }).save(
        { ...p, manifest: { ...p.manifest, title } },
        NO_FILES,
        'asked',
      );
      if (!saved.ok) throw new Error(saved.problem.message);
    }
    await classes.close();
    render(<App host={hostWith(classes)} />);
    const films = await screen.findByRole('grid', { name: 'My films' });
    await userEvent.click(
      await within(films).findByRole('button', { name: 'Move to the bin: Moon Garden' }),
    );
    await waitFor(() =>
      expect(within(films).queryByRole('row', { name: /Moon Garden/ })).toBeNull(),
    );
    expect(within(films).getByRole('row', { name: /The Lost Kite/ })).toBeTruthy();
    expect(screen.getByRole('status').textContent).toBe(
      'Moon Garden is in the bin. You can restore it from The bin, in Settings under Class set-up.',
    );
    expect((await classes.bin()).map((b) => [b.pupil, b.name])).toEqual([
      ['device', 'Moon Garden'],
    ]);
  });

  it('closes the film just left when it goes to the bin, so nothing saves it back', async () => {
    const classes = memoryClassFolders();
    render(<App host={hostWith(classes)} />);
    await userEvent.type(await screen.findByRole('textbox', { name: 'Title' }), 'Kite');
    await userEvent.click(screen.getByRole('button', { name: 'Film: Kite' }));
    await userEvent.click(await screen.findByRole('menuitem', { name: 'My films' }));
    const films = await screen.findByRole('grid', { name: 'My films' });
    await userEvent.click(
      await within(films).findByRole('button', { name: 'Move to the bin: Kite' }),
    );
    await waitFor(() => expect(within(films).queryByRole('row', { name: /Kite/ })).toBeNull());
    // Ctrl+S saves the open film: there's none now.
    await userEvent.keyboard('{Control>}s{/Control}');
    await new Promise((r) => setTimeout(r, 300));
    expect(await (await classes.openDevice()).list()).toEqual([]);
    expect((await classes.bin()).map((b) => b.name)).toEqual(['Kite']);
  });

  it('has no Move to the bin in a class, where only the teacher bins films', async () => {
    const { classes, pupils } = await classOf('Sam');
    await saveFilm(classes, pupils[0]!.id, 'The Lost Kite');
    await classes.close();
    render(<App host={hostWith(classes)} />);
    await userEvent.click(await screen.findByRole('row', { name: 'Sam' }));
    const films = await screen.findByRole('grid', { name: 'My films' });
    // Once the film is listed, so the missing button isn't just a list still loading.
    await within(films).findByRole('row', { name: /The Lost Kite/ });
    expect(screen.queryByRole('button', { name: /Move to the bin/ })).toBeNull();
  });
});

describe('a folder that can’t be opened', () => {
  it('goes to the name page when a name was added as the device’s folder opened', async () => {
    const { classes } = await classOf('Sam');
    let asked = 0;
    // The first look finds no names; by the time the device's folder opens, Sam is there.
    const racing = {
      ...classes,
      pupils: () => (asked++ === 0 ? Promise.resolve([]) : classes.pupils()),
      openDevice: (): Promise<PupilFolder> => Promise.reject(new FileError('invalid')),
    };
    render(<App host={hostWith(racing)} />);
    expect(await screen.findByRole('row', { name: 'Sam' })).toBeTruthy();
  });

  it('says so on the name page when a pupil’s folder won’t open', async () => {
    const { classes } = await classOf('Sam');
    const broken = { ...classes, open: () => Promise.reject(new FileError('unreadable')) };
    render(<App host={hostWith(broken)} />);
    await userEvent.click(await screen.findByRole('row', { name: 'Sam' }));
    expect((await screen.findByRole('alert')).textContent).toMatch(/couldn’t be opened/);
    expect(screen.getByRole('row', { name: 'Sam' })).toBeTruthy();
  });

  it('says when the device is full, and tries again', async () => {
    const classes = memoryClassFolders();
    let full = true;
    const device = {
      ...classes,
      openDevice: async (): Promise<PupilFolder> => {
        if (full) throw new FileError('full');
        return classes.open((await classes.addPupil('Device')).id);
      },
    };
    render(<App host={hostWith(device)} />);
    expect((await screen.findByRole('alert')).textContent).toMatch(/no room left/);
    full = false;
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('button', { name: /^Film:/ })).toBeTruthy();
  });
});

describe('sinceWords', () => {
  const now = Date.parse('2026-11-08T12:00:00Z');
  it('says how long ago, in the largest unit that fits', () => {
    expect(sinceWords('2026-11-08T11:59:40Z', now)).toBe('this minute');
    expect(sinceWords('2026-11-08T11:50:00Z', now)).toBe('10 minutes ago');
    expect(sinceWords('2026-11-07T12:00:00Z', now)).toBe('yesterday');
  });
});
