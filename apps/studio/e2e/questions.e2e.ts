import { AxeBuilder } from '@axe-core/playwright';
import { nodeId, type Expression, type Statement } from '@storystage/ast';
import { demoProduction, saveProduction, withFilmKind } from '@storystage/production';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { openFilm } from './parity/film.ts';

// What a film asks its viewer (spec 22 section 7), the whole way: the film's own block asks, the
// box under the picture takes the answer, and the film goes on with it.

const self = (id: string): Expression => ({ id: nodeId(id), kind: 'this' });
const words = (id: string, value: string): Expression => ({ id: nodeId(id), kind: 'text', value });

/**
 * The demo film, whose first scene asks for a whole number of apples and says it back. With
 * `choose`, a fox that isn't hungry has somewhere to choose too.
 */
function film(choose = false) {
  const p = demoProduction();
  const first = p.scenes.find((s) => s.id === 's1')!.method;
  const types = p.program.types.map((t) => {
    if (!t.methods.some((m) => m.id === first)) return t;
    const penguin = (id: string): Expression => ({
      id: nodeId(id),
      kind: 'fieldRef',
      target: self(`${id}t`),
      field: t.fields.find((f) => f.name === 'penguin')!.id,
    });
    const ask = (id: string, name: string, message: string): Expression => ({
      id: nodeId(id),
      kind: 'functionCall',
      target: self(`${id}t`),
      callee: { kind: 'story', name },
      args: { message: words(`${id}m`, message) },
      details: {},
    });
    const chooseFrom = (id: string, message: string, choices: string[]): Expression => {
      const asked = ask(id, 'getChoiceFromUser', message) as Expression & { kind: 'functionCall' };
      const list: Expression = {
        id: nodeId(`${id}l`),
        kind: 'arrayOf',
        of: { kind: 'story', name: 'Text' },
        items: choices.map((c, i) => words(`${id}c${i}`, c)),
      };
      return { ...asked, args: { ...asked.args, choices: list } };
    };
    const say = (id: string, text: string): Statement => ({
      id: nodeId(id),
      kind: 'call',
      target: penguin(`${id}p`),
      callee: { kind: 'story', name: 'say' },
      args: { text: words(`${id}w`, text) },
      // Long enough to be seen on a slow computer: it's a second otherwise.
      details: { duration: { id: nodeId(`${id}d`), kind: 'number', value: 20 } },
    });
    const body: Statement[] = [
      {
        id: nodeId('fruitif'),
        kind: 'if',
        condition: ask('askyes', 'getBooleanFromUser', 'Is the fox hungry?'),
        then: [
          {
            id: nodeId('fruitcmp'),
            kind: 'if',
            condition: {
              id: nodeId('fruiteq'),
              kind: 'compare',
              op: 'equal',
              left: ask('askhow', 'getIntegerFromUser', 'How many apples does it eat?'),
              right: { id: nodeId('fruitsev'), kind: 'wholeNumber', value: 7 },
            },
            then: [say('sayful', 'Seven apples!')],
            else: [say('saymor', 'Not enough.')],
          },
        ],
        else: choose
          ? [
              {
                id: nodeId('sleepif'),
                kind: 'if',
                condition: {
                  id: nodeId('sleepeq'),
                  kind: 'compare',
                  op: 'equal',
                  left: chooseFrom('askcho', 'Where does it sleep?', ['In a den', 'Up a tree']),
                  right: words('sleepwo', 'Up a tree'),
                },
                then: [say('sayclimb', 'Foxes can climb!')],
                else: [say('sayden', 'Good night.')],
              },
            ]
          : [say('saynot', 'Then it sleeps.')],
      },
    ];
    return { ...t, methods: t.methods.map((m) => (m.id === first ? { ...m, body } : m)) };
  });
  return saveProduction(withFilmKind({ ...p, program: { ...p.program, types } }, 'interactive'));
}

const box = (within: Page | Locator) => within.getByRole('group', { name: 'Question' });

async function screeningRoom(page: Page, asks = film()) {
  await openFilm(page, asks, 'Blocks');
  await page.getByRole('tab', { name: 'Screening room' }).click();
  const room = page.getByRole('region', { name: 'Rough cut' });
  const button = (name: string) => room.getByRole('button', { name, exact: true });
  await expect(button('Play')).toBeEnabled({ timeout: 60_000 });
  return { room, button, player: room.locator('.sr-player') };
}

