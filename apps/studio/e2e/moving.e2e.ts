import { nodeId, type Expression, type NodeId, type Statement } from '@storystage/ast';
import { demoProduction, saveProduction, withFilmKind } from '@storystage/production';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { openFilm } from './parity/film.ts';

// Moving things as a film plays (spec 23), the whole way: the film's own blocks say what can be
// moved and what a drop does, and the viewer does it with the buttons, a mouse or a finger.

const self = (id: string): Expression => ({ id: nodeId(id), kind: 'this' });

/**
 * The demo film, with the fox in the first picture; in scene 1 the penguin can be moved, and says
 * something when it's put on the fox. With `asks`, only if the viewer says yes to a question first.
 */
function film(asks = false) {
  const p = demoProduction();
  const first = p.scenes.find((s) => s.id === 's1')!.method;
  const types = p.program.types.map((t) => {
    if (!t.methods.some((m) => m.id === first)) return t;
    const fieldOf = (name: string) => t.fields.find((f) => f.name === name)!.id;
    const list = (id: string, field: NodeId): Expression => ({
      id: nodeId(`${id}l`),
      kind: 'arrayOf',
      of: { kind: 'story', name: 'Model' },
      items: [{ id: nodeId(`${id}f`), kind: 'fieldRef', target: self(`${id}t`), field }],
    });
    const say: Statement = {
      id: nodeId('movesay'),
      kind: 'call',
      target: {
        id: nodeId('movesayf'),
        kind: 'fieldRef',
        target: self('movesayt'),
        field: fieldOf('penguin'),
      },
      callee: { kind: 'story', name: 'say' },
      args: { text: { id: nodeId('movesayw'), kind: 'text', value: 'You found me!' } },
      // Long enough to be seen on a slow computer: it's a second otherwise.
      details: { duration: { id: nodeId('movesayd'), kind: 'number', value: 20 } },
    };
    const ask: Statement = {
      id: nodeId('moveif'),
      kind: 'if',
      condition: {
        id: nodeId('moveask'),
        kind: 'functionCall',
        target: self('moveaskt'),
        callee: { kind: 'story', name: 'getBooleanFromUser' },
        args: { message: { id: nodeId('moveaskw'), kind: 'text', value: 'Is it the fox?' } },
        details: {},
      },
      then: [say],
      else: [],
    };
    const on = (
      id: string,
      event: string,
      args: Record<string, Expression>,
      body: Statement[],
    ) => ({
      id: nodeId(id),
      kind: 'listener' as const,
      event,
      args,
      details: {},
      params: [],
      body,
    });
    const penguin = fieldOf('penguin');
    return {
      ...t,
      listeners: [
        on('movelet', 'letViewerMove', { objects: list('moveleta', penguin) }, []),
        on(
          'movedrop',
          'droppedOn',
          { objects: list('movedropa', penguin), onto: list('movedropb', fieldOf('fox')) },
          [asks ? ask : say],
        ),
      ],
    };
  });
  const scenes = p.scenes.map((s) => {
    if (s.id !== 's1') return s;
    const objects = s.setup.objects.map((o) =>
      o.id === 'fox'
        ? { ...o, transform: { ...o.transform, position: { x: -1.5, y: 0, z: 0.5 } } }
        : o,
    );
    return { ...s, setup: { ...s.setup, objects } };
  });
  return saveProduction(
    withFilmKind({ ...p, scenes, program: { ...p.program, types } }, 'interactive'),
  );
}

const badge = (within: Locator) => within.locator('.mv-badge');

/** Where the badge is, once it has stopped moving. */
async function settled(within: Locator) {
  let last = '';
  await expect
    .poll(async () => {
      const box = JSON.stringify(await badge(within).boundingBox());
      const still = box === last && box !== 'null';
      last = box;
      return still;
    })
    .toBe(true);
  const { x, y, width, height } = JSON.parse(last) as Record<
    'x' | 'y' | 'width' | 'height',
    number
  >;
  return { x: x + width / 2, y: y + height / 2 };
}

/** The film playing at scene 1 in the Screening room, waiting for its viewer. */
async function screening(page: Page, shown = film()) {
  await openFilm(page, shown, 'Blocks');
  await page.getByRole('tab', { name: 'Screening room' }).click();
  const room = page.getByRole('region', { name: 'Rough cut' });
  const play = room.getByRole('button', { name: 'Play', exact: true });
  await expect(play).toBeEnabled({ timeout: 60_000 });
  await play.click();
  await expect(room.getByText(/Drag something in the picture, or use Move things/)).toBeVisible({
    timeout: 30_000,
  });
  return room;
}

