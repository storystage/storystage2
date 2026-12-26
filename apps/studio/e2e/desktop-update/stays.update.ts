import { readFileSync, statSync } from 'node:fs';
import { basename, join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { MADE, manifestOf, type Manifest } from './pretendGitHub.ts';
import {
  DOWNLOADED,
  download,
  filmIsWhole,
  github,
  NEW,
  press,
  READY,
  says,
  prepare,
} from './steps.ts';
import {
  arrived,
  begin,
  downloads,
  ended,
  installed,
  kept,
  run,
  setup,
  start,
  updates,
} from './theApp.ts';

// The app stays on the version it has: a look, a download that's cancelled or lost, and every
// update it must refuse.

prepare();

const UNSAFE = /^The download didn’t pass StoryStage’s safety check/;
const NOT_UPDATED = /^The update didn’t finish, so this is still the version you had\./;

/** Still on the old version, which works, with the last words anyone wrote. */
async function stillWorks(page: Page) {
  expect(installed()?.version).toBe('0.0.1');
  expect(downloads()).toEqual([]);
  await filmIsWhole(page);
}

test('A look asks for one file, and says nothing about the person', async () => {
  await begin('0.0.1');
  const { page } = await start();
  await expect(says(page, NEW)).toBeVisible({ timeout: 60_000 });
  expect(github.files()).toEqual(['channel-stable/latest.json']);
  // GitHub also sees the computer's address on the network, as every site does.
  // A name for the app would be a `user-agent`: the privacy notice says there isn't one.
  const allowed = ['accept', 'accept-encoding', 'connection', 'host', 'referer'];
  for (const { path, headers } of github.asked) {
    expect(path).not.toContain('?');
    expect(Object.keys(headers).filter((name) => !allowed.includes(name))).toEqual([]);
    // Only GitHub's own address, where it sent the app on from.
    expect(headers.referer ?? 'https://github.com/').toMatch(/^https:\/\/github\.com\//);
  }
  // Nothing comes until someone asks for it.
  await page.waitForTimeout(5_000);
  expect(github.files()).toHaveLength(1);
  expect(downloads()).toEqual([]);
});

// Whether Cancel or the last of the download comes first is chance, so this tries both sides.
for (const after of [null, 0, 50, 200, 600]) {
  const when = after === null ? 'half-way' : `${after} ms after the last piece`;
  test(`Cancelled ${when}, the download goes and can be started again`, async () => {
    await begin('0.0.1');
    const letGo = github.holdBack(after === null ? 'half' : 'end');
    const { page } = await start();
    await expect(says(page, NEW)).toBeVisible({ timeout: 60_000 });
    await press(page, 'Download');
    await expect(updates(page).getByText(/^\d+ MB of \d+ MB$/)).toBeVisible();
    await expect.poll(() => shown(page), DOWNLOADED).toBeGreaterThan(0.1);
    // Until all that's coming has come.
    const nearly = () => arrived() >= github.held - 2 * 1024 * 1024;
    await expect.poll(nearly, DOWNLOADED).toBe(true);
    if (after === null) {
      await press(page, 'Cancel');
    } else {
      const cancel = updates(page).getByRole('button', { name: 'Cancel' });
      letGo();
      await page.waitForTimeout(after);
      await cancel.click({ timeout: 2_000 }).catch(() => {});
    }
    const settled = says(page, NEW).or(says(page, READY));
    await expect(settled).toBeVisible({ timeout: 60_000 });
    // It stays so: nothing that was still under way changes it.
    await page.waitForTimeout(3_000);
    const ready = await says(page, READY).isVisible();
    console.log(`Cancelled ${when}: ${ready ? 'too late, the update is ready' : 'cancelled'}`);
    if (after === null) expect(ready).toBe(false);
    expect(kept()?.finished?.version).toBe(ready ? '0.0.2' : undefined);
    expect(downloads()).toHaveLength(ready ? 1 : 0);
    letGo();
    if (!ready) await download(page);
    expect(installed()?.version).toBe('0.0.1');
  });
}

/** How much of the download has come, from 0 to 1, as the app shows it. */
const shown = (page: Page) =>
  updates(page)
    .getByRole('progressbar')
    .evaluate((bar: HTMLProgressElement) => bar.value / bar.max);

test('The connection is lost half-way: it says so, and trying again works', async () => {
  await begin('0.0.1');
  github.withTrouble({ cut: true });
  const { page } = await start();
  await expect(says(page, NEW)).toBeVisible({ timeout: 60_000 });
  await press(page, 'Download');
  await expect(says(page, /^The download stopped\./)).toBeVisible(DOWNLOADED);
  expect(downloads()).toEqual([]);
  github.withTrouble({});
  await press(page, 'Try again');
  await expect(says(page, READY)).toBeVisible(DOWNLOADED);
  expect(installed()?.version).toBe('0.0.1');
});

/** 0.0.2's manifest, with another file or signature in it. */
function pretending(from: '0.0.1' | '0.0.2', ending: '-setup.exe' | '.msi', signature: string) {
  const file = setup(from, ending);
  const manifest = manifestOf('0.0.2');
  const url = `https://github.com/storystage/storystage2/releases/download/v${from}/${basename(file)}`;
  const entry = {
    signature: readFileSync(signature, 'utf8').trim(),
    url,
    bytes: statSync(file).size,
  };
  for (const platform of ['windows-x86_64', 'windows-x86_64-nsis'])
    manifest.platforms[platform] = entry;
  return manifest;
}

// The test has to be able to fail: each of these must be refused, or a real one would be let in.
const REFUSED: [string, () => Manifest | null][] = [
  ['A file changed on its way', () => null],
  [
    'A file signed with another key',
    () => pretending('0.0.2', '-setup.exe', join(MADE, 'other-key.sig')),
  ],
  [
    'Our older setup .exe with the new one’s signature',
    () => pretending('0.0.1', '-setup.exe', `${setup('0.0.2', '-setup.exe')}.sig`),
  ],
  [
    'A genuine older version offered as a newer one',
    () => pretending('0.0.1', '-setup.exe', `${setup('0.0.1', '-setup.exe')}.sig`),
  ],
  // Genuine, and signed as 0.0.2, but it asks for an administrator.
  ['Our own .msi', () => pretending('0.0.1', '.msi', join(MADE, 'msi-as-0.0.2.sig'))],
];
for (const [what, manifest] of REFUSED) {
  test(`${what} is refused, and the old version works`, async () => {
    await begin('0.0.1');
    const other = manifest();
    if (other) github.list('channel-stable', other);
    else github.withTrouble({ changed: true });
    const { page } = await start();
    await expect(says(page, NEW)).toBeVisible({ timeout: 60_000 });
    await press(page, 'Download');
    await expect(says(page, UNSAFE)).toBeVisible(DOWNLOADED);
    expect(github.files().at(-1)).toMatch(/\.(exe|msi)$/);
    expect(kept()?.trying).toMatchObject({ version: '0.0.2', tries: 1 });
    expect(kept()?.finished).toBeNull();
    await stillWorks(page);
  });
}

test('Windows refuses the installer: it says so, and the old version works', async () => {
  await begin('0.0.1');
  // Windows runs this other program in its place, and there's no such program.
  const rule = String.raw`HKLM\SOFTWARE\Microsoft\Windows NT\CurrentVersion\Image File Execution Options\StoryStage 2-0.0.2-installer.exe`;
  run('reg', ['add', rule, '/v', 'Debugger', '/d', String.raw`C:\none\refused.exe`, '/f']);
  try {
    const app = await start();
    await download(app.page);
    await press(app.page, 'Close and update now');
    await expect(says(app.page, NOT_UPDATED)).toBeVisible({ timeout: 120_000 });
    expect(ended(app)).toBe(false);
    expect(kept()?.trying).toMatchObject({ version: '0.0.2', tries: 1, told: true });
    await stillWorks(app.page);
  } finally {
    run('reg', ['delete', rule, '/f']);
  }
});