test('a held key doesn’t answer, and the film goes on once a key is pressed again', async ({
  page,
}) => {
  test.setTimeout(150_000);
  const { room, button } = await screeningRoom(page);
  await button('Play').focus();
  await page.keyboard.press('Enter');
  // Space held down as the question comes, as somebody pressing it to jump would: a held key
  // comes again and again.
  await expect(async () => {
    await page.keyboard.down(' ');
    await expect(box(room)).toBeVisible({ timeout: 50 });
  }).toPass({ timeout: 30_000, intervals: [50] });
  for (let i = 0; i < 5; i++) await page.keyboard.down(' ');
  await expect(box(room).getByText('Is the fox hungry?')).toBeFocused();
  await page.keyboard.up(' ');
  await expect(box(room).getByText('Is the fox hungry?')).toBeFocused();
  expect((await new AxeBuilder({ page }).include('.ss-question').analyze()).violations).toEqual([]);

  await page.keyboard.press('Tab');
  await expect(box(room).getByRole('button', { name: 'Yes' })).toBeFocused();
  await page.keyboard.press(' ');
  // The next one, straight away: a new box, with the question read first.
  await expect(box(room).getByText(/^How many apples/)).toBeFocused();
  await page.keyboard.type('2.5');
  await page.keyboard.press('Enter');
  await expect(room.getByText('That needs a whole number, like 3.')).toBeVisible();
  expect((await new AxeBuilder({ page }).include('.ss-question').analyze()).violations).toEqual([]);
  await page.keyboard.press('Control+a');
  await page.keyboard.type('7');
  await page.keyboard.press('Enter');
  await expect(box(room)).toHaveCount(0);
  await expect(room.getByText('Seven apples!')).toBeVisible();
});

test('it’s asked in full screen, under a picture that’s all still there', async ({ page }) => {
  test.setTimeout(150_000);
  const { room, button, player } = await screeningRoom(page);
  await button('Play').click();
  await expect(box(room)).toBeVisible({ timeout: 30_000 });
  await button('Full screen').click();
  await expect.poll(() => page.evaluate(() => document.fullscreenElement !== null)).toBe(true);
  const whole = (await player.boundingBox())!;
  const picture = (await room.locator('.sr-picture').boundingBox())!;
  const asked = (await box(room).boundingBox())!;
  expect(picture.width / picture.height).toBeCloseTo(16 / 9, 1);
  expect(asked.y).toBeGreaterThanOrEqual(picture.y + picture.height - 1);
  expect(asked.y + asked.height).toBeLessThanOrEqual(whole.y + whole.height + 1);
  await box(room).getByRole('button', { name: 'No' }).click();
  await expect(box(room)).toHaveCount(0);
  await expect(player.getByText('Then it sleeps.')).toBeVisible();
});

test('a choice is a button for each, and the film goes by the one pressed (7.1)', async ({
  page,
}) => {
  test.setTimeout(150_000);
  const { room, button } = await screeningRoom(page, film(true));
  await button('Play').click();
  await box(room).getByRole('button', { name: 'No' }).click({ timeout: 30_000 });
  await expect(box(room).getByText('Where does it sleep?')).toBeFocused();
  await expect(box(room).getByRole('button')).toHaveText(['In a den', 'Up a tree']);
  expect((await new AxeBuilder({ page }).include('.ss-question').analyze()).violations).toEqual([]);
  await page.keyboard.press('Tab');
  await page.keyboard.press('Tab');
  await page.keyboard.press('Enter');
  await expect(room.getByText('Foxes can climb!')).toBeVisible();
});

test('Rehearse asks under the scene, and Stop puts the box away', async ({ page }) => {
  test.setTimeout(120_000);
  await openFilm(page, film(), 'Blocks');
  const rehearse = page.getByRole('button', { name: 'Rehearse', exact: true });
  await expect(rehearse).toBeEnabled({ timeout: 60_000 });
  await rehearse.click();
  await box(page).getByRole('button', { name: 'Yes' }).click({ timeout: 30_000 });
  await box(page).getByRole('textbox', { name: 'Your answer' }).fill('7');
  await box(page).getByRole('button', { name: 'Answer' }).click();
  await expect(page.locator('.pr-caption', { hasText: 'Seven apples!' })).toBeVisible();
  await page.getByRole('button', { name: 'Restart' }).click();
  await expect(box(page)).toBeVisible({ timeout: 30_000 });
  await page.getByRole('button', { name: 'Stop', exact: true }).click();
  await expect(box(page)).toHaveCount(0);
});
