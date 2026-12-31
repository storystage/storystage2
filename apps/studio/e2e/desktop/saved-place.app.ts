import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { chromium, expect, test, type Browser, type Page } from '@playwright/test';
import { openProduction } from '@storystage/production';
import { coinsFilm } from '../coins-film.ts';

// Somebody's place in a film (spec 22, section 3) in the real app: kept in the device's own folder
// after the app closes, and left alone or deleted as a settings file says. The browser tests can't
// show either: the browser has no settings file.
//
// The app is the test build, as for m5-desktop.app.ts (README.md here), and films are saved in the
// device's own folder: on a PC with StoryStage 2 in use, run it on a spare Windows account. The
// tests with a settings file run only on GitHub, as it's for every account on the PC.

const PORT = 9223;
const APP =
  process.env.STORYSTAGE_APP ??
  resolve(import.meta.dirname, '../../../desktop/src-tauri/target/debug/storystage-desktop.exe');
/** Where the native layer keeps the films (spec 05 section 6.4). */
const FILMS = join(process.env.LOCALAPPDATA ?? '', 'org.storystage.storystage2', 'classes');
/** The school's settings file (spec 05 section 3). */
const SETTINGS = 'C:\\ProgramData\\StoryStage';

const SAVED = 'This device remembers your place in this story. Choose Start again to clear it.';
const ASKED =
  'Somebody has played this before on this device. Carry on from their place, or start again? Starting again clears it.';
const SCHOOL_OFF =
  'Your school has turned off saving, so this story starts from the beginning each time.';
const OFF_FOR_NOW =
  'StoryStage can’t save your place on this device at the moment, so this story starts from the beginning each time.';

let app: ChildProcess | undefined;
let browser: Browser | undefined;
let madeSettings = false;

const closed = () => !app || app.exitCode !== null || app.signalCode !== null;

