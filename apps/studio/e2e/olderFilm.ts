import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, type Page } from '@playwright/test';
import { FORMAT_VERSION, readArchive } from '@storystage/production';

// A film's folder, as Windows 0.1.1 left it: Splashdown, with a model and a sound of the person's
// own. Made on 27 December 2026 with the studio built from 0.1.1's commit, 4b55b9ae, and copied from
// where it kept the film. Never made again or tidied: it stands for the films people have.

const MADE = join(import.meta.dirname, 'made-in-0.1.1');
export const KEY = readdirSync(MADE)[0]!;
const MADE_IN = '1.19.0';
const FIRST_WORDS = 'Made in StoryStage 0.1.1, with a crate and a sound of our own.';

/** The folder's files, by name. */
export type Files = ReadonlyMap<string, Uint8Array>;
export const readFiles = (folder: string): Files =>
  new Map(
    readdirSync(folder).map((name) => [name, new Uint8Array(readFileSync(join(folder, name)))]),
  );
export const asLeft = (): Files => readFiles(join(MADE, KEY));

interface Meta {
  readonly current: { readonly file: string };
  readonly original: unknown;
}

const json = (bytes: Uint8Array | undefined) => JSON.parse(new TextDecoder().decode(bytes));
const meta = (files: Files) => json(files.get('meta.json')) as Meta;
function entries(bytes: Uint8Array | undefined): ReadonlyMap<string, Uint8Array> {
  const read = readArchive(bytes!, { wanted: () => true });
  if (!read.ok) throw new Error(read.problem.code);
  return read.entries;
}
const current = (files: Files) => entries(files.get(meta(files).current.file));
const logline = (page: Page) => page.getByRole('textbox', { name: 'Logline' });

/** What someone sees of the film, which opens to change and not only to watch. */
async function isWhole(page: Page, words: string) {
  await page.getByRole('row', { name: /Splashdown/ }).click();
  await expect(page.getByRole('button', { name: /^Film: Splashdown/ })).toBeVisible();
  await page.getByRole('tab', { name: /Storyboard/ }).click();
  await expect(logline(page)).toHaveValue(words);
  await expect(page.getByText('This film was made with a newer StoryStage.')).toHaveCount(0);
  await page.getByRole('tab', { name: /Production stage/ }).click();
  // Rolled up already in a low window.
  const fold = page.getByRole('button', { name: / the objects in this scene$/ });
  if ((await fold.getAttribute('aria-expanded')) === 'false') await fold.click();
  await expect(page.getByRole('option', { name: 'woodenCrate Wooden crate' })).toBeVisible();
  const views = page.getByRole('radiogroup', { name: 'Code or Sound' });
  await views.getByText('Sound', { exact: true }).click();
  const sounds = page.getByRole('list', { name: 'Sounds in this film' });
  await expect(sounds.getByRole('listitem')).toContainText(['our_bell']);
  await expect(sounds.getByRole('button', { name: 'Play our_bell' })).toBeEnabled();
  await page.getByRole('tab', { name: /Storyboard/ }).click();
}

/**
 * From My films, with 0.1.1's film in it: opened, changed, saved, and opened again. `files` reads
 * its folder, and `again` closes the studio and opens it at My films.
 */
export async function changeOlderFilm(
  first: Page,
  files: () => Promise<Files>,
  again: () => Promise<Page>,
) {
  await isWhole(first, FIRST_WORDS);
  const words = 'Changed in a newer StoryStage.';
  await logline(first).fill(words);
  const saved = async () => new TextDecoder().decode(current(await files()).get('storyboard.json'));
  await expect.poll(saved, { timeout: 30_000 }).toContain(words);
  await isWhole(await again(), words);

  const [before, after] = [asLeft(), await files()];
  const film = current(after);
  expect(json(film.get('manifest.json'))).toMatchObject({
    formatVersion: FORMAT_VERSION,
    models: [{ item: { displayName: 'Wooden crate' } }],
    sounds: [{ label: 'our_bell' }],
  });
  const crate = [...current(before)].filter(([name]) => name.startsWith('models/'));
  expect(crate).toHaveLength(6);
  for (const [name, bytes] of crate) expect(film.get(name), name).toEqual(bytes);
  const sound = [...before.keys()].find((name) => name.endsWith('.wav'))!;
  expect(after.get(sound)).toEqual(before.get(sound));

  // Brought up to a newer format, the film as it was is kept beside it.
  expect(meta(after).original !== null).toBe(FORMAT_VERSION !== MADE_IN);
  if (FORMAT_VERSION === MADE_IN) return;
  const original = entries(after.get('original.storystage'));
  for (const [name, bytes] of current(before))
    if (name !== 'kept-sounds.json') expect(original.get(name), name).toEqual(bytes);
  expect(original.get('sounds/sn1.wav')).toEqual(before.get(sound));
}
