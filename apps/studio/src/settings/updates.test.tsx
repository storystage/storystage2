import { UpdateError, browserHost, type HostInterface, type UpdateState } from '@storystage/host';
import { memoryClassFolders, pretendUpdates, type PretendUpdates } from '@storystage/host/testing';
import { ProductionSaver, exampleProduction } from '@storystage/production';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../App.tsx';
import { closingToUpdate, sizeWords } from './Updates.tsx';

// Updates people choose (15.10; spec 05 section 4.8): on My films and in Settings, against S8's
// pretend updater. Nobody gets an update without being asked, and never while they work on a film.
beforeEach(() => window.localStorage.clear());
afterEach(() => {
  vi.unstubAllGlobals();
  window.localStorage.clear();
});

const OFFER = {
  version: '1.1.0',
  kind: 'newer',
  bytes: 615_000_000,
  notes: 'More animals.\nA faster export.',
  reason: '',
  afterSmall: false,
} as const;
const STARTER = {
  id: 'splashdown',
  title: 'Splashdown',
  ages: [9, 13],
  logline: 'A capsule comes home to the sea.',
  picture: 'splashdown.webp',
};
const HERE: Partial<UpdateState> = { phase: 'available', offer: OFFER, notice: true };

/** The Windows app with one film, on My films; with `pupils`, on the name page. */
async function start(updates: PretendUpdates | null, ...pupils: string[]) {
  const classes = memoryClassFolders();
  for (const name of pupils) await classes.addPupil(name);
  const first = pupils.length ? (await classes.pupils())[0]!.id : null;
  const folder = first ? await classes.folder(first) : await classes.openDevice();
  await new ProductionSaver(folder, { key: null }).save(
    exampleProduction(),
    { audio: new Map(), models: new Map() },
    'asked',
  );
  await classes.close();
  const host: HostInterface = {
    ...browserHost,
    version: '1.0.0',
    classes,
    storagePersistent: async () => true,
    updates,
  };
  render(<App host={host} />);
  const user = userEvent.setup();
  if (first) await screen.findByRole('grid', { name: 'Names' });
  else {
    // The grid shows before its rows load, as on the name page.
    const films = await screen.findByRole('grid', { name: 'My films' });
    await waitFor(() => expect(within(films).getAllByRole('row')).toHaveLength(2));
  }
  const press = (name: string) => user.click(screen.getByRole('button', { name }));
  return { user, press };
}
const row = () => screen.queryByRole('region', { name: 'Updates' });
const inRow = () => within(row()!);

