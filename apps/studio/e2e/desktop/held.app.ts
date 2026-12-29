import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { copyFileSync, existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { chromium, expect, test, type Browser, type Page } from '@playwright/test';
import { openProduction } from '@storystage/production';

// A film another program has open (issue 1496; 07-ux.md section 9.1). Windows refuses to read a
// file another program holds for itself, as a virus checker or a backup may. StoryStage must call
// such a film busy, not damaged, and open it once it's let go. The browser tests can't show this:
// nothing else can hold a file in the browser's own folder.
//
// The app is the test build, as for m5-desktop.app.ts (README.md here), and the film is saved in
// the device's own folder: on a PC with StoryStage 2 in use, run it on a spare Windows account.

const PORT = 9223;
/** Windows' error for a file another program is using, ERROR_SHARING_VIOLATION, as .NET gives it. */
const IN_USE = String(0x80070020 | 0);
const APP =
  process.env.STORYSTAGE_APP ??
  resolve(import.meta.dirname, '../../../desktop/src-tauri/target/debug/storystage-desktop.exe');
/** Where the native layer keeps the films (spec 05 section 6.4). */
const FILMS = join(process.env.LOCALAPPDATA ?? '', 'org.storystage.storystage2', 'classes');

let app: ChildProcess | undefined;
let browser: Browser | undefined;
/** What each test leaves to put right, last first. */
let after: (() => unknown)[] = [];

const closed = () => !app || app.exitCode !== null || app.signalCode !== null;

/** Holds a file so that no other program can read it, until the function it gives is called. */
async function hold(path: string): Promise<() => Promise<void>> {
  const script = `
    $ErrorActionPreference = 'Stop'
    $file = [IO.File]::Open($env:HELD_FILE, 'Open', 'Read', 'None')
    [Console]::Out.WriteLine('held')
    [Console]::In.ReadLine() | Out-Null
    $file.Dispose()`;
  // The path goes in a variable, never in the command, so nothing in it can be read as one.
  const env = { ...process.env, HELD_FILE: path };
  const shell = spawn('powershell', ['-NoProfile', '-Command', script], { env });
  let said = '';
  shell.stdout.on('data', (d) => (said += d));
  shell.stderr.on('data', (d) => (said += d));
  const ended = new Promise((done) => shell.on('exit', done));
  await expect.poll(() => said, { timeout: 30_000 }).toContain('held');
  // Or the test would show nothing. Not by reading it here: Git's bash, which starts this on GitHub,
  // turns on Windows' right to back up files, and with that Node reads a held file. The app doesn't
  // ask for files that way.
  const read = `
    try { [IO.File]::OpenRead($env:HELD_FILE).Dispose(); 'it was read' }
    catch { $_.Exception.GetBaseException().HResult }`;
  const other = spawnSync('powershell', ['-NoProfile', '-Command', read], {
    env,
    encoding: 'utf8',
  });
  expect(other.stdout.trim(), `${path}, though the helper said: ${said}`).toBe(IN_USE);
  const letGo = async () => {
    if (shell.exitCode === null) shell.stdin.end('\n');
    await ended;
  };
  after.push(letGo);
  return letGo;
}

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

const open = (page: Page) => page.getByRole('button', { name: /^Film: / });
const list = (page: Page) => page.getByRole('heading', { name: 'My films' });

/** The film's folder, once a version with these words in it is saved there. */
function folderOf(words: string): string | null {
  if (!existsSync(FILMS)) return null;
  for (const name of readdirSync(FILMS, { recursive: true, encoding: 'utf8' })) {
    if (!/pupils.*[\\/]v-[^\\/]+\.storystage$/.test(name)) continue;
    const opened = openProduction(new Uint8Array(readFileSync(join(FILMS, name))));
    if (opened.status !== 'broken' && JSON.stringify(opened.production).includes(words))
      return dirname(join(FILMS, name));
  }
  return null;
}

/** Makes a film of this name, and ends the app. Gives the folder it's saved in. */
async function makeFilm(title: string): Promise<string> {
  const page = await start();
  await expect(open(page).or(list(page))).toBeVisible({ timeout: 60_000 });
  if (!(await list(page).isVisible())) {
    await open(page).click();
    await page.getByRole('menuitem', { name: 'My films' }).click();
  }
  await page.getByRole('row', { name: 'New film' }).click();
  // Before the list of starters arrives, New film opens a blank film at once.
  const blank = page.getByRole('row', { name: /^A blank linear film/ });
  await expect(open(page).or(blank)).toBeVisible();
  if (await blank.isVisible()) await blank.click();
  await expect(open(page)).toBeVisible({ timeout: 60_000 });
  await page.getByRole('tab', { name: /Storyboard/ }).click();
  await page.getByRole('textbox', { name: 'Title' }).fill(title);
  await expect.poll(() => folderOf(title), { timeout: 30_000 }).not.toBeNull();
  await expect(page.getByRole('status').filter({ hasText: /^Saved$/ })).toBeVisible();
  await stop();
  return folderOf(title)!;
}

async function myFilms(): Promise<Page> {
  const page = await start();
  await expect(open(page).or(list(page))).toBeVisible({ timeout: 60_000 });
  if (!(await list(page).isVisible())) {
    await open(page).click();
    await page.getByRole('menuitem', { name: 'My films' }).click();
    await expect(list(page)).toBeVisible();
  }
  return page;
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
  for (const undo of after.reverse()) await undo();
  after = [];
});

