import { expect, type Page } from '@playwright/test';

/** Settings' tabs, as named on them (07-ux section 9.3a). */
export const SETTINGS_TABS = [
  'Class set-up',
  'Checks & updates',
  'Accessibility',
  'Voices',
  'The Prompter',
  'Help & guides',
  'About',
] as const;
export type SettingsTabName = (typeof SETTINGS_TABS)[number];

/** Goes to one of Settings' tabs, which may have a mark after its name. */
export async function settingsTab(page: Page, name: SettingsTabName) {
  const tab = page
    .getByRole('tablist', { name: 'Settings' })
    .getByRole('tab', { name: new RegExp(`^${name}`) });
  await tab.click();
  await expect(tab).toHaveAttribute('aria-selected', 'true');
}

/**
 * Opens Settings at a tab. Before a name is chosen, the browser version has only Class set-up,
 * and no tabs.
 */
export async function openSettings(page: Page, name: SettingsTabName) {
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  await expect(page.locator('.st-tabs')).toBeVisible();
  if (name === 'Class set-up' && (await page.locator('.st-tab-list').count()) === 0) return;
  await settingsTab(page, name);
}
