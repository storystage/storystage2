import { execFileSync } from 'node:child_process';
import {
  cpSync,
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { MADE, manifestOf, PretendGitHub, release, type Manifest } from './pretendGitHub.ts';
import {
  begin,
  close,
  downloads,
  ended,
  endAll,
  installed,
  installerCopies,
  kept,
  launch,
  logline,
  onDisk,
  openCopies,
  openFilm,
  openSettings,
  page as thePage,
  run,
  setup,
  start,
  theX,
  updates,
} from './theApp.ts';

// Updates people choose (15.10; spec 05 section 4), from 0.0.1 to 0.0.2 and back: the app as
// installed, its real installers, and a server that stands in for GitHub (README.md here).

const github = new PretendGitHub();
/** A download of more than 600 MB, and its checks. */
const DOWNLOADED = { timeout: 180_000 };
/** An installer's run. */
const INSTALLED = { timeout: 240_000 };

const NEW = 'There’s a new version: StoryStage 0.0.2.';
const READY = 'StoryStage 0.0.2 is ready.';
const UNSAFE = /^The download didn’t pass StoryStage’s safety check/;
const NOT_UPDATED = /^The update didn’t finish, so this is still the version you had\./;

const press = (page: Page, name: string) => updates(page).getByRole('button', { name }).click();
const says = (page: Page, words: string | RegExp) =>
  updates(page).locator('p:not([role="status"])').filter({ hasText: words });

/** Downloads the update offered on My films. */
async function download(page: Page) {
  await expect(says(page, NEW)).toBeVisible({ timeout: 60_000 });
  await press(page, 'Download');
  await expect(says(page, READY)).toBeVisible(DOWNLOADED);
}

/** The installer has run and opened the app again, on `version`, with nothing left over. */
async function openedAgain(version: '0.0.1' | '0.0.2'): Promise<Page> {
  await expect.poll(() => installed()?.version, INSTALLED).toBe(version);
  await expect.poll(openCopies, INSTALLED).toHaveLength(1);
  const page = await thePage();
  await expect
    .poll(kept)
    .toMatchObject({ trying: null, finished: null, on_close: false, checked_from: version });
  await expect.poll(downloads).toEqual([]);
  return page;
}

/** The film opens in this copy, with these words in it. */
async function filmSays(page: Page, words: string) {
  await openFilm(page);
  await expect(logline(page)).toHaveValue(words);
}

/** Still on the old version, which works, with the last words anyone wrote. */
async function stillWorks(page: Page) {
  expect(installed()?.version).toBe('0.0.1');
  expect(downloads()).toEqual([]);
  await filmSays(page, lastWords);
}

let lastWords = '';

/** Writes in the open film, and goes straight on. */
async function write(page: Page) {
  lastWords = `Written just before ${test.info().title} ${Date.now()}`;
  await logline(page).fill(lastWords);
}

test.beforeAll(async () => {
  // It installs, uninstalls, ends programs and changes Windows' settings.
  if (!process.env.GITHUB_ACTIONS || !MADE) throw new Error('Only for update-test.yml.');
  await github.listen();
});
test.afterAll(() => github.close());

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
  github.reset();
});

test.beforeEach(() => github.list('channel-stable', manifestOf('0.0.2')));

test('Without a film yet, the app starts and keeps the first one', async () => {
  await begin('0.0.1');
  const app = await start();
  await openFilm(app.page);
  await write(app.page);
  await expect.poll(() => onDisk(lastWords), { timeout: 30_000 }).toBe(true);
  await close(app);
});

test('A look asks for one file, and says nothing about the person', async () => {
  await begin('0.0.1');
  const { page } = await start();
  await expect(says(page, NEW)).toBeVisible({ timeout: 60_000 });
  expect(github.files()).toEqual(['channel-stable/latest.json']);
  // GitHub also sees the computer's address on the network, as every site does.
  const allowed = ['accept', 'accept-encoding', 'connection', 'host', 'user-agent'];
  for (const { path, headers } of github.asked) {
    expect(path).not.toContain('?');
    expect(Object.keys(headers).filter((name) => !allowed.includes(name))).toEqual([]);
  }
  // Nothing comes until someone asks for it.
  await page.waitForTimeout(5_000);
  expect(github.files()).toHaveLength(1);
  expect(downloads()).toEqual([]);
});

