import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

// A scene's planned length and its length now, and the button that makes the plan match (10.11;
// decision 0097), in both tabs.

test('a rehearsed scene shows both lengths, and one press makes the plan match', async ({
  page,
}) => {
  test.setTimeout(90_000);
  await page.goto('/?example');
  await page.getByRole('tab', { name: 'Storyboard' }).click();
  const details = page.locator('.sb-details');
  const card = page.getByRole('grid', { name: 'Scenes' }).getByRole('row').first();
  // Nothing has played, so there's only the plan.
  await expect(details.locator('.len-shown')).toHaveText(/^Planned \d+ s$/);
  await expect(details.getByRole('button', { name: /^Plan / })).toHaveCount(0);
  const planned = (await details.locator('.len-shown').textContent())!;

  await page.getByRole('tab', { name: /Production stage/ }).click();
  const lengths = page.getByRole('region', { name: 'Scene length' });
  await expect(lengths.locator('.len-shown')).toHaveText(planned);
  // A frame's length can be changed here too: far longer than the scene, so the two differ.
  const frame = lengths.getByRole('textbox', { name: 'Length of frame 1.1' });
  await frame.fill('30');
  await frame.press('Enter');
  const long = (await lengths.locator('.len-shown').textContent())!;
  expect(long).not.toBe(planned);

  const view = page.getByRole('region', { name: 'Scene view' });
  await view.getByRole('button', { name: 'Rehearse', exact: true }).click();
  await expect(lengths.locator('.len-shown')).toHaveText(/^Planned \d+ s, now \d+ s$/, {
    timeout: 45_000,
  });
  const now = /now (\d+) s/.exec((await lengths.locator('.len-shown').textContent())!)![1]!;
  const { violations } = await new AxeBuilder({ page }).include('.pr-scene-length').analyze();
  expect(violations).toEqual([]);
  const match = lengths.getByRole('button', { name: `Plan ${now} s`, exact: false });
  await match.click();
  await expect(lengths.locator('.len-shown')).toHaveText(`Planned ${now} s`);
  await expect(match).toHaveCount(0);
  await expect(lengths.locator('.len-focus')).toBeFocused();

  // The Storyboard says the same, on the scene's card too, and one Undo puts the plan back.
  await page.getByRole('tab', { name: 'Storyboard' }).click();
  await expect(details.locator('.len-shown')).toHaveText(`Planned ${now} s`);
  await expect(card.locator('.len-shown')).toHaveText(`Planned ${now} s`);
  const undo = page.getByRole('button', { name: /^Undo/ });
  await expect(undo).toHaveText('Undo: Change the planned length of scene 1');
  await undo.click();
  await expect(details.locator('.len-shown')).toHaveText(`${long}, now ${now} s`);
  // With the keyboard, the button says what the two words mean.
  const there = details.getByRole('button', { name: `Plan ${now} s`, exact: false });
  await there.focus();
  await page.keyboard.press('Shift+Tab');
  await page.keyboard.press('Tab');
  await expect(page.getByRole('tooltip')).toHaveText(/^Planned is the length you set/);
});
