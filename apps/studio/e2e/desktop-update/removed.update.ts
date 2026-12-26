import { existsSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { filmIsWhole, lastWords, prepare } from './steps.ts';
import {
  begin,
  close,
  DATA,
  installed,
  onDisk,
  removeByHand,
  removeSilently,
  start,
} from './theApp.ts';

// Removing the app keeps the films, unless someone ticks the box that says it deletes them.

prepare();

/** The words in apps/desktop/src-tauri/windows/English.nsh. */
const TICK = 'Also delete my films, sounds and settings. This can’t be undone.';

async function filmsStay() {
  expect(installed()).toBeNull();
  expect(onDisk(lastWords())).toBe(true);
  await begin('0.0.1');
  const app = await start();
  await filmIsWhole(app.page);
  await close(app);
}

const byHand = async (tick: boolean) => {
  const picture = test.info().outputPath('remover.png');
  const box = await removeByHand({ tick, picture });
  await test.info().attach('remover', { path: picture, contentType: 'image/png' });
  expect(box).toEqual({ words: TICK, before: 'Off' });
};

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

// Last, as it deletes the film.
test('Removed with the box ticked, the films go, as it says', async () => {
  await begin('0.0.1');
  await byHand(true);
  expect(installed()).toBeNull();
  expect(existsSync(DATA)).toBe(false);
});
