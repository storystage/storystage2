import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { startProblemLog, stopProblemLog } from '@storystage/diagnostics';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { SettingsTabs } from '../settings/SettingsTabs.tsx';
import { Shell, type HistoryStep } from './Shell.tsx';
import { logFault } from './StageGuard.tsx';

// A stage that can't be drawn is replaced by a message, and the rest of the studio goes on (7.20).
let broken = new Set<string>();
function Stage({ name }: { name: string }) {
  if (broken.has(name)) throw new TypeError(`Ada said “${name}”`);
  return <p>{name} drawn</p>;
}

/** What Report a problem would say of it. */
const faults = () =>
  startProblemLog()
    .lines()
    .map((l) => l.text);
beforeEach(() => {
  broken = new Set(['Production stage']);
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  startProblemLog();
});
afterEach(() => {
  stopProblemLog();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

/** The shell with a film of numbered changes, and an Undo that takes the last one back. */
function Film() {
  const [film, setFilm] = useState(2);
  const go = (by: 1 | -1, onStep: HistoryStep) => {
    setFilm(film - by);
    onStep(by, film - by);
  };
  return (
    <Shell
      film={film}
      history={(onStep) => (
        <>
          <button onClick={() => go(1, onStep)}>Undo</button>
          <button onClick={() => go(-1, onStep)}>Redo</button>
        </>
      )}
      panels={{
        storyboard: <Stage name="Storyboard" />,
        production: <Stage name="Production stage" />,
        screening: <Stage name="Screening room" />,
      }}
      settings={
        <SettingsTabs
          start="about"
          pages={[
            {
              id: 'checks',
              cards: (
                <section>
                  <h2 id="st-problem-title">Report a problem</h2>
                  <button>Make a report</button>
                </section>
              ),
            },
            { id: 'about', cards: <p>About</p> },
          ]}
        />
      }
    />
  );
}

async function open() {
  const user = userEvent.setup();
  render(<Film />, { onCaughtError: logFault });
  const tab = (name: string) => screen.getByRole('tab', { name });
  await user.click(tab('Production stage'));
  const press = (name: string) => user.click(screen.getByRole('button', { name }));
  return { user, tab, press };
}

const message = () => screen.getByRole('alert').textContent;
const FIRST = (stage: string, other: string) =>
  `Something went wrong, so the ${stage} can’t be shown. Your film is still open. Try again, or carry on in the ${other}.`;
const STILL =
  'The Production stage still can’t be shown. If this started just after you changed something, Undo may put it right. If not, you or your teacher can tell us about it with Report a problem, in Settings under Checks & updates.';
const UNDONE =
  'That didn’t help: the Production stage still can’t be shown. Use Redo to get your change back. You or your teacher can tell us about it with Report a problem, in Settings under Checks & updates.';
const REDONE =
  'The Production stage still can’t be shown. You or your teacher can tell us about it with Report a problem, in Settings under Checks & updates.';

it('says so in the stage’s place, and the other stages and Settings go on', async () => {
  const { user, tab, press } = await open();
  expect(message()).toBe(FIRST('Production stage', 'Storyboard'));
  expect(screen.getByRole('heading', { level: 1, name: 'Production stage' })).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Report a problem' })).toBeNull();

  await press('Settings');
  expect(screen.getByRole('button', { name: 'Make a report' })).toBeTruthy();
  await user.click(tab('Storyboard'));
  expect(screen.getByText('Storyboard drawn')).toBeTruthy();
  expect(screen.queryByRole('alert')).toBeNull();
  await user.click(tab('Screening room'));
  expect(screen.getByText('Screening room drawn')).toBeTruthy();
});

it('says what to do if it still can’t, and opens Report a problem', async () => {
  const { press } = await open();
  await press('Try again');
  expect(message()).toBe(STILL);
  await press('Report a problem');
  expect(screen.getByRole('tab', { name: 'Checks & updates', selected: true })).toBeTruthy();
  expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Make a report' }));
});

it('is tried again when Undo changes the film, and gives the focus to its tab', async () => {
  const { tab, press } = await open();
  // Undone once, it still can't be shown; undone again, it can.
  await press('Undo');
  expect(message()).toBe(UNDONE);
  broken.clear();
  await press('Undo');
  expect(screen.getByText('Production stage drawn')).toBeTruthy();
  expect(document.activeElement).toBe(tab('Production stage'));
});

it('says how to get a change back after an Undo that didn’t help, and never sends anyone round again', async () => {
  const { user, tab, press } = await open();
  await press('Try again');
  expect(message()).toBe(STILL);
  await press('Undo');
  await press('Undo');
  expect(message()).toBe(UNDONE);
  await press('Try again');
  expect(message()).toBe(UNDONE);
  // One of the two is back, then both.
  await press('Redo');
  expect(message()).toBe(UNDONE);
  await press('Redo');
  expect(message()).toBe(REDONE);
  await user.click(tab('Storyboard'));
  await user.click(tab('Production stage'));
  expect(message()).toBe(REDONE);
});

it('counts as the same trouble until the stage has been well for a while', async () => {
  const { user, tab } = await open();
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'], shouldAdvanceTime: true });
  const again = async () => {
    await user.click(tab('Storyboard'));
    await user.click(tab('Production stage'));
  };
  await again();
  expect(message()).toBe(STILL);
  broken.clear();
  await again();
  expect(screen.getByText('Production stage drawn')).toBeTruthy();
  act(() => vi.advanceTimersByTime(6000));
  broken.add('Production stage');
  await again();
  expect(message()).toBe(FIRST('Production stage', 'Storyboard'));
});

it('doesn’t send anyone to a stage that can’t be shown either', async () => {
  broken.add('Storyboard');
  const { user, tab } = await open();
  expect(message()).toBe(
    'Something went wrong, so the Production stage can’t be shown. Your film is still open. Try again.',
  );
  await user.click(tab('Screening room'));
  expect(screen.getByText('Screening room drawn')).toBeTruthy();
});

it('tells the problem report which stage and what kind of fault, never the fault’s own words', async () => {
  broken.add('Storyboard');
  const { user, tab } = await open();
  expect(faults()[0]).toMatch(/^The Storyboard could not be drawn\. \(TypeError\b/);
  expect(faults().at(-1)).toMatch(/^The Production stage could not be drawn\. \(TypeError\b/);
  broken.add('Screening room');
  await user.click(tab('Screening room'));
  expect(faults().at(-1)).toMatch(/^The Screening room could not be drawn\. \(TypeError\b/);
  logFault(new Error('Ada'), {});
  expect(faults().at(-1)).toMatch(/^A part of the studio could not be drawn\. \(Error\b/);
  expect(faults().join()).not.toContain('Ada');
});
