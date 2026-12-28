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

/** The model in its own colours on the Production stage, then again as the scene plays. */
async function look(page: Page, name: string) {
  let most = 0;
  for (let i = 0; i < 40 && most < 200; i++) {
    await wait(1000);
    most = Math.max(most, await magenta(page));
  }
  await picture(page, name);
  const view = page.locator('main, body').first();
  await view.getByRole('button', { name: 'Rehearse', exact: true }).first().click();
  let playing = 0;
  let outlines = 0;
  for (let i = 0; i < 6; i++) {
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
    `${name}: ${most} magenta on the stage, ${playing} in Rehearse; outlines said ${outlines} times; refused: ${JSON.stringify([...new Set(refused)])}`,
  );
  verdict[name] = most > 200 && playing > 200 && outlines === 0 && refused.length === 0;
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

test('models that are not Backstage’s', async () => {
  test.setTimeout(900_000);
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
    await page.getByRole('row', { name: 'Sam' }).click();
    for (const name of ['Title', 'Logline', 'Synopsis'])
      await page.getByRole('textbox', { name, exact: true }).fill('The lost crate');
    await page.getByRole('button', { name: 'Add a scene' }).click();
    await page.getByRole('tab', { name: /Production stage/ }).click();
    await page.locator('canvas').first().waitFor();
    say(`magenta before the crate is added: ${await magenta(page)}`);
    await page.getByRole('button', { name: 'Props', exact: true }).click();
    await page.getByRole('searchbox', { name: 'Search Backstage' }).fill('wooden crate');
    await page.getByRole('button', { name: 'Add Wooden crate to the scene' }).click();
    await look(page, 'new import');
  });

  await part('opened again', async (page) => {
    await openFilm(page, /The lost crate/);
    await look(page, 'opened again');
  });

  // The class no longer has it, so the film shows its own copy.
  if (existsSync(join(HOME, 'backstage')))
    renameSync(join(HOME, 'backstage'), join(HOME, 'backstage-away'));
  else say('no class models to take away');
  await part('the film’s own copy', async (page) => {
    await openFilm(page, /The lost crate/);
    await look(page, 'the film’s own copy');
  });

  await part('Alice world', async (page) => {
    const { aliceModel, aliceModelEntries } = await import('@storystage/backstage-import/testing');
    const { modelClass, playerArchive, resourceClass } =
      await import('@storystage/a3p-import/testing-a3w');
    const model = await aliceModel({ name: 'Crate', parentClass: 'Prop', png: bigPicture() });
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
    await page.getByRole('row', { name: 'Sam' }).click();
    const film = page.getByRole('button', { name: /^Film:/ });
    const row = page.getByRole('row', { name: /The lost crate/ });
    await film.or(row).first().waitFor();
    if (await row.isVisible()) await row.click();
    await film.click();
    await page.getByRole('menuitem', { name: 'Open an Alice world…' }).click();
    await page.getByLabel('An Alice world to open').setInputFiles({
      name: 'crate.a3w',
      mimeType: 'application/octet-stream',
      buffer: Buffer.from(world),
    });
    const asks = page.getByRole('dialog', { name: 'Where did this come from?' });
    await asks.getByText('Made it myself').click();
    await asks.getByRole('button', { name: 'Open the film' }).click();
    const report = page.getByRole('dialog', { name: 'From Alice: crate' });
    await report.getByRole('region', { name: 'Models that came across (1)' }).waitFor();
    await report.getByRole('button', { name: 'Start working' }).click();
    await page.getByRole('tab', { name: /Production stage/ }).click();
    await look(page, 'Alice world');
  });

  say(`VERDICT ${JSON.stringify(verdict)}`);
  expect(Object.values(verdict)).toEqual([true, true, true, true]);
});
