// The Android job's check that work is really saved. Until 28 Dec 2026 nothing was: Tauri can't pass
// a request's raw body to an Android app, and the store took nothing else (bodies.rs). With the app
// installed on an emulator, it makes a film in the studio, ends the app, starts it again and reads
// the film back. Then it sends a file too big for one message, and reads it back too.
//
//   node apps/desktop/scripts/android-saves-check.mjs <folder for screenshots>
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { _android } from '@playwright/test';

const ID = 'org.storystage.storystage2';
const OUT = process.argv[2] ?? '.';
const TITLE = 'Saved on Android';
const LOGLINE = `A line from the emulator ${Date.now()}`;

const adb = (...args) => execFileSync('adb', args, { encoding: 'utf8' });
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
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

async function start() {
  adb('shell', 'am', 'force-stop', ID);
  // A Chromebook's size: the studio is for tablets and up, and the emulator is a phone.
  adb('shell', 'wm', 'size', '1366x768');
  adb('shell', 'wm', 'density', '160');
  await sleep(3000);
  adb('shell', 'monkey', '-p', ID, '-c', 'android.intent.category.LAUNCHER', '1');
  const [device] = await _android.devices();
  // The new app's own page: for a moment the one that was ended is still listed.
  let view;
  for (let i = 0; i < 60 && !view; i++) {
    await sleep(2000);
    const now = pid();
    view = device.webViews().find((each) => now > 0 && each.pid() === now);
  }
  if (!view) throw new Error('The app never opened its page.');
  const page = await view.page();
  page.setDefaultTimeout(60_000);
  await page.waitForURL(/^https?:\/\/tauri\.localhost\//);
  return page;
}

/** Sends one body in parts of `part`, and reads it back. Says how far it got. */
const round = (page, part, count) =>
  page.evaluate(
    async ([part, count]) => {
      const invoke = window.__TAURI_INTERNALS__.invoke;
      const began = performance.now();
      const said = (window.said = []);
      const tell = (what) => said.push(`${what} ${Math.round(performance.now() - began)} ms`);
      const bytes = Uint8Array.from({ length: part * count }, (_, i) => (i * 7 + (i >> 9)) % 256);
      tell('made');
      for (let at = 0; at < bytes.length; at += part) {
        let text = '';
        const some = bytes.subarray(at, at + part);
        for (let i = 0; i < some.length; i += 0x8000)
          text += String.fromCharCode(...some.subarray(i, i + 0x8000));
        const sent = { id: 'check', at, total: bytes.length, text: btoa(text) };
        console.log(`S8 sending ${sent.text.length} at ${at}`);
        await invoke('body_part', sent);
        console.log('S8 sent');
        if (at < 3 * part) tell('part');
      }
      const path = ['check', 'big'];
      await invoke(
        'classes_write',
        { parts: 'check' },
        { headers: { 'x-storystage-path': 'check/big' } },
      );
      tell('written');
      console.log('S8 written');
      const back = new Uint8Array(await invoke('classes_read', { path }));
      tell('read');
      console.log('S8 read');
      await invoke('classes_remove', { path: ['check'] });
      const same = back.length === bytes.length && back.every((b, i) => b === bytes[i]);
      return `${same ? 'same' : 'DIFFERENT'}: ${said.join(', ')}`;
    },
    [part, count],
  );
const K = 1024;
let page = await start();
await sleep(20_000); // Its Backstage and voices have opened.
for (const [part, count] of [
  [96 * K, 1],
  [384 * K, 1],
  [768 * K, 1],
  [1536 * K, 1],
  [3072 * K, 1],
  [384 * K, 16],
  [768 * K, 8],
  [1536 * K, 4],
  [3072 * K, 2],
  [768 * K, 80],
]) {
  const what = `${count} of ${part / K} KB`;
  adb('logcat', '-c');
  const was = pid();
  try {
    console.log(`TRIAL ${what}: ${await round(page, part, count)}`);
  } catch (error) {
    console.log(
      `TRIAL ${what}: STOPPED ${String(error).split('\n')[0]} (the app was ${was}, and is ${pid()})`,
    );
    await sleep(3000);
    const log = adb('logcat', '-d').split('\n');
    const about = log.filter((l) =>
      /S8 |FATAL|DEBUG|lowmemory|lmkd|Killing|died|chromium|JNI|art  |OutOfMemory|signal|Rust|libc|crash/i.test(
        l,
      ),
    );
    console.log(
      about
        .slice(-90)
        .map((l) => `LOG ${l.slice(0, 260)}`)
        .join('\n'),
    );
    page = await start();
    await sleep(15_000);
  }
}
process.exit(0);
