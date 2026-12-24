import AxeBuilder from '@axe-core/playwright';
import { nodeId } from '@storystage/ast';
import type { Expression, NodeId, Statement } from '@storystage/ast';
import { demoProduction, saveProduction } from '@storystage/production';
import { backstageId } from '@storystage/story-api';
import { expect, test, type Page } from '@playwright/test';
import { openFilm, undoButton } from './parity/film.ts';
import { isFocused, pressUntil, tilesRow } from './parity/ways.ts';

// A block on a joint in Tiles: "penguin make smoke" becomes "penguin's right wing wrist make smoke"
// from the menu on its object (the owner's choice of 24 Dec 2026). The joints are the ones
// the penguin's model has in Backstage, which here is only the penguin.

const SMOKE = nodeId('smokes');
const PENGUIN = backstageId('example/Flyer/penguin');

/** The demo film with "penguin make smoke" as its first scene, and a Backstage model for her. */
function film(): Uint8Array {
  const demo = demoProduction();
  const { program, scenes } = demo;
  const main = scenes[0]!.method;
  const scene = program.types.find((t) => t.methods.some((m) => m.id === main))!;
  const penguin: NodeId = scene.fields.find((f) => f.name === 'penguin')!.id;
  const target: Expression = {
    id: nodeId('smoket'),
    kind: 'fieldRef',
    target: { id: nodeId('smokef'), kind: 'this' },
    field: penguin,
  };
  const smoke: Statement = {
    id: SMOKE,
    kind: 'call',
    target,
    callee: { kind: 'story', name: 'makeEffect' },
    args: {
      effect: { id: nodeId('smokee'), kind: 'enum', type: 'ParticleEffect', value: 'smoke' },
    },
    details: {},
  };
  const types = program.types.map((t) =>
    t !== scene
      ? t
      : { ...t, methods: t.methods.map((m) => (m.id === main ? { ...m, body: [smoke] } : m)) },
  );
  const objects = scenes[0]!.setup.objects.map((o) =>
    o.id === 'penguin' ? { ...o, model: PENGUIN } : o,
  );
  return saveProduction({
    ...demo,
    program: { ...program, types },
    scenes: scenes.map((s, i) => (i === 0 ? { ...s, setup: { ...s.setup, objects } } : s)),
  });
}

/** Backstage with the demo film's penguin in it, whose model itself doesn't matter here. */
const backstage = {
  manifestVersion: '2.5.0',
  items: [
    {
      id: PENGUIN,
      section: 'cast',
      class: 'Flyer',
      displayName: 'Penguin',
      themes: [],
      files: { model: 'models/penguin.glb', thumbnail: 'thumbs/penguin.webp' },
      joints: ['head', 'leftWingWrist', 'rightWingWrist'],
      defaultSize: { height: 1 },
      budget: { triangles: 100, textureMaxPx: 16 },
      licence: 'CC0-1.0',
      credit: 'Penguin by StoryStage (CC0)',
      source: { url: 'https://storystage.org', retrieved: '2026-12-24' },
      origin: 'shipped',
      sketches: [],
    },
  ],
  sounds: [],
};

const subject = (page: Page) => tilesRow(page, SMOKE).locator('[data-subject]');
const menu = (page: Page) => page.getByRole('menu', { name: 'who or what does it', exact: true });
const joints = (page: Page) => page.getByRole('menu', { name: 'penguin’s joints' });

for (const by of ['pointer', 'keyboard'] as const)
  test(`a block goes to a joint and back, by ${by}`, async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.route(
      (url) => url.pathname.startsWith('/backstage/'),
      (route) =>
        route.request().url().endsWith('/backstage/backstage.json')
          ? route.fulfill({ json: backstage })
          : route.fulfill({ status: 404 }),
    );
    await openFilm(page, film(), 'Tiles');
    const row = tilesRow(page, SMOKE);
    await expect(row).toHaveAccessibleName('penguin make smoke add detail');

    // Its joints are the penguin's own, with the words the Pose panel gives them.
    const open = async () => {
      if (by === 'pointer') return subject(page).click();
      await row.focus();
      await page.keyboard.press('ArrowRight');
      await expect(subject(page)).toBeFocused();
      await page.keyboard.press('Enter');
    };
    await open();
    await expect(
      menu(page).getByRole('menuitemradio', { name: 'penguin', exact: true }),
    ).toBeChecked();
    const { violations } = await new AxeBuilder({ page })
      .include('.pr-tiles')
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
      .analyze();
    expect(violations.map((v) => v.id)).toEqual([]);
    const group = menu(page).getByRole('menuitem', { name: 'penguin’s joints' });
    const wrist = joints(page).getByRole('menuitem', { name: 'right wing wrist', exact: true });
    if (by === 'pointer') {
      await group.click();
      await wrist.click();
    } else {
      await pressUntil(page, 'ArrowDown', () => isFocused(group), 5);
      await page.keyboard.press('ArrowRight');
      await expect(joints(page)).toBeVisible();
      await pressUntil(page, 'ArrowDown', () => isFocused(wrist));
      await page.keyboard.press('Enter');
    }
    await expect(row).toHaveAccessibleName('penguin’s right wing wrist make smoke add detail');
    await expect(undoButton(page)).toHaveText(
      'Undo: Change penguin to penguin’s right wing wrist in penguin make',
    );

    // Back to the whole penguin, from a menu that opens on the joints.
    await open();
    await expect(group).toBeFocused();
    const whole = menu(page).getByRole('menuitemradio', { name: 'penguin', exact: true });
    if (by === 'pointer') await whole.click();
    else {
      await page.keyboard.press('ArrowUp');
      await expect(whole).toBeFocused();
      await page.keyboard.press('Enter');
    }
    await expect(row).toHaveAccessibleName('penguin make smoke add detail');
    expect(errors).toEqual([]);
  });
