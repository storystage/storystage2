import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { browserFolder, closeBrowser } from './browser.ts';

let within: string;
beforeEach(() => {
  within = mkdtempSync(join(tmpdir(), 'kit-browser-test-'));
});
afterEach(() => rmSync(within, { recursive: true, force: true }));

it('clears what an earlier run left behind, once it is a day old, and nothing else', async () => {
  const made = (name: string, hoursAgo: number) => {
    const folder = join(within, name);
    mkdirSync(folder);
    writeFileSync(join(folder, 'film'), 'x');
    const at = new Date(Date.now() - hoursAgo * 60 * 60 * 1000);
    utimesSync(folder, at, at);
    return folder;
  };
  const old = made('storystage-browser-abc123', 25);
  const running = made('storystage-browser-def456', 1);
  const theirs = made('holiday photos', 25);
  const folder = await browserFolder(within);
  expect(basename(folder)).toMatch(/^storystage-browser-.{6}$/);
  expect([old, running, theirs, folder].map((f) => existsSync(f))).toEqual([
    false,
    true,
    true,
    true,
  ]);
});

it('ends the browser and clears its folder', async () => {
  const folder = await browserFolder(within);
  writeFileSync(join(folder, 'film'), 'x');
  const child = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { stdio: 'ignore' });
  expect(await closeBrowser(child, folder)).toBe(true);
  expect(child.exitCode ?? child.signalCode).not.toBeNull();
  expect(existsSync(folder)).toBe(false);
});
