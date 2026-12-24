import { applyEdits } from '@storystage/ast';
import { TestHost } from '@storystage/editor-contract/testing';
import { word } from '@storystage/story-api/editing';
import { act, fireEvent, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { TileEditor } from './editor.tsx';
import { fixture, IDS } from './fixture.ts';

let editor: TileEditor | null = null;
let element: HTMLElement | null = null;

function setup(options: ConstructorParameters<typeof TileEditor>[0] = {}) {
  const host = new TestHost(fixture(), { apply: (p, edits) => applyEdits(p, edits) });
  element = document.createElement('div');
  document.body.append(element);
  editor = new TileEditor(options);
  act(() => editor!.mount(element!, host, { method: IDS.main, selection: [], focus: null }));
  return { host, user: userEvent.setup() };
}

// happy-dom has no elementsFromPoint: here the pointer is never over a value.
const was = document.elementsFromPoint;
beforeEach(() => {
  document.elementsFromPoint = () => [];
});

afterEach(() => {
  document.elementsFromPoint = was;
  if (editor) act(() => void editor!.unmount());
  editor = null;
  element?.remove();
  element = null;
});

async function questions(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole('button', { name: /Blocks for/ }));
  await user.click(await screen.findByRole('option', { name: 'cat' }));
  await user.click(screen.getByRole('tab', { name: 'Questions' }));
}

/** Picks a palette block up and moves it far enough to be a drag; the marks come a tick later. */
async function pickUp(words: string) {
  const option = screen.getByRole('option', { name: words });
  fireEvent.pointerDown(option, { button: 0, clientX: 10, clientY: 10 });
  fireEvent.pointerMove(window, { clientX: 80, clientY: 40 });
  await act(() => new Promise((done) => setTimeout(done, 0)));
}

const pill = (place: string) => element!.querySelector<HTMLElement>(`[data-place="${place}"]`)!;
const marked = () =>
  [...element!.querySelectorAll<HTMLElement>('.tl-drop-fits')].map((p) => p.dataset['place']);
const note = () => element!.querySelector('.tl-drop-note');

describe('a question dragged where it can go (the owner’s choice of 30 Nov)', () => {
  it('marks every value it fits while it’s dragged, and nothing else', async () => {
    const { user } = setup();
    await questions(user);
    await pickUp('cat distance to ???');
    // The move's and the turn's amounts take a distance; the say's words and the count don't.
    expect(marked()).toContain(`${IDS.move}/args/amount`);
    expect(marked()).not.toContain(`${IDS.say}/args/text`);
    expect(pill(`${IDS.say}/args/text`).classList).not.toContain('tl-drop-fits');
    fireEvent.pointerUp(window);
    expect(marked()).toEqual([]);
  });

  // The object a block is on is a place only where it has a menu (24 Dec 2026).
  it('a joint marks the object of a block a joint can do', async () => {
    const { user } = setup({
      jointsOf: (f) => (f === IDS.cat ? [{ id: 'head', words: 'head' }] : []),
    });
    await questions(user);
    await pickUp('cat’s ???');
    expect(marked()).toContain(`${IDS.turn}/target/`);
    expect(pill(`${IDS.move}/target/`)).toBeNull();
    fireEvent.pointerCancel(window);
  });

  it('a true-or-false question marks the if’s condition', async () => {
    const { user } = setup();
    await questions(user);
    await pickUp('cat is touching ???');
    expect(marked()).toEqual([`${IDS.branch}/condition/`]);
    fireEvent.pointerCancel(window);
  });

  it('dropped anywhere else, goes back and says why, on screen and aloud', async () => {
    const { host, user } = setup();
    await questions(user);
    const before = host.program();
    await pickUp('cat distance to ???');
    act(() => void fireEvent.pointerUp(window));
    expect(host.program()).toBe(before);
    expect(note()?.textContent).toBe(word('drop.questionHere'));
    expect(note()?.getAttribute('aria-hidden')).toBe('true');
    expect(host.announcements.at(-1)).toBe(word('drop.questionHere'));
    // The next drag puts it away.
    await pickUp('cat distance to ???');
    expect(note()).toBeNull();
    fireEvent.pointerCancel(window);
  });

  it('says so when no value in the code can take it', async () => {
    const { host, user } = setup();
    await questions(user);
    await pickUp('cat paint');
    expect(marked()).toEqual([]);
    act(() => void fireEvent.pointerUp(window));
    expect(note()?.textContent).toBe(word('drop.questionNowhere'));
    expect(host.announcements.at(-1)).toBe(word('drop.questionNowhere'));
  });

  it('cancelled with Escape or a cancelled pointer, says nothing', async () => {
    const { user } = setup();
    await questions(user);
    await pickUp('cat distance to ???');
    act(() => void fireEvent.pointerCancel(window));
    expect(note()).toBeNull();
  });

  it('chosen with no value in focus, shows where it goes first, as well as saying it', async () => {
    const { host, user } = setup();
    await questions(user);
    await user.click(screen.getByRole('option', { name: 'cat is touching ???' }));
    expect(note()?.textContent).toMatch(/^Choose where a question goes first/);
    expect(host.announcements.at(-1)).toMatch(/^Choose where a question goes first/);
  });
});
