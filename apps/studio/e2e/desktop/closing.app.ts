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

/** The ways a person closes a window, as Windows sends each one. */
const WAYS = {
  // The X, and Close window on the taskbar.
  'the X': '[W]::PostMessage($h, 0x0112, [IntPtr]0xF060, [IntPtr]0) | Out-Null',
  // Real keys, and only if the app is in front: they go to whichever window is.
  'Alt+F4': `
    [W]::SetForegroundWindow($h) | Out-Null
    if ([W]::GetForegroundWindow() -ne $h) { throw 'The app is not in front.' }
    [W]::keybd_event(0x12, 0, 0, [UIntPtr]::Zero); [W]::keybd_event(0x73, 0, 0, [UIntPtr]::Zero)
    [W]::keybd_event(0x73, 0, 2, [UIntPtr]::Zero); [W]::keybd_event(0x12, 0, 2, [UIntPtr]::Zero)`,
  // Task Manager's End task, and installers that ask an app to close.
  'a close from outside': '[W]::PostMessage($h, 0x0010, [IntPtr]0, [IntPtr]0) | Out-Null',
} as const;
type Way = keyof typeof WAYS;

let app: ChildProcess | undefined;
let browser: Browser | undefined;

/**
 * Gets ready to close the app, and gives the function that does it. PowerShell takes seconds to
 * start, and the studio saves 1.5 seconds after a change, so it has to be waiting already.
 */
async function closer(way: Way): Promise<() => Promise<void>> {
  const script = `
    $ErrorActionPreference = 'Stop'
    Add-Type -Name W -Namespace '' -MemberDefinition '
      [DllImport("user32.dll")] public static extern bool PostMessage(IntPtr h, uint m, IntPtr w, IntPtr l);
      [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
      [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
      [DllImport("user32.dll")] public static extern void keybd_event(byte k, byte s, uint f, UIntPtr e);'
    $h = (Get-Process -Id ${app!.pid}).MainWindowHandle
    if ($h -eq 0) { throw 'The app has no window.' }
    [Console]::Out.WriteLine('ready')
    [Console]::In.ReadLine() | Out-Null
    ${WAYS[way]}
    [Console]::Out.WriteLine('sent')`;
  const shell = spawn('powershell', ['-NoProfile', '-Command', script]);
  let said = '';
  shell.stdout.on('data', (d) => (said += d));
  shell.stderr.on('data', (d) => (said += d));
  const ended = new Promise((done) => shell.on('exit', done));
  const hear = (word: string) =>
    expect.poll(() => said, { message: `closing by ${way}`, timeout: 30_000 }).toContain(word);
  await hear('ready');
  return async () => {
    shell.stdin.write('\n');
    await hear('sent');
    await ended;
  };
}

/**
 * Ends the session as Windows does, but for this app alone: a real sign-out would end the test too.
 * Every window the app has is asked, then told. `restartManager` is Windows' own code for it, which
 * installers use.
 */
