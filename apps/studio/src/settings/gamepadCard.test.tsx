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
  const list = () => screen.getByLabelText('What the gamepad did').textContent;

  it('shows what’s pressed now, and keeps it all to copy, without the name', () => {
    render(<GamepadCard />);
    expect(said()).toBe('No gamepad found yet. Press any button on it.');
    frame([null, pad([0], [0, -1])]);
    expect(said()).toBe('Gamepad ready.');
    expect(screen.getByText('A very particular gamepad')).toBeTruthy();
    expect(screen.getByText('0.0, 1.0')).toBeTruthy();
    frame([pad([12], [0.9, 0])]);
    expect(list()).toContain('In the window, buttons pressed: 0, 12\n');
    expect(list()).toContain('In the window, left stick pushed: forwards, right\n');
    expect(list()).toContain('In full screen, buttons pressed: none\n');
    expect(list()).not.toContain('particular');

    // Full screen has a list of its own, as a device can hear fewer buttons there.
    Object.defineProperty(document, 'fullscreenElement', {
      configurable: true,
      value: document.body,
    });
    frame([pad([1])]);
    expect(list()).toContain('In full screen, buttons pressed: 1\n');
    frame([null]);
    expect(said()).toBe('The gamepad has disconnected.');
    expect(list()).toContain('Gamepad found: yes, and it has gone\n');
    expect(list()).toContain('buttons pressed: 0, 12\n');
    frame([pad([])]);
    expect(said()).toBe('Gamepad ready.');
  });

  it('has a list to copy where nothing is found, or the page may not ask', () => {
    render(<GamepadCard />);
    expect(list()).toMatch(/^Gamepad found: no\nPage may ask for gamepads: yes\n/);
    expect(list()).toMatch(/Page has the focus: (yes|no)\n/);
    Object.defineProperty(navigator, 'getGamepads', {
      configurable: true,
      value: () => {
        throw new DOMException('Not allowed', 'SecurityError');
      },
    });
    frame([]);
    expect(said()).toBe('No gamepad found yet. Press any button on it.');
    expect(list()).toMatch(/^Gamepad found: no\nPage may ask for gamepads: no\n/);
  });

  it('says when its layout isn’t known', () => {
    render(<GamepadCard />);
    frame([pad([0], [0, 0], '')]);
    expect(said()).toBe('Gamepad found.');
    expect(
      screen.getByText(/so this gamepad won’t work in films\. .*If not, try another gamepad\.$/),
    ).toBeTruthy();
    expect(list()).toContain('Standard layout: no');
  });
});
