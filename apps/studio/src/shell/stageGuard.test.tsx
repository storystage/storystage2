import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { Shell } from './Shell.tsx';

// A stage that can't be drawn is replaced by a message, and the rest of the studio goes on (7.20).
let broken = true;
function Production() {
  if (broken) throw new Error('A stage that can’t be drawn');
  return <p>Build and code</p>;
}

const errors = vi.fn();
beforeEach(() => {
  broken = true;
  errors.mockClear();
  // React says each fault it hands to a boundary, which is how Report a problem hears of it.
  vi.spyOn(console, 'error').mockImplementation(errors);
});
afterEach(() => void vi.restoreAllMocks());

const MESSAGE =
  'Something went wrong, so the Production stage can’t be shown. Your film is safe. You can carry on in the Storyboard, or try again.';
const REPORT = ' If this keeps happening, choose Report a problem in Settings.';

async function open() {
  const user = userEvent.setup();
  render(
    <Shell
      panels={{
        storyboard: <p>Plan your film</p>,
        production: <Production />,
        screening: <p>Watch the rough cut</p>,
      }}
      learn={<p>Guided films</p>}
      settings={<p>Class set-up</p>}
    />,
  );
  const tab = (name: string) => screen.getByRole('tab', { name });
  await user.click(tab('Production stage'));
  return { user, tab };
}

it('says so in the stage’s place, and the tabs, Learn and Settings go on', async () => {
  const { user, tab } = await open();
  expect(screen.getByRole('alert').textContent).toBe(MESSAGE);
  expect(screen.getByRole('heading', { level: 1, name: 'Production stage' })).toBeTruthy();
  expect(JSON.stringify(errors.mock.calls.map(String))).toContain('A stage that can’t be drawn');

  await user.click(screen.getByRole('button', { name: 'Settings' }));
  expect(screen.getByText('Class set-up')).toBeTruthy();
  await user.click(tab('Storyboard'));
  expect(screen.getByText('Plan your film')).toBeTruthy();
  expect(screen.queryByRole('alert')).toBeNull();
  await user.click(tab('Screening room'));
  expect(screen.getByText('Watch the rough cut')).toBeTruthy();
});

it('tries again, points to Report a problem if that fails, and keeps the focus', async () => {
  const { user, tab } = await open();
  const again = () => user.click(screen.getByRole('button', { name: 'Try again' }));
  await again();
  expect(screen.getByRole('alert').textContent).toBe(MESSAGE + REPORT);
  broken = false;
  await again();
  expect(screen.getByText('Build and code')).toBeTruthy();
  expect(document.activeElement).toBe(tab('Production stage'));
});

it('is tried afresh when the stage is opened again', async () => {
  const { user, tab } = await open();
  await user.click(tab('Storyboard'));
  broken = false;
  await user.click(tab('Production stage'));
  expect(screen.getByText('Build and code')).toBeTruthy();
});
