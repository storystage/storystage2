import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { chromium, expect, test, type Browser, type Page } from '@playwright/test';
import { settingsTab } from '../openSettings.ts';

// What Settings says when this device's settings aren't all in force (spec 05, section 3.9), in the
// real app with real settings files: who owns one decides whether it's the school's. The browser
// tests are given the answer instead.
//
// The app is the test build, as for m5-desktop.app.ts (README.md here). These run only on GitHub,
// as the settings file is for every account on the PC.

const PORT = 9223;
const APP =
  process.env.STORYSTAGE_APP ??
  resolve(import.meta.dirname, '../../../desktop/src-tauri/target/debug/storystage-desktop.exe');
/** The school's settings file (spec 05 section 3). */
const SETTINGS = 'C:\\ProgramData\\StoryStage';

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
function settings(lines: readonly string[], owner: 'administrators' | 'learner') {
  if (!process.env.GITHUB_ACTIONS) throw new Error('Only on GitHub: this is for the whole PC.');
  if (!madeSettings && existsSync(SETTINGS)) throw new Error(`${SETTINGS} is there already.`);
  madeSettings = true;
  // Git's bash, which starts this on GitHub, changes who owns what's made, so it's said here.
  const sid = owner === 'administrators' ? "'*S-1-5-32-544'" : '$env:USERNAME';
  const text = lines.map((line) => `'${line}'`).join(',');
  powershell(
    `New-Item -ItemType Directory -Force '${SETTINGS}' | Out-Null; ` +
      `[IO.File]::WriteAllLines('${SETTINGS}\\policy.properties', [string[]]@(${text})); ` +
      `icacls '${SETTINGS}' /setowner ${sid} /T | Out-Null; ` +
      `if ($LASTEXITCODE) { throw 'The owner was not set.' }`,
  );
}

/** Settings, once it's there. */
async function openSettings(): Promise<Page> {
  const page = await start();
  const button = page.getByRole('button', { name: 'Settings', exact: true }).first();
  // Once there are films, the app opens on My films, which has no Settings.
  const list = page.getByRole('heading', { name: 'My films' });
  await expect(button.or(list)).toBeVisible({ timeout: 90_000 });
  if (await list.isVisible())
    await page
      .getByRole('row')
      .filter({ hasNotText: /^New film or interactive experience$/ })
      .first()
      .click();
  await button.click({ timeout: 90_000 });
  await settingsTab(page, 'Class set-up');
  await expect(page.getByRole('heading', { name: 'Pupils and folders' })).toBeVisible();
  return page;
}

const UNREAD = 'This device’s settings for StoryStage can’t be read';
const DEVICE = 'An administrator didn’t make the settings file on this device';
const SCHOOL = 'Some of your school’s settings aren’t in use';
const card = (page: Page, title: string) => page.getByRole('region', { name: title });
const anyCard = (page: Page) =>
  page.getByRole('heading', { name: new RegExp([UNREAD, DEVICE, SCHOOL].join('|')) });

test.skip(!process.env.GITHUB_ACTIONS, 'It would change the settings of the whole PC.');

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

test('With no settings file, or a school’s with nothing wrong, Settings has no such card', async () => {
  let page = await openSettings();
  await expect(anyCard(page)).toHaveCount(0);
  await stop();
  settings(['prompter.enabled=false'], 'administrators');
  page = await openSettings();
  await expect(anyCard(page)).toHaveCount(0);
  await settingsTab(page, 'The Prompter');
  await expect(page.getByText('The Prompter is switched off by your school.')).toBeVisible();
});

test('A settings file that can’t be read is said to be, and the school isn’t named', async () => {
  settings(['editor.locked=true', 'prompter.enabled false'], 'administrators');
  const page = await openSettings();
  const says = card(page, UNREAD);
  await expect(says).toBeInViewport();
  await expect(says).toContainText('Line 2: there is no equals sign.');
  await expect(says).toContainText('None');
  await expect(says.getByRole('listitem')).toHaveCount(0);
  await settingsTab(page, 'The Prompter');
  await expect(page.getByText('The Prompter is off on this device.')).toBeVisible();
  await expect(page.locator('body')).not.toContainText(/your school/i);
});

test('A file no administrator made is said to be, with what’s used from it', async () => {
  settings(['prompter.enabled=false', 'study.enabled=true', 'editor.locked=true'], 'learner');
  const page = await openSettings();
  const says = card(page, DEVICE);
  await expect(says).toBeInViewport();
  await expect(says.getByRole('listitem')).toHaveText(['prompter.enabled', 'editor.locked']);
  await expect(says).toContainText('settings that allow more are ignored');
  await settingsTab(page, 'The Prompter');
  await expect(page.getByText('The Prompter is off on this device.')).toBeVisible();
  await expect(page.locator('body')).not.toContainText(/your school/i);
  // The problem report follows the same rule.
  await settingsTab(page, 'Checks & updates');
  await page.getByRole('button', { name: 'Make the report' }).click();
  const report = page.getByLabel('Problem report', { exact: true });
  // It runs its eight checks first.
  await expect(report).toContainText('Settings in use: prompter.enabled, editor.locked', {
    timeout: 120_000,
  });
  await expect(report).not.toContainText('The school set:');
});

test('One that only turns things off still shows the card, with nothing wrong to say', async () => {
  settings(['prompter.enabled=false'], 'learner');
  const page = await openSettings();
  const says = card(page, DEVICE);
  await expect(says.getByRole('listitem')).toHaveText(['prompter.enabled']);
  await expect(says.getByRole('heading', { name: 'What’s wrong' })).toHaveCount(0);
});

test('A misspelt name in a school’s own file is said, and the rest are in use', async () => {
  settings(['speech.dictaton=false', 'prompter.enabled=false'], 'administrators');
  const page = await openSettings();
  const says = card(page, SCHOOL);
  await expect(says).toBeInViewport();
  await expect(says).toContainText('Line 1: unknown setting, ignored.');
  await expect(says.getByRole('listitem')).toHaveText(['prompter.enabled']);
  await settingsTab(page, 'The Prompter');
  await expect(page.getByText('The Prompter is switched off by your school.')).toBeVisible();
});
