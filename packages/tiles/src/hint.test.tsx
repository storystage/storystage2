import { applyEdits, nodeId, type NodeId } from '@storystage/ast';
import type { CodeEditor, DropHint } from '@storystage/editor-contract';
import { TestHost } from '@storystage/editor-contract/testing';
import { placeBefore } from '@storystage/story-api/editing';
import { act, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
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
