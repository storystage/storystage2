import { act, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GamepadCard } from './GamepadCard.tsx';

const pad = (down: number[], axes = [0, 0], mapping = 'standard') =>
  ({
    index: 0,
    id: 'A very particular gamepad',
    connected: true,
    mapping,
    axes,
    buttons: Array.from({ length: 17 }, (_, i) => ({ pressed: down.includes(i) })),
  }) as unknown as Gamepad;

describe('the gamepad check', () => {
  let here: (Gamepad | null)[] = [];
  let frames: FrameRequestCallback[] = [];
  const frame = (next: (Gamepad | null)[]) => {
    here = next;
    act(() => frames.splice(0).forEach((f) => f(0)));
  };
  beforeEach(() => {
    here = [];
    frames = [];
    vi.stubGlobal('requestAnimationFrame', (f: FrameRequestCallback) => frames.push(f));
    vi.stubGlobal('cancelAnimationFrame', () => (frames = []));
    Object.defineProperty(navigator, 'getGamepads', { configurable: true, value: () => here });
    Object.defineProperty(document, 'fullscreenElement', { configurable: true, value: null });
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    Reflect.deleteProperty(navigator, 'getGamepads');
    Reflect.deleteProperty(document, 'fullscreenElement');
  });
  const said = () => screen.getByRole('status').textContent;
  const list = () => screen.getByLabelText('What was heard').textContent;

  it('shows what’s pressed now, and keeps all it heard to copy, without the name', () => {
    render(<GamepadCard />);
    expect(said()).toBe('No gamepad heard yet.');
    frame([null, pad([0], [0, -1])]);
    expect(said()).toBe('Gamepad ready.');
    expect(screen.getByText('A very particular gamepad')).toBeTruthy();
    expect(screen.getByText('0.0, 1.0')).toBeTruthy();
    frame([pad([12], [0.9, 0])]);
    expect(list()).toContain('In the window, buttons heard: 0, 12\n');
    expect(list()).toContain('In the window, left stick heard: forwards, right\n');
    expect(list()).toContain('In full screen, buttons heard: none\n');
    expect(list()).not.toContain('particular');

    // Full screen has a list of its own, as a device can hear fewer buttons there.
    Object.defineProperty(document, 'fullscreenElement', {
      configurable: true,
      value: document.body,
    });
    frame([pad([1])]);
    expect(list()).toContain('In full screen, buttons heard: 1\n');
    frame([null]);
    expect(said()).toBe('The gamepad has disconnected.');
    expect(list()).toContain('buttons heard: 0, 12\n');
    frame([pad([])]);
    expect(said()).toBe('Gamepad ready.');
  });

  it('says when its layout isn’t known', () => {
    render(<GamepadCard />);
    frame([pad([0], [0, 0], '')]);
    expect(screen.getByText(/so it can’t be used in a film\.$/)).toBeTruthy();
    expect(list()).toContain('Standard layout: no');
  });
});