// Whether Cancel or the last of the download comes first is chance, so this tries both sides.
for (const after of [null, 0, 50, 200, 600]) {
  const when = after === null ? 'half-way' : `${after} ms after the last piece`;
  test(`Cancelled ${when}, the download goes and can be started again`, async () => {
    await begin('0.0.1');
    const letGo = github.holdBack(after === null ? 'half' : 'end');
    const { page } = await start();
    await expect(says(page, NEW)).toBeVisible({ timeout: 60_000 });
    await press(page, 'Download');
    await expect(updates(page).getByText(/^\d+ MB of \d+ MB$/)).toBeVisible();
    // Until all that's coming has come.
    await expect
      .poll(() => received(page), DOWNLOADED)
      .toBeGreaterThan(after === null ? 0.45 : 0.99);
    if (after === null) {
      await press(page, 'Cancel');
    } else {
      const cancel = updates(page).getByRole('button', { name: 'Cancel' });
      letGo();
      await page.waitForTimeout(after);
      await cancel.click({ timeout: 2_000 }).catch(() => {});
    }
    const settled = says(page, NEW).or(says(page, READY));
    await expect(settled).toBeVisible({ timeout: 60_000 });
    // It stays so: nothing that was still under way changes it.
    await page.waitForTimeout(3_000);
    const ready = await says(page, READY).isVisible();
    console.log(`Cancelled ${when}: ${ready ? 'too late, the update is ready' : 'cancelled'}`);
    if (after === null) expect(ready).toBe(false);
    expect(kept()?.finished?.version).toBe(ready ? '0.0.2' : undefined);
    expect(downloads()).toHaveLength(ready ? 1 : 0);
    letGo();
    if (!ready) await download(page);
    expect(installed()?.version).toBe('0.0.1');
  });
}

/** How much of the download has come, from 0 to 1, as the app shows it. */
const received = (page: Page) =>
  updates(page)
    .getByRole('progressbar')
    .evaluate((bar: HTMLProgressElement) => bar.value / bar.max);

test('The connection is lost half-way: it says so, and trying again works', async () => {
  await begin('0.0.1');
  github.withTrouble({ cut: true });
  const { page } = await start();
  await expect(says(page, NEW)).toBeVisible({ timeout: 60_000 });
  await press(page, 'Download');
  await expect(says(page, /^The download stopped\./)).toBeVisible(DOWNLOADED);
  expect(downloads()).toEqual([]);
  github.withTrouble({});
  await press(page, 'Try again');
  await expect(says(page, READY)).toBeVisible(DOWNLOADED);
  expect(installed()?.version).toBe('0.0.1');
});

/** 0.0.2's manifest, with another file or signature in it. */
function pretending(from: '0.0.1' | '0.0.2', ending: '-setup.exe' | '.msi', signature: string) {
  const file = setup(from, ending);
  const manifest = manifestOf('0.0.2');
  const url = `https://github.com/storystage/storystage2/releases/download/v${from}/${basename(file)}`;
  const entry = {
    signature: readFileSync(signature, 'utf8').trim(),
    url,
    bytes: statSync(file).size,
  };
  for (const platform of ['windows-x86_64', 'windows-x86_64-nsis'])
    manifest.platforms[platform] = entry;
  return manifest;
}

