import { act, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MoveThings, placeWords, type MoveThing, type MoveThingsProps } from './MoveThings.tsx';

const thing = (id: string, name: string, inPicture = true): MoveThing => ({ id, name, inPicture });
const KEY = thing('key', 'Old brass key');
const LAMP = thing('lamp', 'Lamp');
const CHEST = thing('chest', 'Treasure chest');
const FAR = thing('far', 'Barn', false);

function strip({ onStep, ...over }: Partial<MoveThingsProps> = {}) {
  const props = {
    things: [KEY, LAMP],
    scene: 's1',
    active: true,
    onStep: vi.fn<MoveThingsProps['onStep']>(onStep ?? (() => 'moved')),
    others: vi.fn<MoveThingsProps['others']>(() => [LAMP, CHEST, FAR]),
    onMoveTo: vi.fn<MoveThingsProps['onMoveTo']>(() => true),
    onPutBack: vi.fn<MoveThingsProps['onPutBack']>(() => true),
    onDone: vi.fn(),
    where: vi.fn<MoveThingsProps['where']>((id) => ({
      inPicture: id !== 'far',
      nearest: { name: 'Treasure chest', way: 'left' },
      touching: [],
    })),
    onShow: vi.fn(),
    onFocusHome: vi.fn(),
    ...over,
  };
  const view = render(<MoveThings {...props} />);
  return {
    ...props,
    again: (p: Partial<MoveThingsProps>) => view.rerender(<MoveThings {...props} {...p} />),
  };
}

const button = (name: string) => screen.getByRole('button', { name });
const press = (name: string) => fireEvent.click(button(name));
const said = () => screen.getByRole('status').textContent;
const open = (name?: string) => {
  press('Move things');
  if (name) press(`Move ${name}`);
};
const moving = () => screen.getByRole('group', { name: 'Moving Old brass key' });

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

describe('choosing', () => {
  it('says what can be moved, as the scene starts and as the button’s description', () => {
    strip();
    expect(said()).toBe('You can move things in this scene: Old brass key, Lamp.');
    expect(
      document.getElementById(button('Move things').getAttribute('aria-describedby')!)!.textContent,
    ).toBe('You can move things in this scene: Old brass key, Lamp.');
  });

  it('is only heard, as the names are on the buttons; a refusal is seen too', () => {
    strip({ onPutBack: () => false });
    open('Old brass key');
    const line = () => screen.getByRole('status').firstElementChild!.className;
    expect(line()).toBe('ss-visually-hidden');
    press('Put it back');
    expect(line()).toBe('');
  });

  it('says it once for each scene in a run', () => {
    const { again } = strip();
    again({ scene: 's2', things: [CHEST] });
    expect(said()).toBe('You can move things in this scene: Treasure chest.');
    // Told already, so it isn't said again; nor does the other scene's line stay.
    again({ scene: 's1' });
    expect(said()).toBe('');
  });

  it('gives a button for each, then moves focus to the one chosen', () => {
    const { onShow } = strip();
    open();
    expect(onShow).toHaveBeenLastCalledWith({ open: true, chosen: null });
    press('Move Old brass key');
    expect(document.activeElement).toBe(moving());
    expect(onShow).toHaveBeenLastCalledWith({ open: true, chosen: 'key' });
  });

  it('chooses the only thing there is', () => {
    strip({ things: [KEY] });
    open();
    expect(moving()).toBeTruthy();
  });

  it('is off in a scene with nothing to move, and opens again after it', () => {
    const { again } = strip();
    open();
    again({ scene: 's2', things: [] });
    expect(button('Move things').getAttribute('aria-disabled')).toBe('true');
    expect(screen.queryByRole('group')).toBeNull();
    again({ scene: 's3' });
    expect(screen.getByRole('group', { name: 'Choose what to move' })).toBeTruthy();
  });

  it('says that something is out of the picture', () => {
    strip({ things: [KEY, FAR] });
    open();
    expect(button('Move Barn (out of the picture)')).toBeTruthy();
  });

  it('with more than eight, has a list, and a box to find one', async () => {
    vi.useRealTimers();
    const things = Array.from({ length: 60 }, (_, i) => thing(`t${i}`, `Block ${i + 1}`));
    strip({ things });
    expect(said()).toBe('You can move 60 things in this scene.');
    open();
    const user = userEvent.setup();
    await user.type(screen.getByRole('textbox', { name: 'Find one by name' }), 'block 47');
    expect(screen.getAllByRole('option').map((o) => o.textContent)).toEqual(['Block 47']);
    await user.tab();
    await user.keyboard('{Enter}');
    expect(screen.getByRole('group', { name: 'Moving Block 47' })).toBeTruthy();
  });
});