describe('an update on My films', () => {
  it('goes from here, to downloading, to ready, and closes only once chosen', async () => {
    const updates = pretendUpdates();
    const { user, press } = await start(updates);
    expect(row()).toBeNull();
    act(() => updates.set(HERE));
    expect(inRow().getByText('There’s a new version: StoryStage 1.1.0.')).toBeTruthy();
    expect(row()!.textContent).toContain('615 MB');
    expect(row()!.textContent).not.toContain('More animals');
    await press('What’s new');
    expect(row()!.textContent).toContain('More animals.');
    await press('Download');
    act(() => updates.set({ phase: 'downloading', received: 100_000_000 }));
    expect(row()!.textContent).toContain('100 MB of 615 MB');
    // The button pressed has gone: the focus stays in the row, and not on a button, or a second
    // Enter would cancel the download it had just asked for.
    expect(document.activeElement?.className).toBe('st-update');
    inRow().getByRole('button', { name: 'Cancel' }).focus();
    act(() => updates.set({ phase: 'ready' }));
    expect(document.activeElement?.className).toBe('st-update');
    expect(updates.asked).toEqual(['download']);
    await press('Close and update now');
    await waitFor(() => expect(updates.asked).toEqual(['download', 'installNow']));
    // Nothing can be changed until it closes, and Escape doesn't take that away.
    await user.keyboard('{Escape}');
    const cover = screen.getByRole('dialog', { name: 'Getting ready to update' });
    expect(document.activeElement).toBe(cover);
    const said = document.getElementById(cover.getAttribute('aria-describedby') ?? '');
    expect(said?.textContent).toContain('Saving your work');
    const films = document.querySelector<HTMLElement>('.ls-films')!;
    expect(films.closest('[inert], [aria-hidden]')).not.toBeNull();
  });

  it('can wait until StoryStage closes, or not go in after all', async () => {
    const updates = pretendUpdates({ ...HERE, phase: 'ready' });
    const { press } = await start(updates);
    await press('Update when I close');
    expect(row()!.textContent).toContain('StoryStage will update to 1.1.0 when you close it.');
    await press('Don’t update when I close');
    expect(updates.asked).toEqual(['installOnClose true', 'installOnClose false']);
  });

  it('goes with Not now, and the focus goes to the films', async () => {
    const updates = pretendUpdates(HERE);
    const { press } = await start(updates);
    await press('Not now');
    expect(updates.asked).toEqual(['notNow']);
    expect(row()).toBeNull();
    expect(screen.getByRole('grid', { name: 'My films' }).contains(document.activeElement)).toBe(
      true,
    );
  });

  it('waits while the New film question is open, and isn’t there in a film', async () => {
    // With a story starter to offer, New film asks which.
    vi.stubGlobal('fetch', async (url: string) =>
      String(url).endsWith('starters.json')
        ? Response.json([STARTER])
        : new Response(null, { status: 404 }),
    );
    const updates = pretendUpdates();
    const { user, press } = await start(updates);
    await user.click(screen.getByRole('row', { name: 'New film or interactive experience' }));
    await screen.findByRole('dialog', { name: 'New film or interactive experience' });
    act(() => updates.set(HERE));
    expect(document.querySelector('.ls-update')).toBeNull();
    await user.keyboard('{Escape}');
    await waitFor(() => expect(row()).not.toBeNull());
    await user.click(screen.getAllByRole('row')[1]!);
    await screen.findByRole('tab', { name: 'Storyboard' });
    expect(row()).toBeNull();
    await press('Settings');
    expect(row()).not.toBeNull();
  });

  it('says why a version is replaced, in plain text', async () => {
    const updates = pretendUpdates({
      ...HERE,
      withdrawn: 'Sounds are lost.',
      offer: { ...OFFER, kind: 'replacement', notes: '', reason: 'Sounds <b>are</b> lost.' },
    });
    await start(updates);
    expect(row()!.textContent).toContain(
      'There’s a problem with the version of StoryStage on this device.',
    );
    expect(row()!.textContent).toContain('Sounds <b>are</b> lost. Use version 1.1.0 instead.');
    expect(screen.queryByRole('button', { name: 'What’s new' })).toBeNull();
  });

  it('says what stopped it, and what to do', async () => {
    const updates = pretendUpdates({ ...HERE, phase: 'ready' });
    const { press } = await start(updates);
    updates.refuseNext('other_copy');
    await press('Close and update now');
    // Read out by moving there: the page was hidden behind the cover as the words came.
    await waitFor(() =>
      expect(document.activeElement?.textContent).toMatch(/^Another copy of StoryStage is open/),
    );
    // The cover has gone, so the button is there to press again.
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByRole('button', { name: 'Close and update now' })).toBeTruthy();
    act(() => updates.set({ phase: 'failed', error: 'no_space', needed: 1_310_000_000 }));
    expect(inRow().getByText(/It needs 1\.3 GB\./)).toBeTruthy();
    await press('Try again');
    expect(updates.asked.at(-1)).toBe('download');
  });

  it('uncovers the studio and says so when Windows refuses the update', async () => {
    const updates = pretendUpdates({ ...HERE, phase: 'ready' });
    let refuse = () => {};
    updates.installNow = () =>
      new Promise((_, reject) => {
        refuse = () => reject(new UpdateError('install_failed'));
      });
    const { press } = await start(updates);
    await press('Close and update now');
    await screen.findByRole('dialog', { name: 'Getting ready to update' });
    // The app sends the state, then answers.
    await act(async () => {
      updates.set({ phase: 'failed', error: 'install_failed' });
      refuse();
    });
    expect(screen.queryByRole('dialog')).toBeNull();
    await waitFor(() =>
      expect(document.activeElement?.textContent).toMatch(/^The update didn’t finish/),
    );
    expect(inRow().getByRole('button', { name: 'Try again' })).toBeTruthy();
  });

  it('says the size before trying again, as it may be a bigger download', async () => {
    const updates = pretendUpdates(HERE);
    await start(updates);
    const size = () => inRow().queryByText(/^It’s a 615 MB download\./);
    const bigger = () => inRow().queryByText(/so it’s bigger\. It’s a 615 MB download\./);
    for (const error of ['install_failed', 'check_failed'] as const) {
      await act(async () => updates.set({ phase: 'failed', error }));
      expect(size()).toBeTruthy();
      expect(bigger()).toBeNull();
      await act(async () => updates.set({ offer: { ...OFFER, afterSmall: true } }));
      expect(bigger()).toBeTruthy();
      await act(async () => updates.set({ offer: OFFER }));
    }
    await act(async () => updates.set({ phase: 'failed', error: 'offline' }));
    expect(size()).toBeNull();
  });
});

