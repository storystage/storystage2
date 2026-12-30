import { ThemeRoot } from '@storystage/ui';
import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ViewStep } from '@storystage/stage';
import { VIEW_STEPS, ViewPad } from './ViewPad.tsx';

// The scene view's buttons for moving the view (the owner, 24 Nov 2026, through S2): slide, circle
// round, tilt and zoom, each named in plain words, repeating while held.

/** A quick rhythm: first after 60 ms, then every 15 ms. */
const QUICK = { first: 60, every: 15 };

/**
 * A hold's test runs on fake timers, so a busy machine can't change how often it repeats: in
 * 200 ms, the first move and then one at 75, 90 … 195 ms.
 */
function holding() {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
  // Testing Library waits a 0 ms timeout after each step, and advances it on fake timers only
  // when it finds Jest's.
  vi.stubGlobal('jest', { advanceTimersByTime: (ms: number) => vi.advanceTimersByTime(ms) });
  const user = userEvent.setup({ delay: null });
  const wait = (ms: number) => act(() => vi.advanceTimersByTime(ms));
  return { user, wait };
}

function open(props: { isDisabled?: boolean } = {}) {
  const onMove = vi.fn<(step: ViewStep) => void>();
  const onMoveEnd = vi.fn();
  const pad = (more: { isDisabled?: boolean }) => (
    <ThemeRoot>
      <ViewPad onMove={onMove} onMoveEnd={onMoveEnd} repeat={QUICK} {...props} {...more} />
    </ThemeRoot>
  );
  const { rerender } = render(pad({}));
  return { onMove, onMoveEnd, disable: () => rerender(pad({ isDisabled: true })) };
}

const pad = () => screen.getByRole('toolbar', { name: 'Move the view' });

describe('ViewPad', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('names every button in plain words, in three groups', () => {
    open();
    const names = within(pad())
      .getAllByRole('button')
      .map((b) => b.getAttribute('aria-label'));
    expect(names).toEqual([
      'Slide left',
      'Slide up',
      'Slide down',
      'Slide right',
      'Circle round to the left',
      'Rise and look down',
      'Drop and look up',
      'Circle round to the right',
      'Zoom in',
      'Zoom out',
    ]);
    for (const group of ['Slide', 'Circle round and tilt', 'Zoom'])
      expect(within(pad()).getByRole('group', { name: group })).toBeTruthy();
    expect(VIEW_STEPS).toHaveLength(10);
  });

  it('moves once for a click, and says when the move ends', async () => {
    const user = userEvent.setup();
    const { onMove, onMoveEnd } = open();
    await user.click(screen.getByRole('button', { name: 'Zoom in' }));
    expect(onMove.mock.calls).toEqual([['zoomIn']]);
    expect(onMoveEnd).toHaveBeenCalledTimes(1);
  });

  it('repeats while held, as a held key does, and stops when let go', async () => {
    const { user, wait } = holding();
    const { onMove, onMoveEnd } = open();
    const circle = screen.getByRole('button', { name: 'Circle round to the left' });
    await user.pointer({ keys: '[MouseLeft>]', target: circle });
    expect(onMove).toHaveBeenCalledTimes(1);
    wait(200);
    expect(onMove).toHaveBeenCalledTimes(10);
    expect(onMove.mock.calls.every(([s]) => s === 'circleLeft')).toBe(true);
    expect(onMoveEnd).not.toHaveBeenCalled();
    await user.pointer({ keys: '[/MouseLeft]', target: circle });
    wait(100);
    expect(onMove).toHaveBeenCalledTimes(10);
    expect(onMoveEnd).toHaveBeenCalledTimes(1);
  });

  it('repeats while Space is held on a button, from the keyboard', async () => {
    const { user, wait } = holding();
    const { onMove, onMoveEnd } = open();
    screen.getByRole('button', { name: 'Rise and look down' }).focus();
    await user.keyboard('[Space>]');
    wait(200);
    expect(onMove).toHaveBeenCalledTimes(10);
    expect(onMove.mock.calls.every(([s]) => s === 'riseAndLookDown')).toBe(true);
    await user.keyboard('[/Space]');
    expect(onMoveEnd).toHaveBeenCalledTimes(1);
  });

  it('shows each button’s words as a tooltip, as keyboard focus reaches it', async () => {
    const user = userEvent.setup();
    open();
    await user.tab();
    await user.keyboard('{ArrowRight}');
    const tip = await screen.findByRole('tooltip');
    expect(tip.textContent).toBe(document.activeElement?.getAttribute('aria-label'));
    // Drawn outside the studio's root, so it takes the theme's colours and fonts with it.
    expect(tip.closest('.ss-root')).not.toBeNull();
    expect(tip.closest<HTMLElement>('.ss-root')!.style.getPropertyValue('--ss-text')).not.toBe('');
  });

  it('shows the name of what a finger holds, as a tooltip never comes for touch', async () => {
    const user = userEvent.setup();
    open();
    const left = screen.getByRole('button', { name: 'Slide left' });
    await user.pointer({ keys: '[TouchA>]', target: left });
    expect(within(pad()).getByText('Slide left')).toBeTruthy();
    await user.pointer({ keys: '[/TouchA]', target: left });
    expect(within(pad()).queryByText('Slide left')).toBeNull();
  });

  it('ends a hold when the buttons turn off in the middle of it, as a run starts', async () => {
    const { user, wait } = holding();
    const { onMove, onMoveEnd, disable } = open();
    await user.pointer({
      keys: '[MouseLeft>]',
      target: screen.getByRole('button', { name: 'Zoom in' }),
    });
    wait(150);
    // The first, then 75, 90 … 150 ms.
    expect(onMove).toHaveBeenCalledTimes(7);
    disable();
    expect(onMoveEnd).toHaveBeenCalledTimes(1);
    wait(150);
    expect(onMove).toHaveBeenCalledTimes(7);
  });

  it('moves between its buttons by the arrow keys, as a toolbar', async () => {
    const user = userEvent.setup();
    open();
    await user.tab();
    expect(document.activeElement?.getAttribute('aria-label')).toBe('Slide left');
    await user.keyboard('{ArrowRight}');
    expect(document.activeElement?.getAttribute('aria-label')).toBe('Slide up');
  });

  it('switches every button off while the view can’t move', async () => {
    const user = userEvent.setup({ pointerEventsCheck: 0 });
    const { onMove } = open({ isDisabled: true });
    const zoom = screen.getByRole('button', { name: 'Zoom out' });
    expect(zoom).toHaveProperty('disabled', true);
    await user.click(zoom);
    expect(onMove).not.toHaveBeenCalled();
  });
});