describe('moving', () => {
  it.each([
    ['Slide left', 'left'],
    ['Slide right', 'right'],
    ['Slide further away', 'away'],
    ['Slide nearer', 'nearer'],
    ['Move up', 'up'],
    ['Move down', 'down'],
    ['Turn left', 'turnLeft'],
    ['Turn right', 'turnRight'],
  ])('%s is one step', (name, step) => {
    const { onStep } = strip();
    open('Old brass key');
    press(name);
    expect(onStep.mock.calls).toEqual([['key', step, false]]);
  });

  it.each([
    ['ArrowLeft', 'left'],
    ['ArrowRight', 'right'],
    ['ArrowUp', 'away'],
    ['ArrowDown', 'nearer'],
    ['PageUp', 'up'],
    ['PageDown', 'down'],
    ['[', 'turnRight'],
    [']', 'turnLeft'],
  ])('so is the key %s, wherever focus is in the strip', (key, step) => {
    const { onStep } = strip();
    open('Old brass key');
    fireEvent.keyDown(button('Done'), { key });
    fireEvent.keyDown(moving(), { key, shiftKey: true });
    expect(onStep.mock.calls).toEqual([
      ['key', step, false],
      ['key', step, true],
    ]);
  });

  it('takes big steps until Big steps is pressed again', () => {
    const { onStep } = strip();
    open('Old brass key');
    press('Big steps');
    expect(button('Big steps').getAttribute('aria-pressed')).toBe('true');
    press('Slide left');
    press('Big steps');
    press('Slide left');
    expect(onStep.mock.calls.map((c) => c[2])).toEqual([true, false]);
  });

  it('repeats while a button is held, and counts one press as one step', () => {
    const { onStep } = strip();
    open('Old brass key');
    const left = button('Slide left');
    fireEvent.pointerDown(left, { button: 0 });
    fireEvent.pointerUp(left);
    // With a finger, the browser's click comes a little after.
    act(() => vi.advanceTimersByTime(50));
    fireEvent.click(left, { detail: 1 });
    act(() => vi.advanceTimersByTime(3000));
    expect(onStep).toHaveBeenCalledTimes(1);
    fireEvent.pointerDown(left, { button: 0 });
    act(() => vi.advanceTimersByTime(400 + 150 * 3));
    expect(onStep).toHaveBeenCalledTimes(1 + 5);
    fireEvent.pointerUp(left);
    act(() => vi.advanceTimersByTime(3000));
    expect(onStep).toHaveBeenCalledTimes(6);
  });

  it('takes one big step for each press, held or not', () => {
    const { onStep } = strip();
    open('Old brass key');
    press('Big steps');
    onStep.mockClear();
    const left = button('Slide left');
    fireEvent.pointerDown(left, { button: 0 });
    act(() => vi.advanceTimersByTime(3000));
    fireEvent.pointerUp(left);
    expect(onStep).toHaveBeenCalledTimes(1);
    fireEvent.keyDown(moving(), { key: 'ArrowLeft' });
    fireEvent.keyDown(moving(), { key: 'ArrowLeft', repeat: true });
    expect(onStep).toHaveBeenCalledTimes(2);
    press('Big steps');
    fireEvent.keyDown(moving(), { key: 'ArrowLeft', shiftKey: true, repeat: true });
    expect(onStep).toHaveBeenCalledTimes(2);
  });

  it('says where it is once the presses have stopped, not at each', () => {
    strip();
    open('Old brass key');
    press('Slide left');
    act(() => vi.advanceTimersByTime(900));
    press('Slide left');
    act(() => vi.advanceTimersByTime(900));
    expect(said()).toMatch(/^You can move/);
    act(() => vi.advanceTimersByTime(100));
    expect(said()).toBe('Old brass key is to the left of Treasure chest.');
  });

  it('says at once that it can’t go further: once a hold, and again at the next press', () => {
    const { onStep } = strip({ onStep: () => 'stopped' });
    open('Old brass key');
    const line = () => screen.getByRole('status').firstElementChild;
    fireEvent.keyDown(moving(), { key: 'ArrowLeft' });
    expect(said()).toBe('Old brass key can’t go any further that way.');
    const first = line();
    fireEvent.keyDown(moving(), { key: 'ArrowLeft', repeat: true });
    expect(line()).toBe(first);
    fireEvent.keyDown(moving(), { key: 'ArrowLeft' });
    // The same words in a new element, so they're heard again.
    expect(line()).not.toBe(first);
    expect(said()).toBe('Old brass key can’t go any further that way.');
    expect(onStep).toHaveBeenCalledTimes(3);
  });

  it('puts it back, or says there’s nothing to put back', () => {
    const { again } = strip();
    open('Old brass key');
    press('Put it back');
    expect(said()).toBe('Old brass key is to the left of Treasure chest.');
    again({ onPutBack: () => false });
    press('Put it back');
    expect(said()).toBe('There’s nothing to put back.');
  });
});

