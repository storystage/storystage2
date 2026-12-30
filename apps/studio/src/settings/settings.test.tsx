import {
  browserHost,
  type ClassFolders,
  type HostInterface,
  type PrompterUsage,
} from '@storystage/host';
import { memoryClassFolders, memoryFilePicker, memoryStore } from '@storystage/host/testing';
import {
  ProductionSaver,
  exampleProduction,
  saveProduction,
  type ProductionFiles,
} from '@storystage/production';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { App } from '../App.tsx';
import { ClassSetup } from './ClassSetup.tsx';
import { PrompterUseCard } from './PrompterUse.tsx';

const NO_FILES: ProductionFiles = { audio: new Map(), models: new Map() };

function hostWith(
  classes: ClassFolders,
  picker = memoryFilePicker(),
  prompterUsage: PrompterUsage | null = null,
): HostInterface {
  return {
    ...browserHost,
    version: '1.0.0',
    classes,
    picker,
    prompterUsage,
    storagePersistent: async () => true,
  };
}

async function classOf(...names: string[]) {
  const classes = memoryClassFolders();
  const pupils = [];
  for (const name of names) pupils.push(await classes.addPupil(name));
  return { classes, pupils };
}

function titled(title: string) {
  const p = exampleProduction();
  return { ...p, manifest: { ...p.manifest, title } };
}

async function saveFilm(classes: ClassFolders, pupil: string, title: string) {
  const saved = await new ProductionSaver(await classes.folder(pupil), { key: null }).save(
    titled(title),
    NO_FILES,
    'asked',
  );
  if (!saved.ok) throw new Error(saved.problem.message);
  return saved.key;
}

const pupilRows = async () =>
  within(await screen.findByRole('grid', { name: 'Pupils and folders' }))
    .getAllByRole('row')
    .map((r) => r.querySelector('.st-row-name')?.textContent);

const bin = () => screen.getByRole('region', { name: 'The bin' });
const collectCard = () => screen.getByRole('region', { name: 'Collect and hand back' });

