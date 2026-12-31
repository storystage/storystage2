/**
 * The browser version as it will be hosted (WP15.6, decision 0046): the build, with `htaccess`
 * as `.htaccess`, served by a real Apache (the `browser` workflow). Bluehost serves it the same
 * way, so each rule in that file is checked here, then the page itself in Chromium.
 */
import { readFileSync } from 'node:fs';
import { request as httpRequest } from 'node:http';
import { crc32, deflateSync } from 'node:zlib';
import { expect, test, type Browser, type Page } from '@playwright/test';

/** One request's status and headers, sent with a Host header of our choosing. */
function head(path: string, host?: string) {
  const url = new URL(path, test.info().project.use.baseURL);
  return new Promise<{ status: number; headers: Record<string, string | string[] | undefined> }>(
    (resolve, reject) => {
      const req = httpRequest(
        {
          host: url.hostname,
          port: url.port,
          path: url.pathname,
          method: 'HEAD',
          headers: host ? { Host: host } : {},
        },
        (res) => resolve({ status: res.statusCode ?? 0, headers: res.headers }),
      );
      req.on('error', reject);
      req.end();
    },
  );
}

test('the page comes with cross-origin isolation, a strict policy and no caching', async ({
  request,
}) => {
  const reply = await request.get('/');
  expect(reply.status()).toBe(200);
  const headers = reply.headers();
  expect(headers['content-type']).toMatch(/^text\/html/);
  expect(headers['cross-origin-opener-policy']).toBe('same-origin');
  expect(headers['cross-origin-embedder-policy']).toBe('require-corp');
  expect(headers['content-security-policy']).toContain("default-src 'self'");
  expect(headers['content-security-policy']).toContain("frame-ancestors 'none'");
  expect(headers['content-security-policy']).not.toMatch(/https?:/);
  expect(headers['x-content-type-options']).toBe('nosniff');
  expect(headers['referrer-policy']).toBe('no-referrer');
  expect(headers['permissions-policy']).toContain('microphone=()');
  expect(headers['cache-control']).toBe('no-cache');
});

test('the studio opens, cross-origin isolated, with nothing refused by the policy', async ({
  page,
}) => {
  const refused: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error' && /Content Security Policy|blocked/i.test(message.text())) {
      refused.push(message.text());
    }
  });
  await page.goto('/');
  await expect(page.locator('#root > *').first()).toBeVisible({ timeout: 30_000 });
  expect(await page.evaluate(() => window.crossOriginIsolated)).toBe(true);
  expect(refused).toEqual([]);
});

test('the shipped Backstage is beside the app, with its models as glTF', async ({ request }) => {
  const manifest = await request.get('/backstage/backstage.json');
  expect(manifest.status()).toBe(200);
  expect(manifest.headers()['content-type']).toMatch(/^application\/json/);
  const text = await manifest.text();
  const model = /"(models\/[^"]+\.glb)"/.exec(text)?.[1];
  expect(model, 'a model in backstage.json').toBeTruthy();
  const glb = await head(`/backstage/${model}`);
  expect(glb.status).toBe(200);
  expect(glb.headers['content-type']).toBe('model/gltf-binary');
  expect(String(glb.headers['cache-control'])).toContain('max-age=3600');
});

test('speak line’s engine is beside the app, its WebAssembly as WebAssembly', async ({
  request,
}) => {
  const files = await request.get('/speech/kokoro/files.json');
  expect(files.status()).toBe(200);
  const wasm = await head('/speech/ort/ort-wasm-simd-threaded.wasm');
  expect(wasm.status).toBe(200);
  expect(wasm.headers['content-type']).toBe('application/wasm');
  const model = await head('/speech/kokoro/model_quantized.onnx');
  expect(model.status).toBe(200);
  expect(model.headers['content-type']).toBe('application/octet-stream');
});

