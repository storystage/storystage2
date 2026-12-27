import { applyEdits } from '@storystage/ast';
import type { NodeId } from '@storystage/ast';
import { TestHost } from '@storystage/editor-contract/testing';
import { act, createEvent, fireEvent, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';
import { TileEditor } from './editor.tsx';
import { fixture, IDS } from './fixture.ts';

// A block on a joint: "cat turn left" becomes "cat’s head turn left" from a menu on its object
// (the owner's choice of 24 Dec 2026).

let editor: TileEditor | null = null;
let element: HTMLElement | null = null;
/** What the cat's model has: none until it has loaded, as in the studio. */
let joints: { id: string; words: string }[] = [];

function setup() {
  joints = [
    { id: 'head', words: 'head' },
    { id: 'rightHand', words: 'right wrist' },
  ];
  const host = new TestHost(fixture(), { apply: (p, edits) => applyEdits(p, edits) });
  element = document.createElement('div');
  document.body.append(element);
  editor = new TileEditor({
    jointsOf: (f: NodeId) => (f === IDS.cat ? joints : []),
    jointWord: (j) => (j === 'rightHand' ? 'right wrist' : j),
  });
  act(() => editor!.mount(element!, host, { method: IDS.main, selection: [], focus: null }));
  return { host, user: userEvent.setup() };
}

afterEach(() => {
  if (editor) act(() => void editor!.unmount());
  editor = null;
  element?.remove();
  element = null;
});

const row = (id: NodeId) => element!.querySelector<HTMLElement>(`[data-key="${id}"]`)!;
const subject = (id: NodeId) => row(id).querySelector<HTMLElement>('[data-subject]');

describe('the object a tile’s block is on', () => {
  it('has a menu only where one of its joints could do the block', () => {
    setup();
    expect(subject(IDS.turn)?.textContent).toBe('cat▾');
    // A joint can't move or say, so there the object is words, as before.
    expect(subject(IDS.move)).toBeNull();
    expect(subject(IDS.say)).toBeNull();
    // The row's name is still the words it shows: ▾ isn't read out.
    expect(screen.getByRole('treeitem', { name: /^cat turn left 0.25/ })).toBeTruthy();
    expect(
      screen.getByRole('button', { name: 'cat', description: 'who or what does it' }),
    ).toBeTruthy();
  });

  it('goes to a joint in one step, ticks it, and goes back', async () => {
    const { host, user } = setup();
    await user.click(subject(IDS.turn)!);
    const whole = await screen.findByRole('menuitemradio', { name: 'cat' });
    expect(whole.getAttribute('aria-checked')).toBe('true');
    await user.click(screen.getByRole('menuitem', { name: 'cat’s joints' }));
    await user.click(await screen.findByRole('menuitem', { name: 'right wrist' }));
    expect(host.undoLabel()).toBe('Change cat to cat’s right wrist in cat turn');
    expect(subject(IDS.turn)?.textContent).toBe('cat’s right wrist▾');

    await user.click(subject(IDS.turn)!);
    const group = await screen.findByRole('menuitem', { name: 'cat’s joints' });
    expect(group.hasAttribute('data-selected')).toBe(true);
    await user.click(screen.getByRole('menuitemradio', { name: 'cat' }));
    expect(subject(IDS.turn)?.textContent).toBe('cat▾');
  });

  it('is the row’s first stop with →, and Enter opens its menu', async () => {
    const { user } = setup();
    act(() => row(IDS.turn).focus());
    fireEvent.focus(row(IDS.turn));
    await user.click(row(IDS.turn));
    await user.keyboard('{ArrowRight}');
    expect(document.activeElement).toBe(subject(IDS.turn));
    await user.keyboard('{Enter}');
    expect(await screen.findByRole('menu', { name: 'who or what does it' })).toBeTruthy();
  });

  it('comes once the model’s joints have loaded, though the film is the same', () => {
    setup();
    joints = [];
    act(() => editor!.setPalette({ id: IDS.cat, kind: 'this' }, 'actions'));
    expect(subject(IDS.turn)).toBeNull();
    joints = [{ id: 'head', words: 'head' }];
    act(() => editor!.setPalette({ id: IDS.cat, kind: 'this' }, 'questions'));
    expect(subject(IDS.turn)).not.toBeNull();
  });

  it('opens no menu when a row dragged by it is put back where it was', async () => {
    setup();
    const cat = subject(IDS.turn)!;
    const drag = () => {
      fireEvent.pointerDown(cat, { button: 0, clientX: 10, clientY: 10 });
      fireEvent.pointerMove(window, { clientX: 60, clientY: 40 });
      fireEvent.pointerMove(window, { clientX: 10, clientY: 10 });
      const up = createEvent.pointerUp(window);
      fireEvent(window, up);
      return up.timeStamp;
    };
    // Each click has a time of its own, so a slow computer can't make the drag's look like the next.
    const clickAt = (timeStamp: number) => {
      const click = createEvent.click(cat);
      Object.defineProperty(click, 'timeStamp', { value: timeStamp });
      fireEvent(cat, click);
    };
    const dropped = drag();
    clickAt(dropped + 1);
    expect(screen.queryByRole('menu')).toBeNull();
    // The next click, which isn't the drag's, opens it.
    clickAt(dropped + 60);
    expect(await screen.findByRole('menu', { name: 'who or what does it' })).toBeTruthy();
  });

  it('still drags the row, as it did when it was only words', () => {
    setup();
    fireEvent.pointerDown(subject(IDS.turn)!, { button: 0, clientX: 10, clientY: 10 });
    fireEvent.pointerMove(window, { clientX: 60, clientY: 40 });
    expect(row(IDS.turn).classList).toContain('tl-lifted');
    fireEvent.pointerCancel(window);
    // A value's pill still doesn't.
    const amount = row(IDS.turn).querySelector('[data-pill]:not([data-subject])')!;
    fireEvent.pointerDown(amount, { button: 0, clientX: 10, clientY: 10 });
    fireEvent.pointerMove(window, { clientX: 60, clientY: 40 });
    expect(row(IDS.turn).classList).not.toContain('tl-lifted');
    fireEvent.pointerCancel(window);
  });
});
