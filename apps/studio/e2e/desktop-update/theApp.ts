import { spawn, spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, expect, type Browser, type Page } from '@playwright/test';
import { openProduction } from '@storystage/production';
import { release, type Version } from './pretendGitHub.ts';
import { openSettings as openAt } from '../openSettings.ts';

/** ../desktop/tauri.conf.json's DevTools port. */
const PORT = 9223;
const PROGRAM = 'storystage-desktop.exe';
/** Where the app keeps its films and what it knows of updates (spec 05 sections 4.1 and 6.4). */
export const DATA = join(process.env.LOCALAPPDATA ?? '', 'org.storystage.storystage2');
const FILMS = join(DATA, 'classes');
/** The films of a computer with no class list. */
export const DEVICE = join(FILMS, 'pupils', 'device');
const PACKAGE = join(DATA, 'update-download');

export function run(program: string, args: string[], fine = [0]): string {
  const ran = spawnSync(program, args, { encoding: 'utf8' });
  if (ran.error || !fine.includes(ran.status ?? -1))
    throw new Error(`${program} ${args.join(' ')}: ${ran.status} ${ran.error ?? ''}${ran.stderr}`);
  return ran.stdout;
}

/** A script that says how far it is, and waits for `go` where it reads a line. */
function powershell(args: string[]) {
  const shell = spawn('powershell', ['-NoProfile', ...args]);
  let said = '';
  for (const from of [shell.stdout, shell.stderr]) {
    from.setEncoding('utf8');
    from.on('data', (text: string) => (said += text));
  }
  return {
    said: () => said,
    go: () => shell.stdin.write('\n'),
    async hear(word: string) {
      const heard = () => said.includes(word) || shell.exitCode !== null;
      await expect.poll(heard, { timeout: 180_000 }).toBe(true);
      if (!said.includes(word)) throw new Error(`PowerShell ended: ${said}`);
    },
  };
}

const UNINSTALL = String.raw`HKCU\Software\Microsoft\Windows\CurrentVersion\Uninstall\StoryStage 2`;

/** The version Windows says is installed for this person, and its folder. */
export function installed(): { version: string; program: string } | null {
  const asked = spawnSync('reg', ['query', UNINSTALL], { encoding: 'utf8' });
  if (asked.status !== 0) return null;
  const value = (name: string) =>
    new RegExp(`^\\s+${name}\\s+REG_SZ\\s+"?(.*?)"?\\s*$`, 'm').exec(asked.stdout)?.[1] ?? '';
  return { version: value('DisplayVersion'), program: join(value('InstallLocation'), PROGRAM) };
}

/** The process id of every copy of the app that's open. */
export const openCopies = (): number[] =>
  [
    ...run('tasklist', ['/FI', `IMAGENAME eq ${PROGRAM}`, '/FO', 'CSV', '/NH']).matchAll(
      /^"[^"]+","(\d+)"/gm,
    ),
  ].map((line) => Number(line[1]));

export function endAll() {
  for (const pid of openCopies()) spawnSync('taskkill', ['/PID', String(pid), '/T', '/F']);
}

export function setup(version: Version, ending: '-setup.exe' | '.msi'): string {
  const name = readdirSync(release(version)).find((file) => file.endsWith(ending));
  if (!name) throw new Error(`v${version} has no ${ending}`);
  return join(release(version), name);
}

let browser: Browser | undefined;

/** Starts a test on `version`, with nothing known of any update. The films stay. */
export async function begin(version: Version) {
  await browser?.close().catch(() => {});
  endAll();
  // A remover that a failed test left open.
  spawnSync('taskkill', ['/IM', 'Un.exe', '/F']);
  await expect.poll(openCopies).toEqual([]);
  if (installed()?.version !== version) run(setup(version, '-setup.exe'), ['/S']);
  expect(installed()?.version).toBe(version);
  if (existsSync(DATA))
    for (const name of readdirSync(DATA).filter((n) => n.startsWith('update')))
      rmSync(join(DATA, name), { recursive: true });
  for (const folder of installerCopies()) rmSync(folder, { recursive: true });
}

const remover = () => join(dirname(installed()!.program), 'uninstall.exe');

/** The remover goes on in a copy of itself, called Un.exe, or Au_.exe in older ones. */
const removed = () =>
  expect
    .poll(
      () => !installed() && !/^"(Un|Un_[A-Z]|Au_)\.exe"/m.test(run('tasklist', ['/FO', 'CSV'])),
      {
        timeout: 120_000,
      },
    )
    .toBe(true);

/** Removes the app without windows, as Windows' own tools can. */
export async function removeSilently() {
  run(remover(), ['/S']);
  await removed();
}

/**
 * Removes the app as a person does, and says what they saw. With a copy `open`, the remover says so,
 * and they close it with its X before they press OK.
 */
export async function removeByHand(how: { tick: boolean; picture: string; open?: Copy }) {
  const { tick, picture, open } = how;
  const script = fileURLToPath(new URL('./remover.ps1', import.meta.url));
  const args = ['-ExecutionPolicy', 'Bypass', '-File', script];
  args.push('-Remover', remover(), '-Picture', picture);
  if (tick) args.push('-Tick');
  if (open) args.push('-Open');
  const shell = powershell(args);
  if (open) {
    await shell.hear('asked');
    await close(open);
    shell.go();
  }
  await shell.hear('{"');
  await removed();
  const said = shell
    .said()
    .split('\n')
    .find((line) => line.startsWith('{'));
  if (!said) throw new Error(shell.said());
  return JSON.parse(said) as { words: string; before: boolean; asked: string | null };
}

