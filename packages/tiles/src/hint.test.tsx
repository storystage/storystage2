import { applyEdits, nodeId, type NodeId } from '@storystage/ast';
import type { CodeEditor, DropHint } from '@storystage/editor-contract';
import { TestHost } from '@storystage/editor-contract/testing';
import { placeBefore } from '@storystage/story-api/editing';
import { act, fireEvent, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TileEditor } from './editor.tsx';
import { fixture, IDS } from './fixture.ts';

let editor: TileEditor | null = null;
let element: HTMLElement | null = null;

function setup() {
  const host = new TestHost(fixture(), { apply: (p, edits) => applyEdits(p, edits) });
  element = document.createElement('div');
  document.body.append(element);
  editor = new TileEditor();
  act(() => editor!.mount(element!, host, { method: IDS.main, selection: [], focus: IDS.say }));
  return { host, editor, user: userEvent.setup() };
}

afterEach(() => {
  if (editor) act(() => void editor!.unmount());
  editor = null;
  element?.remove();
  element = null;
});

const shown = () => element!.querySelector<HTMLElement>('.tl-drop-hint');
const item = (name: string) => screen.getByRole('treeitem', { name: new RegExp(`^${name}`) });

/** Before the count tile, as Learn would ask through the contract. */
function hintBeforeCount(host: TestHost): DropHint {
  const at = placeBefore(host.program(), IDS.count);
  if (!at) throw new Error('no place');
  return { at, words: 'Drop the turn tile here' };
}

describe('the drop hint (decision 0077, Learn’s "Show me where")', () => {
  it('is drawn at its place with its words, and cleared with null', () => {
    const { host, editor } = setup();
    const contract: CodeEditor = editor;
    act(() => contract.dropHint?.(hintBeforeCount(host)));
    expect(shown()?.textContent).toBe('Drop the turn tile here');
    // Drawing only: a screen reader hears it from Learn's step card, not twice.
    expect(shown()?.getAttribute('aria-hidden')).toBe('true');
    act(() => contract.dropHint?.(null));
    expect(shown()).toBeNull();
  });

  it('replaces the hint before it', () => {
    const { host, editor } = setup();
    act(() => editor.dropHint(hintBeforeCount(host)));
    act(() => editor.dropHint({ ...hintBeforeCount(host), words: 'Drop the say tile here' }));
    expect(element!.querySelectorAll('.tl-drop-hint')).toHaveLength(1);
    expect(shown()?.textContent).toBe('Drop the say tile here');
  });

  it('gives way to the drop line while moving, and comes back after', async () => {
    const { host, editor, user } = setup();
    act(() => editor.dropHint(hintBeforeCount(host)));
    item('cat say Hello').focus();
    await user.keyboard(' ');
    expect(shown()).toBeNull();
    expect(element!.querySelector('.tl-drop-line:not(.tl-drop-hint)')).not.toBeNull();
    await user.keyboard('{Escape}');
    expect(shown()?.textContent).toBe('Drop the turn tile here');
  });

  // Its words lie on the line, half of them above the row: a tile let go there was on no row, and
  // went (found by walking Learn's third film, 25 Dec 2026).
  describe('a new tile let go beside its line', () => {
    // Each row 40 px high and 300 wide, 10 px apart, in the order they read.
    const was = Element.prototype.getBoundingClientRect;
    beforeEach(() => {
      Element.prototype.getBoundingClientRect = function (this: Element) {
        const rows = [...(element?.querySelectorAll('.tl-tree li') ?? [])];
        const at = rows.indexOf(this.closest('li')!);
        return at < 0 ? new DOMRect(0, 0, 300, 1000) : new DOMRect(0, 100 + at * 50, 300, 40);
      };
    });
    afterEach(() => {
      Element.prototype.getBoundingClientRect = was;
    });

    /** Carries the palette's first tile to this height, and lets it go. */
    async function letGoAt(user: ReturnType<typeof userEvent.setup>, y: number) {
      await user.click(screen.getByRole('button', { name: /Blocks for/ }));
      await user.click(await screen.findByRole('option', { name: 'cat' }));
      const tile = screen.getByRole('option', { name: /^cat turn \?\?\? \?\?\?/ });
      fireEvent.pointerDown(tile, { button: 0, clientX: 10, clientY: 10 });
      fireEvent.pointerMove(window, { clientX: 150, clientY: y });
      await act(() => new Promise((done) => setTimeout(done, 200)));
      const line = element!.querySelector('.tl-drop-line:not(.tl-drop-hint)');
      fireEvent.pointerUp(window);
      return line;
    }
    const lineOf = (row: NodeId) =>
      element!.querySelector(`[data-key="${row}"]`)!.getBoundingClientRect().top;

    it('goes there, though it’s on no row', async () => {
      const { host, editor, user } = setup();
      act(() => editor.dropHint(hintBeforeCount(host)));
      expect(await letGoAt(user, lineOf(IDS.count) - 4)).not.toBeNull();
      // Its first value is asked for, so it's been put down.
      expect(await screen.findByRole('menu')).toBeTruthy();
    });

    it('goes back when it’s let go further off, or with no hint', async () => {
      const { host, editor, user } = setup();
      expect(await letGoAt(user, lineOf(IDS.count) - 4)).toBeNull();
      act(() => editor.dropHint(hintBeforeCount(host)));
      expect(await letGoAt(user, 60)).toBeNull();
      expect(screen.queryByRole('menu')).toBeNull();
    });
  });

  it('draws nothing when its place is gone, and nothing throws', () => {
    const { editor } = setup();
    const gone: NodeId = nodeId('gone00');
    act(() => editor.dropHint({ at: { parent: gone, slot: 'body', index: 0 }, words: 'Here' }));
    expect(shown()).toBeNull();
  });

  it('is scrolled into view once when set, not again on each redraw (S5’s ask)', () => {
    const scroll = vi.fn();
    const was = Element.prototype.scrollIntoView;
    Element.prototype.scrollIntoView = scroll;
    try {
      const { host, editor } = setup();
      const hint = hintBeforeCount(host);
      act(() => editor.dropHint(hint));
      expect(scroll).toHaveBeenCalledTimes(1);
      expect(scroll.mock.contexts[0]).toBe(shown()?.querySelector('.tl-drop-label'));
      expect(scroll.mock.calls[0]![0]).toMatchObject({ block: 'nearest' });
      // The same hint, redrawn after a change: not scrolled to again.
      act(() => editor.focus(IDS.say));
      act(() => editor.dropHint(hint));
      expect(scroll).toHaveBeenCalledTimes(1);
      // A new hint is.
      act(() => editor.dropHint({ ...hint, words: 'Drop the say tile here' }));
      expect(scroll).toHaveBeenCalledTimes(2);
    } finally {
      Element.prototype.scrollIntoView = was;
    }
  });

  it('is put away when the editor is unmounted', () => {
    const { host, editor } = setup();
    act(() => editor.dropHint(hintBeforeCount(host)));
    act(() => void editor.unmount());
    act(() => editor.mount(element!, host, { method: IDS.main, selection: [], focus: null }));
    expect(shown()).toBeNull();
  });
});