const SESSION = `
  $ErrorActionPreference = 'Stop'
  Add-Type -TypeDefinition '
    using System; using System.Collections.Generic; using System.Diagnostics; using System.Text;
    using System.Runtime.InteropServices;
    public static class S {
      delegate bool Each(IntPtr h, IntPtr p);
      [DllImport("user32.dll")] static extern bool EnumWindows(Each e, IntPtr p);
      [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint p);
      [DllImport("user32.dll")] static extern IntPtr SendMessageTimeout(IntPtr h, uint m, IntPtr w, IntPtr l, uint f, uint t, out IntPtr r);
      [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern bool ShutdownBlockReasonQuery(IntPtr h, StringBuilder b, ref uint n);
      [StructLayout(LayoutKind.Sequential)] struct Unique { public uint Id; public uint Low; public uint High; }
      [DllImport("rstrtmgr.dll", CharSet = CharSet.Unicode)] static extern int RmStartSession(out uint s, int f, StringBuilder key);
      [DllImport("rstrtmgr.dll", CharSet = CharSet.Unicode)] static extern int RmRegisterResources(uint s, uint files, string[] f, uint apps, [In] Unique[] a, uint services, string[] v);
      [DllImport("rstrtmgr.dll")] static extern int RmShutdown(uint s, uint f, IntPtr progress);
      [DllImport("rstrtmgr.dll")] static extern int RmEndSession(uint s);
      public static List<IntPtr> Of(uint id) {
        var all = new List<IntPtr>();
        EnumWindows((h, p) => { uint o; GetWindowThreadProcessId(h, out o); if (o == id) all.Add(h); return true; }, IntPtr.Zero);
        return all;
      }
      static bool Tell(IntPtr h, uint m, bool w, out long r) {
        IntPtr got;
        var ok = SendMessageTimeout(h, m, (IntPtr)(w ? 1 : 0), (IntPtr)0x80000000L, 0, 20000, out got) != IntPtr.Zero;
        r = got.ToInt64();
        return ok;
      }
      public static string End(uint id) {
        var windows = Of(id); long r; var may = true; var clock = Stopwatch.StartNew();
        foreach (var h in windows) if (Tell(h, 0x0011, false, out r) && r == 0) may = false;
        var took = clock.ElapsedMilliseconds;
        foreach (var h in windows) Tell(h, 0x0016, may, out r);
        return (may ? "yes" : "no") + " after " + took + " ms";
      }
      public static string Ask(uint id) {
        long r; var no = false; var clock = Stopwatch.StartNew(); var why = "";
        foreach (var h in Of(id)) {
          if (Tell(h, 0x0011, false, out r) && r == 0) no = true;
          uint n = 256; var b = new StringBuilder(256);
          if (ShutdownBlockReasonQuery(h, b, ref n)) why += b;
        }
        return (no ? "no" : "yes") + " after " + clock.ElapsedMilliseconds + " ms, because: " + why;
      }
      public static string RestartManager(int id) {
        var t = Process.GetProcessById(id).StartTime.ToFileTimeUtc(); uint s;
        var a = new[] { new Unique { Id = (uint)id, Low = (uint)(t & 0xFFFFFFFF), High = (uint)(t >> 32) } };
        var c = RmStartSession(out s, 0, new StringBuilder(64)); if (c != 0) return "start " + c;
        c = RmRegisterResources(s, 0, null, 1, a, 0, null); if (c != 0) return "register " + c;
        c = RmShutdown(s, 0, IntPtr.Zero); RmEndSession(s);
        return c == 0 ? "yes" : "no: " + c;
      }
    }'
`;

/** Gets ready to end the session, and gives the function that does it and says how it went. */
async function session(call: 'End' | 'Ask' | 'RestartManager'): Promise<() => Promise<string>> {
  const script = `${SESSION}
    $ProgressPreference = 'SilentlyContinue'
    [Console]::OutputEncoding = New-Object System.Text.UTF8Encoding $false
    [Console]::Out.WriteLine('ready')
    [Console]::In.ReadLine() | Out-Null
    [Console]::Out.WriteLine('answer: ' + [S]::${call}(${app!.pid}))`;
  const encoded = Buffer.from(script, 'utf16le').toString('base64');
  const shell = spawn('powershell', ['-NoProfile', '-EncodedCommand', encoded]);
  let said = '';
  shell.stdout.on('data', (d) => (said += d));
  shell.stderr.on('data', (d) => (said += d));
  const ended = new Promise((done) => shell.on('exit', done));
  await expect.poll(() => said, { timeout: 60_000 }).toContain('ready');
  return async () => {
    shell.stdin.write('\n');
    await ended;
    expect(said).toContain('answer: ');
    // One line: PowerShell adds words of its own after it.
    return said
      .slice(said.indexOf('answer: ') + 8)
      .split(/\r?\n/)[0]!
      .trim();
  };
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
    await page.getByRole('row', { name: 'New film' }).click();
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

// Short, so that one close that hangs doesn't hide the others.
test.describe.configure({ timeout: 120_000 });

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
    const close = await closer(way);
    await logline.fill(words);
    // Not saved yet, or this test shows nothing.
    expect(onDisk(words)).toBe(false);
    await close();
    await expect.poll(closed, { timeout: 30_000 }).toBe(true);
    expect(onDisk(words)).toBe(true);
  });
}

