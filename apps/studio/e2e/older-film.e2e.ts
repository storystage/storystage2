import { expect, test } from '@playwright/test';
import { asLeft, changeOlderFilm, OLDER_FILMS, type Files } from './olderFilm.ts';

// The update test (desktop-update/now.update.ts) does the same with the Windows app.

for (const older of OLDER_FILMS)
  test(`a film made in 0.1.1 opens, changes, saves and opens again: ${older.title}`, async ({
    page,
  }) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width: 1366, height: 900 });
    await page.goto('/?example');
    const film = [...asLeft(older)].map(([name, bytes]) => [name, [...bytes]] as const);
    await page.evaluate(
      async ([key, files]) => {
        let folder = await navigator.storage.getDirectory();
        for (const name of ['classes', 'pupils', 'device', key])
          folder = await folder.getDirectoryHandle(name, { create: true });
        for (const [name, bytes] of files) {
          const file = await (await folder.getFileHandle(name, { create: true })).createWritable();
          await file.write(new Uint8Array(bytes));
          await file.close();
        }
      },
      [older.key, film] as const,
    );
    const files = async (): Promise<Files> => {
      const read = await page.evaluate(async (key) => {
        let folder = await navigator.storage.getDirectory();
        for (const name of ['classes', 'pupils', 'device', key])
          folder = await folder.getDirectoryHandle(name);
        const found: [string, number[]][] = [];
        const all = folder as unknown as { values(): AsyncIterable<FileSystemFileHandle> };
        for await (const file of all.values())
          found.push([file.name, [...new Uint8Array(await (await file.getFile()).arrayBuffer())]]);
        return found;
      }, older.key);
      return new Map(read.map(([name, bytes]) => [name, new Uint8Array(bytes)]));
    };
    const open = async () => {
      await page.goto('/');
      await expect(page.getByRole('heading', { name: 'My films' })).toBeVisible();
      return page;
    };
    await changeOlderFilm(older, await open(), files, open);
  });