/** Runs msiexec as the computer's own account, as a school's management tools do. */
export function msiexecAsSystem(options: string) {
  const script = `
    $ErrorActionPreference = 'Stop'
    $action = New-ScheduledTaskAction -Execute msiexec.exe -Argument '${options}'
    Register-ScheduledTask -TaskName UpdateTest -Action $action -User SYSTEM -Force | Out-Null
    Start-ScheduledTask UpdateTest
    do { Start-Sleep 1 } while ((Get-ScheduledTask UpdateTest).State -in 'Running', 'Queued')
    $result = (Get-ScheduledTaskInfo UpdateTest).LastTaskResult
    Unregister-ScheduledTask UpdateTest -Confirm:$false
    exit $result`;
  run('powershell', ['-NoProfile', '-Command', script]);
}

/** The page of a copy that's open, once it answers. `not`: those of the copies already known. */
export async function page(not: Page[] = []): Promise<Page> {
  const until = Date.now() + 180_000;
  while (Date.now() < until) {
    try {
      if (!not.length) {
        await browser?.close().catch(() => {});
        browser = await chromium.connectOverCDP(`http://127.0.0.1:${PORT}`);
      }
      const found = browser
        ?.contexts()[0]
        ?.pages()
        .find((p) => !not.includes(p));
      if (found) {
        await expect.poll(() => found.url(), { timeout: 60_000 }).toMatch(/^https?:\/\//);
        return found;
      }
    } catch {
      // Not up yet.
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error(`No copy of the app answered on port ${PORT}.`);
}

export interface Copy {
  page: Page;
  pid: number;
}

export const launch = (program = installed()!.program, words: string[] = []) =>
  spawn(program, words, { stdio: 'ignore', detached: true });

export async function start(program?: string, others: Copy[] = []): Promise<Copy> {
  const pid = launch(program).pid!;
  return { pid, page: await page(others.map((copy) => copy.page)) };
}

export const ended = ({ pid }: Copy) => !openCopies().includes(pid);

/**
 * Gets ready to press a window's X, and gives the function that does it: PowerShell takes seconds
 * to start.
 */
export async function theX(pid: number): Promise<() => Promise<void>> {
  const script = `
    $ErrorActionPreference = 'Stop'
    Add-Type -Name W -Namespace '' -MemberDefinition '
      [DllImport("user32.dll")] public static extern bool PostMessage(IntPtr h, uint m, IntPtr w, IntPtr l);'
    $h = (Get-Process -Id ${pid}).MainWindowHandle
    if ($h -eq 0) { throw 'The app has no window.' }
    [Console]::Out.WriteLine('ready')
    [Console]::In.ReadLine() | Out-Null
    [W]::PostMessage($h, 0x0112, [IntPtr]0xF060, [IntPtr]0) | Out-Null
    [Console]::Out.WriteLine('pressed')`;
  const shell = powershell(['-Command', script]);
  await shell.hear('ready');
  return async () => {
    shell.go();
    await shell.hear('pressed');
  };
}

export async function close(copy: Copy) {
  await (
    await theX(copy.pid)
  )();
  await expect.poll(() => ended(copy), { timeout: 60_000 }).toBe(true);
}

/** Every film and backup on the disk, as text. */
const films = () =>
  readdirSync(FILMS, { recursive: true, encoding: 'utf8' })
    .filter((name) => name.endsWith('.storystage'))
    .map((name) => {
      const opened = openProduction(new Uint8Array(readFileSync(join(FILMS, name))));
      return opened.status === 'broken' ? '' : JSON.stringify(opened.production);
    });

export const onDisk = (words: string) =>
  existsSync(FILMS) && films().some((film) => film.includes(words));

export const logline = (page: Page) => page.getByRole('textbox', { name: 'Logline' });

/** From My films to the one film, or straight to it on the first start of all. */
export async function openFilm(page: Page) {
  const film = page.getByRole('button', { name: /^Film: / });
  const list = page.getByRole('heading', { name: 'My films' });
  await expect(film.or(list)).toBeVisible({ timeout: 60_000 });
  if (await list.isVisible())
    await page.getByRole('grid', { name: 'My films' }).getByRole('row').nth(1).click();
  await expect(film).toBeVisible({ timeout: 60_000 });
  await page.getByRole('tab', { name: /Storyboard/ }).click();
  await expect(logline(page)).toBeVisible();
}

export async function openSettings(page: Page) {
  await openAt(page, 'Checks & updates');
  await expect(updates(page)).toBeVisible();
}

/** The notice on My films, or the card in Settings. */
export const updates = (page: Page) => page.getByRole('region', { name: 'Updates' });

/** What the app keeps between starts (`Kept` in flow.rs). */
export interface Kept {
  automatic: boolean;
  on_close: boolean;
  trying: { version: string; tries: number; told: boolean } | null;
  finished: { version: string; bytes: number } | null;
  checked_from: string;
  withdrawn: boolean;
}

export function kept(): Kept | null {
  const file = join(DATA, 'updates.json');
  return existsSync(file) ? (JSON.parse(readFileSync(file, 'utf8')) as Kept) : null;
}

/** How much of a download is on the disk. */
export const arrived = () => statSync(`${PACKAGE}.part`, { throwIfNoEntry: false })?.size ?? 0;

/** What a download has left on the disk. */
export const downloads = () => [PACKAGE, `${PACKAGE}.part`].filter((path) => existsSync(path));

/** The updater's copies of an installer: each is as large as the update. */
export const installerCopies = () =>
  readdirSync(tmpdir())
    .filter((name) => /^StoryStage 2-.*-updater-/.test(name))
    .map((name) => join(tmpdir(), name));