for (const [how, call] of [
  ['Windows signing out', 'End'],
  ['an installer, through Restart Manager', 'RestartManager'],
] as const) {
  test(`Ended by ${how} straight after a change, the app has saved it`, async () => {
    const { logline } = await openFilm();
    const words = `Changed then ended by ${call} ${Date.now()}`;
    const end = await session(call);
    await logline.fill(words);
    expect(onDisk(words)).toBe(false);
    expect(await end()).toMatch(/^yes/);
    await expect.poll(closed, { timeout: 30_000 }).toBe(true);
    expect(onDisk(words)).toBe(true);
  });
}

test('A sign-out that is called off leaves the app open, and it still closes', async () => {
  const { logline } = await openFilm();
  const words = `Changed before a sign-out called off ${Date.now()}`;
  const ask = await session('Ask');
  await logline.fill(words);
  expect(await ask()).toMatch(/^yes after \d+ ms, because:$/);
  expect(onDisk(words)).toBe(true);
  expect(closed()).toBe(false);
  const more = `And changed after it ${Date.now()}`;
  const close = await closer('the X');
  await logline.fill(more);
  await close();
  await expect.poll(closed, { timeout: 30_000 }).toBe(true);
  expect(onDisk(more)).toBe(true);
});

/** Windows' answer to a sign-out it was refused: how long it took, and what Windows shows. */
function refused(answer: string) {
  const [, ms, why] = /^no after (\d+) ms, because: (.+)$/.exec(answer) ?? [];
  expect(why, answer).toBe('You have a film that isn’t saved yet.');
  expect(Number(ms), answer).toBeLessThan(5_000);
}

test('When a save has failed, a sign-out is told why, and the app asks', async () => {
  const { page, logline } = await openFilm();
  allowSaving(false);
  const words = `Never saved, then signed out ${Date.now()}`;
  await logline.fill(words);
  await expect(page.getByText(/couldn.t save your film/).first()).toBeVisible({ timeout: 30_000 });
  refused(await (await session('Ask'))());
  expect(closed()).toBe(false);
  const question = page.getByRole('dialog', { name: 'Your film isn’t saved' });
  await question.getByRole('button', { name: 'Go back to my film' }).click();
  await expect(logline).toHaveValue(words);
});

test('When the page has stopped, a sign-out is still answered in time', async () => {
  const { page } = await openFilm();
  const ask = await session('Ask');
  page
    .evaluate(() => {
      for (;;);
    })
    .catch(() => {});
  await new Promise((r) => setTimeout(r, 500));
  refused(await ask());
});

// AUTOSAVE_AFTER_MS in useSaving.ts is 1,500. Whether a close lands before, during or after the save
// is chance, so this tries both sides of it.
for (const after of [1_300, 1_450, 1_500, 1_550, 1_600, 1_750]) {
  test(`Closed as an autosave runs, ${after} ms after a change, the app has saved it`, async () => {
    const { page, logline } = await openFilm();
    const words = `Closed during a save ${Date.now()}`;
    const close = await closer('the X');
    await logline.fill(words);
    await page.waitForTimeout(after);
    await close();
    await expect.poll(closed, { timeout: 30_000 }).toBe(true);
    expect(onDisk(words)).toBe(true);
  });
}

test('Closed after a save has failed, the app stays open with the work in it', async () => {
  const { page, logline } = await openFilm();
  allowSaving(false);
  const words = `Never saved ${Date.now()}`;
  await logline.fill(words);
  await expect(page.getByText(/couldn.t save your film/).first()).toBeVisible({ timeout: 30_000 });
  expect(onDisk(words)).toBe(false);
  await (
    await closer('the X')
  )();
  await new Promise((r) => setTimeout(r, 8_000));
  expect(closed()).toBe(false);
  // It asks, over the film, which is as it was.
  const question = page.getByRole('dialog', { name: 'Your film isn’t saved' });
  await question.getByRole('button', { name: 'Go back to my film' }).click();
  await expect(logline).toHaveValue(words);
});