const busy = /it’s probably fine: another program may be using it/;

test('A film another program holds is busy, not damaged, and opens once it’s let go', async () => {
  const title = `Held ${Date.now()}`;
  const folder = await makeFilm(title);
  const letGo = await hold(join(folder, 'meta.json'));
  const page = await myFilms();
  const row = page.getByRole('row', { name: /^A film StoryStage can’t open just now/ });
  await expect(row).toHaveCount(1);
  await expect(page.getByRole('row', { name: new RegExp(title) })).toHaveCount(0);
  await row.click();
  await expect(page.getByText(busy)).toBeVisible();
  // No older version and no bin: there's nothing wrong with it.
  await expect(page.getByRole('button', { name: /^Look at / })).toHaveCount(0);

  await letGo();
  await page.getByRole('button', { name: 'Back to my films' }).click();
  await expect(row).toHaveCount(0);
  await page.getByRole('row', { name: new RegExp(title) }).click();
  await expect(open(page)).toHaveText(new RegExp(title), { timeout: 60_000 });
});

test('A damaged film’s version that another program holds can be tried again, or another chosen', async () => {
  const title = `Damaged ${Date.now()}`;
  const folder = await makeFilm(title);
  // A copy of its newest version, two hours older, and a record cut off part-way.
  const versions = readdirSync(folder)
    .filter((name) => /^v-.*\.storystage$/.test(name))
    .sort();
  const newest = versions.at(-1)!;
  const [, time] = /^v-([a-z0-9]+)-/.exec(newest)!;
  const older = `v-${(parseInt(time!, 36) - 7_200_000).toString(36)}-older.storystage`;
  copyFileSync(join(folder, newest), join(folder, older));
  const record = join(folder, 'meta.json');
  const whole = readFileSync(record);
  after.push(() => existsSync(record) && writeFileSync(record, whole));
  writeFileSync(record, '{"layout":1,"na');

  const letGo = await hold(join(folder, newest));
  const page = await myFilms();
  await page.getByRole('row', { name: /^A film StoryStage can’t open(?! just now)/ }).click();
  const look = page.getByRole('button', { name: /^Look at the version saved/ });
  await look.first().click();
  await expect(page.getByText(busy)).toBeVisible();
  const again = page.getByRole('button', { name: 'Try again' });
  const another = page.getByRole('button', { name: 'Choose another version' });
  await expect(another).toHaveCount(0);
  await again.click();
  await another.click();
  // The older one is free, so it opens to look at.
  await look.filter({ hasText: '2 hours ago' }).click();
  await expect(page.getByRole('heading', { name: title })).toBeVisible();
  await another.click();
  await look.first().click();
  await expect(page.getByText(busy)).toBeVisible();

  await letGo();
  await again.click();
  await expect(page.getByRole('heading', { name: title })).toBeVisible();
  await page.getByRole('button', { name: 'Keep this version' }).click();
  await expect(page.getByText(/^This is your new film/)).toBeVisible({ timeout: 60_000 });
  await expect(open(page)).toHaveText(new RegExp(title));
  // The damaged one is in the bin as it was, with its versions.
  expect(existsSync(folder)).toBe(false);
  const binned = readdirSync(join(FILMS, 'bin'), { recursive: true, encoding: 'utf8' });
  expect(binned.some((name) => name.endsWith(older))).toBe(true);
});
