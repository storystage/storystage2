import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { KeyButtons, type KeyButtonsProps } from './KeyButtons.tsx';

const key = (name: string, label = name, repeats = true) => ({ key: name, label, repeats });
const KEYS = [key('left'), key('right'), key('space', 'Space'), key('e', 'E', false)];

function strip(over: Partial<KeyButtonsProps> = {}) {
  /** "right down", "right up", as they were sent. */
  const sent: string[] = [];
  let hear: (key: string) => void = () => {};
  const props: KeyButtonsProps = {
    keys: KEYS,
    active: true,
    choice: { shown: true, stay: false },
    onChoice: vi.fn(),
    onDown: (k) => sent.push(`${k} down`),
    onUp: (k) => sent.push(`${k} up`),
    onKeyboard: (heard) => {
      hear = heard;
      return () => (hear = () => {});
    },
    ...over,
  };
  const view = render(<KeyButtons {...props} />);
  return {
    sent,
    onChoice: props.onChoice,
    keyboard: (k: string) => act(() => hear(k)),
    again: (p: Partial<KeyButtonsProps>) => view.rerender(<KeyButtons {...props} {...p} />),
    unmount: view.unmount,
  };
}
const button = (name: string) => screen.getByRole('button', { name });
const said = () => screen.getByRole('status').textContent;
const wait = (ms: number) => act(() => vi.advanceTimersByTime(ms));

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

describe('a button is its key', () => {
  it('is down for as long as it’s held, and repeats as a keyboard does', () => {
    const { sent } = strip();
    fireEvent.pointerDown(button('Right arrow'));
    expect(sent).toEqual(['right down']);
    wait(499);
    expect(sent).toHaveLength(1);
    wait(1 + 33 * 2);
    expect(sent).toEqual(['right down', 'right down', 'right down', 'right down']);
    fireEvent.pointerUp(button('Right arrow'));
    // The browser's click for the same press isn't another.
    fireEvent.click(button('Right arrow'), { detail: 1 });
    wait(1000);
    expect(sent.slice(4)).toEqual(['right up']);
  });

  it('holds two at once, as two fingers do', () => {
    const { sent } = strip();
    fireEvent.pointerDown(button('Right arrow'), { pointerId: 1 });
    fireEvent.pointerDown(button('Space key'), { pointerId: 2 });
    fireEvent.pointerUp(button('Space key'), { pointerId: 2 });
    expect(sent).toEqual(['right down', 'space down', 'space up']);
  });

  it('works by keyboard, and as a short press from a screen reader', () => {
    const { sent } = strip();
    fireEvent.keyDown(button('E key'), { key: 'Enter' });
    fireEvent.keyDown(button('E key'), { key: 'Enter', repeat: true });
    fireEvent.keyUp(button('E key'), { key: 'Enter' });
    expect(sent).toEqual(['e down', 'e up']);
    fireEvent.click(button('Left arrow'), { detail: 0 });
    expect(sent.slice(2)).toEqual(['left down', 'left up']);
  });

  it.each([
    ['a finger slides off', () => fireEvent.pointerLeave(button('Right arrow'))],
    ['the browser takes the press', () => fireEvent.pointerCancel(button('Right arrow'))],
    ['the window loses focus', () => fireEvent.blur(window)],
  ])('is let go when %s', (_, stops) => {
    const { sent } = strip();
    fireEvent.pointerDown(button('Right arrow'));
    stops();
    wait(1000);
    expect(sent).toEqual(['right down', 'right up']);
  });

  it('is let go when the film pauses, the scene has no such key, or the strip goes', () => {
    const { sent, again, unmount } = strip();
    const hold = () => fireEvent.pointerDown(button('Right arrow'));
    hold();
    again({ active: false });
    hold();
    expect(sent).toEqual(['right down', 'right up']);
    again({});
    hold();
    again({ keys: [key('left')] });
    expect(sent.slice(2)).toEqual(['right down', 'right up']);
    again({});
    hold();
    unmount();
    expect(sent.slice(4)).toEqual(['right down', 'right up']);
  });
});

describe('the arrows’ rows', () => {
  it.each([
    [['left', 'right'], true],
    [['left', 'down', 'right'], true],
    [['up'], true],
    [['up', 'left', 'right'], false],
    [['up', 'down'], false],
  ])('%s: in one row is %s', (names, oneRow) => {
    strip({ keys: names.map((name) => key(name)) });
    const arrows = document.querySelector('.ss-keys-arrows')!;
    expect(arrows.hasAttribute('data-one-row')).toBe(oneRow);
  });
});