describe('Move it to…', () => {
  const to = () => {
    open('Old brass key');
    press('Move it to…');
  };

  it('lists the others, puts it there, and goes back to its button', () => {
    const { onMoveTo } = strip();
    to();
    press('Move it to Treasure chest');
    expect(onMoveTo).toHaveBeenCalledWith('key', 'chest');
    expect(said()).toBe('Old brass key is to the left of Treasure chest.');
    expect(document.activeElement).toBe(button('Move it to…'));
    expect(button('Move it to…').getAttribute('aria-expanded')).toBe('false');
  });

  it('says why it can’t go there', () => {
    strip({ onMoveTo: () => false });
    to();
    press('Move it to Treasure chest');
    expect(said()).toBe('There isn’t room for Old brass key beside Treasure chest.');
    press('Move it to…');
    press('Move it to Barn (out of the picture)');
    expect(said()).toBe('Barn is out of the picture, so Old brass key can’t go there.');
  });

  it('is off with nothing to move it to', () => {
    strip({ others: () => [] });
    open('Old brass key');
    expect(button('Move it to…').getAttribute('aria-disabled')).toBe('true');
  });

  it('leaves the arrows and letters to the box and the list, when there are many', () => {
    const many = Array.from({ length: 9 }, (_, i) => thing(`t${i}`, `Block ${i + 1}`));
    const { onStep, onDone } = strip({ others: () => many });
    to();
    const box = screen.getByRole('textbox', { name: 'Find one by name' });
    for (const key of ['ArrowLeft', '[', 'PageUp', 'Enter']) fireEvent.keyDown(box, { key });
    fireEvent.keyDown(screen.getAllByRole('option')[0]!, { key: 'ArrowDown' });
    expect(onStep).not.toHaveBeenCalled();
    expect(onDone).not.toHaveBeenCalled();
  });

  it('closes on Esc, and keeps what was chosen', () => {
    const { onDone } = strip();
    to();
    fireEvent.keyDown(button('Move it to Lamp'), { key: 'Escape' });
    expect(screen.queryByRole('button', { name: 'Move it to Lamp' })).toBeNull();
    expect(onDone).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(button('Move it to…'));
  });
});

