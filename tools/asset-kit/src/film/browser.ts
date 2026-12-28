import type { ChildProcess } from 'node:child_process';
import { mkdtempSync, readdirSync, statSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

/** How the kit starts Edge or Chrome: unseen, on its own, and asking the internet for nothing extra. */
export const UNSEEN = [
  '--headless=new',
  '--no-first-run',
  '--no-default-browser-check',
  '--disable-extensions',
  '--disable-sync',
  '--disable-background-networking',
] as const;

const FOLDER = 'storystage-browser-';
const DAY = 24 * 60 * 60 * 1000;

/**
 * A folder of its own for the browser, so it never touches the teacher's. It fills with hundreds
 * of megabytes, a copy of the film among them, so one left behind by a run that was cut short is
 * cleared here a day later.
 */
export async function browserFolder(within = tmpdir()): Promise<string> {
  for (const name of readdirSync(within)) {
    if (!name.startsWith(FOLDER)) continue;
    const old = join(within, name);
    try {
      if (Date.now() - statSync(old).mtimeMs > DAY) await rm(old, { recursive: true, force: true });
    } catch {
      /* Still in use, or gone by now. */
    }
  }
  return mkdtempSync(join(within, FOLDER));
}

const gone = (child: ChildProcess) =>
  new Promise<void>((done) => {
    if (child.exitCode !== null || child.signalCode !== null || !child.pid) return done();
    const enough = setTimeout(done, 5000);
    child.once('exit', () => {
      clearTimeout(enough);
      done();
    });
  });

/**
 * Closes the browser and clears its folder; `false` if the folder couldn't be cleared. Its
 * other processes end a little after the first, with files still open in the
 * folder, so this keeps trying for a minute. (Ending them all at once is worse: the browser starts
 * one of them again.)
 */
export async function closeBrowser(
  child: ChildProcess,
  folder: string,
  tries = 120,
): Promise<boolean> {
  child.kill();
  await gone(child);
  for (let n = 1; ; n++) {
    try {
      await rm(folder, { recursive: true, force: true });
      return true;
    } catch {
      if (n >= tries) return false;
      await new Promise((r) => setTimeout(r, 500));
    }
  }
}
