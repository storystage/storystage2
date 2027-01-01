import { pretendClosing } from '@storystage/host/testing/pretend-closing';
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it } from 'vitest';
import { useClosing } from './Closing.tsx';

/** A window that asks, as the desktop apps' does (spec 05 section 6.7). */
function open(save: () => Promise<boolean>, exporting: () => boolean) {
  const closing = pretendClosing();
  function Window({ problem = null }: { problem?: string | null }) {
    return useClosing({ closing, save, exporting, problem });
  }
  const { rerender } = render(<Window />);
  return {
    ask: () => act(() => closing.press()),
    closed: closing.closed,
    fail: (problem: string) => rerender(<Window problem={problem} />),
  };
}

it('closes once the film is saved and nothing else is waiting', async () => {
  const { ask } = open(
    async () => true,
    () => false,
  );
  expect(await ask()).toBe('close');
  expect(screen.queryByRole('dialog')).toBeNull();
});

it('saves the film before asking about an exported film', async () => {
  const done: string[] = [];
  const { ask, closed } = open(
    async () => done.push('saved') > 0,
    () => done.push('looked') > 0,
  );
  expect(await ask()).toBe('stay');
  expect(done).toEqual(['saved', 'looked']);
  expect(screen.getByRole('dialog').textContent).toContain('is already saved.');
  await userEvent.click(screen.getByRole('button', { name: 'Close anyway' }));
  expect(closed()).toBe(true);
});

it('stays open when the save fails or breaks, and says why', async () => {
  let save: () => Promise<boolean> = async () => false;
  const { ask, closed, fail } = open(
    () => save(),
    () => false,
  );
  expect(await ask()).toBe('stay');
  fail('This device is out of room.');
  expect(screen.getByRole('dialog').textContent).toContain('This device is out of room.');
  await userEvent.click(screen.getByRole('button', { name: 'Go back to my film' }));
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(closed()).toBe(false);
  save = () => Promise.reject(new Error('broken'));
  expect(await ask()).toBe('stay');
  // Saved the next time: the question goes, and the window can.
  save = async () => true;
  expect(await ask()).toBe('close');
  expect(screen.queryByRole('dialog')).toBeNull();
});

it('says so when both the film and an exported film would be lost', async () => {
  const { ask } = open(
    async () => false,
    () => true,
  );
  expect(await ask()).toBe('stay');
  expect(screen.getByRole('dialog', { name: 'Your film isn’t saved' }).textContent).toContain(
    'You’ll also lose your exported film',
  );
});

it('in the browser version, has the browser ask only while an exported film would be lost', () => {
  let exporting = false;
  function Page() {
    return useClosing({
      closing: null,
      save: async () => true,
      exporting: () => exporting,
      problem: null,
    });
  }
  const { unmount } = render(<Page />);
  const asks = () => !window.dispatchEvent(new Event('beforeunload', { cancelable: true }));
  expect(asks()).toBe(false);
  exporting = true;
  expect(asks()).toBe(true);
  unmount();
  expect(asks()).toBe(false);
  // The desktop apps ask in their own window instead.
  open(
    async () => true,
    () => true,
  );
  expect(asks()).toBe(false);
});
