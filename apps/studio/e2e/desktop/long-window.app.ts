import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import {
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
        await expect(page.getByRole('main').first()).toBeVisible({
          timeout: 90_000,
        });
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
    spawnSync('taskkill', ['/PID', String(app.pid), '/T', '/F'], {
      stdio: 'ignore',
    });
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
          __TAURI_INTERNALS__: {
            invoke(c: string, a: unknown, o: object): Promise<unknown>;
          };
        }
      ).__TAURI_INTERNALS__;
      const body = typeof args === 'string' ? new TextEncoder().encode(args) : args;
      return invoke(command, body, { headers }).catch((e: unknown) => `refused: ${String(e)}`);
    },
    [command, args, headers] as const,
  );

const film = { 'x-storystage-name': encodeURIComponent('Zoë’s film') };
const startFilm = (page: Page) =>
  ask(page, 'picker_film_start', ' ', film) as Promise<{
    session: string;
    free: number;
  }>;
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
        headers: {
          'Tauri-Response': 'ok',
          'Content-Type': 'application/octet-stream',
        },
      });
    };
  }, reply);
  await open(page).click();
  await page.getByRole('menuitem', { name: 'Open a copy…' }).click();
  await expect(open(page)).toHaveText(new RegExp(title), { timeout: 60_000 });
}

/** Asks the page one thing, with nothing left attached: Playwright makes a page think it's in view. */
async function peek<T>(port: number, code: string): Promise<T> {
  const tabs = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()) as {
    type: string;
    webSocketDebuggerUrl: string;
  }[];
  const socket = new WebSocket(tabs.find((t) => t.type === 'page')!.webSocketDebuggerUrl);
  try {
    await new Promise((ok, no) => ((socket.onopen = ok), (socket.onerror = no)));
    const answer = new Promise<string>((ok) => (socket.onmessage = (e) => ok(String(e.data))));
    socket.send(
      JSON.stringify({
        id: 1,
        method: 'Runtime.evaluate',
        params: { expression: code, returnByValue: true },
      }),
    );
    const { result } = JSON.parse(await answer) as {
      result: { result: { value: T } };
    };
    return result.result.value;
  } finally {
    socket.close();
  }
}

function ps(script: string) {
  const ran = spawnSync('powershell', ['-NoProfile', '-Command', script], {
    encoding: 'utf8',
  });
  if (ran.status !== 0) console.log(`PowerShell: ${ran.stdout}${ran.stderr}`);
  return ran.stdout.trim();
}
/** The app's own window, found by its title: minimises it if asked, and says how it stands. */
const appWindow = (minimise: boolean) =>
  ps(`Add-Type -Namespace W -Name U -MemberDefinition '
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern IntPtr FindWindow(string kind, string title);
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr w, int how);
  [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr w);
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();'
  $w = [W.U]::FindWindow([NullString]::Value, 'StoryStage 2'); if ($w -eq 0) { throw 'no window' }
  ${minimise ? '[void][W.U]::ShowWindow($w, 6); Start-Sleep 2' : ''}
  "minimised $([W.U]::IsIconic($w)), in front $([W.U]::GetForegroundWindow() -eq $w)"`);
/** A plain window over the whole screen, until it's ended. */
const cover = () =>
  spawn('powershell', [
    '-NoProfile',
    '-Command',
    "Add-Type -AssemblyName System.Windows.Forms; $f = New-Object Windows.Forms.Form; $f.FormBorderStyle = 'None'; $f.WindowState = 'Maximized'; $f.TopMost = $true; $f.BackColor = 'Navy'; $f.Add_Shown({ $f.Activate() }); [Windows.Forms.Application]::Run($f)",
  ]);
const photograph = (name: string) =>
  ps(
    `Add-Type -AssemblyName System.Windows.Forms, System.Drawing; $b = [Windows.Forms.Screen]::PrimaryScreen.Bounds; $p = New-Object Drawing.Bitmap $b.Width, $b.Height; [Drawing.Graphics]::FromImage($p).CopyFromScreen($b.Location, [Drawing.Point]::Empty, $b.Size); $p.Save('${join(process.env.SEEN!, name)}.png')`,
  );

