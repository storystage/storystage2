import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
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

/** Presses Save on the name that's already there. */
const AS_SUGGESTED = 'as suggested';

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
  if ($env:SAVE_AS -ne '${AS_SUGGESTED}') {
    # Typed a letter at a time over what's there: the window doesn't notice a name that's only set.
    Tell $name 0xB1 0 (-1) # EM_SETSEL
    foreach ($letter in $env:SAVE_AS.ToCharArray()) { Tell $name 0x102 ([int]$letter) } # WM_CHAR
  }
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

test('A film goes where the Save window says, a piece at a time, with its captions', async () => {
  test.setTimeout(240_000);
  const page = await start();

  const cancelled = startFilm(page);
  await saveWindow(null);
  expect(await cancelled).toBe('refused: cancelled');

  const starting = startFilm(page);
  expect(await saveWindow(join(folder, 'Zoë’s film.mp4'))).toMatch(/suggested: Zo.*s film/);
  const { session, free } = await starting;
  expect(session).toMatch(/^[0-9a-f]{32}$/);
  expect(free).toBeGreaterThan(1_000_000);
  expect(parts()).toHaveLength(1);
  // One at a time: no second window.
  expect(await startFilm(page)).toBe('refused: invalid');

  // 60 MB in pieces of 4, as the exporter writes, then its start again.
  const wrote = await page.evaluate(async (session) => {
    const { invoke } = (
      window as unknown as {
        __TAURI_INTERNALS__: { invoke(c: string, a: unknown, o: object): Promise<unknown> };
      }
    ).__TAURI_INTERNALS__;
    const size = 4 * 1024 * 1024;
    const write = (at: number, bytes: Uint8Array) =>
      invoke('picker_film_write', bytes, {
        headers: { 'x-storystage-session': session, 'x-storystage-at': String(at) },
      });
    const from = performance.now();
    for (let n = 0; n < 15; n++) await write(n * size, new Uint8Array(size).fill(n + 1));
    const took = performance.now() - from;
    await write(0, new TextEncoder().encode('start'));
    const gap = await write(16 * size, new Uint8Array(1)).catch((e: unknown) => String(e));
    return { took, gap };
  }, session);
  console.log(`60 MB went to the disk in ${Math.round(wrote.took)} ms.`);
  expect(wrote.gap).toBe('invalid');
  expect(existsSync(join(folder, 'Zoë’s film.mp4'))).toBe(false);

  expect(await ask(page, 'picker_film_finish', 'WEBVTT1', captions(session))).toEqual({
    name: 'Zoë’s film',
    captions: true,
    byPath: false,
  });
  expect(readdirSync(folder).sort()).toEqual([
    'Zoë’s film.mp4',
    'Zoë’s film.srt',
    'Zoë’s film.vtt',
  ]);
  const saved = readFileSync(join(folder, 'Zoë’s film.mp4'));
  expect(saved.length).toBe(60 * 1024 * 1024);
  expect(saved.subarray(0, 6).toString('latin1')).toBe('start\u0001');
  expect([saved[4 * 1024 * 1024 - 1], saved[4 * 1024 * 1024], saved.at(-1)]).toEqual([1, 2, 15]);
  expect(readFileSync(join(folder, 'Zoë’s film.vtt'), 'utf8')).toBe('WEBVTT');
  // Done with: asking for it to be taken away leaves it there.
  await ask(page, 'picker_film_discard', { session });
  expect(readdirSync(folder)).toHaveLength(3);
});