describe('Done', () => {
  it.each(['Enter', 'Escape'])('is %s too', (key) => {
    const { onDone } = strip();
    open('Old brass key');
    fireEvent.keyDown(moving(), { key });
    expect(onDone).toHaveBeenCalledTimes(1);
    expect(said()).toBe('Old brass key is to the left of Treasure chest.');
    expect(document.activeElement).toBe(screen.getByRole('group', { name: 'Choose what to move' }));
  });

  it('isn’t Enter on another button, which presses that one', () => {
    const { onDone } = strip();
    open('Old brass key');
    fireEvent.keyDown(button('Slide left'), { key: 'Enter' });
    expect(onDone).not.toHaveBeenCalled();
  });

  it('waits for Play, by Esc or by closing the strip, as nothing can be dropped on a pause', () => {
    const { again, onDone, onShow } = strip();
    open('Old brass key');
    again({ active: false });
    fireEvent.keyDown(moving(), { key: 'Escape' });
    press('Move things');
    expect(onDone).not.toHaveBeenCalled();
    expect(onShow).toHaveBeenLastCalledWith({ open: false, chosen: null });
    // It's still chosen when the strip is opened again.
    press('Move things');
    again({ active: true });
    fireEvent.keyDown(moving(), { key: 'Escape' });
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it('lets go when the strip is closed', () => {
    const { onDone, onShow } = strip();
    open('Old brass key');
    press('Move things');
    expect(onDone).toHaveBeenCalledTimes(1);
    expect(onShow).toHaveBeenLastCalledWith({ open: false, chosen: null });
  });
});

describe('focus', () => {
  it('stays on a button that a pause switches off, and does nothing there', () => {
    const { again, onStep } = strip();
    open('Old brass key');
    const left = button('Slide left');
    act(() => left.focus());
    fireEvent.pointerDown(left, { button: 0 });
    again({ active: false });
    act(() => vi.advanceTimersByTime(3000));
    expect(document.activeElement).toBe(left);
    expect(left.getAttribute('aria-disabled')).toBe('true');
    fireEvent.keyDown(left, { key: 'ArrowLeft' });
    fireEvent.click(left);
    fireEvent.click(left);
    expect(onStep).toHaveBeenCalledTimes(1);
  });

  it('goes to the start of the strip when what was chosen is hidden, which is said', () => {
    const { again } = strip();
    open('Old brass key');
    act(() => button('Slide left').focus());
    again({ things: [LAMP] });
    expect(said()).toBe('Old brass key is hidden now, so it can’t be moved.');
    expect(document.activeElement).toBe(screen.getByRole('group', { name: 'Choose what to move' }));
  });

  it('goes to the start of the strip when the button it was on goes', () => {
    const { again } = strip();
    open();
    act(() => button('Move Lamp').focus());
    again({ things: [KEY] });
    expect(document.activeElement).toBe(screen.getByRole('group', { name: 'Choose what to move' }));
  });

  it('is handed to the screen when the scene ends, only if it was in the strip', () => {
    const { again, onFocusHome } = strip();
    open('Old brass key');
    again({ scene: 's2' });
    expect(onFocusHome).toHaveBeenCalledTimes(1);
    act(() => button('Move things').focus());
    again({ scene: 's3' });
    expect(onFocusHome).toHaveBeenCalledTimes(1);
  });
});

it('says what it’s touching, and if it’s out of the picture', () => {
  expect(
    placeWords('Key', {
      inPicture: true,
      nearest: { name: 'Rug', way: 'above' },
      touching: ['Rug', 'Lamp', 'Chest'],
    }),
  ).toBe('Key is above Rug. It’s touching Rug, Lamp and Chest.');
  expect(placeWords('Key', { inPicture: false, nearest: null, touching: [] })).toBe(
    'Key is out of the picture.',
  );
  expect(placeWords('Key', { inPicture: true, nearest: null, touching: [] })).toBe(
    'There’s nothing else near Key.',
  );
});

it('gives each group of directions its own label, so a hidden caption loses nothing', () => {
  strip();
  open('Old brass key');
  expect(
    within(moving())
      .getAllByRole('button')
      .map((b) => b.getAttribute('aria-label') ?? b.textContent),
  ).toEqual([
    'Slide left',
    'Slide right',
    'Slide further away',
    'Slide nearer',
    'Move up',
    'Move down',
    'Turn left',
    'Turn right',
    'Big steps',
    'Move it to…',
    'Put it back',
    'Done',
  ]);
});

describe('while something else has its place', () => {
  // The browser takes the focus from what's hidden; here nothing does, so the test does.
  const covered = (again: (p: Partial<MoveThingsProps>) => void, p: Partial<MoveThingsProps>) => {
    again({ ...p, hidden: true });
    expect(screen.queryByRole('button')).toBeNull();
    act(() => (document.activeElement as HTMLElement).blur());
  };
  const drop = () => {
    const shown = strip();
    open('Old brass key');
    button('Done').focus();
    return shown;
  };

  it('comes back as it was, with the focus it had', () => {
    const { again } = drop();
    covered(again, {});
    again({ hidden: false });
    expect(document.activeElement).toBe(moving());
  });

  it('gives the focus home if nothing can be moved by then', () => {
    const { again, onFocusHome } = drop();
    covered(again, {});
    again({ hidden: false, things: [] });
    expect(onFocusHome).toHaveBeenCalledTimes(1);
  });

  it('leaves the focus where it is, if it didn’t have it or something else has it now', () => {
    const { again, onFocusHome } = strip();
    covered(again, {});
    again({ hidden: false });
    expect(document.activeElement).toBe(document.body);
    expect(onFocusHome).not.toHaveBeenCalled();
  });
});