// The test has to be able to fail: each of these must be refused, or a real one would be let in.
const REFUSED: [string, () => Manifest | null][] = [
  ['A file changed on its way', () => null],
  [
    'A file signed with another key',
    () => pretending('0.0.2', '-setup.exe', join(MADE, 'other-key.sig')),
  ],
  [
    'Our older setup .exe with the new one’s signature',
    () => pretending('0.0.1', '-setup.exe', `${setup('0.0.2', '-setup.exe')}.sig`),
  ],
  // Genuine, and signed as 0.0.2, but it asks for an administrator.
  ['Our own .msi', () => pretending('0.0.1', '.msi', join(MADE, 'msi-as-0.0.2.sig'))],
];
for (const [what, manifest] of REFUSED) {
  test(`${what} is refused, and the old version works`, async () => {
    await begin('0.0.1');
    const other = manifest();
    if (other) github.list('channel-stable', other);
    else github.withTrouble({ changed: true });
    const { page } = await start();
    await expect(says(page, NEW)).toBeVisible({ timeout: 60_000 });
    await press(page, 'Download');
    await expect(says(page, UNSAFE)).toBeVisible(DOWNLOADED);
    expect(github.files().at(-1)).toMatch(/\.(exe|msi)$/);
    expect(kept()?.trying).toMatchObject({ version: '0.0.2', tries: 1 });
    expect(kept()?.finished).toBeNull();
    await stillWorks(page);
  });
}

test('A genuine older version offered as a newer one is refused, and the old version works', async () => {
  await begin('0.0.1');
  const old = setup('0.0.1', '-setup.exe');
  github.list('channel-stable', pretending('0.0.1', '-setup.exe', `${old}.sig`));
  const { page } = await start();
  await openFilm(page);
  await openSettings(page);
  // Its signature says 0.0.1, so it's refused before anything is downloaded.
  await expect(says(page, /^StoryStage couldn’t check for updates\./)).toBeVisible({
    timeout: 60_000,
  });
  expect(github.files()).toEqual(['channel-stable/latest.json']);
  expect(installed()?.version).toBe('0.0.1');
  await expect(says(page, 'Version 0.0.1')).toBeVisible();
});

test('Windows refuses the installer: it says so, and the old version works', async () => {
  await begin('0.0.1');
  // Windows runs this other program in its place, and there's no such program.
  const rule = String.raw`HKLM\SOFTWARE\Microsoft\Windows NT\CurrentVersion\Image File Execution Options\StoryStage 2-0.0.2-installer.exe`;
  run('reg', ['add', rule, '/v', 'Debugger', '/d', String.raw`C:\none\refused.exe`, '/f']);
  try {
    const app = await start();
    await download(app.page);
    await press(app.page, 'Close and update now');
    await expect(says(app.page, NOT_UPDATED)).toBeVisible({ timeout: 120_000 });
    expect(ended(app)).toBe(false);
    expect(kept()?.trying).toMatchObject({ version: '0.0.2', tries: 1, told: true });
    await stillWorks(app.page);
  } finally {
    run('reg', ['delete', rule, '/f']);
  }
});

test('Close and update now keeps the last words, and opens the new version', async () => {
  await begin('0.0.1');
  const app = await start();
  await download(app.page);
  await openFilm(app.page);
  await write(app.page);
  const saved = onDisk(lastWords);
  await openSettings(app.page);
  await press(app.page, 'Close and update now');
  await expect.poll(() => ended(app), { timeout: 60_000 }).toBe(true);
  console.log(`The words were ${saved ? 'saved already' : 'not saved yet'} when Settings opened.`);
  expect(onDisk(lastWords)).toBe(true);

  const page = await openedAgain('0.0.2');
  await filmSays(page, lastWords);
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
  await filmSays(await openedAgain('0.0.1'), lastWords);
});

