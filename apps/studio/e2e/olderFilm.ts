import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, type Page } from '@playwright/test';
import { FORMAT_VERSION, readArchive } from '@storystage/production';

// Films' folders, as Windows 0.1.1 left them. Made on 27 December 2026 with the studio built from
// 0.1.1's commit, 4b55b9ae, and copied from where it kept them. Never made again or tidied: they
// stand for the films people have. Both are our own films, with a box and a tone made by a script.

const MADE = join(import.meta.dirname, 'made-in-0.1.1');
/** Typed as text: the two formats are different types, which TypeScript won't compare. */
const MADE_IN: string = '1.19.0';

/** The files in a film's folder, by name. */
export type Files = ReadonlyMap<string, Uint8Array>;
export const readFiles = (folder: string): Files =>
  new Map(
    readdirSync(folder).map((name) => [name, new Uint8Array(readFileSync(join(folder, name)))]),
  );

export interface OlderFilm {
  /** Its folder's name. */
  readonly key: string;
  readonly title: string;
  /** What someone sees on the Production stage. */
  readonly sees: (page: Page) => Promise<void>;
  /** What must be in the film saved now, as it was. */
  readonly keeps: (film: Files, before: Files) => void;
}

const json = (bytes: Uint8Array | undefined) => JSON.parse(new TextDecoder().decode(bytes));

/** The names of the objects in the open scene. */
async function objects(page: Page, names: string[]) {
  // Rolled up already in a low window.
  const fold = page.getByRole('button', { name: / the objects in this scene$/ });
  if ((await fold.getAttribute('aria-expanded')) === 'false') await fold.click();
  const list = page.getByRole('listbox', { name: 'Objects in this scene' });
  for (const name of names)
    await expect(list.getByRole('option', { name: new RegExp(`^${name}\\b`) })).toBeVisible();
}

export const OLDER_FILMS: readonly OlderFilm[] = [
  {
    // Splashdown, with a model and a sound of the person's own.
    key: 'production-z2164f7et453',
    title: 'Splashdown',
    async sees(page) {
      await objects(page, ['astronaut', 'woodenCrate']);
      const views = page.getByRole('radiogroup', { name: 'Code or Sound' });
      await views.getByText('Sound', { exact: true }).click();
      const sounds = page.getByRole('list', { name: 'Sounds in this film' });
      await expect(sounds.getByRole('listitem')).toContainText(['our_bell']);
      await expect(sounds.getByRole('button', { name: 'Play our_bell' })).toBeEnabled();
    },
    keeps(film, before) {
      expect(json(film.get('manifest.json'))).toMatchObject({
        models: [{ item: { displayName: 'Wooden crate' } }],
        sounds: [{ label: 'our_bell' }],
      });
      const crate = [...before].filter(([name]) => name.startsWith('models/'));
      expect(crate).toHaveLength(6);
      for (const [name, bytes] of crate) expect(film.get(name), name).toEqual(bytes);
    },
  },
  {
    // The class film with no code yet. In scene 3, Place everything put the pig and the wolf in.
    key: 'production-threepigs01',
    title: 'The Three Little Pigs',
    async sees(page) {
      await page.getByRole('option', { name: /3\.1/ }).click();
      await objects(page, ['straw', 'pig', 'wolf']);
      await expect(page.getByText('Set up this scene from your storyboard?')).toHaveCount(0);
    },
    keeps(film, before) {
      const placed = (files: Files) => json(files.get('scenes/s3.json')).setup.objects as unknown[];
      expect(placed(before)).toHaveLength(7);
      expect(placed(film)).toEqual(placed(before));
    },
  },
];

export const asLeft = ({ key }: OlderFilm): Files => readFiles(join(MADE, key));

interface Meta {
  readonly current: { readonly file: string };
  readonly backups: readonly unknown[];
  readonly original: unknown;
}

const meta = (files: Files) => json(files.get('meta.json')) as Meta;
function entries(bytes: Uint8Array | undefined): Files {
  const read = readArchive(bytes!, { wanted: () => true });
  if (!read.ok) throw new Error(read.problem.code);
  return read.entries;
}
const current = (files: Files) => entries(files.get(meta(files).current.file));
const words = (files: Files) =>
  (json(current(files).get('storyboard.json')) as { logline: string }).logline;
const logline = (page: Page) => page.getByRole('textbox', { name: 'Logline' });

/** From My films: it opens to change, not only to watch, with everything in it. */
async function isWhole(page: Page, film: OlderFilm, line: string) {
  await page.getByRole('row', { name: new RegExp(film.title) }).click();
  await expect(page.getByRole('button', { name: `Film: ${film.title}` })).toBeVisible();
  await page.getByRole('tab', { name: /Production stage/ }).click();
  await film.sees(page);
  await page.getByRole('tab', { name: /Storyboard/ }).click();
  await expect(logline(page)).toHaveValue(line);
  await expect(page.getByText('This film was made with a newer StoryStage.')).toHaveCount(0);
}

/**
 * From My films, with the older film in it: opened, changed, saved, and opened again. `files`
 * reads its folder, and `again` closes the studio and opens it at My films.
 */
export async function changeOlderFilm(
  film: OlderFilm,
  first: Page,
  files: () => Promise<Files>,
  again: () => Promise<Page>,
) {
  const before = asLeft(film);
  await isWhole(first, film, words(before));
  const line = 'Changed in a newer StoryStage.';
  await logline(first).fill(line);
  await expect.poll(async () => words(await files()), { timeout: 30_000 }).toBe(line);
  await isWhole(await again(), film, line);

  const after = await files();
  expect(json(current(after).get('manifest.json')).formatVersion).toBe(FORMAT_VERSION);
  film.keeps(current(after), current(before));
  const sounds = [...before].filter(([name]) => name.startsWith('sound-'));
  for (const [name, bytes] of sounds) expect(after.get(name), name).toEqual(bytes);
  // The version it replaced is still there to go back to.
  expect(meta(after).backups.length).toBeGreaterThan(meta(before).backups.length);

  // Brought up to a newer format, the film as it was is kept beside it.
  expect(meta(after).original !== null).toBe(FORMAT_VERSION !== MADE_IN);
  if (FORMAT_VERSION === MADE_IN) return;
  const original = entries(after.get('original.storystage'));
  for (const [name, bytes] of current(before))
    if (name !== 'kept-sounds.json') expect(original.get(name), name).toEqual(bytes);
  for (const [, bytes] of sounds) expect([...original.values()]).toContainEqual(bytes);
}
