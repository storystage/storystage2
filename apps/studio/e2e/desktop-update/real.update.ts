import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { asLeft, changeOlderFilm, OLDER_FILMS, readFiles } from '../olderFilm.ts';
import * as app from './theApp.ts';

// A trial only: the public 0.1.1, as people have it, on the real pilot channel.

const { SETUP, FROM, WANT } = process.env as Record<string, string>;

test(`the public ${FROM} takes the real ${WANT}, with its films`, async () => {
  test.setTimeout(40 * 60_000);
  app.run(SETUP!, ['/S']);
  expect(app.installed()?.version).toBe(FROM);
  const folder = 'C:\\ProgramData\\StoryStage';
  const policy = join(folder, 'policy.properties');
  mkdirSync(folder, { recursive: true });
  writeFileSync(policy, 'update.channel=pilot\n');
  for (const path of [folder, policy]) app.run('icacls', [path, '/setowner', '*S-1-5-32-544']);
  for (const film of OLDER_FILMS) {
    mkdirSync(join(app.DEVICE, film.key), { recursive: true });
    for (const [name, bytes] of asLeft(film))
      writeFileSync(join(app.DEVICE, film.key, name), bytes);
  }

  const old = await app.start();
  for (const { title } of OLDER_FILMS)
    await expect(old.page.getByRole('row', { name: new RegExp(title) })).toBeVisible({
      timeout: 60_000,
    });
  await expect.poll(() => app.kept()?.checked_from ?? '', { timeout: 120_000 }).not.toBe('');
  if (WANT !== FROM)
    await expect.poll(() => app.kept()?.finished?.version, { timeout: 20 * 60_000 }).toBe(WANT);
  await old.page.getByRole('row', { name: /Splashdown/ }).click();
  await app.openSettings(old.page);
  console.log(`${FROM} says: ${(await app.updates(old.page).innerText()).replaceAll('\n', ' / ')}`);
  await old.page.screenshot({ path: 'real/before.png' });
  await app.close(old);
  if (WANT !== FROM)
    await expect.poll(() => app.installed()?.version, { timeout: 10 * 60_000 }).toBe(WANT);
  await expect.poll(app.openCopies, { timeout: 60_000 }).toEqual([]);

  let now = await app.start();
  for (const film of WANT === FROM ? [] : OLDER_FILMS) {
    const files = () => Promise.resolve(readFiles(join(app.DEVICE, film.key)));
    const again = async () => {
      await app.close(now);
      return (now = await app.start()).page;
    };
    await changeOlderFilm(film, now.page, files, again);
    await again();
  }
  await now.page.getByRole('row', { name: /Splashdown/ }).click();
  await app.openSettings(now.page);
  await expect(app.updates(now.page)).toContainText(`Version ${WANT}`);
  console.log(`${WANT} says: ${(await app.updates(now.page).innerText()).replaceAll('\n', ' / ')}`);
  await now.page.screenshot({ path: 'real/after.png' });
  await app.close(now);
  await expect.poll(app.installerCopies, { timeout: 60_000 }).toEqual([]);
  expect(app.downloads()).toEqual([]);
});
