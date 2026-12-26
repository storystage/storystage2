import { existsSync, readFileSync } from 'node:fs';
import { basename } from 'node:path';
import { expect, test } from '@playwright/test';
import { filmIsWhole, lastWords, prepare, write } from './steps.ts';
import {
  begin,
  close,
  type Copy,
  DATA,
  installed,
  onDisk,
  openFilm,
  removeByHand,
  removeSilently,
  start,
} from './theApp.ts';

// Removing the app keeps the films, unless someone ticks the box that says it deletes them.

prepare();

const ENGLISH = readFileSync(
  new URL('../../../desktop/src-tauri/windows/English.nsh', import.meta.url),
  'utf8',
);

/** The words we gave a message of the installer's, as they should be on the screen. */
const words = (name: string) =>
  new RegExp(`^LangString ${name} \\S+ "(.*)"$`, 'm')
    .exec(ENGLISH)![1]!
    .replaceAll('$\\n', '\n')
    .replaceAll('{{product_name}}', 'StoryStage 2');

async function filmsStay() {
  expect(installed()).toBeNull();
  expect(onDisk(lastWords())).toBe(true);
  await begin('0.0.1');
  const app = await start();
  await filmIsWhole(app.page);
  await close(app);
}

async function byHand(tick: boolean, open?: Copy) {
  const picture = test.info().outputPath('remover.png');
  try {
    expect(await removeByHand({ tick, picture, open })).toEqual({
      words: words('deleteAppData'),
      before: false,
      asked: open ? words('appRunningOkKill') : null,
    });
  } finally {
    for (const path of [picture, picture.replace('.png', '-open.png')])
      if (existsSync(path))
        await test.info().attach(basename(path), { path, contentType: 'image/png' });
  }
}

test('Removed without windows, a new copy opens the films', async () => {
  await begin('0.0.1');
  await removeSilently();
  await filmsStay();
});

test('Removed by hand, a new copy opens the films', async () => {
  await begin('0.0.1');
  await byHand(false);
  await filmsStay();
});

test('Removed by hand while it’s open, and closed as it asks, the last words are kept', async () => {
  await begin('0.0.1');
  const app = await start();
  await openFilm(app.page);
  await write(app.page);
  await byHand(false, app);
  await filmsStay();
});

// Last, as it deletes the film.
test('Removed with the box ticked, the films go, as it says', async () => {
  await begin('0.0.1');
  await byHand(true);
  expect(installed()).toBeNull();
  expect(existsSync(DATA)).toBe(false);
});