test('the AAC encoder is beside the app, with its licences and its source (11.5, 0094)', async ({
  request,
}) => {
  const worker = await head('/aac-encoder/mediabunny-aac-encoder.worker.js');
  expect(worker.status).toBe(200);
  expect(worker.headers['content-type']).toMatch(/^text\/javascript/);
  expect(String(worker.headers['cache-control'])).toBe('public, max-age=3600');
  const licence = await request.get('/aac-encoder/COPYING.LGPLv2.1.txt');
  expect(licence.status()).toBe(200);
  expect(licence.headers()['content-type']).toMatch(/^text\/plain/);
  expect(await licence.text()).toContain('GNU LESSER GENERAL PUBLIC LICENSE');
  expect((await request.get('/aac-encoder/LICENSE-MPL-2.0.txt')).status()).toBe(200);
  expect(await (await request.get('/aac-encoder/SOURCE.txt')).text()).toContain(
    'github.com/FFmpeg/FFmpeg/tree/60a2818f76dcd1fee3155b1791304af104a0fc1b',
  );
});

test('the AAC encoder starts in the page, under its security policy (11.5, 0094)', async ({
  page,
}) => {
  await page.goto('/');
  expect(await page.evaluate(() => window.crossOriginIsolated)).toBe(true);
  // As the export does: a worker from the file, asked to start one encoder (mono, 48 kHz).
  const reply = await page.evaluate(
    () =>
      new Promise<unknown>((resolve) => {
        const worker = new Worker('/aac-encoder/mediabunny-aac-encoder.worker.js');
        const done = (answer: unknown) => {
          worker.terminate();
          resolve(answer);
        };
        worker.addEventListener('message', (e: MessageEvent<{ id: number; success: boolean }>) =>
          done(e.data.id === 0 ? { success: e.data.success } : { stray: true }),
        );
        worker.addEventListener('error', (e) => done({ error: e.message || 'failed to load' }));
        setTimeout(() => done({ error: 'no answer in 30 s' }), 30_000);
        worker.postMessage({
          id: 0,
          command: {
            type: 'init',
            data: { numberOfChannels: 1, sampleRate: 48_000, bitrate: 128_000 },
          },
        });
      }),
  );
  expect(reply).toEqual({ success: true });
});

/**
 * A film's and a class's own models, under the policy. The browser tests run without it, and in
 * the released 0.1.3 it stopped every one of these (S4, 28 Dec 2026): the import worker made code
 * from text, and the stage read a model from the page's own memory at a `blob:` address, which the
 * policy refuses.
 */
