import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import {
  existsSync,
  writeFileSync,
  readSync,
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

const STICK = process.env.STICK!;
const EXFAT = process.env.EXFAT!;
const SMALL = process.env.SMALL!;
const PULLED = process.env.PULLED!;
const SHARE = process.env.SHARE!;
const MB = 1024 * 1024;

const shell = (command: string) => {
  const ran = spawnSync('powershell', ['-NoProfile', '-Command', command], { encoding: 'utf8' });
  console.log(`${command}: ${ran.status} ${ran.stdout}${ran.stderr}`.trim());
  expect(ran.status).toBe(0);
};

/** A folder of its own on that disk, which the tests' own helpers then look in. */
const use = (root: string) => {
  folder = mkdtempSync(join(root, 'film-'));
};

/** Writes pieces of 4 MB from `at` to `end`. What stopped it, or how long it took. */
const pieces = (page: Page, session: string, at: number, end: number) =>
  page.evaluate(
    async ([session, at, end]) => {
      const { invoke } = (
        window as unknown as {
          __TAURI_INTERNALS__: { invoke(c: string, a: unknown, o: object): Promise<unknown> };
        }
      ).__TAURI_INTERNALS__;
      const size = 4 * 1024 * 1024;
      const from = performance.now();
      let worst = 0;
      for (let to = at; to < end; to += size) {
        const began = performance.now();
        const bytes = new Uint8Array(Math.min(size, end - to)).fill((to / size) % 251);
        try {
          await invoke('picker_film_write', bytes, {
            headers: { 'x-storystage-session': session, 'x-storystage-at': String(to) },
          });
        } catch (e) {
          return { stopped: String(e), at: to, ms: performance.now() - began, worst };
        }
        worst = Math.max(worst, performance.now() - began);
      }
      return { stopped: '', at: end, ms: performance.now() - from, worst };
    },
    [session, at, end] as const,
  );

async function begin(page: Page, name: string, replace = false) {
  const starting = startFilm(page);
  await saveWindow(join(folder, name), replace);
  const started = await starting;
  expect(started.session, JSON.stringify(started)).toMatch(/^[0-9a-f]{32}$/);
  console.log(`${name}: ${Math.round(started.free / MB)} MB free there`);
  return started.session;
}

for (const [what, root] of [
  ['a USB stick’s FAT32', STICK],
  ['a USB stick’s exFAT', EXFAT],
  ['a network folder', SHARE],
] as const)
  test(`On ${what}: a film goes there, replaces another, and is taken away when stopped`, async () => {
    test.setTimeout(6 * 60_000);
    use(root);
    const page = await start();
    for (const again of [false, true]) {
      const session = await begin(page, 'Our film.mp4', again);
      const size = (again ? 30 : 60) * MB;
      const wrote = await pieces(page, session, 0, size);
      console.log(
        `${size / MB} MB in ${Math.round(wrote.ms)} ms, the slowest piece ${Math.round(wrote.worst)}`,
      );
      expect(wrote.stopped).toBe('');
      const done = await ask(page, 'picker_film_finish', 'WEBVTT1', captions(session));
      console.log(JSON.stringify(done));
      expect(done).toMatchObject({ name: 'Our film', captions: true });
      expect(readdirSync(folder).sort()).toEqual(['Our film.mp4', 'Our film.srt', 'Our film.vtt']);
      const saved = readFileSync(join(folder, 'Our film.mp4'));
      expect(saved.length).toBe(size);
      for (let n = 0; n * 4 * MB < size; n++) expect(saved[n * 4 * MB + 5]).toBe(n);
    }
    const session = await begin(page, 'Another.mp4');
    await pieces(page, session, 0, 8 * MB);
    expect(parts()).toHaveLength(1);
    await ask(page, 'picker_film_discard', { session });
    expect(readdirSync(folder)).toHaveLength(3);
  });

test('The largest film a USB stick can hold goes onto one, and not a byte more', async () => {
  test.setTimeout(25 * 60_000);
  use(STICK);
  const page = await start();
  const session = await begin(page, 'Largest.mp4');
  const most = 4096 * MB - 1;
  const wrote = await pieces(page, session, 0, most);
  console.log(
    `4 GB less a byte in ${Math.round(wrote.ms / 1000)} s, the slowest piece ${Math.round(wrote.worst)} ms`,
  );
  expect(wrote.stopped).toBe('');
  expect((await pieces(page, session, most, most + 1)).stopped).toBe('too_big');
  const from = Date.now();
  expect(await ask(page, 'picker_film_finish', 'WEBVTT1', captions(session))).toMatchObject({
    name: 'Largest',
    captions: true,
  });
  console.log(`put in its place in ${Date.now() - from} ms`);
  expect(readdirSync(folder).sort()).toEqual(['Largest.mp4', 'Largest.srt', 'Largest.vtt']);
  const file = openSync(join(folder, 'Largest.mp4'), 'r');
  try {
    expect(fstatSync(file).size).toBe(most);
    const one = new Uint8Array(1);
    for (let n = 0; n < 1024; n++) {
      readSync(file, one, 0, 1, n * 4 * MB + 9);
      expect(one[0]).toBe(n % 251);
    }
  } finally {
    closeSync(file);
  }
});

test('A disk that fills up part-way says it’s full, and nothing is left on it', async () => {
  test.setTimeout(6 * 60_000);
  use(SMALL);
  const page = await start();
  const session = await begin(page, 'Too much.mp4');
  const wrote = await pieces(page, session, 0, 400 * MB);
  console.log(`stopped at ${wrote.at / MB} MB: ${wrote.stopped}`);
  expect(wrote.stopped).toBe('full');
  await ask(page, 'picker_film_discard', { session });
  expect(readdirSync(folder)).toEqual([]);
  // There's room again, and another film can start.
  const next = await begin(page, 'Small.mp4');
  expect((await pieces(page, next, 0, 8 * MB)).stopped).toBe('');
  expect(await ask(page, 'picker_film_finish', 'WEBVTT1', captions(next))).toMatchObject({
    name: 'Small',
  });
});

test('A stick pulled out part-way stops the film, and its part goes when it’s back', async () => {
  test.setTimeout(10 * 60_000);
  use(PULLED);
  let page = await start();
  const session = await begin(page, 'Pulled.mp4');
  expect((await pieces(page, session, 0, 20 * MB)).stopped).toBe('');
  const [part] = parts();
  shell(`Dismount-DiskImage -ImagePath '${process.env.PULLED_IMAGE}' | Out-Null`);
  expect(existsSync(folder)).toBe(false);
  const wrote = await pieces(page, session, 20 * MB, 200 * MB);
  console.log(
    `after it was pulled out, at ${wrote.at / MB} MB: ${wrote.stopped} in ${Math.round(wrote.ms)} ms`,
  );
  const finished = await ask(page, 'picker_film_finish', 'WEBVTT1', captions(session));
  console.log(`finish: ${JSON.stringify(finished)}`);
  expect(String(finished)).toMatch(/^refused: /);
  await ask(page, 'picker_film_discard', { session });
  await end();
  // Opened without the stick, then with it.
  page = await start();
  await page.waitForTimeout(5000);
  await end();
  shell(`Mount-DiskImage -ImagePath '${process.env.PULLED_IMAGE}' | Out-Null`);
  await expect.poll(() => existsSync(folder), { timeout: 60_000 }).toBe(true);
  console.log(`back, with ${JSON.stringify(readdirSync(folder))}; the part was ${part}`);
  page = await start();
  await expect.poll(() => readdirSync(folder), { timeout: 60_000 }).toEqual([]);
});

/** Opens the short film's Export film, ready to press. */
async function exportDialog(page: Page) {
  await openFromFile(page, process.env.SHORT_FILM!, 'Short export');
  await page.getByRole('tab', { name: /Screening room/ }).click();
  await page.getByRole('button', { name: 'Export film' }).click();
  const dialog = page.getByRole('dialog', { name: 'Export film' });
  await expect(dialog.getByText('Checking the film against its storyboard…')).toHaveCount(0, {
    timeout: 300_000,
  });
  return dialog;
}

for (const [what, root] of [
  ['a USB stick', STICK],
  ['a network folder', SHARE],
] as const)
  test(`A real film is exported to ${what}`, async () => {
    test.setTimeout(30 * 60_000);
    use(root);
    const page = await start();
    const dialog = await exportDialog(page);
    await dialog.getByRole('button', { name: 'Export film' }).click();
    await saveWindow(join(folder, 'Short export.mp4'));
    await expect.poll(() => parts().length, { timeout: 60_000 }).toBe(1);
    await expect(dialog.getByText(/is saved, with its captions beside it\./)).toBeVisible({
      timeout: 25 * 60_000,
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
    const pictures = (await video.computePacketStats()).packetCount;
    console.log(`${pictures} pictures, ${(await input.computeDuration()).toFixed(1)} s`);
    expect(pictures).toBe(Math.round((await video.computeDuration()) * 30));
  });

test('A real export says so where there’s little room, and when its stick is pulled out', async () => {
  test.setTimeout(20 * 60_000);
  use(SMALL);
  const page = await start();
  const dialog = await exportDialog(page);
  const words = async () => (await dialog.innerText()).replaceAll('\n', ' ');
  writeFileSync(
    join(SMALL, 'filler.bin'),
    new Uint8Array(process.env.FILLER ? Number(process.env.FILLER) * MB : 0),
  );
  await dialog.getByRole('button', { name: 'Export film' }).click();
  await saveWindow(join(folder, 'Short export.mp4'));
  await page.waitForTimeout(8000);
  console.log('Little room: ' + (await words()));
  expect(readdirSync(folder)).toEqual([]);
  rmSync(join(SMALL, 'filler.bin'));

  use(PULLED);
  await dialog
    .getByRole('button', { name: /Export film|Try again|Export again/ })
    .first()
    .click();
  await saveWindow(join(folder, 'Short export.mp4'));
  await expect.poll(() => parts().length, { timeout: 60_000 }).toBe(1);
  await page.waitForTimeout(20_000);
  shell(`Dismount-DiskImage -ImagePath '${process.env.PULLED_IMAGE}' | Out-Null`);
  const from = Date.now();
  await expect(dialog.getByRole('button', { name: 'Stop export' })).toHaveCount(0, {
    timeout: 10 * 60_000,
  });
  console.log(
    `Pulled out, and it stopped after ${Math.round((Date.now() - from) / 1000)} s: ${await words()}`,
  );
  shell(`Mount-DiskImage -ImagePath '${process.env.PULLED_IMAGE}' | Out-Null`);
  await expect.poll(() => existsSync(folder), { timeout: 60_000 }).toBe(true);
  console.log(`back, with ${JSON.stringify(readdirSync(folder))}`);
});