/** Kept by the page itself: pictures sent to the encoder each minute, when it's hidden, and late timers. */
const WATCH = `(() => {
  const w = window, from = performance.now(), minute = () => Math.floor((performance.now() - from) / 60000);
  const it = (w.__watch = { from: Date.now(), pictures: [], seen: [], late: {}, n: 0, last: 0, gaps: [] });
  const encode = VideoEncoder.prototype.encode;
  VideoEncoder.prototype.encode = function (...a) { const m = minute(), now = performance.now(); if (it.last && now - it.last > 1500) it.gaps.push([Math.round((now - from) / 1000), Math.round(now - it.last), it.n, document.visibilityState]); it.last = now; it.n++; it.pictures[m] = (it.pictures[m] || 0) + 1; return encode.apply(this, a); };
  const tell = () => it.seen.push([Math.round((performance.now() - from) / 1000), document.visibilityState]);
  tell(); document.addEventListener('visibilitychange', tell);
  for (const what of ['freeze', 'resume']) document.addEventListener(what, () => it.seen.push([Math.round((performance.now() - from) / 1000), what]));
  it.beats = [];
  const timer = w.setTimeout.bind(w);
  const beat = () => { const m = minute(); it.beats[m] = (it.beats[m] || 0) + 1; timer(beat, 1000); }; beat();
  w.setTimeout = (f, ms = 0, ...a) => {
    if (typeof f !== 'function') return timer(f, ms, ...a);
    const asked = performance.now(), who = (new Error().stack || '').split('\\n').slice(2, 5).map((l) => l.trim().slice(0, 110)).join(' < ');
    return timer((...b) => { const over = performance.now() - asked - ms; if (over > 400) { const k = ms + ' ms: ' + who; const x = (it.late[k] ||= [0, 0]); x[0]++; x[1] = Math.max(x[1], Math.round(over)); } return f(...b); }, ms, ...a);
  };
  return 'ready';
})()`;

test('An export goes on with the window out of sight', async () => {
  test.setTimeout(100 * 60_000);
  let page: Page | undefined = await start();
  await openFromFile(page, process.env.WINDOW_FILM!, 'The Three Little Pigs');
  await page.getByRole('tab', { name: /Screening room/ }).click();
  await page.getByRole('button', { name: 'Export film' }).click();
  const dialog = page.getByRole('dialog', { name: 'Export film' });
  await expect(dialog.getByText('Checking the film against its storyboard…')).toHaveCount(0, {
    timeout: 15 * 60_000,
  });
  await dialog.getByText('720p', { exact: true }).click();
  console.log(await page.evaluate(WATCH));
  if (process.env.LOCK)
    await page.evaluate(
      () => void navigator.locks.request('storystage-export', () => new Promise(() => undefined)),
    );
  await dialog.getByRole('button', { name: 'Export film' }).click();
  await saveWindow(join(folder, 'Fifteen minutes.mp4'));
  await expect.poll(() => parts().length, { timeout: 120_000 }).toBe(1);
  // Let go of the page, so that it's hidden when its window is.
  await browser!.close();
  browser = undefined;
  page = undefined;
  const began = await peek<number>(PORT, 'window.__watch.from');
  const at = () => ((Date.now() - began) / 60_000).toFixed(1);
  const way = process.env.WAY!;
  const count = () => peek<number>(PORT, 'window.__watch.n');
  await expect.poll(count, { timeout: 15 * 60_000, intervals: [5000] }).toBeGreaterThan(0);
  await new Promise((r) => setTimeout(r, 90_000));
  photograph('before');
  console.log(`${at()} min: before: ${appWindow(false)}, ${await count()} pictures`);
  const over = way === 'covered' ? cover() : undefined;
  await new Promise((r) => setTimeout(r, 5000));
  console.log(`${at()} min: ${way}: ${appWindow(way === 'minimised')}`);
  photograph(way);
  console.log(
    `  ${at()} min, awake: ${ps('powercfg /requests').replaceAll(/\s*\r?\n\s*/g, ' | ')}`,
  );
  for (let n = 1; parts().length && n <= 70; n++) {
    await new Promise((r) => setTimeout(r, 60_000));
    if (n % 5 === 0) console.log(`  ${at()} min: ${appWindow(false)}, ${await count()} pictures`);
  }
  photograph('end');
  console.log(`${at()} min: ${parts().length ? 'not made yet' : 'made'}: ${appWindow(false)}`);
  if (over) spawnSync('taskkill', ['/PID', String(over.pid), '/T', '/F']);
  const seen = await peek<{
    pictures: (number | null)[];
    seen: [number, string][];
    late: Record<string, [number, number]>;
    beats: (number | null)[];
    n: number;
    gaps: [number, number, number, string][];
  }>(PORT, 'window.__watch');
  console.log(
    `Longest waits between pictures (second, ms, picture): ${seen.gaps.map((g) => g.join(' ')).join(', ')}`,
  );
  console.log(`Pictures in all: ${seen.n}`);
  console.log(`Pictures each minute: ${seen.pictures.map((n) => n ?? 0).join(' ')}`);
  console.log(`The page says, by seconds: ${seen.seen.map((s) => s.join(' ')).join(', ')}`);
  console.log(`Its own one-second timer, each minute: ${seen.beats.map((n) => n ?? 0).join(' ')}`);
  for (const [who, [times, most]] of Object.entries(seen.late)
    .sort((a, b) => b[1][0] - a[1][0])
    .slice(0, 12))
    console.log(`Late ${times} times, by ${most} ms at most: ${who}`);
});
