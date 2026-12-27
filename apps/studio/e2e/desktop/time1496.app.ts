// Trial only (issue 1496): times the counts in the real app, on GitHub's computer. Never merged.
import { spawn } from 'node:child_process';
import { resolve } from 'node:path';
import { chromium, test, type Page } from '@playwright/test';
import { build } from 'vite';

const APP = resolve(import.meta.dirname, '../../../desktop/src-tauri/target/debug/storystage-desktop.exe');

test('30 pupils, 20 films each', async () => {
  test.setTimeout(900_000);
  const made = await build({
    configFile: false,
    logLevel: 'error',
    root: import.meta.dirname,
    build: {
      write: false,
      minify: false,
      target: 'esnext',
      lib: { entry: resolve(import.meta.dirname, 'time1496.entry.ts'), formats: ['iife'], name: 'T' },
    },
  });
  const code = ([made].flat()[0] as { output: { code: string }[] }).output[0]!.code;
  const app = spawn(APP, [], { stdio: 'inherit' });
  let page: Page | undefined;
  for (let tries = 0; !page && tries < 240; tries++) {
    try {
      const at = (await chromium.connectOverCDP('http://127.0.0.1:9223')).contexts()[0]?.pages()[0];
      if (at && /^https?:/.test(at.url())) page = at;
    } catch {
      // Not up yet.
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  if (!page) throw new Error('The app never answered.');
  await page.waitForTimeout(15_000);
  const answer = await page.evaluate(
    `(() => { ${code}; return T.run(T.tauriStore(window.__TAURI_INTERNALS__.invoke), T.storedClassFolders); })()`,
  );
  console.log('TIMES ' + JSON.stringify(answer, null, 1));
  app.kill();
});
