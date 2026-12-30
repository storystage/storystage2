// Opens the app on the emulator, and runs the checks that ask its page through DevTools: that
// bundled files are read in place, and that a font size change keeps the studio open.
//
// Google Play services can restart while they run, and Android then closes the app with them (S1,
// 30 Dec 2026: 7 seconds after it opened). Then, and only then, the app is opened and the check run
// again, three times at most. A check that has found a fault is never run again, and an app that
// ends in any other way fails.
//
//   node apps/desktop/scripts/android-running-checks.mjs <repository root>
import { spawn } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { adb, closedWithPlayServices, ID, pid, sleep } from './android-app.mjs';

const root = process.argv[2] ?? '.';
const PORT = '9222';
const CHECKS = [['android-assets-check.mjs', PORT, root], ['android-font-scale-check.mjs']];
const TRIES = 3;

let app = 0;
let opens = 0; // TRIAL: Play services end as each check first runs.
const taken = () => closedWithPlayServices().includes(app);

/** Opens the app and forwards its page's DevTools to `PORT`. False if the page never came. */
async function open() {
  app = 0;
  adb('shell', 'am', 'force-stop', ID);
  // A check that was cut short can have left the text large.
  adb('shell', 'settings', 'put', 'system', 'font_scale', '1');
  adb('shell', 'monkey', '-p', ID, '-c', 'android.intent.category.LAUNCHER', '1');
  for (let i = 0; i < 100; i++) {
    const now = pid();
    if (app && now !== app) return false; // It ended.
    app = now;
    const socket = `webview_devtools_remote_${app}`;
    if (app && adb('shell', 'cat', '/proc/net/unix').split(/\s+/).includes(`@${socket}`)) {
      adb('forward', `tcp:${PORT}`, `localabstract:${socket}`);
      if (!opens++)
        setTimeout(() => {
          adb('shell', 'am', 'force-stop', 'com.google.android.gms');
          console.log(`TRIAL: Play services ended (the app ${pid() === app ? 'is still open' : 'went too'})`);
        }, 300);
      return true;
    }
    await sleep(3000);
  }
  return false;
}

/** Runs a check, showing what it says. */
const run = ([script, ...args]) =>
  new Promise((resolve) => {
    const path = join(dirname(fileURLToPath(import.meta.url)), script);
    const child = spawn(process.execPath, [path, ...args], {
      stdio: ['ignore', 'pipe', 'inherit'],
    });
    let said = '';
    child.stdout.setEncoding('utf8').on('data', (text) => {
      said += text;
      process.stdout.write(text);
    });
    child.on('close', (code) => resolve({ passed: code === 0, fault: said.includes('FAIL') }));
  });

const fail = (line) => {
  console.log(`FAIL  ${line}`);
  process.exitCode = 1;
};

for (const check of CHECKS) {
  for (let tries = 1; ; tries++) {
    if (app && pid() !== app && !taken()) fail(`the app ended by itself before ${check[0]}`);
    const opened = (app && pid() === app) || (await open());
    const { passed, fault } = opened ? await run(check) : { passed: false, fault: false };
    if (passed) break;
    // Android's log can be a moment behind.
    await sleep(2000);
    if (tries < TRIES && !fault && taken()) {
      console.log('Google Play services restarted and took the app with them, so: again.');
      continue;
    }
    fail(`${check[0]} ${opened ? "didn't pass" : "didn't run: the app's page never opened"}`);
    const ends =
      /Killing \d+:org\.storystage|Process org\.storystage.*died|FATAL EXCEPTION|Fatal signal/;
    const log = adb('logcat', '-d').split('\n');
    console.log("What Android's log says of the app ending:");
    console.log(log.filter((line) => ends.test(line)).join('\n') || '(nothing)');
    break;
  }
}
