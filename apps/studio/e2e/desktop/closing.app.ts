import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { chromium, expect, test, type Browser, type Page } from '@playwright/test';
import { openProduction } from '@storystage/production';

// Closing the desktop app keeps the learner's last change (07-ux.md section 9.2). The studio
// saves a moment after each change, so a close can come first; and after a save that failed, the
// app must ask, not close and lose the work. In the browser version `beforeunload` does this.
//
// The app is the test build, as for m5-desktop.app.ts (README.md here), and the film is saved in
// the device's own folder: on a PC with StoryStage 2 in use, run it on a spare Windows account.

const PORT = 9223;
const APP =
  process.env.STORYSTAGE_APP ??
  resolve(import.meta.dirname, '../../../desktop/src-tauri/target/debug/storystage-desktop.exe');
/** Where the native layer keeps the films (spec 05 section 6.4). */
const FILMS = join(process.env.LOCALAPPDATA ?? '', 'org.storystage.storystage2', 'classes');

/** The ways a person closes a window, as the messages Windows sends for each. */
const WAYS = {
  // The X, and Close window on the taskbar.
  'the X': '[W]::PostMessage($h, 0x0112, [IntPtr]0xF060, [IntPtr]0) | Out-Null',
  'Alt+F4':
    '[W]::SetForegroundWindow($h) | Out-Null; Start-Sleep -Milliseconds 300; ' +
    "Add-Type -AssemblyName System.Windows.Forms; [System.Windows.Forms.SendKeys]::SendWait('%{F4}')",
  // Task Manager's End task, and installers that ask an app to close.
  'a close from outside': '[W]::PostMessage($h, 0x0010, [IntPtr]0, [IntPtr]0) | Out-Null',
} as const;
type Way = keyof typeof WAYS;

let app: ChildProcess | undefined;
let browser: Browser | undefined;

function close(way: Way) {
  const script = `
    Add-Type -Name W -Namespace '' -MemberDefinition '
      [DllImport("user32.dll")] public static extern bool PostMessage(IntPtr h, uint m, IntPtr w, IntPtr l);
      [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);'
    $h = (Get-Process -Id ${app!.pid}).MainWindowHandle
    if ($h -eq 0) { throw 'The app has no window.' }
    ${WAYS[way]}`;
  const run = spawnSync('powershell', ['-NoProfile', '-Command', script], { encoding: 'utf8' });
  if (run.status !== 0) throw new Error(`Closing by ${way} failed: ${run.stderr}`);
}

const closed = () => app!.exitCode !== null || app!.signalCode !== null;

/** Lets the films' folder be written to, or refuses it, as a full disk or a lost folder would. */
function allowSaving(allow: boolean) {
  const args = allow ? ['/remove:d', '*S-1-1-0'] : ['/deny', '*S-1-1-0:(OI)(CI)(WD,AD)'];
  const run = spawnSync('icacls', [FILMS, ...args], { encoding: 'utf8' });
  if (run.status !== 0) throw new Error(`icacls failed: ${run.stdout}${run.stderr}`);
}

/** Every film and backup on the disk, as text. */
function films(): string[] {
  if (!existsSync(FILMS)) return [];
  return readdirSync(FILMS, { recursive: true, encoding: 'utf8' })
    .filter((name) => name.endsWith('.storystage'))
    .map((name) => {
      const opened = openProduction(new Uint8Array(readFileSync(join(FILMS, name))));
      return opened.status === 'broken' ? '' : JSON.stringify(opened.production);
    });
}
const onDisk = (words: string) => films().some((film) => film.includes(words));

async function appPage(): Promise<Page> {
  for (let tries = 0; tries < 240; tries++) {
    try {
      browser = await chromium.connectOverCDP(`http://127.0.0.1:${PORT}`);
      const page = browser.contexts()[0]?.pages()[0];
      if (page) {
        await expect.poll(() => page.url(), { timeout: 60_000 }).toMatch(/^https?:\/\//);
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

/** Starts the app, opens the device's film, and gives its Logline box. */
async function openFilm() {
  app = spawn(APP, [], { stdio: 'inherit' });
  const page = await appPage();
  const film = page.getByRole('button', { name: /^Film: / });
  const films = page.getByRole('heading', { name: 'My films' });
  await expect(film.or(films)).toBeVisible({ timeout: 60_000 });
  if (await films.isVisible()) {
    await page.getByRole('button', { name: 'New film' }).click();
    // Before the list of starters arrives, New film opens a blank film at once.
    const blank = page.getByRole('row', { name: /^A blank linear film/ });
    await expect(film.or(blank)).toBeVisible();
    if (await blank.isVisible()) await blank.click();
    await expect(film).toBeVisible({ timeout: 60_000 });
  }
  await page.getByRole('tab', { name: /Storyboard/ }).click();
  const logline = page.getByRole('textbox', { name: 'Logline' });
  await expect(logline).toBeVisible();
  // One change saved first, so the film is on the disk and the studio has settled.
  const first = `Settled ${Date.now()}`;
  await logline.fill(first);
  await expect.poll(() => onDisk(first), { timeout: 30_000 }).toBe(true);
  return { page, logline };
}

test.beforeAll(() => {
  if (!existsSync(APP)) throw new Error(`No test build at ${APP}: see README.md here.`);
});

test.afterEach(async () => {
  if (existsSync(FILMS)) allowSaving(true);
  await browser?.close().catch(() => {});
  if (app?.pid && !closed())
    spawnSync('taskkill', ['/PID', String(app.pid), '/T', '/F'], { stdio: 'ignore' });
  await expect.poll(closed, { timeout: 30_000 }).toBe(true);
});

for (const way of Object.keys(WAYS) as Way[]) {
  test(`Closed by ${way} straight after a change, the app has saved it`, async () => {
    const { logline } = await openFilm();
    const words = `Changed then closed by ${way} ${Date.now()}`;
    await logline.fill(words);
    close(way);
    await expect.poll(closed, { timeout: 30_000 }).toBe(true);
    expect(onDisk(words)).toBe(true);
  });
}

test('Closed as an autosave runs, the app has saved the change', async () => {
  const { page, logline } = await openFilm();
  const words = `Closed during a save ${Date.now()}`;
  await logline.fill(words);
  // AUTOSAVE_AFTER_MS in useSaving.ts.
  await page.waitForTimeout(1_500);
  close('the X');
  await expect.poll(closed, { timeout: 30_000 }).toBe(true);
  expect(onDisk(words)).toBe(true);
});

test('Closed after a save has failed, the app stays open with the work in it', async () => {
  const { page, logline } = await openFilm();
  allowSaving(false);
  const words = `Never saved ${Date.now()}`;
  await logline.fill(words);
  await expect(page.getByText(/couldn.t save your film/).first()).toBeVisible({ timeout: 30_000 });
  expect(onDisk(words)).toBe(false);
  close('the X');
  await new Promise((r) => setTimeout(r, 8_000));
  expect(closed()).toBe(false);
  await expect(logline).toHaveValue(words);
});
