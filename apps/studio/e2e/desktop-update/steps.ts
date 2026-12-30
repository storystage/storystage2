import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { MADE, manifestOf, PretendGitHub } from './pretendGitHub.ts';
import {
  begin,
  close,
  downloads,
  endAll,
  installed,
  installerCopies,
  kept,
  logline,
  onDisk,
  openCopies,
  openFilm,
  page as thePage,
  start,
  updates,
} from './theApp.ts';

// What the tests of a real update share. 0.0.2 is on the channel, and each test starts on 0.0.1
// or 0.0.2 with one film.

export const github = new PretendGitHub();

/** A download of more than 600 MB, and its checks. */
export const DOWNLOADED = { timeout: 180_000 };
/** An installer's run. */
export const INSTALLED = { timeout: 240_000 };

export const NEW = 'There’s a new version: StoryStage 0.0.2.';
export const READY = 'StoryStage 0.0.2 is ready.';
export const UNSAFE = /^The download didn’t pass StoryStage’s safety check/;
export const NOT_UPDATED = /^The update didn’t finish, so this is still the version you had\./;

export const press = (page: Page, name: string) =>
  updates(page).getByRole('button', { name }).click();
export const says = (page: Page, words: string | RegExp) =>
  updates(page).locator('p:not([role="status"])').filter({ hasText: words });

/** Downloads the update offered on My films. */
export async function download(page: Page) {
  await expect(says(page, NEW)).toBeVisible({ timeout: 60_000 });
  await press(page, 'Download');
  await expect(says(page, READY)).toBeVisible(DOWNLOADED);
}

/** The installer has run and opened the app again, on `version`, with nothing left over. */
export async function openedAgain(version: '0.0.1' | '0.0.2'): Promise<Page> {
  await expect.poll(() => installed()?.version, INSTALLED).toBe(version);
  await expect.poll(openCopies, INSTALLED).toHaveLength(1);
  const page = await thePage();
  await expect
    .poll(kept)
    .toMatchObject({ trying: null, finished: null, on_close: false, checked_from: version });
  await expect.poll(downloads).toEqual([]);
  return page;
}

/** The last words anyone wrote in the film. On the disk, as a failed test ends this process. */
const WORDS = join(MADE, 'last-words.txt');
export const lastWords = () => readFileSync(WORDS, 'utf8');

/** Writes in the open film, and goes straight on. */
export async function write(page: Page) {
  const words = `Written just before ${test.info().title} ${Date.now()}`;
  writeFileSync(WORDS, words);
  await logline(page).fill(words);
}

/** The film opens in this copy, with the last words in it. */
export async function filmIsWhole(page: Page) {
  await openFilm(page);
  await expect(logline(page)).toHaveValue(lastWords());
}

/** The pretend GitHub, a film, and what each test leaves for the report. */
export function prepare() {
  test.beforeAll(async () => {
    // It installs, uninstalls, ends programs and changes Windows' settings.
    if (!process.env.GITHUB_ACTIONS || !MADE) throw new Error('Only for update-test.yml.');
    await github.listen();
    if (existsSync(WORDS)) return;
    await begin('0.0.1');
    const app = await start();
    await openFilm(app.page);
    await write(app.page);
    await expect.poll(() => onDisk(lastWords()), { timeout: 30_000 }).toBe(true);
    await close(app);
  });
  test.afterAll(() => github.close());

  test.beforeEach(() => {
    github.reset();
    github.list('channel-stable', manifestOf('0.0.2'));
  });

  test.afterEach(async () => {
    const info = test.info();
    const attach = (name: string, value: unknown) =>
      info.attach(name, { body: JSON.stringify(value, null, 2), contentType: 'application/json' });
    await attach('updates.json', kept());
    await attach('requests', github.asked);
    await attach('afterwards', {
      installed: installed(),
      open: openCopies(),
      downloads: downloads(),
      installerCopies: installerCopies(),
    });
    if (openCopies().length) {
      const picture = await thePage()
        .then((page) => page.screenshot({ timeout: 15_000 }))
        .catch(() => null);
      if (picture) await info.attach('picture', { body: picture, contentType: 'image/png' });
    }
    endAll();
  });
}
