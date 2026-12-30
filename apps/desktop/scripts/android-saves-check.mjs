// The Android job's check that work is really saved. Until 28 Dec 2026 nothing was: Tauri can't pass
// a request's raw body to an Android app, and the store took nothing else (bodies.rs). With the app
// installed on an emulator, it makes a film in the studio, ends the app, starts it again and reads
// the film back. Then it sends a file too big for one message, and reads it back too.
//
//   node apps/desktop/scripts/android-saves-check.mjs <folder for screenshots>
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { _android } from '@playwright/test';

const ID = 'org.storystage.storystage2';
const OUT = process.argv[2] ?? '.';
const TITLE = `Saved on Android ${Date.now()}`;
const LOGLINE = `A line from the emulator ${Date.now()}`;

const adb = (...args) =>
  execFileSync('adb', args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, timeout: 60_000 });
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** This script couldn't join the app, which says nothing about the app: worth another try. */
class NotJoined extends Error {}
/**
 * `work`, or an error that names it once it has taken too long. Joining the app has no limit of its
 * own, and hung once with the app open and well (30 Dec 2026).
 */
const within = (seconds, doing, work, Late = NotJoined) =>
  Promise.race([
    work,
    sleep(seconds * 1000).then(() => {
      throw new Late(`${doing} took more than ${seconds} seconds`);
    }),
  ]);

let failed = false;
const result = (ok, line) => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${line}`);
  failed ||= !ok;
};

const pid = () => {
  try {
    return Number(adb('shell', 'pidof', ID).trim());
  } catch {
    return 0; // It isn't running.
  }
};

let device;
let joins = 0; // TRIAL: the first time, no time at all to join the page.

async function start() {
  // What was joined to the app before goes with it.
  await within(20, 'letting go of the app', device?.close()).catch(() => {});
  adb('shell', 'am', 'force-stop', ID);
  // A Chromebook's size: the studio is for tablets and up, and the emulator is a phone.
  adb('shell', 'wm', 'size', '1366x768');
  adb('shell', 'wm', 'density', '160');
  await sleep(3000);
  adb('shell', 'monkey', '-p', ID, '-c', 'android.intent.category.LAUNCHER', '1');
  [device] = await within(60, 'finding the emulator', _android.devices());
  // The new app's own page: for a moment the one that was ended is still listed.
  let view;
  for (let i = 0; i < 60 && !view; i++) {
    await sleep(2000);
    const now = pid();
    view = device.webViews().find((each) => now > 0 && each.pid() === now);
  }
  if (!view) throw new Error('The app never opened its page.');
  const page = await within(joins++ ? 60 : 0, 'joining the app’s page', view.page());
  page.setDefaultTimeout(60_000);
  await page.waitForURL(/^https?:\/\/tauri\.localhost\//);
  return page;
}

const film = (page) => page.getByRole('button', { name: /^Film: / });
const logline = (page) => page.getByRole('textbox', { name: 'Logline', exact: true });

async function makeFilm(page) {
  const films = page.getByRole('heading', { name: 'My films' });
  await film(page).or(films).first().waitFor();
  if (await films.isVisible()) {
    await page.getByRole('row', { name: 'New film' }).click();
    // Before the list of starters arrives, New film opens a blank film at once.
    const blank = page.getByRole('row', { name: /^A blank linear film/ });
    await film(page).or(blank).first().waitFor();
    if (await blank.isVisible()) await blank.click();
    await film(page).waitFor();
  }
  await page.getByRole('tab', { name: /Storyboard/ }).click();
  await page.getByRole('textbox', { name: 'Title', exact: true }).fill(TITLE);
  await logline(page).fill(LOGLINE);
  // The studio saves a moment after a change.
  await sleep(10_000);
}

/** A file of three parts, sent as bodies.ts sends one, then read back and taken away. */
const bigFile = (page) =>
  page.evaluate(async () => {
    const invoke = window.__TAURI_INTERNALS__.invoke;
    const kind = await invoke('body_kind', new Uint8Array(1));
    const part = 3 * 1024 * 1024;
    const bytes = Uint8Array.from(
      { length: 2 * part + 12_345 },
      (_, i) => (i * 7 + (i >> 9)) % 256,
    );
    for (let at = 0; at < bytes.length; at += part) {
      let text = '';
      const some = bytes.subarray(at, at + part);
      for (let i = 0; i < some.length; i += 0x8000)
        text += String.fromCharCode(...some.subarray(i, i + 0x8000));
      const sent = { id: 'check', at, total: bytes.length, text: btoa(text) };
      await invoke('body_part', sent);
    }
    const path = ['check', 'big'];
    const headers = { 'x-storystage-path': path.join('/') };
    await invoke('classes_write', { parts: 'check' }, { headers });
    const back = new Uint8Array(await invoke('classes_read', { path }));
    await invoke('classes_remove', { path: ['check'] });
    const same = back.length === bytes.length && back.every((byte, i) => byte === bytes[i]);
    return { kind, length: back.length, same };
  });

/**
 * How often Android has closed the app because Google Play services restarted, as they do to update
 * themselves on a new emulator. Android's web view asks them for a font as it opens (spec 05
 * section 4.5), which ties the app to them for a moment. It says nothing about saving.
 */
const closedWithPlayServices = () =>
  adb('logcat', '-d', '-s', 'ActivityManager')
    .split('\n')
    .filter((line) => line.includes(`:${ID}/`) && line.includes('com.google.android.gms'))
    .filter((line) => /Killing \d+:.*depends on provider/.test(line)).length;

let page;
async function check() {
  page = await start();
  await makeFilm(page);
  await page.screenshot({ path: join(OUT, 'saves-made.png') });
  const refused = await page.getByText(/couldn’t save your film/).count();
  result(refused === 0, 'the studio saved it without a complaint');
  page = await start();
  const row = page.getByRole('row', { name: new RegExp(TITLE) }).first();
  await film(page).or(row).first().waitFor();
  if (await row.isVisible()) await row.click();
  await film(page).waitFor();
  const read = await logline(page).inputValue();
  result(read === LOGLINE, `a film is there after the app is ended and started again ("${read}")`);
  // The app's own work, so running out of time here is a fault, and never tried again.
  const big = await within(120, 'the big file', bigFile(page), Error);
  result(
    big.same,
    `${big.length} bytes went in and came out the same (bytes arrive as ${big.kind})`,
  );
}

for (let tries = 1; ; tries++) {
  const before = closedWithPlayServices();
  try {
    await check();
    break;
  } catch (error) {
    const taken = closedWithPlayServices() > before;
    if (tries < 3 && !failed && (taken || error instanceof NotJoined)) {
      const why = taken
        ? 'Google Play services restarted and took the app with them'
        : error.message;
      console.log(`${why}, so: again.`);
      continue;
    }
    const app = pid() ? 'is still running' : 'has ended';
    result(false, `the check stopped: ${error} (the app ${app})`);
    break;
  }
}
await page?.screenshot({ path: join(OUT, 'saves-after.png') }).catch(() => {});
if (failed) writeFileSync(join(OUT, 'saves-log.txt'), adb('logcat', '-d'));
adb('shell', 'wm', 'size', 'reset');
adb('shell', 'wm', 'density', 'reset');
process.exit(failed ? 1 : 0);
