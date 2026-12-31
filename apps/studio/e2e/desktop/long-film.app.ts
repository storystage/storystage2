import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import {
  cpSync,
  mkdtempSync,
  openSync,
  closeSync,
  fstatSync,
  readFileSync,
  readdirSync,
  rmSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join, resolve } from 'node:path';
import { ALL_FORMATS, BufferSource, Input } from 'mediabunny';
import { chromium, expect, test, type Browser, type Page } from '@playwright/test';

// A film written to the disk as it's made (11.11; spec 05 section 6.5), in the real Windows app:
// the commands, Windows' own Save window, and what's left when the app is ended part-way. The
// file's own rules are tested in film_file_tests.rs, and the studio's side in the browser tests.
//
// The app is the test build, as for m5-desktop.app.ts (README.md here). The Save window is worked
// by its own buttons, found through Windows' UI Automation.

const PORT = 9223;
const APP =
  process.env.STORYSTAGE_APP ??
  resolve(import.meta.dirname, '../../../desktop/src-tauri/target/debug/storystage-desktop.exe');

let app: ChildProcess | undefined;
let browser: Browser | undefined;
let folder = '';

const closed = () => !app || app.exitCode !== null || app.signalCode !== null;

async function start(): Promise<Page> {
  app = spawn(APP, [], { stdio: 'inherit' });
  for (let tries = 0; tries < 240; tries++) {
    try {
      browser = await chromium.connectOverCDP(`http://127.0.0.1:${PORT}`);
      const page = browser.contexts()[0]?.pages()[0];
      if (page) {
        await expect.poll(() => page.url(), { timeout: 60_000 }).toMatch(/^https?:\/\//);
        // The studio has asked which picker there is, so it won't take a film away now.
        await expect(page.getByRole('main').first()).toBeVisible({ timeout: 90_000 });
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

/** Ends the app at once, as a crash or a power cut would. */
async function end() {
  await browser?.close().catch(() => {});
  if (app?.pid && !closed())
    spawnSync('taskkill', ['/PID', String(app.pid), '/T', '/F'], { stdio: 'ignore' });
  await expect.poll(closed, { timeout: 30_000 }).toBe(true);
}

/** Works the app's Save window: `SAVE_AS` is the place to type, or nothing to press Cancel. */
const SAVE_WINDOW = `
  $ErrorActionPreference = 'Stop'
  Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes
  Add-Type -Namespace Win -Name Message -MemberDefinition '
    [DllImport("user32.dll")]
    public static extern bool PostMessageW(IntPtr window, uint message, IntPtr w, IntPtr l);'
  $A = [Windows.Automation.AutomationElement]
  $children = [Windows.Automation.TreeScope]::Children
  $all = [Windows.Automation.TreeScope]::Descendants
  function Is($what, $value) { New-Object Windows.Automation.PropertyCondition($what, $value) }
  function Until-There($what, $look) {
    for ($n = 0; $n -lt 160; $n++) {
      $found = & $look
      if ($found) { return $found }
      Start-Sleep -Milliseconds 250
    }
    throw "There's no $what"
  }
  $mine = Is $A::ProcessIdProperty ([int]$env:APP_PID)
  # Beside the app's own window or inside it: Windows lists it either way.
  function Windows-Of-Mine {
    foreach ($window in $A::RootElement.FindAll($children, $mine)) {
      if ($window.Current.ClassName -eq '#32770') { $window }
      $window.FindAll($all, (Is $A::ClassNameProperty '#32770'))
    }
  }
  # Its own buttons and box are plain windows, by their number and kind.
  function Part($id, $class) {
    $is = New-Object Windows.Automation.AndCondition((Is $A::AutomationIdProperty $id), (Is $A::ClassNameProperty $class))
    Until-There "$class $id in the Save window" {
      Windows-Of-Mine | ForEach-Object { $_.FindFirst($all, $is) } | Select-Object -First 1
    }
  }
  function Tell($part, $message, $w = 0, $l = 0) {
    [void][Win.Message]::PostMessageW([IntPtr]$part.Current.NativeWindowHandle, $message, [IntPtr]$w, [IntPtr]$l)
  }
  function Press($part) { Tell $part 0xF5 } # BM_CLICK
  if (-not $env:SAVE_AS) {
    Press (Part '2' 'Button')
    exit
  }
  $name = Part '1001' 'Edit'
  [Console]::Out.WriteLine("suggested: " + $name.Current.Name)
  # Typed a letter at a time over what's there: the window doesn't notice a name that's only set.
  Tell $name 0xB1 0 (-1) # EM_SETSEL
  foreach ($letter in $env:SAVE_AS.ToCharArray()) { Tell $name 0x102 ([int]$letter) } # WM_CHAR
  Press (Part '1' 'Button')
  if ($env:REPLACE) {
    $yes = Until-There 'question about replacing' {
      Windows-Of-Mine | ForEach-Object { $_.FindFirst($all, (Is $A::AutomationIdProperty 'CommandButton_6')) } | Select-Object -First 1
    }
    if ($yes.Current.NativeWindowHandle) { Press $yes }
    else { $yes.GetCurrentPattern([Windows.Automation.InvokePattern]::Pattern).Invoke() }
  }
`;

async function saveWindow(as: string | null, replace = false): Promise<string> {
  const shell = spawn('powershell', ['-NoProfile', '-Command', SAVE_WINDOW], {
    env: {
      ...process.env,
      APP_PID: String(app!.pid),
      SAVE_AS: as ?? '',
      REPLACE: replace ? 'yes' : '',
    },
  });
  let said = '';
  shell.stdout.on('data', (d) => (said += d));
  shell.stderr.on('data', (d) => (said += d));
  const code = await new Promise((done) => shell.on('exit', done));
  expect(code, said).toBe(0);
  return said;
}

/** A command as the studio sends it. Its answer, or `refused: <code>`. */
const ask = (page: Page, command: string, args: unknown, headers: Record<string, string> = {}) =>
  page.evaluate(
    async ([command, args, headers]) => {
      const { invoke } = (
        window as unknown as {
          __TAURI_INTERNALS__: { invoke(c: string, a: unknown, o: object): Promise<unknown> };
        }
      ).__TAURI_INTERNALS__;
      const body = typeof args === 'string' ? new TextEncoder().encode(args) : args;
      return invoke(command, body, { headers }).catch((e: unknown) => `refused: ${String(e)}`);
    },
    [command, args, headers] as const,
  );

const film = { 'x-storystage-name': encodeURIComponent('Zoë’s film') };
const startFilm = (page: Page) =>
  ask(page, 'picker_film_start', ' ', film) as Promise<{ session: string; free: number }>;
const captions = (session: string) => ({
  'x-storystage-session': session,
  'x-storystage-files': 'vtt:6,srt:1',
});
const parts = () => readdirSync(folder).filter((name) => name.endsWith('.storystage-part'));

test.beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'storystage-film-'));
});

test.afterEach(async () => {
  await end();
  rmSync(folder, { recursive: true, force: true });
});

const open = (page: Page) => page.getByRole('button', { name: /^Film: / });
const list = (page: Page) => page.getByRole('heading', { name: 'My films' });

/** Open a copy, with this file in place of Windows' own dialog (as saved-place.app.ts does). */
async function openFromFile(page: Page, path: string, title: string) {
  console.log(`Opens ${basename(path)}`);
  await expect(open(page).or(list(page))).toBeVisible({ timeout: 60_000 });
  if (await list(page).isVisible()) {
    await page.getByRole('row', { name: 'New film' }).click();
    const blank = page.getByRole('row', { name: /^A blank linear film/ });
    await expect(open(page).or(blank)).toBeVisible();
    if (await blank.isVisible()) await blank.click();
    await expect(open(page)).toBeVisible({ timeout: 60_000 });
  }
  const name = new TextEncoder().encode('Short export.storystage');
  const reply = [0, 0, 0, name.length, ...name, ...readFileSync(path)];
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

test('A short film, exported at 1080p with sound to where the Save window says', async () => {
  test.setTimeout(45 * 60_000);
  const page = await start();
  await openFromFile(page, process.env.SHORT_FILM!, 'Short export');
  await page.getByRole('tab', { name: /Screening room/ }).click();
  await page.getByRole('button', { name: 'Export film' }).click();
  const dialog = page.getByRole('dialog', { name: 'Export film' });
  await expect(dialog.getByText('Checking the film against its storyboard…')).toHaveCount(0, {
    timeout: 300_000,
  });
  await dialog.getByText('1080p', { exact: true }).click();
  await expect(dialog.getByRole('radio', { name: '1080p', exact: true })).toBeChecked();
  console.log('Before: ' + (await dialog.innerText()).replaceAll('\n', ' '));

  // Backed out of first: nothing starts and nothing is left.
  await dialog.getByRole('button', { name: 'Export film' }).click();
  await saveWindow(null);
  // The window is told to close, and closes a moment later. Until then a press is ignored, rightly.
  await page.waitForTimeout(5000);
  await expect(dialog.getByRole('button', { name: 'Export film' })).toBeVisible();
  expect(readdirSync(folder)).toEqual([]);

  await dialog.getByRole('button', { name: 'Export film' }).click();
  console.log(await saveWindow(join(folder, 'Short export.mp4')));
  // It goes to the disk as it's made, not at the end.
  await expect.poll(() => parts().length, { timeout: 60_000 }).toBe(1);
  const from = Date.now();
  await expect(dialog.getByText(/is saved, with its captions beside it\./)).toBeVisible({
    timeout: 40 * 60_000,
  });
  expect(readdirSync(folder).sort()).toEqual([
    'Short export.mp4',
    'Short export.srt',
    'Short export.vtt',
  ]);
  const input = new Input({
    formats: ALL_FORMATS,
    source: new BufferSource(readFileSync(join(folder, 'Short export.mp4'))),
  });
  const video = (await input.getPrimaryVideoTrack())!;
  const audio = await input.getPrimaryAudioTrack();
  const pictures = (await video.computePacketStats()).packetCount;
  const seconds = await input.computeDuration();
  console.log(
    `${pictures} pictures, ${seconds.toFixed(1)} s, in ${Math.round((Date.now() - from) / 1000)} s`,
  );
  expect([video.codec, video.codedWidth, audio?.codec]).toEqual(['avc', 1920, 'aac']);
  const ends = [await video.computeDuration(), await audio!.computeDuration()] as const;
  console.log(`the pictures end at ${ends[0].toFixed(4)} s, the sound at ${ends[1].toFixed(4)} s`);
  expect(pictures).toBe(Math.round(ends[0] * 30));
  expect(Math.abs(ends[1] - ends[0])).toBeLessThan(0.05);
  const vtt = readFileSync(join(folder, 'Short export.vtt'), 'utf8');
  console.log(vtt);
  expect(vtt).toContain('This is the end of the test.');
});

test('A 300 MB film goes to the disk a piece at a time, every byte of it right', async () => {
  test.setTimeout(10 * 60_000);
  const page = await start();
  const starting = startFilm(page);
  await saveWindow(join(folder, 'Long.mp4'));
  const { session } = await starting;
  const took = await page.evaluate(async (session) => {
    const { invoke } = (
      window as unknown as {
        __TAURI_INTERNALS__: { invoke(c: string, a: unknown, o: object): Promise<unknown> };
      }
    ).__TAURI_INTERNALS__;
    const size = 4 * 1024 * 1024;
    const from = performance.now();
    for (let n = 0; n < 75; n++)
      await invoke('picker_film_write', new Uint8Array(size).fill(n + 1), {
        headers: { 'x-storystage-session': session, 'x-storystage-at': String(n * size) },
      });
    return performance.now() - from;
  }, session);
  console.log(`300 MB went to the disk in ${Math.round(took)} ms.`);
  expect(await ask(page, 'picker_film_finish', 'WEBVTT1', captions(session))).toMatchObject({
    captions: true,
  });
  const saved = readFileSync(join(folder, 'Long.mp4'));
  expect(saved.length).toBe(300 * 1024 * 1024);
  const size = 4 * 1024 * 1024;
  for (let n = 0; n < 75; n++)
    expect(saved.subarray(n * size, (n + 1) * size).equals(Buffer.alloc(size, n + 1))).toBe(true);
  expect(parts()).toEqual([]);
});

test('A film of nearly 15 minutes, at 1080p with music and voices', async () => {
  test.skip(!process.env.LONG_FILM, 'Only in the job that has it.');
  test.setTimeout(350 * 60_000);
  const page = await start();
  await openFromFile(page, process.env.LONG_FILM!, 'Fifteen minutes');
  await page.getByRole('tab', { name: /Screening room/ }).click();
  await page.getByRole('button', { name: 'Export film' }).click();
  const dialog = page.getByRole('dialog', { name: 'Export film' });
  await expect(dialog.getByText('Checking the film against its storyboard…')).toHaveCount(0, {
    timeout: 30 * 60_000,
  });
  await dialog.getByText('1080p', { exact: true }).click();
  await expect(dialog.getByRole('radio', { name: '1080p', exact: true })).toBeChecked();
  console.log('Before: ' + (await dialog.innerText()).replaceAll('\n', ' '));
  // Counts the pictures handed to the encoder.
  await page.evaluate(() => {
    const w = window as unknown as { __pictures: number };
    w.__pictures = 0;
    const encode = VideoEncoder.prototype.encode;
    VideoEncoder.prototype.encode = function (...all) {
      w.__pictures++;
      return encode.apply(this, all);
    };
  });
  await dialog.getByRole('button', { name: 'Export film' }).click();
  await saveWindow(join(folder, 'Fifteen minutes.mp4'));
  await expect.poll(() => parts().length, { timeout: 120_000 }).toBe(1);
  const from = Date.now();
  const saved = dialog.getByText(/is saved, with its captions beside it\./);
  const onDisk = () => {
    const [part] = parts();
    if (!part) return null;
    const file = openSync(join(folder, part), 'r');
    try {
      return Math.round(fstatSync(file).size / 1e6);
    } finally {
      closeSync(file);
    }
  };
  for (;;) {
    if (await saved.isVisible()) break;
    const minutes = Math.round((Date.now() - from) / 60_000);
    const pictures = await page.evaluate(
      () => (window as unknown as { __pictures: number }).__pictures,
    );
    console.log(`${minutes} min: ${onDisk()} MB on the disk, ${pictures} pictures.`);
    expect(minutes, 'took too long').toBeLessThan(338);
    // Still being made, or it has stopped and says why.
    const going = await dialog.getByRole('button', { name: 'Stop export' }).isVisible();
    if (!going && !(await saved.isVisible()))
      throw new Error(`It stopped: ${await dialog.innerText()}`);
    await new Promise((r) => setTimeout(r, 120_000));
  }
  console.log(`Made in ${Math.round((Date.now() - from) / 60_000)} minutes.`);
  expect(readdirSync(folder).sort()).toEqual([
    'Fifteen minutes.mp4',
    'Fifteen minutes.srt',
    'Fifteen minutes.vtt',
  ]);
  cpSync(folder, process.env.LONG_OUT!, { recursive: true });
  // Is the memory let go? Left alone first, then with what's no longer used cleared at once.
  const now = () => new Date().toTimeString().slice(0, 8);
  console.log(`After: left alone from ${now()}`);
  await page.waitForTimeout(3 * 60_000);
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('HeapProfiler.collectGarbage');
  console.log(`After: cleared at ${now()}`);
  await page.waitForTimeout(60_000);
});