describe('Press again to stop', () => {
  const stay = { choice: { shown: true, stay: true } };

  it('keeps a key down with one press, until another, and says which', () => {
    const { sent } = strip(stay);
    fireEvent.click(button('Right arrow'), { detail: 1 });
    expect(button('Right arrow').getAttribute('aria-pressed')).toBe('true');
    expect(said()).toBe('Right arrow is on');
    wait(533);
    expect(sent).toEqual(['right down', 'right down', 'right down']);
    fireEvent.click(button('Right arrow'), { detail: 1 });
    expect(button('Right arrow').getAttribute('aria-pressed')).toBe('false');
    expect(said()).toBe('Right arrow is off');
    expect(sent.at(-1)).toBe('right up');
  });

  it('leaves a key that does nothing more while it’s held as an ordinary press', () => {
    const { sent } = strip(stay);
    expect(button('E key').hasAttribute('aria-pressed')).toBe(false);
    fireEvent.pointerDown(button('E key'));
    fireEvent.pointerUp(button('E key'));
    expect(sent).toEqual(['e down', 'e up']);
  });

  it('goes off when the film pauses, or for the same key on a keyboard, and for no other', () => {
    const { sent, again, keyboard } = strip(stay);
    fireEvent.click(button('Right arrow'), { detail: 1 });
    keyboard('left');
    expect(sent).toEqual(['right down']);
    keyboard('right');
    expect(sent).toEqual(['right down', 'right up']);
    fireEvent.click(button('Space key'), { detail: 1 });
    again({ ...stay, active: false });
    expect(sent.slice(2)).toEqual(['space down', 'space up']);
    expect(said()).toBe('Space key is off');
    expect(button('Space key').getAttribute('aria-pressed')).toBe('false');
  });

  it('is offered only where a key goes on doing something', () => {
    const { again } = strip();
    const toggle = screen.getByRole('switch', { name: 'Press again to stop' });
    const about = document.getElementById(toggle.getAttribute('aria-describedby')!);
    expect(about!.textContent).toBe('Press to start, press again to stop');
    again({ keys: [key('e', 'E', false)] });
    expect(screen.queryByRole('switch')).toBeNull();
  });
});

it('hides and shows with one button, which keeps the focus', () => {
  const { again, onChoice } = strip({ choice: { shown: false, stay: false } });
  expect(screen.getAllByRole('button')).toHaveLength(1);
  button('Show buttons').focus();
  fireEvent.click(button('Show buttons'));
  expect(onChoice).toHaveBeenCalledWith({ shown: true, stay: false });
  again({ choice: { shown: true, stay: false } });
  expect(document.activeElement).toBe(button('Hide buttons'));
  expect(screen.getByRole('group', { name: 'Buttons for this scene' })).toBeTruthy();
});

describe('the joystick and its two buttons (spec 22, 5.2)', () => {
  const JUMP = { key: 'control.1', label: 'Jump', repeats: false, control: true };
  const joystick = () => document.querySelector('.ss-joystick');

  it('has the joystick first, and a button by the maker’s words alone', () => {
    const onPush = vi.fn();
    const { sent } = strip({ keys: [JUMP], onPush });
    fireEvent.pointerDown(joystick()!, { clientX: 40, clientY: 0, pointerId: 1 });
    expect(onPush).toHaveBeenLastCalledWith(1, 0);
    fireEvent.pointerDown(button('Jump'), { pointerId: 2 });
    fireEvent.pointerUp(button('Jump'), { pointerId: 2 });
    expect(sent).toEqual(['control.1 down', 'control.1 up']);
    // Neither it nor the joystick goes on by itself, so nothing needs pressing again to stop.
    expect(screen.queryByRole('switch')).toBeNull();
  });

  it('has arrow buttons in its place, which can stay on, and lets go of either as they change', () => {
    const onPush = vi.fn();
    const { sent, onChoice, again } = strip({ keys: [JUMP], onPush });
    fireEvent.pointerDown(joystick()!, { clientX: 0, clientY: -40, pointerId: 1 });
    fireEvent.click(button('Use arrow buttons instead'));
    expect(onChoice).toHaveBeenCalledWith({ shown: true, stay: false, arrows: true });
    again({ choice: { shown: true, stay: true, arrows: true } });
    expect(onPush).toHaveBeenLastCalledWith(0, 0);
    expect(joystick()).toBeNull();
    expect(screen.getByRole('group', { name: 'Joystick' }).children).toHaveLength(4);
    fireEvent.click(button('Up arrow'));
    expect(button('Up arrow').getAttribute('aria-pressed')).toBe('true');
    expect(sent).toEqual(['steer.up down']);
    fireEvent.click(button('Use the joystick'));
    expect(sent.at(-1)).toBe('steer.up up');
    expect(onChoice).toHaveBeenLastCalledWith({ shown: true, stay: true, arrows: false });
  });

  it('stays pushed forwards and left together, and not two opposite ways', () => {
    const { sent } = strip({ onPush: vi.fn(), choice: { shown: true, stay: true, arrows: true } });
    const steer = within(screen.getByRole('group', { name: 'Joystick' }));
    const press = (name: string) => fireEvent.click(steer.getByRole('button', { name }));
    const on = () =>
      steer.getAllByRole('button', { pressed: true }).map((b) => b.getAttribute('aria-label'));
    press('Up arrow');
    press('Left arrow');
    expect(on()).toEqual(['Up arrow', 'Left arrow']);
    press('Down arrow');
    expect(on()).toEqual(['Left arrow', 'Down arrow']);
    expect(sent).toEqual(['steer.up down', 'steer.left down', 'steer.up up', 'steer.down down']);
    expect(said()).toBe('Down arrow is on');
    press('Left arrow');
    expect(on()).toEqual(['Down arrow']);
  });

  it('keeps a scene’s own arrow keys apart from the joystick’s', () => {
    const { sent } = strip({ onPush: vi.fn(), choice: { shown: true, stay: false, arrows: true } });
    const right = screen.getAllByRole('button', { name: 'Right arrow' });
    expect(right).toHaveLength(2);
    for (const each of right) {
      fireEvent.pointerDown(each);
      fireEvent.pointerUp(each);
    }
    expect(sent).toEqual(['steer.right down', 'steer.right up', 'right down', 'right up']);
  });
});
