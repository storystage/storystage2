import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { nodeId, type Statement } from '@storystage/ast';
import { demoProduction, saveProduction } from '@storystage/production';
import { openFilm } from './parity/film.ts';

// "Choose another model" on the real stage (spec 07 section 7.2): the object keeps its name, its
// blocks and its place. Backstage here has three models, whose files don't matter.

const model = (section: string, cls: string, name: string) => ({
  id: `storystage/${cls}/${name.toLowerCase()}`,
  section,
  class: cls,
  displayName: name,
  themes: [],
  files: { model: 'models/model.glb', thumbnail: 'thumbs/model.webp' },
  joints: section === 'props' ? 'prop-only' : ['root', 'head'],
  defaultSize: { height: 1 },
  budget: { triangles: 100, textureMaxPx: 16 },
  licence: 'CC0-1.0',
  credit: `${name} by StoryStage (CC0)`,
  source: { url: 'https://storystage.org', retrieved: '2026-12-29' },
  origin: 'shipped',
  sketches: [],
});

/** The demo film, whose penguin folds its wings in scene 1. */
function withWings() {
  const p = demoProduction();
  const first = p.scenes[0]!.method;
  const types = p.program.types.map((t) => {
    if (!t.methods.some((m) => m.id === first)) return t;
    const fold: Statement = {
      id: nodeId('foldwings'),
      kind: 'call',
      target: {
        id: nodeId('foldwho'),
        kind: 'fieldRef',
        target: { id: nodeId('foldthis'), kind: 'this' },
        field: t.fields.find((f) => f.name === 'penguin')!.id,
      },
      callee: { kind: 'story', name: 'foldWings' },
      args: {},
      details: {},
    };
    const methods = t.methods.map((m) => (m.id === first ? { ...m, body: [...m.body, fold] } : m));
    return { ...t, methods };
  });
  return saveProduction({ ...p, program: { ...p.program, types } });
}

async function openStage(page: Page, film?: Uint8Array) {
  await page.route(
    (url) => url.pathname.startsWith('/backstage/'),
    (route) =>
      route.request().url().endsWith('/backstage/backstage.json')
        ? route.fulfill({
            json: {
              manifestVersion: '2.5.0',
              items: [
                model('cast', 'Flyer', 'Owl'),
                model('cast', 'Biped', 'Robot'),
                model('props', 'Prop', 'Crate'),
              ],
              sounds: [],
            },
          })
        : route.fulfill({ status: 404 }),
  );
  if (film) await openFilm(page, film, 'Blocks');
  else {
    await page.goto('/?example');
    await page.getByRole('tab', { name: /Production stage/ }).click();
  }
  await page.setViewportSize({ width: 1366, height: 900 });
  await expect(page.getByText(/^In this shot:/)).toBeVisible({ timeout: 20_000 });
  await page.getByRole('button', { name: 'Unfold the objects in this scene' }).click();
  const objects = page.getByRole('region', { name: 'Objects in this scene' });
  await objects.getByRole('option', { name: /^penguin/ }).click();
  return objects;
}

test('an object takes another model, with the keyboard alone, and Undo gives it back', async ({
  page,
}) => {
  await openStage(page);
  const opener = page.getByRole('button', { name: 'Choose another model for penguin' });
  await opener.focus();
  await page.keyboard.press('Enter');
  const dialog = page.getByRole('dialog', { name: 'Another model for penguin' });
  await expect(dialog).toBeVisible();
  const axe = () =>
    new AxeBuilder({ page })
      .include('[role=dialog]')
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
      .analyze();
  expect((await axe()).violations).toEqual([]);

  await dialog.getByRole('button', { name: 'Choose Owl' }).focus();
  await page.keyboard.press('Enter');
  await expect(dialog.getByText(/^penguin will be Owl, in this scene only\./)).toBeFocused();
  expect((await axe()).violations).toEqual([]);
  await page.keyboard.press('Tab');
  await expect(dialog.getByRole('button', { name: 'Change it' })).toBeFocused();
  await page.keyboard.press('Enter');

  await expect(dialog).toHaveCount(0);
  await expect(opener).toBeFocused();
  const undo = page.getByRole('button', { name: /^Undo/ });
  await expect(undo).toHaveText('Undo: Change penguin’s model');
  // Its blocks are still its own.
  await expect(page.locator('.pr-workspace').getByText('penguin').first()).toBeVisible();
  await undo.click();
  await expect(undo).not.toHaveText(/model/);
});

test('a model that its blocks can’t work on is refused, and the block is shown', async ({
  page,
}) => {
  await openStage(page, withWings());
  await page.getByRole('button', { name: 'Choose another model for penguin' }).click();
  const dialog = page.getByRole('dialog', { name: 'Another model for penguin' });
  await dialog.getByRole('button', { name: 'Props', exact: true }).click();
  await dialog.getByRole('button', { name: 'Choose Crate' }).click();
  await expect(dialog.getByText(/^penguin can’t be Crate: /)).toBeFocused();
  await expect(dialog.getByRole('button', { name: 'Change it' })).toHaveCount(0);
  await dialog.getByRole('button', { name: 'Go to the block' }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.locator('.pr-workspace .blocklySelected')).toBeVisible();
  await expect(page.getByRole('button', { name: /^Undo/ })).not.toHaveText(/model/);
});
