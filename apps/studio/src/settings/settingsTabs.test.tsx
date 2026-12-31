import { browserHost, type HostInterface } from '@storystage/host';
import { memoryClassFolders, memoryFilePicker } from '@storystage/host/testing';
import { exampleProduction } from '@storystage/production';
import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../App.tsx';
import { words } from '../strings.ts';
import en from '../strings/en-GB.json';
import { PrompterUseCard } from './PrompterUse.tsx';
import { SettingsInForceCard, SettingsInForceMark } from './SettingsInForceCard.tsx';
import { SettingsTabs, TabMark, useTabShown } from './SettingsTabs.tsx';
import { settingsFrom } from './settingsFrom.ts';
import {
  REPORT_CARD,
  SETTINGS_TABS,
  keepSettingsTab,
  lastSettingsTab,
  settingsCard,
} from './settingsTab.ts';

// Settings in seven tabs (the owner, 30 Dec 2026; 07-ux section 9.3a).

beforeEach(() => window.localStorage.clear());

const tab = (name: string | RegExp) => screen.getByRole('tab', { name });
const chosen = () =>
  screen.getAllByRole('tab', { selected: true }).filter((t) => t.closest('.st-tabs'))[0]!
    .textContent;
/** The tab a card is in, and whether that tab shows. */
const place = (card: string) => {
  const panel = screen.getByRole('heading', { name: card }).closest('.st-tab-panel')!;
  const n = [...document.querySelectorAll('.st-tab-panel')].indexOf(panel);
  const by = document.querySelectorAll('.st-tab')[n]!;
  return `${by.textContent}${panel.hasAttribute('inert') ? '' : ', showing'}`;
};

describe('Settings in the studio', () => {
  const host = (extra: Partial<HostInterface> = {}): HostInterface => ({
    ...browserHost,
    classes: memoryClassFolders(),
    picker: memoryFilePicker(),
    storagePersistent: async () => true,
    ...extra,
  });
  const open = async (h = host()) => {
    const user = userEvent.setup();
    render(<App start={exampleProduction()} host={h} />);
    await user.click(screen.getByRole('button', { name: 'Settings' }));
    return user;
  };

  it('has the owner’s seven tabs, in order, with each card in its own', async () => {
    await open();
    const list = screen.getByRole('tablist', { name: 'Settings' });
    expect(
      within(list)
        .getAllByRole('tab')
        .map((t) => t.textContent),
    ).toEqual([
      'Class set-up',
      'Checks & updates',
      'Accessibility',
      'Voices',
      'The Prompter',
      'Help & guides',
      'About',
    ]);
    // Nobody has chosen a tab, and this device has no class.
    expect(place('Accessibility')).toBe('Accessibility, showing');
    expect(place('Self-test')).toBe('Checks & updates');
    expect(place('Gamepad check')).toBe('Checks & updates');
    expect(place('Report a problem')).toBe('Checks & updates');
    expect(place('Voices')).toBe('Voices');
    expect(place('Help and guides')).toBe('Help & guides');
    await waitFor(() => expect(place('Pupils and folders')).toBe('Class set-up'));
    // The browser version has no Prompter, and its tab says so.
    const note = screen.getAllByText(/^The Prompter isn’t part of the browser version/);
    expect(note.some((n) => n.closest('.st-tab-panel'))).toBe(true);
  });

  it('opens on the tab last chosen, after Settings closes and after a restart', async () => {
    const user = await open();
    await user.click(tab('Voices'));
    await user.click(screen.getByRole('button', { name: 'Settings' }));
    await user.click(screen.getByRole('button', { name: 'Settings' }));
    expect(chosen()).toBe('Voices');
    cleanup();
    await open();
    expect(chosen()).toBe('Voices');
  });
});

/** Tabs with a box to type in, as a card may have. */
function Box() {
  const [typed, setTyped] = useState('');
  const shown = useTabShown();
  return (
    <section>
      <h2 id="st-problem-title">Report a problem</h2>
      <button>Make a report</button>
      <input aria-label="Box" value={typed} onChange={(e) => setTyped(e.target.value)} />
      <p>{shown ? 'on show' : 'out of sight'}</p>
    </section>
  );
}
const pages = [
  { id: 'class', cards: <p>Pupils</p> },
  { id: 'checks', mark: <TabMark icon="download" said="an update" />, cards: <Box /> },
  { id: 'about', cards: <p>About it</p> },
] as const;

