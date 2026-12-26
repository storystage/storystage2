import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { manifestOf } from './pretendGitHub.ts';
import {
  DOWNLOADED,
  download,
  filmIsWhole,
  github,
  INSTALLED,
  lastWords,
  NEW,
  press,
  says,
  prepare,
  write,
} from './steps.ts';
import {
  begin,
  close,
  downloads,
  endAll,
  installed,
  installerCopies,
  kept,
  msiexecAsSystem,
  onDisk,
  openCopies,
  openFilm,
  openSettings,
  run,
  setup,
  start,
  updates,
} from './theApp.ts';

// Updates that install as the window closes, and copies that someone else looks after.

prepare();

test('Update when I close installs as the window closes, and leaves the app closed', async () => {
  await begin('0.0.1');
  const app = await start();
  await download(app.page);
  await press(app.page, 'Update when I close');
  await expect(says(app.page, 'StoryStage will update to 0.0.2 when you close it.')).toBeVisible();
  await openFilm(app.page);
  await write(app.page);
  await close(app);
  expect(onDisk(lastWords())).toBe(true);
  await expect.poll(() => installed()?.version, INSTALLED).toBe('0.0.2');
  await new Promise((r) => setTimeout(r, 20_000));
  expect(openCopies()).toEqual([]);

  const { page } = await start();
  await filmIsWhole(page);
  await openSettings(page);
  await expect(says(page, 'StoryStage is up to date.')).toBeVisible({ timeout: 60_000 });
  expect(kept()).toMatchObject({ trying: null, finished: null, on_close: false });
  await expect.poll(installerCopies, { timeout: 60_000 }).toEqual([]);
  expect(downloads()).toEqual([]);
});

test('With Update automatically on, it comes by itself and installs as the window closes', async () => {
  await begin('0.0.1');
  const app = await start();
  await openFilm(app.page);
  await openSettings(app.page);
  await expect(says(app.page, NEW)).toBeVisible({ timeout: 60_000 });
  await updates(app.page).getByText('Update automatically', { exact: true }).click();
  await expect(says(app.page, 'StoryStage will update to 0.0.2 when you close it.')).toBeVisible(
    DOWNLOADED,
  );
  await close(app);
  await expect.poll(() => installed()?.version, INSTALLED).toBe('0.0.2');
  await filmIsWhole((await start()).page);
  expect(kept()?.automatic).toBe(true);
});

test('A school that holds a version gets that one, with nothing to press', async () => {
  const folder = 'C:\\ProgramData\\StoryStage';
  const policy = join(folder, 'policy.properties');
  await begin('0.0.1');
  // A newer one is on the channel, and isn't for this device.
  const newer = manifestOf('0.0.2');
  github.list('channel-stable', { ...newer, version: '0.0.3' });
  github.list('v0.0.2', newer);
  mkdirSync(folder, { recursive: true });
  writeFileSync(policy, 'update.pin=0.0.2\n');
  // The app goes by a policy only if administrators own it (spec 05 section 3.6).
  for (const path of [folder, policy]) run('icacls', [path, '/setowner', '*S-1-5-32-544']);
  try {
    const app = await start();
    await expect.poll(() => kept()?.finished?.version, DOWNLOADED).toBe('0.0.2');
    await openFilm(app.page);
    await openSettings(app.page);
    await expect(says(app.page, 'Your school keeps this device on version 0.0.2.')).toBeVisible();
    expect(await updates(app.page).getByRole('button').count()).toBe(0);
    await close(app);
    await expect.poll(() => installed()?.version, INSTALLED).toBe('0.0.2');
    const { page } = await start();
    await filmIsWhole(page);
    await openSettings(page);
    await expect(says(page, /^Version 0\.0\.2$/)).toBeVisible();
    // It stays there: the next start has nothing to fetch.
    expect(github.files().filter((name) => name.endsWith('.exe'))).toHaveLength(1);
    expect(kept()).toMatchObject({ trying: null, finished: null });
  } finally {
    rmSync(folder, { recursive: true });
  }
});

// The setup .exe's copy stays, for this one person. By hand on their account, the .msi would go into
// that copy's folder.
test('Installed by a school with the .msi, it never looks', async () => {
  await begin('0.0.1');
  const msi = setup('0.0.1', '.msi');
  msiexecAsSystem(`/i "${msi}" /qn /norestart`);
  try {
    const program = 'C:\\Program Files\\StoryStage 2\\storystage-desktop.exe';
    expect(existsSync(program)).toBe(true);
    const { page } = await start(program);
    await openFilm(page);
    await openSettings(page);
    await expect(
      says(page, 'Whoever installed StoryStage on this device looks after its updates.'),
    ).toBeVisible();
    expect(await updates(page).getByRole('button').count()).toBe(0);
    await page.waitForTimeout(20_000);
    expect(github.asked).toEqual([]);
  } finally {
    endAll();
    msiexecAsSystem(`/x "${msi}" /qn /norestart`);
  }
});
