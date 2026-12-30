import {
  BROWSER_POLICY,
  browserHost,
  unreadablePolicy,
  type HostInterface,
  type PolicyInForce,
} from '@storystage/host';
import { memoryClassFolders, memoryFilePicker } from '@storystage/host/testing';
import { pretendUpdates } from '@storystage/host/testing/pretend-updates';
import { exampleProduction } from '@storystage/production';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import { App } from '../App.tsx';
import { editorSetting } from '../production/editorSetting.ts';
import { SettingsInForceCard } from './SettingsInForceCard.tsx';

// Spec 05 section 3.9: Settings says when this device's settings aren't all in force, and no line
// names the school unless the settings are its own.

/** The desktop app's policy with no file: the Prompter on, updates its own. */
const NONE: PolicyInForce = {
  ...BROWSER_POLICY,
  prompter: { ...BROWSER_POLICY.prompter, level: 'full' },
};
const SLIP: PolicyInForce = {
  ...NONE,
  source: 'file',
  diagnostic: 'Line 2: unknown setting, ignored.',
  set: ['editor.locked', 'prompter.dailyCap'],
};
const NOT_OURS: PolicyInForce = {
  ...NONE,
  source: 'file',
  trusted: false,
  diagnostic: 'The file wasn’t made by an administrator.',
  set: ['backstage.import'],
};
const UNREADABLE = unreadablePolicy('Line 3: there is no equals sign.');

const card = () => screen.queryByRole('region', { name: /settings/ });
const show = (policy: PolicyInForce) => render(<SettingsInForceCard policy={policy} />);

describe('the card in Settings', () => {
  it('says when the settings can’t be read, and what’s off', () => {
    show(UNREADABLE);
    const shown = screen.getByRole('region', {
      name: 'This device’s settings for StoryStage can’t be read',
    });
    expect(shown.textContent).toContain('None of them are in use.');
    expect(within(shown).getByText('Line 3: there is no equals sign.')).toBeTruthy();
    expect(within(shown).getByText('None')).toBeTruthy();
    expect(shown.textContent).toContain('Your films are fine.');
    expect(shown.textContent).not.toMatch(/school/i);
  });

  it('says when an administrator didn’t make the file, without naming the school', () => {
    show(NOT_OURS);
    const shown = screen.getByRole('region', {
      name: 'An administrator didn’t make the settings file on this device',
    });
    expect(shown.textContent).toContain('only to turn things off or limit them');
    expect(within(shown).getByText('backstage.import')).toBeTruthy();
    expect(shown.textContent).not.toMatch(/school/i);
  });

  it('shows for such a file with nothing else wrong, and no empty heading', () => {
    show({ ...NOT_OURS, diagnostic: null });
    expect(card()).toBeTruthy();
    expect(screen.queryByText('What’s wrong')).toBeNull();
  });

  it.each(['file', 'managed'] as const)('lists a school’s own settings in use (%s)', (source) => {
    show({ ...SLIP, source });
    const shown = screen.getByRole('region', {
      name: 'Some of your school’s settings aren’t in use',
    });
    expect(within(shown).getByText('Line 2: unknown setting, ignored.')).toBeTruthy();
    expect(
      within(shown)
        .getAllByRole('listitem')
        .map((li) => li.textContent),
    ).toEqual(['editor.locked', 'prompter.dailyCap']);
  });

  it('isn’t there with no policy, in the browser version, or with nothing wrong', () => {
    for (const policy of [NONE, BROWSER_POLICY, { ...SLIP, diagnostic: null }]) {
      show(policy);
      expect(card()).toBeNull();
      cleanup();
    }
  });
});

describe('the lines elsewhere', () => {
  beforeEach(() => {
    window.localStorage.clear();
    editorSetting.reset();
  });

  const hostWith = (policy: PolicyInForce): HostInterface => ({
    ...browserHost,
    policy,
    version: '1.0.0',
    classes: memoryClassFolders(),
    picker: memoryFilePicker(),
    storagePersistent: async () => true,
    updates: pretendUpdates({ managedBy: 'school' }),
    prompterKey: { add: async () => 'saved', status: async () => 'absent', remove: async () => {} },
    prompter: {
      status: async () => ({ available: false, reason: 'prompter_off' }),
      send: async function* () {},
    },
  });

  /** Everything off that a file can turn off. */
  const allOff = (policy: PolicyInForce): PolicyInForce => ({
    ...policy,
    prompter: { ...policy.prompter, level: 'off' },
    backstage: { ...policy.backstage, import: 'off' },
    editor: { default: 'blocks', locked: true },
  });

  /** The words of the Production stage, then of Settings. */
  async function read(policy: PolicyInForce) {
    const user = userEvent.setup();
    render(<App start={exampleProduction()} host={hostWith(policy)} />);
    await user.click(screen.getByRole('tab', { name: /Production stage/ }));
    await screen.findByText(/^The Prompter is/);
    const stage = document.body.textContent!;
    await user.click(screen.getByRole('button', { name: 'Settings' }));
    await screen.findByRole('region', { name: 'Class models' });
    return { stage, settings: document.body.textContent! };
  }

  it('name the school when the settings are its own', async () => {
    const { stage, settings } = await read(allOff({ ...SLIP, diagnostic: null }));
    expect(stage).toContain('The Prompter is switched off by your school.');
    expect(stage).toContain('Set to Blocks by your school');
    expect(settings).toContain('Your school has switched off importing models');
    expect(settings).toContain('Your school looks after updates');
    expect(settings).not.toContain('Settings says why');
  });

  it('send people to Settings when an administrator didn’t make the file', async () => {
    const { stage, settings } = await read(allOff(NOT_OURS));
    expect(stage).toContain(
      'The Prompter is off on this device. Settings says why, under Class set-up. Everything else works as usual.',
    );
    expect(stage).toContain('Set to Blocks on this device. Settings says why, under Class set-up.');
    expect(settings).toContain(
      'You can’t import models on this device. Settings says why, under Class set-up. Models already in the class stay.',
    );
    expect(settings).toContain(
      'Updates are off on this device. Settings says why, under Class set-up.',
    );
    expect(settings).toContain('An administrator didn’t make the settings file on this device');
    expect(stage + settings).not.toMatch(/your school/i);
  });

  it('say that either editor can be used when the settings can’t be read', async () => {
    const { stage, settings } = await read(UNREADABLE);
    expect(stage).toContain(
      'This device’s settings can’t be read, so you can use either editor. Settings says more, under Class set-up.',
    );
    expect(stage).toContain(
      'The Prompter is off on this device. Settings says why, under Class set-up.',
    );
    expect(settings).toContain('This device’s settings for StoryStage can’t be read');
    expect(stage + settings).not.toMatch(/your school/i);
  });
});
