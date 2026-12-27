import { execFileSync } from 'node:child_process';
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { expect, test } from '@playwright/test';
import { asLeft, changeOlderFilm, KEY, readFiles } from '../olderFilm.ts';
import { release, type Manifest } from './pretendGitHub.ts';
import {
  DOWNLOADED,
  download,
  filmIsWhole,
  github,
  lastWords,
  NEW,
  openedAgain,
  press,
  READY,
  says,
  prepare,
  write,
} from './steps.ts';
import {
  begin,
  close,
  DEVICE,
  ended,
  installed,
  installerCopies,
  launch,
  onDisk,
  openCopies,
  openFilm,
  openSettings,
  page as thePage,
  start,
  theX,
  updates,
} from './theApp.ts';

// Close and update now: the app closes, the installer runs, and it opens the app again.

prepare();

/** The film made in 0.1.1, which only its own test has. */
const older = join(DEVICE, KEY);
test.afterEach(() => rmSync(older, { recursive: true, force: true }));

test('Close and update now keeps the last words, and opens the new version', async () => {
  await begin('0.0.1');
  const app = await start();
  await download(app.page);
  await openFilm(app.page);
  await write(app.page);
  const saved = onDisk(lastWords());
  await openSettings(app.page);
  await press(app.page, 'Close and update now');
  await expect.poll(() => ended(app), { timeout: 60_000 }).toBe(true);
  console.log(`The words were ${saved ? 'saved already' : 'not saved yet'} when Settings opened.`);
  expect(onDisk(lastWords())).toBe(true);

  const page = await openedAgain('0.0.2');
  await filmIsWhole(page);
  await openSettings(page);
  await expect(says(page, 'Version 0.0.2')).toBeVisible();
  await expect(says(page, 'StoryStage is up to date.')).toBeVisible({ timeout: 60_000 });
  // The installer's own copy may still be running as it opens the app: the next start clears it.
  if (installerCopies().length) {
    await close({ page, pid: openCopies()[0]! });
    await start();
    await expect.poll(installerCopies, { timeout: 60_000 }).toEqual([]);
  }
});

test('A film made in 0.1.1 is there after the update, to change and open again', async () => {
  await begin('0.0.1');
  mkdirSync(older, { recursive: true });
  for (const [name, bytes] of asLeft()) writeFileSync(join(older, name), bytes);
  const app = await start();
  await download(app.page);
  await press(app.page, 'Close and update now');
  const page = await openedAgain('0.0.2');
  await changeOlderFilm(
    page,
    () => Promise.resolve(readFiles(older)),
    async () => {
      await close({ page, pid: openCopies()[0]! });
      return (await start()).page;
    },
  );
});

test('A version with a fault says why, and goes back', async () => {
  await begin('0.0.2');
  const back = join(test.info().outputDir, 'latest.json');
  mkdirSync(test.info().outputDir, { recursive: true });
  cpSync(join(release('0.0.1'), 'latest.json'), back);
  const script = resolve(import.meta.dirname, '../../../desktop/scripts/update-manifest.mjs');
  const REASON = 'Some films lose their sound.';
  execFileSync('node', [script, 'rollback', back, '0.0.2'], { env: { ...process.env, REASON } });
  github.list('channel-stable', JSON.parse(readFileSync(back, 'utf8')) as Manifest);

  const app = await start();
  await expect(
    says(app.page, 'There’s a problem with the version of StoryStage on this device.'),
  ).toBeVisible({ timeout: 60_000 });
  await expect(says(app.page, `${REASON} Use version 0.0.1 instead.`)).toBeVisible();
  await press(app.page, 'Download');
  await expect(says(app.page, 'StoryStage 0.0.1 is ready.')).toBeVisible(DOWNLOADED);
  await press(app.page, 'Close and update now');
  await filmIsWhole(await openedAgain('0.0.1'));
});

test('Pressed twice, with the X pressed as it closes, it still updates once', async () => {
  await begin('0.0.1');
  const app = await start();
  await download(app.page);
  await openFilm(app.page);
  await write(app.page);
  await openSettings(app.page);
  const pressX = await theX(app.pid);
  await updates(app.page).getByRole('button', { name: 'Close and update now' }).dblclick();
  await pressX();
  await filmIsWhole(await openedAgain('0.0.2'));
  expect(github.files().filter((name) => name.endsWith('.exe'))).toHaveLength(1);
});

test('Opened again as soon as it closes to update, that copy stands aside', async () => {
  await begin('0.0.1');
  const first = launch();
  const page = await thePage();
  await download(page);
  const closed = new Promise((done) => first.once('exit', done));
  await press(page, 'Close and update now');
  await closed;
  const eager = launch();
  const how = await new Promise((done) => eager.once('exit', (code) => done(code)));
  // It ended itself, before the installer would have ended it.
  expect(how).toBe(0);
  await filmIsWhole(await openedAgain('0.0.2'));
});

test('With a second copy open, neither is closed for the update until the other one is', async () => {
  await begin('0.0.1');
  const letGo = github.holdBack('half');
  const first = await start();
  await expect(says(first.page, NEW)).toBeVisible({ timeout: 60_000 });
  await press(first.page, 'Download');
  await expect(updates(first.page).getByText(/^\d+ MB of \d+ MB$/)).toBeVisible();
  // Opened during the download, whose file it must leave alone.
  const second = await start(undefined, [first]);
  await expect(says(second.page, NEW)).toBeVisible({ timeout: 60_000 });
  letGo();
  await expect(says(first.page, READY)).toBeVisible(DOWNLOADED);
  await press(first.page, 'Close and update now');
  await expect(says(first.page, /^Another copy of StoryStage is open/)).toBeVisible();
  expect([ended(first), ended(second)]).toEqual([false, false]);
  expect(installed()?.version).toBe('0.0.1');
  await close(second);
  expect(ended(first)).toBe(false);
  await press(first.page, 'Close and update now');
  await filmIsWhole(await openedAgain('0.0.2'));
});