describe('Settings › Updates', () => {
  it('isn’t there where the app doesn’t update itself', async () => {
    const { user, press } = await start(null);
    await user.click(screen.getAllByRole('row')[1]!);
    await screen.findByRole('tab', { name: 'Storyboard' });
    await press('Settings');
    expect(row()).toBeNull();
  });

  it('checks when asked, and says what it found', async () => {
    const updates = pretendUpdates();
    const { user, press } = await start(updates);
    await user.click(screen.getAllByRole('row')[1]!);
    await screen.findByRole('tab', { name: 'Storyboard' });
    await press('Settings');
    await press('Check for updates');
    expect(updates.asked).toEqual(['check']);
    act(() => updates.set({ phase: 'checking' }));
    expect(inRow().getByRole('button', { name: 'Check for updates' })).toHaveProperty(
      'disabled',
      true,
    );
    act(() => updates.set({ phase: 'upToDate', checkedAt: new Date().toISOString() }));
    expect(row()!.textContent).toContain('StoryStage is up to date.');
    expect(row()!.textContent).toContain('Last checked');
    act(() => updates.set({ phase: 'onItsWay' }));
    expect(row()!.textContent).not.toContain('up to date');
    act(() => updates.set({ phase: 'failed', error: 'offline' }));
    expect(row()!.textContent).toContain('couldn’t check for updates');
    await user.click(inRow().getByRole('switch', { name: 'Update automatically' }));
    expect(updates.asked).toEqual(['check', 'setAutomatic true']);
  });

  it('has no buttons where the school looks after updates, and says why a version is bad', async () => {
    const updates = pretendUpdates({
      managedBy: 'school',
      heldAt: '1.0.0',
      withdrawn: 'Sounds are lost.',
    });
    const { user, press } = await start(updates);
    await user.click(screen.getAllByRole('row')[1]!);
    await screen.findByRole('tab', { name: 'Storyboard' });
    await press('Settings');
    expect(row()!.textContent).toContain('keeps this device on version 1.0.0');
    expect(row()!.textContent).toContain('Version 1.0.0');
    expect(row()!.textContent).toContain('Sounds are lost.');
    expect(inRow().queryAllByRole('button')).toEqual([]);
    expect(inRow().queryByRole('switch')).toBeNull();
  });

  it('comes first in its tab, which says so from any other', async () => {
    const { user, press } = await start(pretendUpdates(HERE));
    await user.click(screen.getAllByRole('row')[1]!);
    await screen.findByRole('tab', { name: 'Storyboard' });
    await press('Settings');
    const its = screen.getByRole('tab', { name: /^Checks & updates ?, an update to look at$/ });
    expect(its.getAttribute('aria-selected')).toBe('false');
    await user.click(its);
    const selfTest = screen.getByRole('heading', { name: 'Self-test' });
    expect(row()!.compareDocumentPosition(selfTest)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    await press('Not now');
    expect(screen.getByRole('tab', { name: 'Checks & updates' })).toBeTruthy();
  });

  it.each([
    [
      'with a replacement',
      {
        ...HERE,
        offer: { ...HERE.offer!, kind: 'replacement' as const, reason: 'Sounds are lost.' },
      },
    ],
    ['with none yet', { phase: 'idle' as const }],
  ])(
    'opens Settings at a problem with this version, %s, whatever was last chosen',
    async (_, now) => {
      window.localStorage.setItem('storystage.settingsTab', 'voices');
      const { user, press } = await start(
        pretendUpdates({ ...now, withdrawn: 'Sounds are lost.' }),
        'Sam',
      );
      await press('Settings');
      const its = await screen.findByRole('tab', {
        name: /^Checks & updates ?, a problem with this version$/,
      });
      expect(its.getAttribute('aria-selected')).toBe('true');
      expect(row()!.textContent).toContain('Sounds are lost.');
      // Nobody chose that tab, and it doesn't pull anybody back to it.
      expect(window.localStorage.getItem('storystage.settingsTab')).toBe('voices');
      await user.click(screen.getByRole('tab', { name: 'Class set-up' }));
      expect(its.getAttribute('aria-selected')).toBe('false');
      window.localStorage.removeItem('storystage.settingsTab');
    },
  );

  it('is on a class’s device, whose pupils never see it on their films', async () => {
    const { user, press } = await start(pretendUpdates(HERE), 'Sam');
    await press('Settings');
    await screen.findByRole('heading', { name: 'Class set-up' });
    await user.click(
      screen.getByRole('tab', { name: /^Checks & updates ?, an update to look at$/ }),
    );
    expect(row()!.closest('.st-tab-panel')!.hasAttribute('inert')).toBe(false);
    await press('Back to the names');
    await user.click(await screen.findByRole('row', { name: 'Sam' }));
    await screen.findByRole('grid', { name: 'My films' });
    expect(row()).toBeNull();
  });
});

describe('closing to update', () => {
  const asked: string[] = [];
  const updates: PretendUpdates = {
    ...pretendUpdates(),
    installNow: async () => void asked.push('install'),
  };
  beforeEach(() => void (asked.length = 0));
  const kept = async (): Promise<boolean> => true;
  const failed = async (): Promise<boolean> => false;
  const broke = (): Promise<boolean> => Promise.reject(new Error('gone'));
  it.each([
    ['a film that couldn’t be saved', false, failed, 'not_saved'],
    ['a save that broke', false, broke, 'not_saved'],
    ['an export not finished or not saved', true, kept, 'exporting'],
  ] as const)('never closes on %s', async (_, exporting, save, why) => {
    expect(await closingToUpdate({ updates, exporting, save })()).toBe(why);
    expect(asked).toEqual([]);
  });
  it('closes once the film is saved', async () => {
    const save = async (): Promise<boolean> => asked.push('saved') > 0;
    expect(await closingToUpdate({ updates, exporting: false, save })()).toBeNull();
    expect(asked).toEqual(['saved', 'install']);
  });
});

it('gives sizes as people read them', () => {
  expect([1, 615_000_000, 999_600_000, 1_310_000_000].map(sizeWords)).toEqual([
    '1 MB',
    '615 MB',
    '1.0 GB',
    '1.3 GB',
  ]);
});
