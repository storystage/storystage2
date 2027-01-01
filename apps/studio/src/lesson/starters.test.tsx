import { browserHost, type ClassFolders, type HostInterface } from '@storystage/host';
import { memoryClassFolders, memoryFilePicker } from '@storystage/host/testing';
import { demoProduction, saveProduction } from '@storystage/production';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../App.tsx';
import { loadStarters } from './starters.ts';

// The story starters in New film (WP16e, decision 0081): films bundled with the app, listed in
// `starters/starters.json`, each opened as a copy in the learner's films.

const SLOW = { timeout: 4000 };

const OWL = {
  id: 'owl-and-the-key',
  title: 'The Owl and the Key',
  ages: [6, 8],
  logline: 'An owl finds a key and must find the door it opens.',
  picture: 'owl-and-the-key.webp',
};
const SPLASH = {
  id: 'splashdown',
  title: 'Splashdown',
  ages: [9, 13],
  logline: 'A capsule comes home to the sea.',
  picture: 'splashdown.webp',
};

function owlFile() {
  const p = demoProduction();
  return saveProduction({ ...p, manifest: { ...p.manifest, title: 'The Owl and the Key' } });
}

/** A stand-in for the bundled files: what each address under `starters/` answers. */
function serve(files: Record<string, unknown>) {
  const fetcher = vi.fn(async (url: string | URL) => {
    const name = String(url).split('/starters/')[1] ?? '';
    const body = files[name];
    if (body === undefined) return new Response(null, { status: 404 });
    return new Response(body instanceof Uint8Array ? (body as BodyInit) : JSON.stringify(body), {
      status: 200,
    });
  });
  vi.stubGlobal('fetch', fetcher);
  return fetcher;
}

function hostWith(classes: ClassFolders): HostInterface {
  return {
    ...browserHost,
    version: '1.0.0',
    classes,
    picker: memoryFilePicker(),
    storagePersistent: async () => true,
  };
}

async function pupilWithAFilm() {
  const classes = memoryClassFolders();
  await classes.addPupil('Sam');
  render(<App host={hostWith(classes)} />);
  await userEvent.click(await screen.findByRole('row', { name: 'Sam' }));
  await screen.findByRole('button', { name: 'Film: Untitled film · Sam' }, SLOW);
  return classes;
}

async function chooseNewFilm() {
  await userEvent.click(screen.getByRole('button', { name: /^Film: / }));
  await userEvent.click(
    await screen.findByRole('menuitem', { name: 'New film or interactive experience' }),
  );
}

beforeEach(() => window.localStorage.clear());
afterEach(() => {
  vi.unstubAllGlobals();
  window.localStorage.clear();
});

