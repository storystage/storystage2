// The Android app on the emulator, for the Android job's checks.
import { execFileSync } from 'node:child_process';

export const ID = 'org.storystage.storystage2';

export const adb = (...args) =>
  execFileSync('adb', args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, timeout: 60_000 });

export const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** The app's process, or 0 when it isn't running. */
export function pid() {
  try {
    return Number(adb('shell', 'pidof', ID).trim());
  } catch {
    return 0;
  }
}

/**
 * The app's processes that Android closed because Google Play services restarted, as they do to
 * update themselves on a new emulator. Android's web view asks them for a font as it opens (spec 05
 * section 4.5), which ties the app to them for a moment. It says nothing about the app.
 */
export const closedWithPlayServices = (log = adb('logcat', '-d', '-s', 'ActivityManager')) =>
  log
    .split('\n')
    .filter((line) => line.includes('com.google.android.gms'))
    .map((line) => /Killing (\d+):([\w.]+)\/.*depends on provider/.exec(line))
    .filter((found) => found?.[2] === ID)
    .map((found) => Number(found[1]));