describe('Pupils and folders (07-ux 9.4)', () => {
  it('lists the class with how many films each has', async () => {
    const { classes, pupils } = await classOf('Sam', 'Ana');
    await saveFilm(classes, pupils[0]!.id, 'Kite');
    await saveFilm(classes, pupils[0]!.id, 'Moon');
    render(<ClassSetup host={hostWith(classes)} />);
    expect(await pupilRows()).toEqual(['Ana', 'Sam']);
    expect(screen.getByRole('row', { name: 'Open Sam’s folder' }).textContent).toContain('2 films');
    expect(screen.getByText('2 pupils')).toBeTruthy();
  });

  it('adds a pupil, and refuses a name already in the class', async () => {
    const { classes } = await classOf('Sam');
    render(<ClassSetup host={hostWith(classes)} />);
    await userEvent.click(await screen.findByRole('button', { name: 'Add pupil' }));
    const dialog = await screen.findByRole('dialog');
    await userEvent.type(within(dialog).getByRole('textbox', { name: 'Name' }), 'sam');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Add' }));
    expect(within(dialog).getByRole('alert').textContent).toBe(
      'There’s already a pupil called sam.',
    );
    await userEvent.type(within(dialog).getByRole('textbox', { name: 'Name' }), ' K.{Enter}');
    await waitFor(async () => expect(await pupilRows()).toEqual(['Sam', 'sam K.']));
  });

  it('imports a pasted class list, leaving out what can’t be added', async () => {
    const { classes } = await classOf('Sam');
    render(<ClassSetup host={hostWith(classes)} />);
    await userEvent.click(await screen.findByRole('button', { name: 'Import class list' }));
    const paste = screen.getByRole('textbox', { name: 'Names, one a line' });
    await userEvent.click(paste);
    await userEvent.paste('Ana\nSam\nana\nPip');
    const preview = screen.getAllByRole('listitem').map((li) => li.textContent);
    expect(preview).toEqual([
      'AnaWill be added',
      'SamAlready in the class',
      'anaListed twice',
      'PipWill be added',
    ]);
    // One save for the whole list (S1's M7 finding: a reload mid-import kept 2 of 30), with
    // the button busy until it's done.
    let saved!: () => void;
    const save = new Promise<void>((resolve) => (saved = resolve));
    const addPupils = classes.addPupils.bind(classes);
    const many = vi
      .spyOn(classes, 'addPupils')
      .mockImplementation(async (names) => (await save, addPupils(names)));
    const one = vi.spyOn(classes, 'addPupil');
    await userEvent.click(screen.getByRole('button', { name: 'Add 2 pupils' }));
    expect(screen.getByRole('button', { name: 'Add 2 pupils' }).hasAttribute('disabled')).toBe(
      true,
    );
    saved();
    await waitFor(async () => expect(await pupilRows()).toEqual(['Ana', 'Pip', 'Sam']));
    expect(many.mock.calls).toEqual([[['Ana', 'Pip']]]);
    expect(one).not.toHaveBeenCalled();
  });

  it('renames a pupil, and removes one, their films going to the bin', async () => {
    const { classes, pupils } = await classOf('Sam', 'Ana');
    await saveFilm(classes, pupils[0]!.id, 'Kite');
    render(<ClassSetup host={hostWith(classes)} />);
    await userEvent.click(await screen.findByRole('row', { name: 'Open Ana’s folder' }));
    await userEvent.click(screen.getByRole('button', { name: 'Rename' }));
    const rename = await screen.findByRole('dialog');
    const field = within(rename).getByRole('textbox', { name: 'Name' });
    await userEvent.clear(field);
    await userEvent.type(field, 'Ana B.{Enter}');
    expect(await screen.findByRole('heading', { name: 'Ana B.' })).toBeTruthy();

    await userEvent.click(screen.getByRole('button', { name: 'All pupils' }));
    await userEvent.click(await screen.findByRole('row', { name: 'Open Sam’s folder' }));
    await userEvent.click(screen.getByRole('button', { name: 'Remove' }));
    const remove = await screen.findByRole('dialog', { name: 'Remove Sam?' });
    expect(remove.textContent).toContain('Sam comes off the class list, and their film goes');
    expect(remove.textContent).toContain('You can put them back from the bin.');
    await userEvent.click(within(remove).getByRole('button', { name: 'Remove' }));
    await waitFor(async () => expect(await pupilRows()).toEqual(['Ana B.']));
    // In the bin: the pupil, and their film, which comes back with them.
    expect(within(bin()).getByText(/Sam’s \(removed\) · Moved/)).toBeTruthy();
    expect(within(bin()).getByText('1 film · Removed this minute')).toBeTruthy();
    expect(
      within(bin()).getByRole('button', { name: 'Restore Kite' }).hasAttribute('disabled'),
    ).toBe(true);
    await userEvent.click(within(bin()).getByRole('button', { name: 'Restore Sam' }));
    await waitFor(async () => expect(await pupilRows()).toEqual(['Ana B.', 'Sam']));
    expect(screen.getByRole('row', { name: 'Open Sam’s folder' }).textContent).toContain('1 film');
    expect(within(bin()).getByText('The bin is empty.')).toBeTruthy();
  });

  it('words the bin for the learner when there is no class list, and for the teacher in a class', async () => {
    const alone = await classOf();
    const { unmount } = render(<ClassSetup host={hostWith(alone.classes)} />);
    await screen.findByRole('region', { name: 'The bin' });
    expect(
      await within(bin()).findByText(
        'Films moved to the bin. Restore one to put it back in My films.',
      ),
    ).toBeTruthy();
    expect(within(bin()).queryByText(/Only you see this/)).toBeNull();
    unmount();

    const { classes } = await classOf('Sam');
    render(<ClassSetup host={hostWith(classes)} />);
    await screen.findByRole('region', { name: 'The bin' });
    expect(within(bin()).getByText(/Only you see this/)).toBeTruthy();
  });

  it('moves a film to the bin and restores it, and empties the bin after asking', async () => {
    const { classes, pupils } = await classOf('Sam');
    await saveFilm(classes, pupils[0]!.id, 'Kite');
    render(<ClassSetup host={hostWith(classes)} />);
    await userEvent.click(await screen.findByRole('row', { name: 'Open Sam’s folder' }));
    await userEvent.click(screen.getByRole('button', { name: 'Move to the bin: Kite' }));
    expect(await within(bin()).findByText('Kite')).toBeTruthy();
    expect(within(bin()).getByText(/Sam’s/)).toBeTruthy();
    expect(screen.getByText('No films yet.')).toBeTruthy();

    await userEvent.click(within(bin()).getByRole('button', { name: 'Restore Kite' }));
    expect(await screen.findByRole('button', { name: 'Move to the bin: Kite' })).toBeTruthy();
    expect(within(bin()).getByText('The bin is empty.')).toBeTruthy();

    await userEvent.click(screen.getByRole('button', { name: 'Move to the bin: Kite' }));
    await userEvent.click(await within(bin()).findByRole('button', { name: 'Empty the bin' }));
    const dialog = await screen.findByRole('dialog', { name: 'Empty the bin?' });
    expect(dialog.textContent).toContain('can’t be undone');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Empty the bin' }));
    expect(await within(bin()).findByText('The bin is empty.')).toBeTruthy();
    expect(await classes.bin()).toEqual([]);
  });

  it('says so when the bin can’t be emptied, and still shows what’s in it', async () => {
    const { classes, pupils } = await classOf('Sam');
    const key = await saveFilm(classes, pupils[0]!.id, 'Kite');
    await (await classes.folder(pupils[0]!.id)).remove(key);
    const emptyBin = () => Promise.reject(new Error('locked'));
    render(<ClassSetup host={hostWith({ ...classes, emptyBin })} />);
    await screen.findByRole('row', { name: 'Open Sam’s folder' });
    await userEvent.click(await within(bin()).findByRole('button', { name: 'Empty the bin' }));
    const dialog = await screen.findByRole('dialog', { name: 'Empty the bin?' });
    await userEvent.click(within(dialog).getByRole('button', { name: 'Empty the bin' }));
    expect((await screen.findByRole('alert')).textContent).toContain('That couldn’t be done');
    expect(within(bin()).getByText('Kite')).toBeTruthy();
  });

  it('won’t remove the pupil whose folder is open, nor bin the open film', async () => {
    const { classes, pupils } = await classOf('Sam');
    const key = await saveFilm(classes, pupils[0]!.id, 'Kite');
    render(<ClassSetup host={hostWith(classes)} open={{ pupil: pupils[0]!.id, film: key }} />);
    await userEvent.click(await screen.findByRole('row', { name: 'Open Sam’s folder' }));
    expect(screen.getByRole('button', { name: 'Remove' }).hasAttribute('disabled')).toBe(true);
    expect(screen.getByText(/Sam’s folder is open/)).toBeTruthy();
    expect(
      screen.getByRole('button', { name: 'Move to the bin: Kite' }).hasAttribute('disabled'),
    ).toBe(true);
  });
});

