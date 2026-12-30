import { execFileSync, spawn } from 'node:child_process';
import {
  cpSync,
  mkdirSync,
  readFileSync,
  rmSync,
  statSync,
  utimesSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { expect, test } from '@playwright/test';
import { asLeft, changeOlderFilm, OLDER_FILMS, readFiles } from '../olderFilm.ts';
import { manifestOf, release, type Manifest } from './pretendGitHub.ts';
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
  UNSAFE,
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

/** The kept number of the files these builds were made with (spec 05 section 4.10). */
const KEPT_FILES = resolve(
  import.meta.dirname,
  '../../../desktop/src-tauri/resources/kept/kept-files.txt',
);
const SMALL = 'small-stand-in.exe';

/** Offers 0.0.2 with a small installer too, for the kept files numbered `kept`. */
function offerSmall(kept: string, change: { signature?: string } = {}) {
  const manifest = manifestOf('0.0.2');
  const full = manifest.platforms['windows-x86_64-nsis']!;
  const file = join(release('0.0.2'), SMALL);
  full.small = {
    url: `${full.url.slice(0, full.url.lastIndexOf('/'))}/${SMALL}`,
    signature: readFileSync(`${file}.sig`, 'utf8').trim(),
    bytes: statSync(file).size,
    kept,
    ...change,
  };
  github.list('channel-stable', manifest);
  const megabytes = (bytes: number) => Math.round(bytes / 1e6);
  return { full, sizes: { small: megabytes(full.small.bytes), full: megabytes(full.bytes) } };
}

/** The installers downloaded, by name. */
const fetched = () =>
  github.files().flatMap((name) => (name.endsWith('.exe') ? [name.split('/').at(-1)!] : []));
const FULL = expect.stringMatching(/-setup\.exe$/) as unknown;

test('With the same kept files, the small update is the one that comes', async () => {
  await begin('0.0.1');
  const { sizes } = offerSmall(readFileSync(KEPT_FILES, 'utf8'));
  const app = await start();
  await expect(says(app.page, `It’s a ${sizes.small} MB download.`)).toBeVisible({
    timeout: 60_000,
  });
  await download(app.page);
  expect(fetched()).toEqual([SMALL]);
});

test('With other kept files, the full update is the one that comes', async () => {
  await begin('0.0.1');
  const { sizes } = offerSmall('0'.repeat(64));
  const app = await start();
  await expect(says(app.page, `It’s a ${sizes.full} MB download.`)).toBeVisible({
    timeout: 60_000,
  });
  await download(app.page);
  expect(fetched()).toEqual([FULL]);
});

test('A small update that fails its check gives way to the full one', async () => {
  await begin('0.0.1');
  // Ours, and for the right version, but another file's.
  const { signature } = manifestOf('0.0.2').platforms['windows-x86_64-nsis']!;
  const { sizes } = offerSmall(readFileSync(KEPT_FILES, 'utf8'), { signature });
  const app = await start();
  await expect(says(app.page, NEW)).toBeVisible({ timeout: 60_000 });
  await press(app.page, 'Download');
  await expect(says(app.page, UNSAFE)).toBeVisible(DOWNLOADED);
  await expect(says(app.page, `so it’s bigger. It’s a ${sizes.full} MB download.`)).toBeVisible();
  expect(fetched()).toEqual([SMALL]);
  await press(app.page, 'Try again');
  await expect(says(app.page, READY)).toBeVisible(DOWNLOADED);
  expect(fetched()).toEqual([SMALL, FULL]);
});

/** What a small installer that stops opens the app with (spec 05 section 4.10). */
const STOPPED = ['--update-stopped'];
const UPDATES = join(DATA, 'updates.json');

/** As Close and update now leaves things when it starts the installer. */
function updateUnderWay() {
  const trying = { version: '0.0.2', tries: 1, told: false, small: true };
  const was = JSON.parse(readFileSync(UPDATES, 'utf8')) as object;
  writeFileSync(UPDATES, JSON.stringify({ ...was, trying }));
}

/** In the installer's place, where Tauri's updater puts it: another program, for some seconds. */
function installerFor(seconds: number) {
  const folder = join(tmpdir(), 'StoryStage 2-0.0.2-updater-aB3xYz');
  mkdirSync(folder, { recursive: true });
  const program = join(folder, 'StoryStage 2-0.0.2-installer.exe');
  cpSync(process.execPath, program);
  utimesSync(program, new Date(), new Date());
  const script = `setTimeout(() => {}, ${seconds * 1000})`;
  const installer = spawn(program, ['-e', script], { stdio: 'ignore' });
  let running = true;
  const ended = new Promise<void>((done) =>
    installer.once('exit', () => {
      running = false;
      done();
    }),
  );
  return { running: () => running, ended };
}

/** How a copy that's opened, and closes itself, ended. */
const closesItself = (words?: string[]) =>
  new Promise((done) => launch(undefined, words).once('exit', done));

test('An installer that stops opens the old version again, which stays open', async () => {
  await begin('0.0.1');
  const app = await start();
  await expect(says(app.page, NEW)).toBeVisible({ timeout: 60_000 });
  await close(app);
  updateUnderWay();

  // One that hasn't ended ten seconds later is no installer that stopped: the app stands aside.
  const long = installerFor(20);
  const since = Date.now();
  expect(await closesItself(STOPPED)).toBe(0);
  expect(Date.now() - since).toBeGreaterThan(9_000);
  expect(long.running()).toBe(true);
  await long.ended;

  // Opened by a person as it runs, the app stands aside at once. Opened by the installer, it waits
  // for it to end, then says what happened.
  const short = installerFor(8);
  expect(await closesItself()).toBe(0);
  expect(short.running()).toBe(true);
  launch(undefined, STOPPED);
  const page = await thePage();
  expect(short.running()).toBe(false);
  await expect(says(page, NOT_UPDATED)).toBeVisible({ timeout: 60_000 });
  await expect(says(page, /so it’s bigger\. It’s a \d+ MB download\./)).toBeVisible();
  expect(github.files().filter((name) => name.endsWith('.exe'))).toEqual([]);
  expect(installed()?.version).toBe('0.0.1');
  await filmIsWhole(page);
});

test('With no installer running, the word it opens the app with changes nothing', async () => {
  await begin('0.0.1');
  const app = await start();
  await expect(says(app.page, NEW)).toBeVisible({ timeout: 60_000 });
  await close(app);
  // No update was under way, so there's nothing to say, and nothing to write down.
  const before = readFileSync(UPDATES, 'utf8');
  let pid = launch(undefined, STOPPED).pid!;
  let page = await thePage();
  await expect(says(page, NEW)).toBeVisible({ timeout: 60_000 });
  await expect(says(page, NOT_UPDATED)).toHaveCount(0);
  await close({ page, pid });
  expect(readFileSync(UPDATES, 'utf8')).toBe(before);

  // One was, and the installer has gone already: it opens without waiting for it.
  updateUnderWay();
  pid = launch(undefined, STOPPED).pid!;
  page = await thePage();
  await expect(says(page, NOT_UPDATED)).toBeVisible({ timeout: 60_000 });
  await close({ page, pid });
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