test('Update when I close installs as the window closes, and leaves the app closed', async () => {
  await begin('0.0.1');
  const app = await start();
  await download(app.page);
  await press(app.page, 'Update when I close');
  await expect(says(app.page, 'StoryStage will update to 0.0.2 when you close it.')).toBeVisible();
  await openFilm(app.page);
  await write(app.page);
  await close(app);
  expect(onDisk(lastWords)).toBe(true);
  await expect.poll(() => installed()?.version, INSTALLED).toBe('0.0.2');
  await new Promise((r) => setTimeout(r, 20_000));
  expect(openCopies()).toEqual([]);

  const { page } = await start();
  await filmSays(page, lastWords);
  await openSettings(page);
  await expect(says(page, 'StoryStage is up to date.')).toBeVisible({ timeout: 60_000 });
  expect(kept()).toMatchObject({ trying: null, finished: null, on_close: false });
  await expect.poll(installerCopies, { timeout: 60_000 }).toEqual([]);
  expect(downloads()).toEqual([]);
});

test('With Update automatically on, it comes by itself and installs as the window closes', async () => {
  await begin('0.0.1');
  const app = await start();
  await openFilm(app.page);
  await openSettings(app.page);
  await expect(says(app.page, NEW)).toBeVisible({ timeout: 60_000 });
  await updates(app.page).getByText('Update automatically', { exact: true }).click();
  await expect(says(app.page, 'StoryStage will update to 0.0.2 when you close it.')).toBeVisible(
    DOWNLOADED,
  );
  await close(app);
  await expect.poll(() => installed()?.version, INSTALLED).toBe('0.0.2');
  await filmSays((await start()).page, lastWords);
  expect(kept()?.automatic).toBe(true);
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
  await filmSays(await openedAgain('0.0.2'), lastWords);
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
  await filmSays(await openedAgain('0.0.2'), lastWords);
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
  await filmSays(await openedAgain('0.0.2'), lastWords);
});

test('A school that holds a version gets that one, with nothing to press', async () => {
  const folder = 'C:\\ProgramData\\StoryStage';
  const policy = join(folder, 'policy.properties');
  await begin('0.0.1');
  // A newer one is on the channel, and isn't for this device.
  const newer = manifestOf('0.0.2');
  github.list('channel-stable', { ...newer, version: '0.0.3' });
  github.list('v0.0.2', newer);
  mkdirSync(folder, { recursive: true });
  writeFileSync(policy, 'update.pin=0.0.2\n');
  // The app goes by a policy only if administrators own it (spec 05 section 3.6).
  for (const path of [folder, policy]) run('icacls', [path, '/setowner', '*S-1-5-32-544']);
  try {
    const app = await start();
    await expect.poll(() => kept()?.finished?.version, DOWNLOADED).toBe('0.0.2');
    await openFilm(app.page);
    await openSettings(app.page);
    await expect(says(app.page, 'Your school keeps this device on version 0.0.2.')).toBeVisible();
    expect(await updates(app.page).getByRole('button').count()).toBe(0);
    await close(app);
    await expect.poll(() => installed()?.version, INSTALLED).toBe('0.0.2');
    const { page } = await start();
    await filmSays(page, lastWords);
    await openSettings(page);
    await expect(says(page, 'Version 0.0.2')).toBeVisible();
    // It stays there: the next start has nothing to fetch.
    expect(github.files().filter((name) => name.endsWith('.exe'))).toHaveLength(1);
    expect(kept()).toMatchObject({ trying: null, finished: null });
  } finally {
    rmSync(folder, { recursive: true });
  }
});

// Last: it's a second installation, for the whole computer.
test('Installed with the .msi, it never looks', async () => {
  await begin('0.0.1');
  const msi = setup('0.0.1', '.msi');
  run('msiexec', ['/i', msi, '/qn', '/norestart']);
  try {
    const program = 'C:\\Program Files\\StoryStage 2\\storystage-desktop.exe';
    expect(existsSync(program)).toBe(true);
    const { page } = await start(program);
    await openFilm(page);
    await openSettings(page);
    await expect(
      says(page, 'Whoever installed StoryStage on this device looks after its updates.'),
    ).toBeVisible();
    expect(await updates(page).getByRole('button').count()).toBe(0);
    await page.waitForTimeout(20_000);
    expect(github.asked).toEqual([]);
  } finally {
    endAll();
    run('msiexec', ['/x', msi, '/qn', '/norestart']);
  }
});