/**
 * Films that are there but can't be opened (issue 1496; spec 05 section 6.2), made as they happen:
 * a record cut off part-way, one another program holds, and one from a newer StoryStage.
 */
describe('films StoryStage can’t open', () => {
  type State = 'damaged' | 'held' | 'newer';

  async function classWith(...names: string[]) {
    const store = memoryStore();
    const held = new Set<string>();
    let locked = false;
    const classes = memoryClassFolders(undefined, undefined, {
      ...store,
      read: (path) =>
        held.has(path.join('/')) ? Promise.reject(new Error('held')) : store.read(path),
      list: (path) =>
        locked && path[0] === 'bin' ? Promise.reject(new Error('held')) : store.list(path),
    });
    const pupils = [];
    for (const name of names) pupils.push(await classes.addPupil(name));
    const spoil = async (area: 'pupils' | 'bin', pupil: string, key: string, state: State) => {
      const meta = [area, pupil, key, 'meta.json'];
      if (state === 'held') return void held.add(meta.join('/'));
      await store.write(
        meta,
        new TextEncoder().encode(state === 'newer' ? '{"layout":99}' : '{"layout":1,"na'),
      );
    };
    return {
      classes,
      ids: pupils.map((p) => p.id),
      spoil,
      letGo: () => held.clear(),
      lockBin: (on: boolean) => (locked = on),
      /** A film in the pupil's folder, or the bin, that can't be opened. */
      async film(area: 'pupils' | 'bin', pupil: string, state: State) {
        const key = await saveFilm(classes, pupil, 'Lost');
        if (area === 'bin') await (await classes.folder(pupil)).remove(key);
        await spoil(area, pupil, key, state);
      },
    };
  }

  /** The page, once it has read the class. */
  const show = async (classes: ClassFolders) => {
    const page = render(<ClassSetup host={hostWith(classes)} />);
    await screen.findByRole('region', { name: 'The bin' });
    return page;
  };
  const openSam = async () =>
    userEvent.click(await screen.findByRole('row', { name: 'Open Sam’s folder' }));
  const removeBox = async () => {
    await userEvent.click(screen.getByRole('button', { name: 'Remove' }));
    return screen.findByRole('dialog', { name: 'Remove Sam?' });
  };
  const emptyBox = async () => {
    await userEvent.click(await within(bin()).findByRole('button', { name: 'Empty the bin' }));
    return screen.findByRole('dialog', { name: 'Empty the bin?' });
  };
  const paragraphs = (box: HTMLElement) =>
    [...box.querySelectorAll('.st-dialog-text')].map((p) => p.textContent);

  it('counts one in the pupil’s folder, and says so before the pupil is removed', async () => {
    const { classes, ids, film } = await classWith('Sam');
    await film('pupils', ids[0]!, 'damaged');
    await show(classes);
    const row = await screen.findByRole('row', { name: 'Open Sam’s folder' });
    expect(row.textContent).toContain('1 film');
    await openSam();
    expect(screen.queryByText('No films yet.')).toBeNull();
    expect(screen.getByText('A film StoryStage can’t open')).toBeTruthy();
    const box = await removeBox();
    expect(paragraphs(box)).toEqual([
      'Sam comes off the class list. StoryStage can’t open their film, but it goes to the bin too. You can put them back from the bin.',
    ]);
    await userEvent.click(within(box).getByRole('button', { name: 'Remove' }));

    // The bin says it's there, under the pupil and by itself, whose own Restore waits for theirs.
    expect(await within(bin()).findByText('1 film · Removed this minute')).toBeTruthy();
    const listed = within(bin()).getByText('A film StoryStage can’t open').closest('li')!;
    expect(listed.textContent).toContain('Sam’s (removed)');
    expect(
      within(listed)
        .getByRole('button', { name: /^Restore/ })
        .hasAttribute('disabled'),
    ).toBe(true);
    expect(within(bin()).queryByText('No films yet.')).toBeNull();
    await userEvent.click(within(bin()).getByRole('button', { name: 'Restore Sam' }));
    expect(await within(bin()).findByText('The bin is empty.')).toBeTruthy();
    expect(await (await classes.folder(ids[0]!)).unread()).toHaveLength(1);
  });

  it('restores one from the bin, as it is (step 2)', async () => {
    const { classes, ids, film } = await classWith('Sam');
    await film('bin', ids[0]!, 'damaged');
    await show(classes);
    await userEvent.click(
      await within(bin()).findByRole('button', { name: 'Restore A film StoryStage can’t open' }),
    );
    expect(await within(bin()).findByText('The bin is empty.')).toBeTruthy();
    expect(await (await classes.folder(ids[0]!)).unread()).toMatchObject([{ state: 'damaged' }]);
  });

  it('lists one kept from before the class list, and moves it with the rest (step 2)', async () => {
    const store = memoryStore();
    const classes = memoryClassFolders(undefined, undefined, store);
    const device = await classes.openDevice();
    const { key } = await device.write(null, 'Lost', new TextEncoder().encode('x'));
    await store.write(['pupils', 'device', key, 'meta.json'], new TextEncoder().encode('{'));
    await classes.close();
    const sam = await classes.addPupil('Sam');
    await show(classes);
    const card = await screen.findByRole('region', {
      name: 'Films kept from before the class list',
    });
    expect(within(card).getByText('A film StoryStage can’t open')).toBeTruthy();
    await userEvent.click(within(card).getByRole('button', { name: 'Move these films to…' }));
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Sam' }));
    expect(await screen.findByText('Moved 1 film to Sam’s folder.')).toBeTruthy();
    expect(await (await classes.folder(sam.id)).unread()).toHaveLength(1);
  });

  it('counts them beside the ones it can open, and one that’s only held as usual', async () => {
    const { classes, ids, film } = await classWith('Sam');
    await saveFilm(classes, ids[0]!, 'Kite');
    await film('pupils', ids[0]!, 'damaged');
    await film('pupils', ids[0]!, 'newer');
    await film('pupils', ids[0]!, 'held');
    await show(classes);
    await openSam();
    expect(paragraphs(await removeBox())).toEqual([
      'Sam comes off the class list, and their 2 films go to the bin. 2 more films go to the bin too, but StoryStage can’t open them. You can put them back from the bin.',
      'StoryStage can’t open 1 film just now, but it’s probably fine: another program may be using it.',
    ]);
  });

  it('says so when a pupil’s films couldn’t be checked, and still lets them be removed', async () => {
    const { classes } = await classWith('Sam');
    const folder = async (id: string) => ({
      ...(await classes.folder(id)),
      unread: () => Promise.reject(new Error('locked')),
    });
    await show({ ...classes, folder });
    // Not "0 films": it doesn't know.
    expect(screen.getByRole('row', { name: 'Open Sam’s folder' }).textContent).not.toMatch(/film/);
    await openSam();
    expect(screen.queryByText('No films yet.')).toBeNull();
    const box = await removeBox();
    expect(paragraphs(box)).toEqual([
      'Sam comes off the class list, and any films they have go to the bin. You can put them back from the bin.',
      'StoryStage couldn’t check their films just now. To check first, choose Cancel, and try again in a moment.',
    ]);
    await userEvent.click(within(box).getByRole('button', { name: 'Remove' }));
    expect(await within(bin()).findByText(/Removed this minute/)).toBeTruthy();
    expect(await classes.pupils()).toEqual([]);
  });

  it('never says the bin is empty over one, and says what emptying it deletes', async () => {
    const { classes, ids, film } = await classWith('Sam');
    await film('bin', ids[0]!, 'damaged');
    await show(classes);
    const box = await emptyBox();
    expect(within(bin()).queryByText('The bin is empty.')).toBeNull();
    expect(paragraphs(box)).toEqual([
      '1 film that StoryStage can’t open will be deleted. This can’t be undone.',
      'To ask us about it first, choose Cancel, and email feedback@storystage.org.',
    ]);
    await userEvent.click(within(box).getByRole('button', { name: 'Empty the bin' }));
    expect(await within(bin()).findByText('The bin is empty.')).toBeTruthy();
    expect(await classes.unreadInBin()).toEqual([]);
  });

  it('says how to keep films from a newer StoryStage, and ones another program holds', async () => {
    const { classes, ids, film } = await classWith('Sam');
    await film('bin', ids[0]!, 'newer');
    await film('bin', ids[0]!, 'newer');
    const { unmount } = await show(classes);
    expect(paragraphs(await emptyBox())).toEqual([
      '2 films that StoryStage can’t open will be deleted. This can’t be undone.',
      'They were made with a newer StoryStage. To keep them, choose Cancel, then update StoryStage to open them.',
    ]);
    unmount();

    await film('bin', ids[0]!, 'damaged');
    await film('bin', ids[0]!, 'held');
    await show(classes);
    expect(paragraphs(await emptyBox())).toEqual([
      'The film in the bin will be deleted. 3 more films, which StoryStage can’t open, will be deleted too. This can’t be undone.',
      'Some were made with a newer StoryStage. To keep them all, choose Cancel, then update StoryStage. If any still won’t open, email feedback@storystage.org.',
      'StoryStage can’t open 1 film just now, but it’s probably fine: another program may be using it. To keep it, choose Cancel. To check again, close other programs first.',
    ]);
    expect(within(bin()).getAllByText('A film made with a newer StoryStage')).toHaveLength(2);
    expect(within(bin()).getByText('A film StoryStage can’t open just now')).toBeTruthy();
  });

  it('shows the box again, and deletes nothing, when there’s one it hadn’t said', async () => {
    const { classes, ids, film } = await classWith('Sam');
    const kite = await saveFilm(classes, ids[0]!, 'Kite');
    await (await classes.folder(ids[0]!)).remove(kite);
    await show(classes);
    const first = await emptyBox();
    expect(paragraphs(first)).toEqual([
      'The film in the bin will be deleted. This can’t be undone.',
    ]);
    await film('bin', ids[0]!, 'damaged');
    await userEvent.click(within(first).getByRole('button', { name: 'Empty the bin' }));
    await screen.findByText(/has just found more films/);
    const again = screen.getByRole('dialog', { name: 'Empty the bin?' });
    expect(paragraphs(again)).toEqual([
      'Nothing has been deleted yet. StoryStage has just found more films it can’t open, so please check this again.',
      'The film in the bin will be deleted. 1 more film, which StoryStage can’t open, will be deleted too. This can’t be undone.',
      'To ask us about it first, choose Cancel, and email feedback@storystage.org.',
    ]);
    expect(await classes.bin()).toHaveLength(1);
    expect(screen.queryByRole('alert')).toBeNull();
    await userEvent.click(within(again).getByRole('button', { name: 'Empty the bin' }));
    expect(await within(bin()).findByText('The bin is empty.')).toBeTruthy();
  });

  // S1's ask: without the list, `emptyBin` checks nothing and deletes films nobody was told of.
  it('always tells the bin which films it showed: none, some, and after it asked again', async () => {
    const { classes, ids, film } = await classWith('Sam');
    const emptyBin = vi.fn(classes.emptyBin);
    const binKite = async () =>
      (await classes.folder(ids[0]!)).remove(await saveFilm(classes, ids[0]!, 'Kite'));
    const press = async (box: HTMLElement) =>
      userEvent.click(within(box).getByRole('button', { name: 'Empty the bin' }));
    await binKite();
    await show({ ...classes, emptyBin });

    // Only films it can open, then one it can't that turns up as the button is pressed.
    const box = await emptyBox();
    await film('bin', ids[0]!, 'damaged');
    await press(box);
    expect(emptyBin).toHaveBeenLastCalledWith([]);
    await screen.findByText(/has just found more films/);
    await press(screen.getByRole('dialog', { name: 'Empty the bin?' }));
    expect(await within(bin()).findByText('The bin is empty.')).toBeTruthy();
    expect(emptyBin).toHaveBeenCalledTimes(2);
    expect(emptyBin.mock.lastCall![0]).toMatchObject([{ pupil: ids[0]!, state: 'damaged' }]);
  });

  it('tells the bin of the films it can’t open that the box showed first time', async () => {
    const { classes, ids, film } = await classWith('Sam');
    await film('bin', ids[0]!, 'damaged');
    await film('bin', ids[0]!, 'newer');
    const emptyBin = vi.fn(classes.emptyBin);
    await show({ ...classes, emptyBin });
    const box = await emptyBox();
    await userEvent.click(within(box).getByRole('button', { name: 'Empty the bin' }));
    expect(await within(bin()).findByText('The bin is empty.')).toBeTruthy();
    expect(emptyBin.mock.calls).toHaveLength(1);
    expect(emptyBin.mock.lastCall![0]!.map(({ key }) => key)).toHaveLength(2);
  });

  it('counts a film another program has let go of since the page was opened', async () => {
    const { classes, ids, film, letGo } = await classWith('Sam');
    await film('bin', ids[0]!, 'held');
    await show(classes);
    expect(await within(bin()).findByText('A film StoryStage can’t open just now')).toBeTruthy();
    letGo();
    expect(paragraphs(await emptyBox())).toEqual([
      'The film in the bin will be deleted. This can’t be undone.',
    ]);
    // And the list behind the box has caught up.
    expect(await within(bin()).findByText('Lost')).toBeTruthy();
  });

  it('counts a film another program takes between looking for such films and listing them', async () => {
    const { classes, ids, spoil } = await classWith('Sam');
    const key = await saveFilm(classes, ids[0]!, 'Kite');
    let taken = false;
    const folder = async (id: string) => {
      const real = await classes.folder(id);
      return {
        ...real,
        async unread() {
          const found = await real.unread();
          if (!taken) await spoil('pupils', id, key, 'held');
          taken = true;
          return found;
        },
      };
    };
    await show({ ...classes, folder });
    await openSam();
    expect(screen.queryByText('No films yet.')).toBeNull();
    expect(screen.getByText('A film StoryStage can’t open just now')).toBeTruthy();
  });

  it('won’t empty a bin it can’t look in: only Cancel and Try again', async () => {
    const { classes, ids, lockBin } = await classWith('Sam');
    const kite = await saveFilm(classes, ids[0]!, 'Kite');
    await (await classes.folder(ids[0]!)).remove(kite);
    await show(classes);
    await within(bin()).findByText('Kite');
    lockBin(true);
    const box = await emptyBox();
    expect(paragraphs(box)).toEqual([
      'StoryStage couldn’t check the bin just now, so it may hold films that aren’t listed. Nothing has been deleted. Try again in a moment.',
    ]);
    expect(within(box).queryByRole('button', { name: 'Empty the bin' })).toBeNull();
    lockBin(false);
    await userEvent.click(within(box).getByRole('button', { name: 'Try again' }));
    await screen.findByText(/The film in the bin will be deleted/);
  });

  it('says the bin couldn’t be checked, not that it’s empty', async () => {
    const { classes } = await classWith('Sam');
    const unreadInBin = () => Promise.reject(new Error('locked'));
    await show({ ...classes, unreadInBin });
    expect(
      await within(bin()).findByText(
        'StoryStage couldn’t check the bin just now, so some films may not be listed. Try again in a moment.',
      ),
    ).toBeTruthy();
    expect(within(bin()).queryByText('The bin is empty.')).toBeNull();
  });

  it('says which films Collect left, and whose they are', async () => {
    const { classes, ids, film } = await classWith('Sam', 'Ana', 'Jo');
    await saveFilm(classes, ids[0]!, 'Kite');
    await film('pupils', ids[0]!, 'damaged');
    const collect = async () => {
      await userEvent.click(await screen.findByRole('button', { name: 'Collect…' }));
      await waitFor(() =>
        expect(within(collectCard()).getByRole('status').textContent).toContain('Collected'),
      );
      return within(collectCard()).getByRole('status').textContent;
    };
    const { unmount } = await show(classes);
    expect(await collect()).toBe(
      'Collected 1 film. 1 film wasn’t collected, because StoryStage can’t open it. It’s still on this device. It belongs to Sam.',
    );
    unmount();

    await film('pupils', ids[1]!, 'newer');
    await film('pupils', ids[1]!, 'newer');
    await film('pupils', ids[2]!, 'held');
    await show(classes);
    expect(await collect()).toBe(
      'Collected 1 film. 3 films weren’t collected, because StoryStage can’t open them. They’re still on this device. They belong to Sam and Ana. Some were made with a newer StoryStage. Update StoryStage, then collect again. 1 film wasn’t collected, because StoryStage can’t open it just now. Close other programs, then collect again.',
    );
  });
});

