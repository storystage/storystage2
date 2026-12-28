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

  // Its words lie on the line, half of them above the row, and here that's a box's bottom edge: a
  // tile let go there was lost, and by the nearest place alone (#1362) would go in the box.
  describe('a new tile let go on its words', () => {
    const was = Element.prototype.getBoundingClientRect;
    /** Rows 40 px high and 6 apart, each box with 8 px under its last row: happy-dom has no layout. */
    function lay(): Map<Element, DOMRect> {
      const at = new Map<Element, DOMRect>();
      const rect = (el: Element, top: number, end: number) =>
        at.set(el, new DOMRect(0, top, 300, end - top));
      const list = (ul: Element, top: number): number => {
        let y = top;
        for (const li of ul.children) {
          const groups = [...li.querySelectorAll('.tl-group')].filter(
            (g) => g.closest('li') === li,
          );
          const row = li.matches('[data-parent]') ? li : li.querySelector('[data-parent]');
          let end = y + 40;
          if (row) rect(row, y, end);
          for (const g of groups) {
            const inner = list(g, end + 6);
            rect(g, end + 6, inner);
            end = inner;
          }
          if (groups.length > 0) end += 8;
          rect(li, y, end);
          y = end + 6;
        }
        return y - 6;
      };
      const tree = element?.querySelector('.tl-tree');
      if (tree) list(tree, 100);
      return at;
    }
    beforeEach(() => {
      Element.prototype.getBoundingClientRect = function (this: Element) {
        return lay().get(this) ?? new DOMRect(0, 0, 300, 1000);
      };
    });
    afterEach(() => {
      Element.prototype.getBoundingClientRect = was;
    });

    /** Carries the turn tile to 10 px above the count, lets it go, and gives it its values. */
    async function dropOver(user: ReturnType<typeof userEvent.setup>) {
      await user.click(screen.getByRole('button', { name: /Blocks for/ }));
      await user.click(await screen.findByRole('option', { name: 'cat' }));
      const tile = screen.getByRole('option', { name: /^cat turn \?\?\? \?\?\?/ });
      const count = element!.querySelector(`[data-key="${IDS.count}"]`)!;
      const y = count.closest('li')!.getBoundingClientRect().top - 10;
      fireEvent.pointerDown(tile, { button: 0, clientX: 10, clientY: 10 });
      fireEvent.pointerMove(window, { clientX: 150, clientY: y });
      fireEvent.pointerUp(window);
      await user.click(await screen.findByRole('menuitemradio', { name: 'left' }));
      await user.click(await screen.findByRole('menuitemradio', { name: '0.25' }));
    }
    const kinds = (host: TestHost) => {
      const body = host.program().types[0]!.methods.find((m) => m.id === IDS.main)!.body;
      const box = body.find((x) => x.id === IDS.together) as { body: readonly unknown[] };
      return { body: body.map((x) => x.kind).slice(0, 4), inBox: box.body.length };
    };

    it('goes where it says, not into the box above', async () => {
      const { host, editor, user } = setup();
      act(() => editor.dropHint(hintBeforeCount(host)));
      await dropOver(user);
      expect(kinds(host)).toEqual({ body: ['call', 'doTogether', 'call', 'count'], inBox: 2 });
    });

    it('goes to the nearest place with no hint, as ever', async () => {
      const { host, user } = setup();
      await dropOver(user);
      expect(kinds(host)).toEqual({ body: ['call', 'doTogether', 'count', 'if'], inBox: 3 });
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
      // At once, not smoothly: the page mustn’t still be sliding as the learner presses a tile.
      expect(scroll.mock.calls[0]![0]).toEqual({ block: 'nearest' });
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
