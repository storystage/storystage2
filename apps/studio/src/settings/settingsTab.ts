/**
 * Which of Settings' seven tabs shows (the owner, 30 Dec 2026; 07-ux section 9.3a). The one last
 * chosen is kept on this device. Another part of the studio can ask for a card by its tab and its
 * title's id, as a stage that can't be shown asks for Report a problem: that isn't kept, as nobody
 * chose it.
 */
export const SETTINGS_TABS = [
  'class',
  'checks',
  'access',
  'voices',
  'prompter',
  'help',
  'about',
] as const;
export type SettingsTab = (typeof SETTINGS_TABS)[number];

/** A card to open Settings at. Each time it's asked for is a new object. */
export interface SettingsCard {
  readonly tab: SettingsTab;
  /** The id of the card's title. */
  readonly title: string;
}

const KEY = 'storystage.settingsTab';

/** The tab last chosen on this device, or `null` before there's one. */
export function lastSettingsTab(): SettingsTab | null {
  try {
    const kept = window.localStorage.getItem(KEY);
    return SETTINGS_TABS.find((tab) => tab === kept) ?? null;
  } catch {
    return null;
  }
}

export function keepSettingsTab(tab: SettingsTab): void {
  try {
    window.localStorage.setItem(KEY, tab);
  } catch {
    // Storage refused: Settings opens next time as if nobody had chosen.
  }
}

/** The card asked for, until Settings has shown it. */
export const settingsCard = (() => {
  const listeners = new Set<() => void>();
  let asked: SettingsCard | null = null;
  const set = (next: SettingsCard | null) => {
    asked = next;
    for (const l of [...listeners]) l();
  };
  return {
    get: () => asked,
    ask: (card: SettingsCard) => set({ ...card }),
    shown: () => set(null),
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
  };
})();

/** Report a problem's card, which a stage that can't be shown leads to. */
export const REPORT_CARD: SettingsCard = { tab: 'checks', title: 'st-problem-title' };