/** A device with these films from before the class list, and one pupil since. */
async function memoryDevice(names: readonly string[]) {
  const classes = memoryClassFolders();
  const device = await classes.openDevice();
  for (const name of names)
    await new ProductionSaver(device, { key: null }).save(titled(name), NO_FILES, 'asked');
  await classes.close();
  await classes.addPupil('Sam');
  return classes;
}

describe('films kept from before the class list (07-ux 9.4)', () => {
  it('lists the device’s films once the class has names, and moves them to a pupil', async () => {
    const classes = memoryClassFolders();
    const device = await classes.openDevice();
    await new ProductionSaver(device, { key: null }).save(titled('Owl Night'), NO_FILES, 'asked');
    await classes.close();
    const sam = await classes.addPupil('Sam');
    render(<ClassSetup host={hostWith(classes)} />);
    const card = await screen.findByRole('region', {
      name: 'Films kept from before the class list',
    });
    expect(within(card).getByText('Owl Night')).toBeTruthy();
    await userEvent.click(within(card).getByRole('button', { name: 'Move these films to…' }));
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Sam' }));
    await waitFor(() =>
      expect(screen.getAllByRole('status')[0]!.textContent).toBe('Moved 1 film to Sam’s folder.'),
    );
    expect(
      screen.queryByRole('region', { name: 'Films kept from before the class list' }),
    ).toBeNull();
    expect((await (await classes.folder(sam.id)).list()).map((i) => i.name)).toEqual(['Owl Night']);
  });

  it('says first that a saved place goes too, only when there is one or it can’t tell', async () => {
    const CLEARS = /^This also clears the saved place/;
    const classes = await memoryDevice(['Owl Night']);
    const shown = async (folders: ClassFolders) => {
      const view = render(<ClassSetup host={hostWith(folders)} />);
      const move = await screen.findByRole('button', { name: 'Move these films to…' });
      // Not before it's known.
      await waitFor(() => expect(move).toHaveProperty('disabled', false));
      const said = screen.queryByText(CLEARS)?.textContent ?? null;
      view.unmount();
      return said;
    };
    expect(await shown(classes)).toBeNull();
    const one = 'This also clears the saved place in this film, whoever it belongs to.';
    const has = (deviceFilmsHaveProgress: () => Promise<boolean>) => ({
      ...classes,
      deviceFilmsHaveProgress,
    });
    expect(await shown(has(() => Promise.resolve(true)))).toBe(one);
    expect(await shown(has(() => Promise.reject(new Error('locked'))))).toBe(one);

    const again = await memoryDevice(['Owl Night', 'Kite']);
    expect(await shown({ ...again, deviceFilmsHaveProgress: () => Promise.resolve(true) })).toBe(
      'This also clears the saved places in these films, whoever they belong to.',
    );
  });

  it('leaves them while the device’s folder is open in the studio', async () => {
    const classes = memoryClassFolders();
    const device = await classes.openDevice();
    await new ProductionSaver(device, { key: null }).save(titled('Owl Night'), NO_FILES, 'asked');
    await classes.close();
    await classes.addPupil('Sam');
    render(<ClassSetup host={hostWith(classes)} open={{ pupil: 'device', film: null }} />);
    const card = await screen.findByRole('region', {
      name: 'Films kept from before the class list',
    });
    expect(within(card).getByText(/open in the studio now/)).toBeTruthy();
    expect(within(card).queryByRole('button', { name: 'Move these films to…' })).toBeNull();
  });
});

