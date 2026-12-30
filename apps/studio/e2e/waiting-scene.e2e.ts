import { nodeId, type Expression, type Statement } from '@storystage/ast';
import { demoProduction, saveProduction, withFilmKind } from '@storystage/production';
import { expect, test } from '@playwright/test';
import { openFilm } from './parity/film.ts';

// An interactive film in the Screening room (the owner's choice of 25 Dec 2026; S6's find): at a
// scene that waits for the viewer, the label, captions and bar wait with the picture, and a click
// takes them all where it takes the picture.

const text = (id: string, value: string): Expression => ({ id: nodeId(id), kind: 'text', value });
const self = (id: string): Expression => ({ id: nodeId(id), kind: 'this' });
const goToThree: Statement = {
  id: nodeId('waitgo1'),
  kind: 'call',
  target: self('waitgo2'),
  callee: { kind: 'story', name: 'goToScene' },
  args: { scene: text('waitgo3', 's3') },
  details: {},
};
const say = (id: string, words: string): Statement => ({
  id: nodeId(id),
  kind: 'call',
  target: {
    id: nodeId(`${id}t`),
    kind: 'fieldRef',
    target: self(`${id}s`),
    field: nodeId('scene1p'),
  },
  callee: { kind: 'story', name: 'say' },
  args: { text: text(`${id}w`, words) },
  details: {},
});
const on = (id: string, event: string, body: Statement[]) => ({
  id: nodeId(id),
  kind: 'listener' as const,
  event,
  args: {},
  details: {},
  params: [],
  body,
});

/** The demo film: in scene 1 a click says something, and a key goes to scene 3. */
function film() {
  const p = demoProduction();
  const first = p.scenes.find((s) => s.id === 's1')!.method;
  const listeners = [
    on('waitclick', 'clickOnScreen', [say('waitsay', 'You found me!')]),
    on('waitkey', 'keyPress', [goToThree]),
  ];
  const types = p.program.types.map((t) =>
    t.methods.some((m) => m.id === first) ? { ...t, listeners } : t,
  );
  return saveProduction(withFilmKind({ ...p, program: { ...p.program, types } }, 'interactive'));
}

test('a scene that waits holds the whole Screening room until the viewer acts', async ({
  page,
}) => {
  test.setTimeout(120_000);
  await openFilm(page, film(), 'Blocks');
  await page.getByRole('tab', { name: 'Screening room' }).click();
  const room = page.getByRole('region', { name: 'Rough cut' });
  const label = room.locator('.sr-player-label');
  const captions = room.locator('.sr-captions');
  const note = room.getByText(/^This scene is waiting for the viewer/);
  const time = () => room.getByRole('slider').getAttribute('aria-valuenow').then(Number);
  await room.getByRole('button', { name: 'Play', exact: true }).click({ timeout: 60_000 });

  // Its own blocks done, it waits: nothing moves on, however long.
  await expect(note).toBeVisible({ timeout: 60_000 });
  await expect(label).toHaveText(/^Scene 1/);
  const held = await time();
  await page.waitForTimeout(3_000);
  await expect(label).toHaveText(/^Scene 1/);
  await expect(room.getByRole('button', { name: 'Pause' })).toBeVisible();
  expect(await time()).toBe(held);

  // Paused, a click does nothing, then or on Play. The keyboard is on the button all along.
  const picture = room.locator('canvas');
  const button = (name: string) => room.getByRole('button', { name, exact: true });
  await button('Pause').click();
  await picture.click({ position: { x: 40, y: 40 } });
  await button('Play').click();
  await page.waitForTimeout(1_000);
  await expect(captions).toHaveCount(0);

  // What a click makes them say is captioned.
  await picture.click({ position: { x: 40, y: 40 } });
  await expect(captions).toContainText('You found me!');
  await expect(label).toHaveText(/^Scene 1/);

  // A key goes to scene 3, and the label, note and bar go too. It needs no click on the picture:
  // the button has the focus.
  await button('Pause').click();
  await button('Play').click();
  await expect(picture).not.toBeFocused();
  await page.keyboard.press('g');
  await expect(label).toHaveText(/^Scene 3/, { timeout: 30_000 });
  await expect(note).toHaveCount(0);
  await expect.poll(time).toBeGreaterThan(held);
  await expect(room.getByRole('button', { name: 'Play', exact: true })).toBeVisible({
    timeout: 60_000,
  });
});

test('in Rehearse, a key works straight after the button, with no click on the picture', async ({
  page,
}) => {
  test.setTimeout(90_000);
  await openFilm(page, film(), 'Blocks');
  const view = page.getByRole('region', { name: 'Scene view' });
  await view.getByRole('button', { name: 'Rehearse', exact: true }).click({ timeout: 40_000 });
  // It plays until a key or a click. Its line is up for a moment, which a busy machine can miss.
  await expect(view.getByRole('button', { name: 'Pause' })).toBeVisible({ timeout: 40_000 });
  await expect(view.locator('canvas')).not.toBeFocused();
  // Rehearse plays one scene, so it says where the key leads. A key before the scene listens does
  // nothing, so it's pressed until it's heard.
  await expect(async () => {
    await page.keyboard.press('g');
    await expect(view.getByText(/^Next: Ice shelf, evening/)).toBeVisible({ timeout: 2_000 });
  }).toPass({ timeout: 30_000 });
});