describe('SettingsTabs', () => {
  it('changes by the arrow keys, and keeps what each tab has', async () => {
    const user = userEvent.setup();
    render(<SettingsTabs pages={pages} start="checks" />);
    await user.type(screen.getByRole('textbox', { name: 'Box' }), 'half a wo');
    await user.click(tab(/^Checks/));
    await user.keyboard('{ArrowRight}');
    expect(chosen()).toBe('About');
    expect(screen.getByText('out of sight')).toBeTruthy();
    await user.keyboard('{ArrowLeft}');
    expect(screen.getByRole<HTMLInputElement>('textbox', { name: 'Box' }).value).toBe('half a wo');
    expect(screen.getByText('on show')).toBeTruthy();
  });

  it('says a mark after the tab’s name', () => {
    render(<SettingsTabs pages={pages} start="class" />);
    expect(tab(/^Checks & updates ?, an update$/)).toBeTruthy();
    expect(screen.getByTitle('An update')).toBeTruthy();
  });

  it('opens at a card asked for, with the focus there, and doesn’t keep that tab', () => {
    keepSettingsTab('about');
    const into = vi.fn();
    Element.prototype.scrollIntoView = into;
    act(() => settingsCard.ask(REPORT_CARD));
    render(<SettingsTabs pages={pages} start="class" />);
    expect(chosen()).toBe('Checks & updates, an update');
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Make a report' }));
    expect(into).toHaveBeenCalledOnce();
    expect(settingsCard.get()).toBeNull();
    expect(lastSettingsTab()).toBe('about');
    Reflect.deleteProperty(Element.prototype, 'scrollIntoView');
  });

  it('starts at `start` where the tab last chosen isn’t here, or isn’t one', () => {
    keepSettingsTab('voices');
    render(<SettingsTabs pages={pages} start="about" />);
    expect(chosen()).toBe('About');
    cleanup();
    window.localStorage.setItem('storystage.settingsTab', 'nonsense');
    render(<SettingsTabs pages={pages} start="about" />);
    expect(chosen()).toBe('About');
  });

  it('has no tabs for one page alone', () => {
    render(<SettingsTabs pages={pages.slice(0, 1)} start="class" />);
    expect(screen.queryByRole('tab')).toBeNull();
    expect(screen.getByText('Pupils')).toBeTruthy();
  });
});

describe('Class set-up’s note about this device’s settings', () => {
  const sources = ['none', 'file', 'managed', 'unreadable'] as const;
  it.each(
    sources.flatMap((source) =>
      [true, false].flatMap((trusted) =>
        ['Line 2: unknown setting, ignored.', null].map((diagnostic) => ({
          ...browserHost.policy,
          source,
          trusted,
          diagnostic,
        })),
      ),
    ),
  )('is there wherever a line sends somebody to it: $source, $trusted, $diagnostic', (policy) => {
    render(
      <>
        <SettingsInForceMark policy={policy} />
        <SettingsInForceCard policy={policy} />
      </>,
    );
    const sent = policy.source !== 'none' && settingsFrom(policy) !== 'school';
    const there = screen.queryByRole('heading', { level: 2 }) !== null;
    if (sent) expect(there).toBe(true);
    expect(screen.queryByTitle('A note about this device’s settings') !== null).toBe(there);
  });
});

it('reads the Prompter’s use again each time its tab shows', async () => {
  const user = userEvent.setup();
  let used = 3;
  const usage = {
    today: vi.fn(async () => ({ entries: [{ pupil: null, used }], dailyCap: 50 })),
  };
  const host = { classes: memoryClassFolders(), prompterUsage: usage };
  render(
    <SettingsTabs
      start="class"
      pages={[
        { id: 'class', cards: <p>Pupils</p> },
        { id: 'prompter', cards: <PrompterUseCard host={host as never} /> },
      ]}
    />,
  );
  expect(usage.today).not.toHaveBeenCalled();
  await user.click(tab('The Prompter'));
  expect(await screen.findByRole('cell', { name: '3 of 50' })).toBeTruthy();
  used = 4;
  await user.click(tab('Class set-up'));
  await user.click(tab('The Prompter'));
  expect(await screen.findByRole('cell', { name: '4 of 50' })).toBeTruthy();
});

it('names its tabs as they’re named wherever a line sends somebody to one', () => {
  const names = SETTINGS_TABS.map((id) => words.t(`settings.tab.${id}`));
  const sends = Object.entries(en as Record<string, string>).filter(([, said]) =>
    /Settings (›|under|says)/.test(said),
  );
  expect(sends.length).toBeGreaterThan(8);
  for (const [key, said] of sends)
    expect([key, names.some((name) => said.includes(name))]).toEqual([key, true]);
});