describe('Collect and Hand back (07-ux 9.4)', () => {
  it('collects every pupil’s films, and hands back what it can', async () => {
    const { classes, pupils } = await classOf('Sam', 'Ana');
    await saveFilm(classes, pupils[0]!.id, 'Kite');
    await saveFilm(classes, pupils[1]!.id, 'Moon');
    const picker = memoryFilePicker({
      handBack: () => [
        { folder: 'Sam', file: 'Kite.storystage', bytes: saveProduction(titled('Kite'), NO_FILES) },
        { folder: 'Nobody', file: 'Owl.storystage', bytes: new Uint8Array([1]) },
      ],
    });
    render(<ClassSetup host={hostWith(classes, picker)} />);
    await userEvent.click(await screen.findByRole('button', { name: 'Collect…' }));
    await waitFor(() =>
      expect(within(collectCard()).getByRole('status').textContent).toBe('Collected 2 films.'),
    );
    expect(picker.collected.map((f) => `${f.folder}/${f.file}`).sort()).toEqual([
      'Ana/Moon.storystage',
      'Sam/Kite.storystage',
    ]);

    await userEvent.click(screen.getByRole('button', { name: 'Hand back…' }));
    await waitFor(() =>
      expect(within(collectCard()).getByRole('status').textContent).toBe('Handed back 1 film.'),
    );
    expect(screen.getByText('Nobody / Owl.storystage')).toBeTruthy();
    expect(screen.getByText(/no pupil called Nobody in this class/)).toBeTruthy();
    expect(await screen.findByRole('row', { name: 'Open Sam’s folder' })).toHaveProperty(
      'textContent',
      expect.stringContaining('2 films'),
    );
  });
});

