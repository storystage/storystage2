import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { nodeId, type Statement } from '@storystage/ast';
import { demoProduction, saveProduction } from '@storystage/production';
import { openFilm, savedBytes, savedFilm } from './parity/film.ts';
import { openSettings } from './openSettings.ts';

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
  await expect(dialog.getByRole('button', { name: 'Change the model' })).toBeFocused();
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
  await expect(dialog.getByRole('button', { name: 'Change the model' })).toHaveCount(0);
  await dialog.getByRole('button', { name: 'Go to the block' }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.locator('.pr-workspace .blocklySelected')).toBeVisible();
  await expect(page.getByRole('button', { name: /^Undo/ })).not.toHaveText(/model/);
});

/** Imports a box `size` metres each way as a prop, in Settings. */
async function importBox(page: Page, name: string, size: number) {
  const { box, glbFromMesh } = await import('@storystage/sketches/testing');
  const half = size / 2;
  const glb = await glbFromMesh(box([0, 0, 0], [half, half, half]));
  const models = page.getByRole('region', { name: 'Class models' });
  await models.getByRole('button', { name: 'Import a model…' }).click();
  const dialog = page.getByRole('dialog', { name: 'Import a model' });
  await dialog.locator('input[type="file"]').setInputFiles({
    name: `${name}.glb`,
    mimeType: 'model/gltf-binary',
    buffer: Buffer.from(glb),
  });
  await dialog.getByText('A prop', { exact: true }).click();
  await dialog.getByText('Made it myself', { exact: true }).click();
  await dialog.getByRole('button', { name: 'Check model' }).click();
  await dialog.getByRole('button', { name: 'Add to class models' }).click({ timeout: 60_000 });
  await expect(models.getByText(name, { exact: true })).toBeVisible();
}

test('a model brought in from a file takes a stand-in’s place, then another does', async ({
  page,
}) => {
  test.setTimeout(150_000);
  await openFilm(page, saveProduction(demoProduction()), 'Blocks');
  await openSettings(page, 'Class set-up');
  await importBox(page, 'Wooden crate', 1);
  await importBox(page, 'Big crate', 2);
  await page.getByRole('button', { name: 'Back to Production stage' }).click();
  await page.getByRole('button', { name: 'Unfold the objects in this scene' }).click();
  const objects = page.getByRole('region', { name: 'Objects in this scene' });
  const fox = objects.getByRole('option', { name: /^fox/ });
  const dialog = page.getByRole('dialog', { name: 'Another model for fox' });

  const change = async (to: string) => {
    await fox.click();
    await page.getByRole('button', { name: 'Choose another model for fox' }).click();
    await dialog.getByRole('button', { name: 'Props', exact: true }).click();
    await dialog.getByRole('button', { name: `Choose ${to}` }).click();
    await dialog.getByRole('button', { name: 'Change the model' }).click();
    await expect(dialog).toHaveCount(0);
    await expect(fox).toContainText(to);
  };
  const saved = async () => {
    const { scenes, manifest } = await savedFilm(page);
    const object = scenes[0]!.setup.objects.find((o) => o.id === 'fox')!;
    return { object, packed: manifest.models.map((m) => m.item.displayName) };
  };

  await change('Wooden crate');
  const first = await saved();
  // The film takes the model with it, so it opens on a device without it.
  expect(first.packed).toEqual(['Wooden crate']);
  expect(first.object.class).toBe('Prop');
  await change('Big crate');
  const second = await saved();
  expect(second.object.model).not.toBe(first.object.model);
  expect(second.packed).toContain('Big crate');
  // Twice as big a model, and as tall on the stage as before.
  expect(second.object.transform.scale.y).toBeCloseTo(first.object.transform.scale.y / 2, 2);

  // Opened from the file on a device without the model, it's still that model.
  await openFilm(page, await savedBytes(page), 'Blocks');
  await openSettings(page, 'Class set-up');
  // Only here: the Production stage behind Settings names it, once the film's models are read.
  await expect(page.getByRole('region', { name: 'Class models' })).toContainText(
    'No class models yet.',
  );
  await page.getByRole('button', { name: 'Back to Production stage' }).click();
  await expect(fox).toContainText('Big crate');
  await expect(page.getByText(/can’t find/)).toHaveCount(0);
});
