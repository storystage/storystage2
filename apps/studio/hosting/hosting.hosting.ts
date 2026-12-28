/**
 * The browser version as it will be hosted (WP15.6, decision 0046): the build, with `htaccess`
 * as `.htaccess`, served by a real Apache (the `browser` workflow). Bluehost serves it the same
 * way, so each rule in that file is checked here, then the page itself in Chromium.
 */
import { request as httpRequest } from 'node:http';
import { expect, test } from '@playwright/test';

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

test('a model the class imports is checked, and shows on the stage (S4, 28 Dec 2026)', async ({
  page,
}) => {
  // The browser tests run without the policy, which stopped both steps in the released app.
  test.setTimeout(150_000);
  const refused: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error' && /Content Security Policy/i.test(message.text()))
      refused.push(message.text());
  });
  const { box, glbFromMesh } = await import('@storystage/sketches/testing');
  const glb = await glbFromMesh(box([0, 0, 0], [1, 1, 1]));

  // A class of one pupil, where the browser version keeps it.
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.goto('/?example');
  await page.evaluate(async () => {
    const root = await navigator.storage.getDirectory();
    const classes = await root.getDirectoryHandle('classes', { create: true });
    const file = await (
      await classes.getFileHandle('class.json', { create: true })
    ).createWritable();
    await file.write(
      JSON.stringify({ version: 1, pupils: [{ id: 'sam', name: 'Sam', picture: null }] }),
    );
    await file.close();
  });
  await page.goto('/');

  await page.getByRole('button', { name: 'Settings' }).click();
  const models = page.getByRole('region', { name: 'Class models' });
  await models.getByRole('button', { name: 'Import a model…' }).click();
  const dialog = page.getByRole('dialog', { name: 'Import a model' });
  await dialog.locator('input[type="file"]').setInputFiles({
    name: 'wooden_crate.glb',
    mimeType: 'model/gltf-binary',
    buffer: Buffer.from(glb),
  });
  await dialog.getByText('A prop', { exact: true }).click();
  await dialog.getByText('Made it myself', { exact: true }).click();
  await dialog.getByRole('button', { name: 'Check model' }).click();
  await expect(dialog.getByRole('heading', { name: 'What Backstage did' })).toBeVisible({
    timeout: 60_000,
  });
  await dialog.getByRole('button', { name: 'Add to class models' }).click();
  await expect(models.getByText('Wooden crate', { exact: true })).toBeVisible();

  await page.getByRole('button', { name: 'Back to the names' }).click();
  await page.getByRole('row', { name: 'Sam' }).click();
  for (const name of ['Title', 'Logline', 'Synopsis'])
    await page.getByRole('textbox', { name, exact: true }).fill('The lost crate');
  await page.getByRole('button', { name: 'Add a scene' }).click();
  await page.getByRole('tab', { name: /Production stage/ }).click();
  await page.getByRole('button', { name: 'Props', exact: true }).click();
  await page.getByRole('searchbox', { name: 'Search Backstage' }).fill('wooden crate');
  // The stage reads the model from the page's own memory, at a `blob:` address.
  const read = page.waitForRequest((r) => r.url().startsWith('blob:'), { timeout: 30_000 });
  await page.getByRole('button', { name: 'Add Wooden crate to the scene' }).click();
  await expect(
    page
      .getByRole('listbox', { name: 'Objects in this scene' })
      .getByRole('option', { name: /^woodenCrate/ }),
  ).toBeVisible();
  const reply = await (await read).response();
  expect(refused).toEqual([]);
  expect(reply?.ok()).toBe(true);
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