describe('the Prompter’s use today (07-ux 9.4)', () => {
  it('lists each pupil’s requests against the limit, and the device’s', async () => {
    const { classes, pupils } = await classOf('Sam');
    const usage: PrompterUsage = {
      today: async () => ({
        date: '2026-11-08',
        level: 'planOnly',
        dailyCap: 20,
        capAction: 'explainOnly',
        entries: [
          { pupil: pupils[0]!.id, used: 7, level: 'planOnly' },
          { pupil: null, used: 2, level: 'planOnly' },
          { pupil: 'pupil-gone', used: 1, level: 'planOnly' },
        ],
      }),
    };
    render(<PrompterUseCard host={hostWith(classes, memoryFilePicker(), usage)} />);
    const table = await screen.findByRole('table');
    expect(
      within(table)
        .getAllByRole('row')
        .map((r) => r.textContent),
    ).toEqual([
      'PupilRequests today',
      'Sam7 of 20',
      'This device2 of 20',
      'A pupil no longer in the class1 of 20',
    ]);
  });
});

describe('reaching Settings from the name page', () => {
  it('opens Class set-up, and goes back to the names it changed', async () => {
    const { classes } = await classOf('Sam');
    render(<App host={hostWith(classes)} />);
    await userEvent.click(await screen.findByRole('button', { name: 'Settings' }));
    expect(await screen.findByRole('heading', { name: 'Class set-up' })).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Add pupil' }));
    await userEvent.type(await screen.findByRole('textbox', { name: 'Name' }), 'Ana{Enter}');
    await screen.findByRole('row', { name: 'Open Ana’s folder' });
    await userEvent.click(screen.getByRole('button', { name: 'Back to the names' }));
    const names = await screen.findByRole('grid', { name: 'Names' });
    expect(
      within(names)
        .getAllByRole('row')
        .map((r) => r.textContent),
    ).toEqual(['Ana', 'Sam']);
  });
});

describe('Settings in the studio', () => {
  it('opens Class set-up over the studio, its rows working', async () => {
    const { classes } = await classOf('Sam');
    render(<App host={hostWith(classes)} />);
    await userEvent.click(await screen.findByRole('row', { name: 'Sam' }));
    await screen.findByRole('textbox', { name: 'Title' });
    await userEvent.click(screen.getByRole('button', { name: 'Settings' }));
    await userEvent.click(await screen.findByRole('row', { name: 'Open Sam’s folder' }));
    expect(await screen.findByRole('heading', { name: 'Sam' })).toBeTruthy();
  });
});
