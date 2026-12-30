import { execFileSync, spawn } from 'node:child_process';
import { cpSync, mkdirSync, readFileSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { expect, test } from '@playwright/test';
import { asLeft, changeOlderFilm, OLDER_FILMS, readFiles } from '../olderFilm.ts';
import { release, type Manifest } from './pretendGitHub.ts';
import {
  DOWNLOADED,
  download,
  filmIsWhole,
  github,
  lastWords,
  NEW,
  NOT_UPDATED,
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
  DATA,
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

// The films made in 0.1.1, which only their own test has.
test.afterEach(() => {
  for (const { key } of OLDER_FILMS) rmSync(join(DEVICE, key), { recursive: true, force: true });
});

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

test('Films made in 0.1.1 are there after the update, to change and open again', async () => {
  await begin('0.0.1');
  for (const film of OLDER_FILMS) {
    mkdirSync(join(DEVICE, film.key), { recursive: true });
    for (const [name, bytes] of asLeft(film)) writeFileSync(join(DEVICE, film.key, name), bytes);
  }
  const app = await start();
  await download(app.page);
  await press(app.page, 'Close and update now');
  let page = await openedAgain('0.0.2');
  const again = async () => {
    await close({ page, pid: openCopies()[0]! });
    return (page = (await start()).page);
  };
  for (const film of OLDER_FILMS) {
    const files = () => Promise.resolve(readFiles(join(DEVICE, film.key)));
    await changeOlderFilm(film, page, files, again);
    await again();
  }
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

test('An installer that stops opens the old version again, which stays open', async () => {
  await begin('0.0.1');
  const app = await start();
  await expect(says(app.page, NEW)).toBeVisible({ timeout: 60_000 });
  await close(app);
  // As it's left when Close and update now starts the installer.
  const left = join(DATA, 'updates.json');
  const trying = { version: '0.0.2', tries: 1, told: false };
  const was = JSON.parse(readFileSync(left, 'utf8')) as object;
  writeFileSync(left, JSON.stringify({ ...was, trying }));

  // In the installer's place, where Tauri's updater puts it: another program, for ten seconds.
  const folder = join(tmpdir(), 'StoryStage 2-0.0.2-updater-aB3xYz');
  mkdirSync(folder, { recursive: true });
  const program = join(folder, 'StoryStage 2-0.0.2-installer.exe');
  cpSync(process.execPath, program);
  utimesSync(program, new Date(), new Date());
  const installer = spawn(program, ['-e', 'setTimeout(() => {}, 10_000)'], { stdio: 'ignore' });
  let running = true;
  installer.once('exit', () => (running = false));

  // Opened by a person meanwhile, it stands aside.
  const eager = launch();
  expect(await new Promise((done) => eager.once('exit', done))).toBe(0);
  expect(running).toBe(true);

  // Opened by the installer, it waits for it to end. Then it says what happened.
  launch(undefined, ['--update-stopped']);
  const page = await thePage();
  expect(running).toBe(false);
  await expect(says(page, NOT_UPDATED)).toBeVisible({ timeout: 60_000 });
  await expect(says(page, /^It’s a \d+ MB download\./)).toBeVisible();
  expect(github.files().filter((name) => name.endsWith('.exe'))).toEqual([]);
  expect(installed()?.version).toBe('0.0.1');
  await filmIsWhole(page);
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