async function start(): Promise<Page> {
  app = spawn(APP, [], { stdio: 'inherit' });
  for (let tries = 0; tries < 240; tries++) {
    try {
      browser = await chromium.connectOverCDP(`http://127.0.0.1:${PORT}`);
      const page = browser.contexts()[0]?.pages()[0];
      if (page) {
        await expect.poll(() => page.url(), { timeout: 60_000 }).toMatch(/^https?:\/\//);
        page.setDefaultTimeout(30_000);
        return page;
      }
      await browser.close();
    } catch {
      // Not up yet.
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error(`The app's page never answered on port ${PORT}.`);
}

async function stop() {
  await browser?.close().catch(() => {});
  if (app?.pid && !closed())
    spawnSync('taskkill', ['/PID', String(app.pid), '/T', '/F'], { stdio: 'ignore' });
  await expect.poll(closed, { timeout: 30_000 }).toBe(true);
}

function powershell(script: string) {
  const ran = spawnSync(
    'powershell',
    ['-NoProfile', '-Command', `$ErrorActionPreference = 'Stop'; ${script}`],
    { encoding: 'utf8' },
  );
  if (ran.status !== 0) throw new Error(`${script}\n${ran.stdout}${ran.stderr}`);
  return ran.stdout.trim();
}

/** Makes the settings file. Who owns it and its folder decides whether it's the school's. */
function settings(line: string, owner: 'administrators' | 'learner') {
  if (!process.env.GITHUB_ACTIONS) throw new Error('Only on GitHub: this is for the whole PC.');
  if (!madeSettings && existsSync(SETTINGS)) throw new Error(`${SETTINGS} is there already.`);
  madeSettings = true;
  // Git's bash, which starts this on GitHub, changes who owns what's made, so it's said here.
  const sid = owner === 'administrators' ? "'*S-1-5-32-544'" : '$env:USERNAME';
  const file = `${SETTINGS}\\policy.properties`;
  powershell(
    `New-Item -ItemType Directory -Force '${SETTINGS}' | Out-Null; ` +
      `[IO.File]::WriteAllText('${file}', '${line}'); ` +
      `icacls '${SETTINGS}' /setowner ${sid} /T | Out-Null; ` +
      `if ($LASTEXITCODE) { throw 'The owner was not set.' }`,
  );
}

const open = (page: Page) => page.getByRole('button', { name: /^Film: / });
const list = (page: Page) => page.getByRole('heading', { name: 'My films' });

/** The film's folder, once it's saved there. */
function folderOf(title: string): string | null {
  if (!existsSync(FILMS)) return null;
  for (const name of readdirSync(FILMS, { recursive: true, encoding: 'utf8' })) {
    if (!/[\\/]v-[^\\/]+\.storystage$/.test(name)) continue;
    const opened = openProduction(new Uint8Array(readFileSync(join(FILMS, name))));
    if (opened.status !== 'broken' && opened.production.manifest.title === title)
      return dirname(join(FILMS, name));
  }
  return null;
}

const progressOf = (title: string) => join(folderOf(title)!, 'progress.json');

/** Open a copy, with this file in place of Windows' own dialog, which a test can't press. */
async function openFromFile(page: Page, title: string) {
  await expect(open(page).or(list(page))).toBeVisible({ timeout: 60_000 });
  if (await list(page).isVisible()) {
    await page.getByRole('row', { name: 'New film' }).click();
    // Before the list of starters arrives, New film opens a blank film at once.
    const blank = page.getByRole('row', { name: /^A blank linear film/ });
    await expect(open(page).or(blank)).toBeVisible();
    if (await blank.isVisible()) await blank.click();
    await expect(open(page)).toBeVisible({ timeout: 60_000 });
  }
  const name = new TextEncoder().encode('Coins.storystage');
  const film = coinsFilm(title);
  // As picker_open answers: the name's length, the name, then the film.
  const reply = [0, 0, 0, name.length, ...name, ...film];
  await page.evaluate((bytes) => {
    const real = window.fetch.bind(window);
    window.fetch = async (...all: Parameters<typeof fetch>) => {
      const asked = all[0] instanceof Request ? all[0].url : String(all[0]);
      if (!asked.endsWith('/picker_open')) return real(...all);
      window.fetch = real;
      return new Response(new Uint8Array(bytes), {
        headers: { 'Tauri-Response': 'ok', 'Content-Type': 'application/octet-stream' },
      });
    };
  }, reply);
  await open(page).click();
  await page.getByRole('menuitem', { name: 'Open a copy…' }).click();
  await expect(open(page)).toHaveText(new RegExp(title), { timeout: 60_000 });
}

async function openFromMyFilms(page: Page, title: string) {
  await expect(open(page).or(list(page))).toBeVisible({ timeout: 60_000 });
  if (!(await list(page).isVisible())) {
    await open(page).click();
    await page.getByRole('menuitem', { name: 'My films' }).click();
    await expect(list(page)).toBeVisible();
  }
  await page.getByRole('row', { name: new RegExp(title) }).click();
  await expect(open(page)).toHaveText(new RegExp(title), { timeout: 60_000 });
}

async function screeningRoom(page: Page) {
  await page.getByRole('tab', { name: 'Screening room' }).click();
  const room = page.getByRole('region', { name: 'Rough cut' });
  const button = (name: string) => room.getByRole('button', { name, exact: true });
  await expect(button('Play')).toBeEnabled({ timeout: 120_000 });
  return { room, button };
}

/** A film in My films with a place saved in it. The app is closed afterwards. */
async function playedBefore(title: string): Promise<string> {
  const page = await start();
  await openFromFile(page, title);
  await page.keyboard.press('Control+s');
  await expect.poll(() => folderOf(title), { timeout: 30_000 }).not.toBeNull();
  const { room, button } = await screeningRoom(page);
  await button('Play').click();
  await expect(room.getByText('Coins so far: 3')).toBeVisible({ timeout: 60_000 });
  await expect(room.getByText(SAVED)).toBeVisible();
  const progress = progressOf(title);
  expect(existsSync(progress)).toBe(true);
  await stop();
  return progress;
}

test.beforeAll(() => {
  if (!existsSync(APP)) throw new Error(`No test build at ${APP}: see README.md here.`);
});

test.afterEach(async () => {
  const info = test.info();
  // The report can't see a page this file opened by itself.
  if (info.status !== info.expectedStatus) {
    const page = browser?.contexts()[0]?.pages()[0];
    console.log(await page?.locator('body').ariaSnapshot({ timeout: 5_000 }).catch(String));
  }
  await stop();
  if (madeSettings) powershell(`Remove-Item -Recurse -Force '${SETTINGS}'`);
  madeSettings = false;
});

test('A place is kept after the app closes, carried on from, and cleared by Start again', async () => {
  const title = `Kept ${Date.now()}`;
  const progress = await playedBefore(title);
  const page = await start();
  await openFromMyFilms(page, title);
  const { room, button } = await screeningRoom(page);
  await button('Play').click();
  const asked = room.getByRole('group', { name: ASKED });
  await expect(asked).toBeVisible();
  await asked.getByRole('button', { name: 'Carry on' }).click();
  await expect(room.getByText(/^Scene 2/).first()).toBeVisible();
  await expect(room.getByText('Coins so far: 3')).toBeVisible({ timeout: 60_000 });

  await button('Start again').click();
  const question = room.getByRole('group', { name: /^Start again from the beginning\?/ });
  const before = readFileSync(progress, 'utf8');
  await question.getByRole('button', { name: 'Start again' }).click();
  // It's cleared, then saved again as scene 1 and scene 2 begin.
  await expect
    .poll(() => (existsSync(progress) ? readFileSync(progress, 'utf8') : ''), { intervals: [50] })
    .not.toBe(before);
});

test('A film opened from a file is put in My films with the place reached', async () => {
  const title = `From a file ${Date.now()}`;
  let page = await start();
  await openFromFile(page, title);
  let { room, button } = await screeningRoom(page);
  await button('Play').click();
  await expect(room.getByText('This story can’t remember your place yet.')).toBeVisible({
    timeout: 60_000,
  });
  expect(folderOf(title)).toBeNull();
  await button('Save to My films').click();
  await expect(room.getByText(SAVED)).toBeVisible({ timeout: 30_000 });
  expect(existsSync(progressOf(title))).toBe(true);
  await stop();

  page = await start();
  await openFromMyFilms(page, title);
  ({ room, button } = await screeningRoom(page));
  await button('Play').click();
  await expect(room.getByRole('group', { name: ASKED })).toBeVisible();
});

test.describe('with a settings file', () => {
  test.skip(!process.env.GITHUB_ACTIONS, 'It would change the settings of the whole PC.');

  test('A school’s “off” deletes the place, saves none, and says so', async () => {
    const title = `School ${Date.now()}`;
    const progress = await playedBefore(title);
    settings('progress.save=false', 'administrators');
    const page = await start();
    await expect.poll(() => existsSync(progress), { timeout: 60_000 }).toBe(false);
    await openFromMyFilms(page, title);
    const { room, button } = await screeningRoom(page);
    await button('Play').click();
    await expect(room.getByText(SCHOOL_OFF)).toBeVisible();
    // Scene 2, where a place would be saved.
    await expect(room.getByText('Coins so far: 3')).toBeVisible({ timeout: 60_000 });
    expect(existsSync(progress)).toBe(false);
  });

  for (const [what, line, owner] of [
    ['An “off” in a learner’s own file', 'progress.save=false', 'learner'],
    ['A settings file that can’t be read', 'progress.save', 'administrators'],
  ] as const)
    test(`${what} saves nothing and deletes nothing, but Start again clears`, async () => {
      const title = `Off ${Date.now()}`;
      const progress = await playedBefore(title);
      const before = readFileSync(progress, 'utf8');
      settings(line, owner);
      const page = await start();
      await openFromMyFilms(page, title);
      const { room, button } = await screeningRoom(page);
      await button('Play').click();
      // Nobody is asked about the place, and the school isn't named.
      await expect(room.getByText(OFF_FOR_NOW)).toBeVisible();
      await expect(room.getByText('Coins so far: 3')).toBeVisible({ timeout: 60_000 });
      expect(readFileSync(progress, 'utf8')).toBe(before);

      await button('Start again').click();
      await room
        .getByRole('group', { name: /^Start again from the beginning\?/ })
        .getByRole('button', { name: 'Start again' })
        .click();
      await expect.poll(() => existsSync(progress)).toBe(false);
    });
});
