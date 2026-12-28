// Trial only: does the app import a model, show it in its own colours, and open a film that brings
// its own? Magenta, as nothing else on the stage is.
import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { existsSync, mkdirSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { crc32, deflateSync } from 'node:zlib';
import { chromium, expect, test, type Page } from '@playwright/test';

const ID = 'org.storystage.storystage2';
const APP = process.env.STORYSTAGE_APP ?? '';
const HOME = join(process.env.LOCALAPPDATA ?? '', ID, 'classes');
const OUT = process.env.OUT!;
const CLASS = JSON.stringify({ version: 1, pupils: [{ id: 'sam', name: 'Sam', picture: null }] });
const say = (words: string) => console.log(`RESULT ${words}`);
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const STARTER = 'The Owl and the Key';
const verdict: Record<string, boolean> = {};
let app: ChildProcess | undefined;

function bigPicture(width = 3000, height = 1500): Buffer {
  const row = width * 4 + 1;
  const raw = Buffer.alloc(row * height);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++)
      raw.set([255, (x >> 6) + (y >> 6), 255, (x >> 6) % 4 ? 255 : 90], y * row + 1 + x * 4);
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

async function magenta(page: Page): Promise<number> {
  const png = await page.locator('canvas').first().screenshot();
  return page.evaluate(async (base64) => {
    const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
    const picture = await createImageBitmap(new Blob([bytes], { type: 'image/png' }));
    const pen = new OffscreenCanvas(picture.width, picture.height).getContext('2d')!;
    pen.drawImage(picture, 0, 0);
    const { data } = pen.getImageData(0, 0, picture.width, picture.height);
    let n = 0;
    for (let i = 0; i < data.length; i += 4) {
      const [red, green, blue] = [data[i]!, data[i + 1]!, data[i + 2]!];
      if (Math.min(red, blue) > 60 && Math.min(red, blue) > green * 1.6) n++;
    }
    return n;
  }, png.toString('base64'));
}

async function start(): Promise<Page> {
  let page: Page | undefined;
  app = spawn(APP, [], { stdio: 'ignore' });
  for (let i = 0; i < 240 && !page; i++) {
    await wait(500);
    const browser = await chromium.connectOverCDP('http://127.0.0.1:9223').catch(() => null);
    page = browser?.contexts()[0]?.pages()[0];
  }
  if (!page) throw new Error('The app never answered.');
  await expect.poll(() => page!.url(), { timeout: 60_000 }).toMatch(/^https?:/);
  page.setDefaultTimeout(60_000);
  page.on('console', (m) => m.type() === 'error' && say(`console: ${m.text().slice(0, 300)}`));
  page.on('pageerror', (e) => say(`page error: ${String(e).slice(0, 300)}`));
  await page.evaluate(() => {
    const w = window as unknown as { refused: string[] };
    w.refused = [];
    document.addEventListener('securitypolicyviolation', (e) =>
      w.refused.push(`${e.violatedDirective} ${e.blockedURI}`),
    );
  });
  return page;
}

async function stop() {
  spawnSync('taskkill', ['/PID', String(app!.pid), '/T', '/F']);
  await wait(3000);
}

const picture = (page: Page, name: string) =>
  page.screenshot({ path: join(OUT, `${name}.png`) }).catch((e) => say(`no picture: ${e}`));

/** What the page asks for and is waiting for, from here on: workers, fetches, calls, its clocks. */
async function watch(page: Page) {
  await page.evaluate(() => {
    const w = window as unknown as {
      seen: string[];
      Worker: typeof Worker;
      __TAURI_INTERNALS__: { invoke: (c: string, ...rest: unknown[]) => Promise<unknown> };
    };
    const from = performance.now();
    const seen: string[] = (w.seen = []);
    const note = (s: string) =>
      seen.push(`${((performance.now() - from) / 1000).toFixed(1)} s ${s}`);
    const Real = w.Worker;
    w.Worker = class extends Real {
      constructor(url: string | URL, options?: WorkerOptions) {
        super(url, options);
        const name = String(url).split('/').pop();
        note(`worker made: ${name}`);
        this.addEventListener('message', (e) =>
          note(`${name} says ${String((e.data as { type?: unknown })?.type)}`),
        );
        this.addEventListener('error', (e) => note(`${name} failed: ${e.message}`));
      }
      override postMessage(...all: unknown[]) {
        note('message to a worker');
        (super.postMessage as (...a: unknown[]) => void)(...all);
        note('message sent');
      }
      override terminate() {
        note('worker ended');
        super.terminate();
      }
    };
    const real = window.fetch.bind(window);
    window.fetch = async (...all: Parameters<typeof fetch>) => {
      const what = String((all[0] as Request).url ?? all[0]).slice(-60);
      note(`asks ${what}`);
      try {
        const r = await real(...all);
        note(`has ${r.status} ${what}`);
        return r;
      } catch (e) {
        note(`refused ${what}: ${String(e)}`);
        throw e;
      }
    };
    try {
      const inside = w.__TAURI_INTERNALS__;
      const invoke = inside.invoke;
      inside.invoke = async (c, ...rest) => {
        note(`calls ${c}`);
        try {
          return await invoke(c, ...rest);
        } finally {
          note(`answered ${c}`);
        }
      };
    } catch (e) {
      note(`calls not watched: ${String(e)}`);
    }
    let last = performance.now();
    setInterval(() => {
      const now = performance.now();
      if (now - last > 1500) note(`the page was busy for ${Math.round(now - last)} ms`);
      last = now;
    }, 250);
    let frame = performance.now();
    const draw = () => {
      const now = performance.now();
      if (now - frame > 1500) note(`no frame for ${Math.round(now - frame)} ms`);
      frame = now;
      requestAnimationFrame(draw);
    };
    draw();
  });
}

const seen = (page: Page) =>
  page.evaluate(() => (window as unknown as { seen: string[] }).seen.splice(0));

/** The model in its own colours on the Production stage, then again as the scene plays. */
async function look(page: Page, name: string, before = 0, rehearse = true) {
  let most = 0;
  for (let i = 0; i < 40 && most < before + 200; i++) {
    await wait(1000);
    most = Math.max(most, await magenta(page));
  }
  await picture(page, name);
  const view = page.locator('main, body').first();
  if (rehearse) await view.getByRole('button', { name: 'Rehearse', exact: true }).first().click();
  let playing = 0;
  let outlines = 0;
  for (let i = 0; i < 12; i++) {
    await wait(700);
    playing = Math.max(playing, await magenta(page));
    outlines += await page.getByText(/show(n)? as (an )?outline/).count();
    if (i === 1) await picture(page, `${name}-rehearse`);
  }
  await view
    .getByRole('button', { name: 'Stop' })
    .first()
    .click({ timeout: 3000 })
    .catch(() => undefined);
  const refused = await page.evaluate(() => (window as unknown as { refused: string[] }).refused);
  say(
    `${name}: ${before} magenta before, ${most} on the stage, ${playing} in Rehearse; outlines said ${outlines} times; refused: ${JSON.stringify([...new Set(refused)])}`,
  );
  verdict[name] =
    most > before + 200 && playing > before + 200 && outlines === 0 && refused.length === 0;
}

const openFilm = async (page: Page, title: RegExp) => {
  await page.getByRole('row', { name: 'Sam' }).click();
  const film = page.getByRole('button', { name: new RegExp(`^Film: ${title.source}`) });
  const row = page.getByRole('row', { name: title });
  await film.or(row).first().waitFor();
  if (await row.isVisible()) await row.click();
  await film.waitFor();
  await page.getByRole('tab', { name: /Production stage/ }).click();
};

/** Sam's folder, then New film's list of starters, from a film or from My films. */
async function newFilm(page: Page) {
  await page.getByRole('row', { name: 'Sam' }).click();
  const film = page.getByRole('button', { name: /^Film:/ });
  const list = page.getByRole('heading', { name: /films$/ });
  const asks = page.getByRole('dialog', { name: 'New film' });
  await film.or(list).first().waitFor();
  for (let i = 0; i < 4 && !(await asks.isVisible()); i++) {
    if (await film.isVisible()) {
      await film.click();
      await page.getByRole('menuitem', { name: 'New film' }).click();
    } else await page.getByRole('row', { name: 'New film' }).click();
    await wait(3000);
  }
  return { film, asks };
}

/** The Screening room, then an export, whose file is kept here in place of Windows' save window. */
async function screenAndExport(page: Page) {
  await page.getByRole('tab', { name: /Screening room/ }).click();
  let most = 0;
  for (let i = 0; i < 60 && most < 200; i++) {
    await wait(1000);
    most = Math.max(most, await magenta(page));
  }
  await picture(page, 'Screening room');
  say(`Screening room: ${most} magenta`);
  verdict['Screening room'] = most > 200;

  verdict.export = false;
  await page.evaluate(() => {
    const real = window.fetch.bind(window);
    window.fetch = async (...all: Parameters<typeof fetch>) => {
      if (!String((all[0] as Request).url ?? all[0]).includes('picker_save_film'))
        return real(...all);
      const body = new Uint8Array(await new Response(all[1]?.body as BodyInit).arrayBuffer());
      (window as unknown as { film: unknown }).film = {
        body,
        headers: JSON.stringify([...new Headers(all[1]?.headers)]),
      };
      const headers = { 'Tauri-Response': 'ok', 'content-type': 'application/json' };
      return new Response('null', { headers });
    };
  });
  await page.getByRole('button', { name: 'Export film' }).click();
  const dialog = page.getByRole('dialog', { name: 'Export film' });
  await dialog
    .getByText('Checking the film against its storyboard…')
    .waitFor({ state: 'hidden', timeout: 180_000 });
  await dialog.getByRole('button', { name: 'Export film' }).click();
  let shown = '';
  for (let i = 0; i < 100; i++) {
    await wait(10_000);
    const has = await page.evaluate(() => 'film' in window);
    const now = (await dialog.allInnerTexts()).join(' ').replaceAll('\n', ' ').slice(0, 200);
    if (now !== shown) say(`  export, ${i * 10 + 10} s: ${(shown = now)}`);
    if (has) break;
    // Where the film waits for a press before it's saved.
    const save = dialog.getByRole('button', { name: /^(Save|Choose)/ });
    if (await save.isVisible()) await save.click();
  }
  await picture(page, 'export');
  const headers = await page.evaluate(
    () => (window as unknown as { film?: { headers: string } }).film?.headers,
  );
  say(`export saved with: ${headers}`);
  if (!headers) return;
  const size = await page.evaluate(
    () => (window as unknown as { film: { body: Uint8Array } }).film.body.length,
  );
  const parts: Buffer[] = [];
  for (let at = 0; at < size; at += 3_000_000)
    parts.push(
      Buffer.from(
        await page.evaluate((from) => {
          const { body } = (window as unknown as { film: { body: Uint8Array } }).film;
          let s = '';
          for (const b of body.subarray(from, from + 3_000_000)) s += String.fromCharCode(b);
          return btoa(s);
        }, at),
        'base64',
      ),
    );
  writeFileSync(join(OUT, 'film-and-captions.bin'), Buffer.concat(parts));
  say(`export: ${size} bytes`);
  verdict.export = true;
}

test('models that are not Backstage’s', async () => {
  test.setTimeout(3_000_000);
  if (!existsSync(APP)) throw new Error(`No app at ${APP}`);
  const { box, glbFromMesh } = await import('@storystage/sketches/testing');
  const crate = await glbFromMesh(box([-0.5, 0, -0.5], [0.5, 1, 0.5]), bigPicture());
  mkdirSync(OUT, { recursive: true });
  mkdirSync(HOME, { recursive: true });
  writeFileSync(join(HOME, 'class.json'), CLASS);

  const part = async (name: string, work: (page: Page) => Promise<void>) => {
    verdict[name] = false;
    const page = await start();
    try {
      await work(page);
    } catch (e) {
      say(`${name} STOPPED: ${String(e).slice(0, 600)}`);
      await picture(page, `${name}-stopped`);
    }
    await wait(4000);
    await stop();
  };

  const alice = (name: string, png: Buffer) =>
    part(name, async (page) => {
      const { aliceModel, aliceModelEntries } =
        await import('@storystage/backstage-import/testing');
      const { modelClass, playerArchive, resourceClass } =
        await import('@storystage/a3p-import/testing-a3w');
      const model = await aliceModel({ name: 'Crate', parentClass: 'Prop', png });
      const world = playerArchive({
        scene: {
          fields: '  Crate u_crate <- new Crate(resource: CrateResource.DEFAULT);',
          setUp: `    this.u_crate.setVehicle(vehicle: this);
    this.u_crate.setPositionRelativeToVehicle(position: new Position(x: 0.0, y: -0.5, z: -4.0));`,
        },
        classes: {
          Prop: modelClass('Prop', 'SProp'),
          Crate: modelClass('Crate', 'Prop'),
          CrateResource: resourceClass('Crate', 'Prop'),
        },
        entries: aliceModelEntries([model]),
      });
      const { film, asks: starters } = await newFilm(page);
      await starters.getByRole('row', { name: /^A blank linear film/ }).click();
      await starters.waitFor({ state: 'hidden' });
      await film.click();
      await watch(page);
      // Windows' own file window would stay open and hold up the app's every answer: pick in it.
      const [chooser] = await Promise.all([
        page.waitForEvent('filechooser'),
        page.getByRole('menuitem', { name: 'Open an Alice world…' }).click(),
      ]);
      await chooser.setFiles({
        name: 'crate.a3w',
        mimeType: 'application/octet-stream',
        buffer: Buffer.from(world),
      });
      const asks = page.getByRole('dialog', { name: 'Where did this come from?' });
      const words = page.getByRole('dialog');
      let shown = '';
      for (let i = 0; i < 200 && !(await asks.isVisible()); i++) {
        await wait(1000);
        for (const s of await seen(page)) say(`  ${s}`);
        const now = (await words.allInnerTexts()).join(' | ').replaceAll('\n', ' ').slice(0, 160);
        if (now !== shown) say(`  after ${i + 1} s on screen: ${(shown = now) || 'no dialog'}`);
        if (now === '') break;
      }
      await asks.getByText('Made it myself').click();
      await asks.getByRole('button', { name: 'Open the film' }).click();
      const report = page.getByRole('dialog', { name: 'From Alice: crate' });
      await report.getByRole('region', { name: 'Models that came across (1)' }).waitFor();
      await report.getByRole('button', { name: 'Start working' }).click();
      await page.getByRole('tab', { name: /Production stage/ }).click();
      await look(page, name, 0, false);
    });
  await alice('Alice world', bigPicture());
  await alice('Alice world, a small picture', bigPicture(300, 150));

  await part('new import', async (page) => {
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
    await dialog.getByRole('heading', { name: 'What Backstage did' }).waitFor({ timeout: 90_000 });
    await dialog.getByRole('button', { name: 'Add to class models' }).click();
    await models.getByText('Wooden crate', { exact: true }).waitFor();
    await page.getByRole('button', { name: 'Back to the names' }).click();
    // A story starter has a storyboard and code, which Rehearse needs.
    const { asks } = await newFilm(page);
    await asks.getByRole('row', { name: STARTER, exact: false }).click();
    await page.getByRole('button', { name: `Film: ${STARTER}` }).waitFor();
    await page.getByRole('tab', { name: /Production stage/ }).click();
    await page.locator('.pr-workspace[data-ready]').waitFor();
    await wait(8000);
    const before = await magenta(page);
    say(`magenta before the crate is added: ${before}`);
    await page.getByRole('button', { name: 'Props', exact: true }).click();
    await page.getByRole('searchbox', { name: 'Search Backstage' }).fill('wooden crate');
    await page.getByRole('button', { name: 'Add Wooden crate to the scene' }).click();
    const add = page.getByRole('button', { name: 'Add Wooden crate to the scene' });
    if (await add.isVisible())
      await page.getByRole('button', { name: 'Props', exact: true }).click();
    await add.waitFor({ state: 'hidden' });
    for (const [label, value] of [
      ['x (m)', '1'],
      ['z (m)', '1'],
    ] as const) {
      const box = page.getByRole('textbox', { name: label }).first();
      await box.fill(value);
      await box.press('Enter');
    }
    await look(page, 'new import', before);
  });

  await part('opened again', async (page) => {
    await openFilm(page, new RegExp(STARTER));
    await look(page, 'opened again');
    await screenAndExport(page);
  });

  // The class no longer has it, so the film shows its own copy.
  if (existsSync(join(HOME, 'backstage')))
    renameSync(join(HOME, 'backstage'), join(HOME, 'backstage-away'));
  else say('no class models to take away');
  await part('the film’s own copy', async (page) => {
    await openFilm(page, new RegExp(STARTER));
    await look(page, 'the film’s own copy');
  });

  say(`VERDICT ${JSON.stringify(verdict)}`);
  expect(Object.values(verdict)).not.toContain(false);
});