/** Puts the penguin on the fox with the buttons, by keyboard only. */
async function putOnTheFox(page: Page, within: Locator, said = 'You found me!') {
  const press = async (name: string | RegExp) => {
    const button = within.getByRole('button', { name });
    await button.focus();
    await page.keyboard.press('Enter');
  };
  // The only thing to move, so opening the strip chooses it.
  await press('Move things');
  await press('Move it to…');
  await press(/fox/);
  // Held on it isn't dropped on it.
  await expect(within.getByText(said)).toHaveCount(0);
  await press('Done');
  await expect(within.getByText(said)).toBeVisible();
}

test('the buttons move something, and Done drops it, in the Screening room', async ({ page }) => {
  test.setTimeout(120_000);
  const room = await screening(page);
  await putOnTheFox(page, room);
});

test('and in full screen, where they are under the picture', async ({ page }) => {
  test.setTimeout(120_000);
  const room = await screening(page);
  await room.getByRole('button', { name: 'Full screen', exact: true }).click();
  await expect.poll(() => page.evaluate(() => document.fullscreenElement !== null)).toBe(true);
  await putOnTheFox(page, room.locator('.sr-player'));
});

test('and in Rehearse', async ({ page }) => {
  test.setTimeout(120_000);
  await openFilm(page, film(), 'Blocks');
  const rehearse = page.getByRole('button', { name: 'Rehearse', exact: true });
  await expect(rehearse).toBeEnabled({ timeout: 60_000 });
  await rehearse.click();
  await expect(page.locator('.mv-badge')).toBeVisible({ timeout: 30_000 });
  await putOnTheFox(page, page.locator('body'));
});

// The question has the row under the picture while it's asked (spec 22 section 7): then Move things is
// as it was, still open, and whoever uses the keyboard is back in it.
for (const where of ['the Screening room', 'Rehearse'] as const)
  test(`a question takes the place of Move things, and gives it back, in ${where}`, async ({
    page,
  }) => {
    test.setTimeout(120_000);
    let within = page.locator('body');
    if (where === 'Rehearse') {
      await openFilm(page, film(true), 'Blocks');
      const rehearse = page.getByRole('button', { name: 'Rehearse', exact: true });
      await expect(rehearse).toBeEnabled({ timeout: 60_000 });
      await rehearse.click();
      await expect(badge(within)).toBeVisible({ timeout: 30_000 });
    } else within = await screening(page, film(true));
    const button = within.getByRole('button', { name: 'Move things' });
    const box = within.getByRole('group', { name: 'Question' });
    await putOnTheFox(page, within, 'Is it the fox?');
    await expect(box.getByText('Is it the fox?')).toBeFocused();
    await expect(button).toBeHidden();
    // Nothing moves until there's an answer.
    await expect(badge(within)).toHaveCount(0);
    await page.keyboard.press('Tab');
    await expect(box.getByRole('button', { name: 'Yes' })).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(within.getByText('You found me!')).toBeVisible();
    await expect(box).toHaveCount(0);
    await expect(button).toHaveAttribute('aria-expanded', 'true');
    // Back in the strip: the penguin is one press of Tab away.
    await page.keyboard.press('Tab');
    await expect(within.getByRole('button', { name: /^Move penguin/ })).toBeFocused();
  });

test('a mouse drags it across the picture, and it stays there after a pause', async ({ page }) => {
  test.setTimeout(120_000);
  const room = await screening(page);
  const from = await settled(room);
  // On the penguin itself, under its badge.
  await page.mouse.move(from.x, from.y + 30);
  await page.mouse.down();
  await page.mouse.move(from.x - 60, from.y + 30, { steps: 6 });
  await page.mouse.move(from.x - 140, from.y + 30, { steps: 6 });
  // Whoever is dragging it can see it, so its badge goes until it's let go.
  await expect(badge(room)).toHaveCount(0);
  await page.mouse.up();
  const to = await settled(room);
  expect(Math.abs(to.x - (from.x - 140))).toBeLessThan(10);
  await room.getByRole('button', { name: 'Pause', exact: true }).click();
  await expect(badge(room)).toHaveCount(0);
  await room.getByRole('button', { name: 'Play', exact: true }).click();
  expect(Math.abs((await settled(room)).x - to.x)).toBeLessThan(3);
});

test('a finger drags it onto the fox, and letting go drops it', async ({ page }) => {
  test.setTimeout(120_000);
  const room = await screening(page);
  const from = await settled(room);
  const cdp = await page.context().newCDPSession(page);
  const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', x = 0) =>
    cdp.send('Input.dispatchTouchEvent', {
      type,
      touchPoints: type === 'touchEnd' ? [] : [{ x: from.x + x, y: from.y + 30 }],
    });
  await touch('touchStart');
  // The fox is a little under a third of the picture's width away.
  const fox = (await room.locator('.sr-picture').boundingBox())!.width * 0.32;
  for (let step = 1; step <= 16; step++) await touch('touchMove', (fox * step) / 16);
  await expect(room.getByText('You found me!')).toHaveCount(0);
  await touch('touchEnd');
  await expect(room.getByText('You found me!')).toBeVisible();
});