test('The old film stays while a player has it open, and is replaced once it’s closed', async () => {
  test.setTimeout(240_000);
  const place = join(folder, 'Our film.mp4');
  writeFileSync(place, 'the old film');
  const page = await start();
  const starting = startFilm(page);
  await saveWindow(place, true);
  const { session } = await starting;
  await ask(page, 'picker_film_write', 'the new film', {
    'x-storystage-session': session,
    'x-storystage-at': '0',
  });

  const player = spawn('powershell', [
    '-NoProfile',
    '-Command',
    `$f = [IO.File]::Open('${place}', 'Open', 'Read', 'Read'); 'open'; [Console]::In.ReadLine() | Out-Null; $f.Dispose()`,
  ]);
  let said = '';
  player.stdout.on('data', (d) => (said += d));
  await expect.poll(() => said, { timeout: 30_000 }).toContain('open');
  expect(await ask(page, 'picker_film_finish', 'WEBVTT1', captions(session))).toBe(
    'refused: locked',
  );
  expect(readFileSync(place, 'utf8')).toBe('the old film');
  // It waits, and another film can be made meanwhile.
  const second = startFilm(page);
  await saveWindow(join(folder, 'Second.mp4'));
  const { session: other } = await second;
  await ask(page, 'picker_film_discard', { session: other });

  const ended = new Promise((done) => player.on('exit', done));
  player.stdin.end('\n');
  await ended;
  expect(await ask(page, 'picker_film_finish', 'WEBVTT1', captions(session))).toEqual({
    name: 'Our film',
    captions: true,
    byPath: false,
  });
  expect(readFileSync(place, 'utf8')).toBe('the new film');
  expect(parts()).toEqual([]);
});

test('What’s left when StoryStage is ended part-way is gone once it’s open again', async () => {
  test.setTimeout(240_000);
  const page = await start();
  const starting = startFilm(page);
  await saveWindow(join(folder, 'Our film.mp4'));
  const { session } = await starting;
  await ask(page, 'picker_film_write', 'half a film', {
    'x-storystage-session': session,
    'x-storystage-at': '0',
  });
  writeFileSync(join(folder, `.${'0'.repeat(32)}.storystage-part`), 'not one of its own');
  await end();
  expect(parts()).toHaveLength(2);
  await start();
  await expect.poll(parts, { timeout: 30_000 }).toEqual([`.${'0'.repeat(32)}.storystage-part`]);
  expect(readdirSync(folder)).toHaveLength(1);
});

test('Pressed as offered, a file keeps its own ending', async () => {
  test.setTimeout(240_000);
  const page = await start();
  const save = async (name: string, as: string) => {
    const saving = ask(page, 'picker_save', name, {
      'x-storystage-name': encodeURIComponent(name),
    });
    await saveWindow(as);
    expect(await saving, name).toBe(null);
  };
  // The Save window opens where it was last used, so the first name says where.
  await save('Moon walk.storystage', join(folder, 'Moon walk.storystage'));
  const names = [
    'Class models.storystage-models',
    'Moon walk - Alice report.txt',
    'Moon walk.fountain',
    'study-logs-2026-12-31-abc.json',
    'The end.storystage',
  ];
  for (const name of names) await save(name, AS_SUGGESTED);
  // A name typed without an ending gets the one it was offered with.
  await save('Moon walk.fountain', join(folder, 'My script'));
  await save('Moon walk.fountain', join(folder, 'Another.txt'));
  await save('Moon walk.fountain', join(folder, 'Another.doc.old'));
  await save('The end.storystage', join(folder, 'Another film.txt'));
  const found = spawnSync(
    'powershell',
    [
      '-NoProfile',
      '-Command',
      "Get-ChildItem $HOME -Recurse -File -ErrorAction SilentlyContinue | Where-Object { $_.Name -match '^(Class models|Moon walk|study-logs-2026-12-31|The end|My script)' } | ForEach-Object { 'SAVED: ' + $_.Name + '  in ' + $_.Directory.Name }",
    ],
    { encoding: 'utf8' },
  );
  console.log(found.stdout, readdirSync(folder));
  expect(names.length).toBe(5);
  expect(readFileSync(join(folder, 'Moon walk.storystage'), 'utf8')).toBe('Moon walk.storystage');
});
