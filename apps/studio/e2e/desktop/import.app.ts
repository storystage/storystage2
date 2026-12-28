// Trial only: does the released app import a model, show it, and open a film that brings its own?
import { spawn, spawnSync, execFileSync, type ChildProcess } from 'node:child_process';
import { mkdirSync, renameSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { crc32, deflateSync } from 'node:zlib';
import { _android, chromium, expect, test, type Page } from '@playwright/test';

const ID = 'org.storystage.storystage2';
const ANDROID = process.env.ON === 'android';
const APP = process.env.STORYSTAGE_APP ?? '';
const HOME = join(process.env.LOCALAPPDATA ?? '', ID, 'classes');
const OUT = process.env.OUT!;
const CLASS = JSON.stringify({ version: 1, pupils: [{ id: 'sam', name: 'Sam', picture: null }] });
const say = (words: string) => console.log(`RESULT ${words}`);
const adb = (...args: string[]) => execFileSync('adb', args, { encoding: 'utf8' });
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Bigger than the import keeps, so it makes them smaller, and see-through in places. */
function bigPicture(width = 3000, height = 1500): Buffer {
  const row = width * 4 + 1;
  const raw = Buffer.alloc(row * height);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++)
      raw.set([x >> 4, y >> 3, 120, (x >> 6) % 4 ? 255 : 90], y * row + 1 + x * 4);
  const chunk = (type: string, data: Buffer) => {
    const body = Buffer.concat([Buffer.from(type, 'latin1'), data]);
    const out = Buffer.alloc(body.length + 8);
    out.writeUInt32BE(data.length, 0);
    body.copy(out, 4);
    out.writeUInt32BE(crc32(body), body.length + 4);
    return out;
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header.set([8, 6, 0, 0, 0], 8);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

let app: ChildProcess | undefined;

async function start(): Promise<Page> {
  let page: Page | undefined;
  if (ANDROID) {
    adb('shell', 'monkey', '-p', ID, '-c', 'android.intent.category.LAUNCHER', '1');
    const [device] = await _android.devices();
    page = await (await device!.webView({ pkg: ID }, { timeout: 120_000 })).page();
  } else {
    app = spawn(APP, [], {
      stdio: 'ignore',
      env: {
        ...process.env,
        WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: '--remote-debugging-port=9223',
      },
    });
    for (let i = 0; i < 240 && !page; i++) {
      await wait(500);
      const browser = await chromium.connectOverCDP('http://127.0.0.1:9223').catch(() => null);
      page = browser?.contexts()[0]?.pages()[0];
    }
  }
  if (!page) throw new Error('The app never answered.');
  await expect.poll(() => page!.url(), { timeout: 60_000 }).toMatch(/^https?:/);
  page.setDefaultTimeout(60_000);
  page.on(
    'console',
    (m) => m.type() === 'error' && say(`console error: ${m.text().slice(0, 300)}`),
  );
  page.on('pageerror', (e) => say(`page error: ${String(e).slice(0, 300)}`));
  await page.evaluate(() => {
    const w = window as unknown as { refused: string[] };
    w.refused = [];
    document.addEventListener('securitypolicyviolation', (e) =>
      w.refused.push(`${e.violatedDirective} ${e.blockedURI}`),
    );
  });
  await page.evaluate(() => {
    type Call = (cmd: string, ...rest: unknown[]) => Promise<unknown>;
    const inside = (window as unknown as { __TAURI_INTERNALS__: { invoke: Call } })
      .__TAURI_INTERNALS__;
    const invoke = inside.invoke;
    const w = window as unknown as { calls: string[] };
    w.calls = [];
    const wrapped: Call = (cmd, ...rest) =>
      invoke(cmd, ...rest).then(
        (reply) => (w.calls.push(`${cmd} ok`), reply),
        (reason: unknown) => {
          w.calls.push(`${cmd} REFUSED ${JSON.stringify(reason)}`);
          throw reason;
        },
      );
    try {
      inside.invoke = wrapped;
    } catch (e) {
      w.calls.push(`could not listen: ${e}`);
    }
    if (inside.invoke !== wrapped) w.calls.push('not listening');
  });
  say(`page ${page.url()}`);
  return page;
}

/** How often each native call was answered, and how. */
async function calls(page: Page, when: string) {
  const all = await page.evaluate(() => (window as unknown as { calls: string[] }).calls);
  const counted = new Map<string, number>();
  for (const call of all) counted.set(call, (counted.get(call) ?? 0) + 1);
  say(`${when}, native calls: ${[...counted].map(([c, n]) => `${c} x${n}`).join('; ')}`);
}

async function stop() {
  if (ANDROID) adb('shell', 'am', 'force-stop', ID);
  else spawnSync('taskkill', ['/PID', String(app!.pid), '/T', '/F']);
  await wait(3000);
}

/** Looks at the Production stage, and says whether the film's model is there or an outline. */
async function look(page: Page, name: string) {
  await wait(15_000);
  const outlines = await page
    .getByText(/shown as outline|as an outline|outlines/)
    .allTextContents();
  const refused = await page.evaluate(() => (window as unknown as { refused: string[] }).refused);
  say(
    `${name}: outlines said: ${JSON.stringify(outlines)}; refused by the policy: ${JSON.stringify([...new Set(refused)])}`,
  );
  await page.screenshot({ path: join(OUT, `${name}.png`) }).catch((e) => say(`no picture: ${e}`));
  return outlines.length === 0 && refused.length === 0;
}

test('models that are not Backstage\u2019s', async () => {
  test.setTimeout(600_000);
  const { box, glbFromMesh } = await import('@storystage/sketches/testing');
  const crate = await glbFromMesh(box([-0.5, 0, -0.5], [0.5, 1, 0.5]), bigPicture(1200, 600));
  mkdirSync(OUT, { recursive: true });
  if (ANDROID) {
    adb(
      'shell',
      `run-as ${ID} sh -c 'mkdir -p classes; echo "${CLASS.replaceAll('"', '\\"')}" > classes/class.json'`,
    );
    say(`class list: ${adb('shell', `run-as ${ID} cat classes/class.json`)}`);
  } else {
    mkdirSync(HOME, { recursive: true });
    writeFileSync(join(HOME, 'class.json'), CLASS);
  }

  let page = await start();
  const shot = (n: string) =>
    page.screenshot({ path: join(OUT, `${n}.png`) }).catch(() => undefined);
  if (ANDROID) {
    await page.getByRole('row', { name: 'Sam' }).click();
    await page.getByRole('textbox', { name: 'Logline', exact: true }).fill('MADE-UP-LOGLINE');
    await wait(15_000);
    await calls(page, 'after changing a film');
    await shot('film');
    say(
      `the header says: ${(await page.locator('header').first().innerText()).replaceAll('\n', ' ')}`,
    );
    say(
      `films on the device: ${adb('shell', `run-as ${ID} find classes -type f`).replaceAll('\n', ' ')}`,
    );
    await stop();
    page = await start();
  }
  let imported = false;
  try {
    await page.getByRole('button', { name: 'Settings' }).click();
    const models = page.getByRole('region', { name: 'Class models' });
    await models.getByRole('button', { name: 'Import a model…' }).click();
    const dialog = page.getByRole('dialog', { name: 'Import a model' });
    await dialog.locator('input[type="file"]').setInputFiles({
      name: 'wooden_crate.glb',
      mimeType: 'model/gltf-binary',
      buffer: Buffer.from(crate),
    });
    await dialog.getByText('A prop', { exact: true }).click();
    await dialog.getByText('Made it myself', { exact: true }).click();
    await dialog.getByRole('button', { name: 'Check model' }).click();
    const done = dialog.getByRole('heading', { name: 'What Backstage did' });
    await done.waitFor({ timeout: 90_000 }).catch(() => undefined);
    await shot('import');
    imported = await done.isVisible();
    say(
      `import: ${imported ? 'worked' : `FAILED, the box says: ${(await dialog.innerText()).replaceAll('\n', ' ')}`}`,
    );
    if (imported) {
      await dialog.getByRole('button', { name: 'Add to class models' }).click();
      await models.getByText('Wooden crate', { exact: true }).waitFor();
    }
  } catch (e) {
    say(`import STOPPED: ${String(e).slice(0, 500)}`);
    await calls(page, 'as the import stopped');
    await shot('import-stopped');
  }
  expect(imported).toBe(true);

  await page.getByRole('button', { name: 'Back to the names' }).click();
  await page.getByRole('row', { name: 'Sam' }).click();
  for (const name of ['Title', 'Logline', 'Synopsis'])
    await page.getByRole('textbox', { name, exact: true }).fill('The lost crate');
  await page.getByRole('button', { name: 'Add a scene' }).click();
  await page.getByRole('tab', { name: /Production stage/ }).click();
  await page.getByRole('button', { name: 'Props', exact: true }).click();
  await page.getByRole('searchbox', { name: 'Search Backstage' }).fill('wooden crate');
  await page.getByRole('button', { name: 'Add Wooden crate to the scene' }).click();
  const shown = await look(page, 'class-model');
  await wait(4000);
  await stop();

  // The class no longer has it, so the film shows its own copy.
  if (ANDROID) adb('shell', `run-as ${ID} mv classes/backstage classes/backstage-away`);
  else {
    expect(existsSync(join(HOME, 'backstage'))).toBe(true);
    renameSync(join(HOME, 'backstage'), join(HOME, 'backstage-away'));
  }
  page = await start();
  await page.getByRole('row', { name: 'Sam' }).click();
  const film = page.getByRole('button', { name: /^Film: The lost crate/ });
  const row = page.getByRole('row', { name: /The lost crate/ });
  await film.or(row).first().waitFor();
  if (await row.isVisible()) await row.click();
  await film.waitFor();
  await page.getByRole('tab', { name: /Production stage/ }).click();
  const own = await look(page, 'films-own-model');
  await stop();
  say(
    `VERDICT: imports ${imported}, a class model shows ${shown}, a film's own model shows ${own}`,
  );
  expect([imported, shown, own]).toEqual([true, true, true]);
});
