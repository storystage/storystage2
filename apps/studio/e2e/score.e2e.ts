import { AxeBuilder } from '@axe-core/playwright';
import { nodeId, type Expression, type FieldDecl, type Statement } from '@storystage/ast';
import { demoProduction, saveProduction, withFilmKind } from '@storystage/production';
import { expect, test, type Locator } from '@playwright/test';
import { openFilm } from './parity/film.ts';

// The score a film shows its viewer (spec 22 section 2.1), the whole way: the film's own code
// changes its values, and the picture shows them, in Rehearse and in the Screening room.

const COINS = nodeId('coinsvar');
const KEY = nodeId('keyvar');
const CARRIES = nodeId('carryvar');
const LIVES = nodeId('livesvar');

const whole = (id: string, value: number): Expression => ({
  id: nodeId(id),
  kind: 'wholeNumber',
  value,
});
const text = (id: string, value: string): Expression => ({ id: nodeId(id), kind: 'text', value });
const truth = (id: string, value: boolean): Expression => ({
  id: nodeId(id),
  kind: 'boolean',
  value,
});
const variable = (
  id: FieldDecl['id'],
  name: string,
  type: string,
  initial: Expression,
  shown: string,
): FieldDecl => ({ id, kind: 'field', name, type: { kind: 'story', name: type }, initial, shown });

/** The demo film: its first scene finds three coins and the key, and says so for a while. */
function film(kind: 'interactive' | 'linear') {
  const p = demoProduction();
  const first = p.scenes.find((s) => s.id === 's1')!.method;
  const types = p.program.types.map((t) => {
    if (!t.methods.some((m) => m.id === first)) return t;
    const set = (id: string, field: FieldDecl['id'], value: Expression): Statement => ({
      id: nodeId(id),
      kind: 'assign',
      target: { id: nodeId(`${id}t`), kind: 'filmRef', field },
      value,
    });
    const say: Statement = {
      id: nodeId('sayfound'),
      kind: 'call',
      target: {
        id: nodeId('saywho'),
        kind: 'fieldRef',
        target: { id: nodeId('saythis'), kind: 'this' },
        field: t.fields.find((f) => f.name === 'penguin')!.id,
      },
      callee: { kind: 'story', name: 'say' },
      args: { text: text('saywords', 'Three coins, and a key!') },
      details: { duration: { id: nodeId('saylong'), kind: 'number', value: 20 } },
    };
    const body = [
      set('setcoins', COINS, whole('threecoins', 3)),
      set('setkey', KEY, truth('keyfound', true)),
      say,
    ];
    return {
      ...t,
      fields: [...t.fields, variable(LIVES, 'lives', 'WholeNumber', whole('twolives', 2), 'Lives')],
      methods: t.methods.map((m) => (m.id === first ? { ...m, body } : m)),
    };
  });
  const variables = [
    variable(COINS, 'coins', 'WholeNumber', whole('nocoins', 0), 'Coins'),
    variable(KEY, 'hasKey', 'Boolean', truth('nokeyyet', false), 'Has the key'),
    variable(CARRIES, 'carries', 'Text', text('basket', 'Grandma’s basket'), 'Carrying'),
  ];
  return saveProduction(withFilmKind({ ...p, program: { ...p.program, types, variables } }, kind));
}

const LINES = ['Coins: 3', 'Has the key: yes', 'Carrying: Grandma’s basket', 'Lives: 2'];

/** Every line is on the picture, at its right, and clear of `others`. */
async function clearOf(picture: Locator, others: readonly Locator[]) {
  const pic = (await picture.boundingBox())!;
  const lines = await picture.locator('.ss-score > span').all();
  expect(lines).toHaveLength(LINES.length);
  for (const line of lines) {
    const at = (await line.boundingBox())!;
    expect(at.x + at.width).toBeLessThanOrEqual(pic.x + pic.width);
    expect(at.y + at.height).toBeLessThanOrEqual(pic.y + pic.height);
    for (const other of others) {
      const o = (await other.boundingBox())!;
      const apart =
        at.x >= o.x + o.width ||
        o.x >= at.x + at.width ||
        at.y >= o.y + o.height ||
        o.y >= at.y + at.height;
      expect(apart, `${await line.textContent()} covers ${await other.textContent()}`).toBe(true);
    }
  }
}

test('Rehearse shows the score as it changes, and Stop takes it away', async ({ page }) => {
  test.setTimeout(120_000);
  await openFilm(page, film('interactive'), 'Blocks');
  await page.getByRole('button', { name: 'Rehearse', exact: true }).click();
  const picture = page.locator('div:has(> .pr-canvas)');
  await expect(page.locator('.ss-score > span')).toHaveText(LINES, { timeout: 60_000 });
  await expect(page.getByText('Three coins, and a key!').first()).toBeVisible();
  // Read out together once it's settled, not one by one.
  await expect(page.getByRole('status').filter({ hasText: 'Has the key: yes' })).toHaveCount(1, {
    timeout: 10_000,
  });
  expect((await new AxeBuilder({ page }).include('.ss-score').analyze()).violations).toEqual([]);
  await clearOf(picture, [page.locator('.pr-captions > *').first()]);
  await page.getByRole('button', { name: 'Stop', exact: true }).click();
  await expect(page.locator('.ss-score')).toHaveCount(0);
});

test('the Screening room shows it too, clear of the scene’s label, the captions and Leave full screen', async ({
  page,
}) => {
  test.setTimeout(150_000);
  // With no real full screen, the player fills the window, and has a button to leave.
  await page.addInitScript(() => {
    Element.prototype.requestFullscreen = () => Promise.reject(new TypeError('Not here'));
  });
  await openFilm(page, film('interactive'), 'Blocks');
  await page.getByRole('tab', { name: 'Screening room' }).click();
  const room = page.getByRole('region', { name: 'Rough cut' });
  const player = room.locator('.sr-player');
  await expect(room.getByRole('button', { name: 'Play', exact: true })).toBeEnabled({
    timeout: 60_000,
  });
  await room.getByRole('button', { name: 'Play', exact: true }).click();
  await expect(player.locator('.ss-score > span')).toHaveText(LINES, { timeout: 60_000 });
  await expect(player.locator('.sr-caption')).toBeVisible();
  await clearOf(player, [player.locator('.sr-player-label'), player.locator('.sr-caption')]);
  await room.getByRole('button', { name: 'Full screen' }).click();
  const leave = page.getByRole('button', { name: 'Leave full screen' });
  await expect(leave).toBeVisible();
  await clearOf(player, [leave, player.locator('.sr-player-label')]);
});

test('a linear film has no score', async ({ page }) => {
  test.setTimeout(120_000);
  await openFilm(page, film('linear'), 'Blocks');
  await page.getByRole('button', { name: 'Rehearse', exact: true }).click();
  await expect(page.locator('.pr-captions')).toContainText('Three coins, and a key!', {
    timeout: 60_000,
  });
  await expect(page.locator('.ss-score')).toHaveCount(0);
});