test.describe('models that aren’t Backstage’s', () => {
  /**
   * Bigger than the import keeps, so it makes them smaller, and see-through in places. Magenta, as
   * nothing else on the stage is: a model that couldn't be read is a grey shape there.
   */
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

  /** A device with a class of one pupil and nothing else on it, and what the policy refuses. */
  async function device(browser: Browser) {
    const context = await browser.newContext({
      baseURL: test.info().project.use.baseURL,
      viewport: { width: 1366, height: 768 },
    });
    const page = await context.newPage();
    const refused: string[] = [];
    page.on('console', (message) => {
      if (message.type() === 'error' && /Content Security Policy/i.test(message.text()))
        refused.push(message.text());
    });
    // Without the system's file pickers, which a test can't drive, files are downloaded and chosen.
    await page.addInitScript(() => {
      delete (window as unknown as Record<string, unknown>).showSaveFilePicker;
      delete (window as unknown as Record<string, unknown>).showOpenFilePicker;
    });
    await page.goto('/?example');
    await page.evaluate(async () => {
      const root = await navigator.storage.getDirectory();
      const classes = await root.getDirectoryHandle('classes', { create: true });
      const handle = await classes.getFileHandle('class.json', { create: true });
      const file = await handle.createWritable();
      const sam = { id: 'sam', name: 'Sam', picture: null };
      await file.write(JSON.stringify({ version: 1, pupils: [sam] }));
      await file.close();
    });
    await page.goto('/');
    return { page, refused };
  }

  const classModels = async (page: Page) => {
    await page.getByRole('button', { name: 'Settings' }).click();
    return page.getByRole('region', { name: 'Class models' });
  };
  const filmMenu = async (page: Page, item: string) => {
    await page.getByRole('button', { name: /^Film:/ }).click();
    await page.getByRole('menuitem', { name: item }).click();
  };
  /** The file a button downloads. */
  async function downloaded(page: Page, press: () => Promise<void>) {
    const [download] = await Promise.all([page.waitForEvent('download'), press()]);
    return { name: download.suggestedFilename(), buffer: readFileSync(await download.path()) };
  }
  /** How many of the picture's pixels are magenta, dark or light. */
  async function magenta(page: Page): Promise<number> {
    const png = await page.locator('canvas:visible').first().screenshot();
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
  /** The crate is drawn with its own picture, and nothing says a model is missing. */
  async function showsCrate(page: Page) {
    await expect.poll(() => magenta(page), { timeout: 60_000 }).toBeGreaterThan(200);
    await expect(page.getByText(/shown? as outlines/)).toHaveCount(0);
  }
  /** Goes to the Production stage; by the end, a model of the film's own is drawn on it. */
  async function onStage(page: Page, add?: () => Promise<void>) {
    await page.getByRole('tab', { name: /Production stage/ }).click();
    if (add) {
      await expect(page.locator('canvas').first()).toBeVisible({ timeout: 60_000 });
      expect(await magenta(page)).toBe(0);
      await add();
    }
    await showsCrate(page);
  }

  test('one is imported and shown, and travels in a film and in a model pack', async ({
    browser,
  }) => {
    test.setTimeout(240_000);
    const { box, glbFromMesh } = await import('@storystage/sketches/testing');
    const crate = await glbFromMesh(box([-0.5, 0, -0.5], [0.5, 1, 0.5]), bigPicture());

    const first = await device(browser);
    const models = await classModels(first.page);
    await models.getByRole('button', { name: 'Import a model…' }).click();
    const dialog = first.page.getByRole('dialog', { name: 'Import a model' });
    await dialog.locator('input[type="file"]').setInputFiles({
      name: 'wooden_crate.glb',
      mimeType: 'model/gltf-binary',
      buffer: Buffer.from(crate),
    });
    await dialog.getByText('A prop', { exact: true }).click();
    await dialog.getByText('Made it myself', { exact: true }).click();
    await dialog.getByRole('button', { name: 'Check model' }).click();
    await expect(dialog.getByRole('heading', { name: 'What Backstage did' })).toBeVisible({
      timeout: 60_000,
    });
    await dialog.getByRole('button', { name: 'Add to class models' }).click();
    await expect(models.getByText('Wooden crate', { exact: true })).toBeVisible();
    const pack = await downloaded(first.page, () =>
      models.getByRole('button', { name: 'Save models…' }).click(),
    );

    await first.page.getByRole('button', { name: 'Back to the names' }).click();
    await first.page.getByRole('row', { name: 'Sam' }).click();
    for (const name of ['Title', 'Logline', 'Synopsis'])
      await first.page.getByRole('textbox', { name, exact: true }).fill('The lost crate');
    await first.page.getByRole('button', { name: 'Add a scene' }).click();
    await onStage(first.page, async () => {
      await first.page.getByRole('button', { name: 'Props', exact: true }).click();
      await first.page.getByRole('searchbox', { name: 'Search Backstage' }).fill('wooden crate');
      await first.page.getByRole('button', { name: 'Add Wooden crate to the scene' }).click();
      const objects = first.page.getByRole('listbox', { name: 'Objects in this scene' });
      await expect(objects.getByRole('option', { name: /^woodenCrate/ })).toBeVisible();
    });
    const film = await downloaded(first.page, () => filmMenu(first.page, 'Save a copy…'));
    expect(first.refused).toEqual([]);
    await first.page.context().close();

    // On another device, whose class hasn't got the model: the film brings its own.
    const second = await device(browser);
    await second.page.getByRole('row', { name: 'Sam' }).click();
    const [chooser] = await Promise.all([
      second.page.waitForEvent('filechooser'),
      filmMenu(second.page, 'Open a copy…'),
    ]);
    await chooser.setFiles({ ...film, mimeType: 'application/octet-stream' });
    await expect(second.page.getByRole('button', { name: /^Film: The lost crate/ })).toBeVisible();
    await onStage(second.page);
    await second.page.getByRole('tab', { name: /Screening room/ }).click();
    await showsCrate(second.page);
    expect(second.refused).toEqual([]);
    await second.page.context().close();

    // And on a third, the class gets the model from the pack.
    const third = await device(browser);
    const there = await classModels(third.page);
    await there
      .getByLabel('A file of class models to open')
      .setInputFiles({ ...pack, mimeType: 'application/octet-stream' });
    await expect(there.getByText('Added 1 model to the class.')).toBeVisible({ timeout: 60_000 });
    await expect(there.getByText('Wooden crate', { exact: true })).toBeVisible();
    expect(third.refused).toEqual([]);
    await third.page.context().close();
  });

  test('an Alice world brings its own, their pictures made smaller', async ({ browser }) => {
    test.setTimeout(180_000);
    const { aliceModel, aliceModelEntries } = await import('@storystage/backstage-import/testing');
    const { modelClass, playerArchive, resourceClass } =
      await import('@storystage/a3p-import/testing-a3w');
    const model = await aliceModel({ name: 'Crate', parentClass: 'Prop', png: bigPicture() });
    const world = playerArchive({
      scene: {
        fields: '  Crate u_crate <- new Crate(resource: CrateResource.DEFAULT);',
        // In front of the camera, which is at the middle of the world and looks along -Z.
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

    const { page, refused } = await device(browser);
    await page.getByRole('row', { name: 'Sam' }).click();
    await filmMenu(page, 'Open an Alice world…');
    await page.getByLabel('An Alice world to open').setInputFiles({
      name: 'crate.a3w',
      mimeType: 'application/octet-stream',
      buffer: Buffer.from(world),
    });
    // The only model in it isn't from Alice's gallery, so the film asks about it before it opens.
    const asks = page.getByRole('dialog', { name: 'Where did this come from?' });
    await asks.getByText('Made it myself').click({ timeout: 60_000 });
    await asks.getByRole('button', { name: 'Open the film' }).click();
    const report = page.getByRole('dialog', { name: 'From Alice: crate' });
    await expect(report.getByRole('region', { name: 'Models that came across (1)' })).toBeVisible({
      timeout: 60_000,
    });
    await report.getByRole('button', { name: 'Start working' }).click();
    await onStage(page);
    expect(refused).toEqual([]);
    await page.context().close();
  });
});

test('the files Vite names by their content are kept for a year', async ({ request }) => {
  const page = await (await request.get('/')).text();
  const script = /src="(\/assets\/[^"]+\.js)"/.exec(page)?.[1];
  expect(script, 'the page’s script').toBeTruthy();
  const reply = await head(script ?? '');
  expect(reply.status).toBe(200);
  expect(String(reply.headers['cache-control'])).toContain('immutable');
  expect(reply.headers['content-type']).toMatch(/^text\/javascript/);
});

test('no folder is listed, and nothing starting with a dot is served', async () => {
  expect((await head('/backstage/models/')).status).toBe(403);
  expect((await head('/.htaccess')).status).toBe(403);
});

test('the real site is HTTPS only; a test server on another name isn’t sent there', async () => {
  const real = await head('/backstage/backstage.json', 'app.storystage.org');
  expect(real.status).toBe(301);
  expect(real.headers.location).toBe('https://app.storystage.org/backstage/backstage.json');
  expect((await head('/backstage/backstage.json')).status).toBe(200);
});
