/**
 * Bakes the box from spike 23.1 for MapMap: `node src/bake-frames.ts [seconds]`.
 *
 * Builds and serves spike 23.1's page, asks it for `seconds` of show (`?surface=box&frames=N`),
 * and writes each frame of the box's texture layout as `out/frames/box_00001.png`, with the
 * layout itself (each face's rectangle in the texture and its corners in metres) as
 * `out/layout.json`. Edge draws on the GPU here, so this runs on the owner's PC, not in CI.
 */
import { spawn, execSync } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { chromium } from '@playwright/test';

const seconds = Number(process.argv[2] ?? 5);
const here = resolve(import.meta.dirname, '..');
const bake = resolve(here, '../23.1-projection');
const out = join(here, 'out');

execSync('corepack pnpm build', { cwd: bake, stdio: 'inherit' });
const server = spawn('corepack', ['pnpm', 'exec', 'vite', 'preview'], {
  cwd: bake,
  shell: true,
  stdio: 'ignore',
});
try {
  for (let i = 0; ; i++) {
    try {
      if ((await fetch('http://localhost:4231/')).ok) break;
    } catch {
      if (i > 60) throw new Error("Spike 23.1's page didn't start.");
      await new Promise((r) => setTimeout(r, 500));
    }
  }
  const browser = await chromium.launch({ channel: 'msedge' });
  const page = await browser.newPage();
  page.setDefaultTimeout(600_000);
  const fps = 30;
  await page.goto(`http://localhost:4231/?surface=box&frames=${Math.round(seconds * fps)}`);
  const handle = await page.waitForFunction(
    () => (window as unknown as { spikeResult?: unknown }).spikeResult,
  );
  const result = (await handle.jsonValue()) as {
    error?: string;
    surfaces: {
      frames: string[];
      rects: number[][];
      quads: { name: string; corners: number[][] }[];
      fps: number;
      atlas: { size: number };
    }[];
  };
  await browser.close();
  if (result.error) throw new Error(result.error);
  const box = result.surfaces[0]!;

  rmSync(out, { recursive: true, force: true });
  mkdirSync(join(out, 'frames'), { recursive: true });
  box.frames.forEach((url, i) =>
    writeFileSync(
      join(out, 'frames', `box_${String(i + 1).padStart(5, '0')}.png`),
      Buffer.from(url.split(',')[1]!, 'base64'),
    ),
  );
  writeFileSync(
    join(out, 'layout.json'),
    JSON.stringify(
      {
        size: box.atlas.size,
        fps: box.fps,
        frames: box.frames.length,
        rects: box.rects,
        quads: box.quads,
      },
      null,
      2,
    ),
  );
  console.log(`${box.frames.length} frames of ${box.atlas.size}² in ${join(out, 'frames')}`);
} finally {
  server.kill();
  if (process.platform === 'win32')
    try {
      execSync(`taskkill /pid ${server.pid} /t /f`, { stdio: 'ignore' });
    } catch {
      // Already gone.
    }
}