describe('story starters in New film (WP16e, decision 0081)', () => {
  it('offers two blank films, then each starter with its title, ages and what it’s about', async () => {
    serve({ 'starters.json': [OWL, SPLASH] });
    await pupilWithAFilm();
    await chooseNewFilm();
    const dialog = await screen.findByRole('dialog', {
      name: 'New film or interactive experience',
    });
    const cards = within(dialog).getAllByRole('row');
    expect(cards.map((c) => c.textContent)).toEqual([
      expect.stringContaining('A blank linear film'),
      expect.stringContaining('A blank interactive experience'),
      expect.stringContaining('The Owl and the Key'),
      expect.stringContaining('Splashdown'),
    ]);
    expect(cards[0]!.textContent).toContain('People watch it straight through.');
    expect(cards[1]!.textContent).toContain('choose-your-path story or a click-and-find mystery');
    expect(cards[2]!.textContent).toContain('Ages 6 to 8');
    expect(cards[2]!.textContent).toContain(OWL.logline);
    expect(cards[3]!.textContent).toContain('Ages 9 to 13');
    // The picture is the card's own, beside its title, so it says nothing more.
    const picture = cards[2]!.querySelector('img');
    expect(picture?.getAttribute('src')).toMatch(/\/starters\/owl-and-the-key\.webp$/);
    expect(picture?.getAttribute('alt')).toBe('');
  });

  it('opens a starter as a new film in the pupil’s films, saved at once', async () => {
    serve({ 'starters.json': [OWL], 'owl-and-the-key.storystage': owlFile() });
    const classes = await pupilWithAFilm();
    await chooseNewFilm();
    const dialog = await screen.findByRole('dialog', {
      name: 'New film or interactive experience',
    });
    await userEvent.click(within(dialog).getByRole('row', { name: /The Owl and the Key/ }));
    await screen.findByRole('button', { name: 'Film: The Owl and the Key · Sam' }, SLOW);
    expect(screen.queryByRole('dialog', { name: 'New film or interactive experience' })).toBeNull();
    const sam = (await classes.pupils())[0]!;
    const films = await (await classes.folder(sam.id)).list();
    expect(films.map((f) => f.name)).toContain('The Owl and the Key');
  });

  it('says in words which starters are interactive, on the card and in its name', async () => {
    serve({ 'starters.json': [{ ...OWL, filmKind: 'interactive' }, SPLASH] });
    await pupilWithAFilm();
    await chooseNewFilm();
    const dialog = await screen.findByRole('dialog', {
      name: 'New film or interactive experience',
    });
    const owl = within(dialog).getByRole('row', { name: 'The Owl and the Key, Interactive' });
    expect(within(owl).getByText('Interactive')).toBeTruthy();
    const splash = within(dialog).getByRole('row', { name: 'Splashdown' });
    expect(splash.textContent).not.toMatch(/interactive|linear/i);
  });

  it.each([
    ['A blank linear film', 'Linear'],
    ['A blank interactive experience', 'Interactive'],
  ])('%s starts an empty film of that kind', async (card, kind) => {
    serve({ 'starters.json': [OWL] });
    await pupilWithAFilm();
    await chooseNewFilm();
    const dialog = await screen.findByRole('dialog', {
      name: 'New film or interactive experience',
    });
    await userEvent.click(within(dialog).getByRole('row', { name: card }));
    await waitFor(() =>
      expect(
        screen.queryByRole('dialog', { name: 'New film or interactive experience' }),
      ).toBeNull(),
    );
    expect(screen.getByRole('button', { name: 'Film: Untitled film · Sam' })).toBeTruthy();
    const kinds = screen.getByRole('radiogroup', { name: 'Kind of production' });
    expect(within(kinds).getByRole('radio', { name: kind })).toHaveProperty('checked', true);
    // It starts that way, so there's nothing to undo.
    expect(screen.getByRole('button', { name: /^Undo/ })).toHaveProperty('disabled', true);
  });

  it('says so when a starter can’t be opened, and opens nothing', async () => {
    serve({ 'starters.json': [OWL], 'owl-and-the-key.storystage': new Uint8Array([1, 2, 3]) });
    await pupilWithAFilm();
    await chooseNewFilm();
    const dialog = await screen.findByRole('dialog', {
      name: 'New film or interactive experience',
    });
    await userEvent.click(within(dialog).getByRole('row', { name: /The Owl and the Key/ }));
    expect(await within(dialog).findByRole('alert')).toHaveProperty(
      'textContent',
      expect.stringContaining('The Owl and the Key couldn’t be opened'),
    );
    expect(screen.getByRole('button', { name: 'Film: Untitled film · Sam' })).toBeTruthy();
  });

  it('opens the dialog from New film in My films too', async () => {
    serve({ 'starters.json': [OWL] });
    const classes = memoryClassFolders();
    const sam = await classes.addPupil('Sam');
    // A film already there, so My films lists it after New film.
    const folder = await classes.folder(sam.id);
    const { ProductionSaver, exampleProduction } = await import('@storystage/production');
    await new ProductionSaver(folder, { key: null }).save(
      exampleProduction(),
      { audio: new Map(), models: new Map() },
      'asked',
    );
    render(<App host={hostWith(classes)} />);
    await userEvent.click(await screen.findByRole('row', { name: 'Sam' }));
    const films = await screen.findByRole('grid', { name: 'My films' }, SLOW);
    await userEvent.click(
      within(films).getByRole('row', { name: 'New film or interactive experience' }),
    );
    expect(
      await screen.findByRole('dialog', { name: 'New film or interactive experience' }),
    ).toBeTruthy();
  });

  it('opens a blank film straight away when there are no starters', async () => {
    serve({});
    await pupilWithAFilm();
    await chooseNewFilm();
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Film: Untitled film · Sam' })).toBeTruthy(),
    );
    expect(screen.queryByRole('dialog', { name: 'New film or interactive experience' })).toBeNull();
  });
});

describe('the starters’ list', () => {
  it('keeps only whole entries with a plain id, in order', async () => {
    const fetcher = serve({
      'starters.json': [
        OWL,
        { ...SPLASH, id: '../x' },
        { ...SPLASH, ages: [9] },
        { title: 'no id' },
        SPLASH,
      ],
    });
    expect((await loadStarters()).map((s) => s.id)).toEqual(['owl-and-the-key', 'splashdown']);
    expect(String(fetcher.mock.calls[0]![0])).toMatch(/\/starters\/starters\.json$/);
  });

  it('reads each film’s kind, and one it doesn’t know, or isn’t told, as linear', async () => {
    serve({
      'starters.json': [
        { ...OWL, filmKind: 'interactive' },
        { ...SPLASH, filmKind: 'linear' },
        { ...OWL, filmKind: 'sideways' },
        SPLASH,
      ],
    });
    const kinds = (await loadStarters()).map((s) => s.filmKind);
    expect(kinds).toEqual(['interactive', 'linear', 'linear', 'linear']);
  });

  it('is empty when the list is missing or isn’t a list', async () => {
    serve({});
    expect(await loadStarters()).toEqual([]);
    serve({ 'starters.json': { not: 'a list' } });
    expect(await loadStarters()).toEqual([]);
  });
});
