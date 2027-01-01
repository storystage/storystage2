import { applyEdits, nodeId, validateProgram, type NodeId } from '@storystage/ast';
import { TestHost } from '@storystage/editor-contract/testing';
import { checkProgram } from '@storystage/story-api/program-check';
import { act, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';
import { TileEditor } from './editor.tsx';
import { fixture, IDS } from './fixture.ts';

let editor: TileEditor | null = null;

function mountEditor(
  view?: Parameters<TileEditor['mount']>[2],
  options?: ConstructorParameters<typeof TileEditor>[0],
) {
  const host = new TestHost(fixture(), { apply: (p, edits) => applyEdits(p, edits) });
  const element = document.createElement('div');
  document.body.append(element);
  editor = new TileEditor(options);
  act(() => editor!.mount(element, host, view));
  return { host, element, editor };
}

afterEach(() => {
  if (editor) act(() => void editor!.unmount());
  editor = null;
  document.body.innerHTML = '';
});

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, (c) => `\\${c}`);
/** A row by its words; a row that can take a detail also ends "add detail", as it shows. */
const item = (name: string) =>
  screen.getByRole('treeitem', { name: new RegExp(`^${escape(name)}( add detail)?$`) });
/** The words a pill is described by: what it's for. */
const describedBy = (el: Element | null) =>
  document.getElementById(el?.getAttribute('aria-describedby') ?? '')?.textContent;
/** The pill in a row showing `text`. */
const pill = (row: HTMLElement, text: string) =>
  within(row).getByText(text, { selector: '.tl-pill' });
const visible = (el: Element) => (el.textContent ?? '').replace(/\s+/g, ' ').trim();

describe('the fixture', () => {
  it('is a valid program for S2 and the Story API', () => {
    expect(validateProgram(fixture())).toEqual([]);
    expect(checkProgram(fixture())).toEqual([]);
  });
});

describe('drawing (spec 14, 3b, 3f)', () => {
  it('opens the first method, named as a tree: a scene’s script method is “When the scene starts”', () => {
    mountEditor();
    expect(screen.getByRole('tree', { name: 'When the scene starts' })).toBeTruthy();
  });

  it('names each statement by the words it shows, details too', () => {
    mountEditor();
    for (const name of [
      'cat say Hello',
      'do together',
      'cat move forward 1 how long 2',
      'count up to 2',
      'cat say Hop',
      'if cat is touching chair',
      'cat say Ouch',
      'Now the cat looks around',
    ])
      expect(item(name)).toBeTruthy();
  });

  it('marks “change the words to”, and no other row, for Learn’s tip about scores', () => {
    const { host, element } = mountEditor();
    const marked = () =>
      [...element.querySelectorAll('.tl-sets-words')].map((r) => r.getAttribute('data-key'));
    expect(marked()).toEqual([]);
    const id = nodeId('setwds');
    act(() =>
      host.apply(
        [
          {
            kind: 'insert',
            parent: IDS.main,
            slot: 'body',
            index: 0,
            label: '',
            node: {
              id,
              kind: 'call',
              target: { id: nodeId('thiswd'), kind: 'this' },
              callee: { kind: 'story', name: 'setValue' },
              args: { text: { id: nodeId('wordsv'), kind: 'text', value: 'Score: 1' } },
              details: {},
            },
          },
        ],
        '',
        'blocks',
      ),
    );
    expect(marked()).toEqual([id]);
  });

  it('includes what a row shows in its name, for speech control (WCAG 2.5.3)', () => {
    mountEditor();
    for (const row of screen.getAllByRole('treeitem')) {
      const name = row.getAttribute('aria-label') ?? visible(row);
      const own = visible(row)
        .replace(/ ?\(switched off\)$/, '')
        .replace(/ ▾$/, '');
      expect(name, own).toContain(own.split(' drop statement here')[0]);
    }
  });

  it('greys a switched-off statement and says so', () => {
    mountEditor();
    expect(item('cat turn left 0.25 (switched off)').className).toContain('tl-off');
  });

  it('nests a container’s statements a level down', () => {
    mountEditor();
    expect(item('do together').getAttribute('aria-level')).toBe('1');
    expect(item('do together').getAttribute('aria-expanded')).toBe('true');
    const move = item('cat move forward 1 how long 2');
    expect(move.getAttribute('aria-level')).toBe('2');
    expect(move.getAttribute('aria-posinset')).toBe('1');
    expect(move.getAttribute('aria-setsize')).toBe('2');
  });

  it('names a container by its own row, not its statements', () => {
    mountEditor();
    expect(item('count up to 2').textContent).not.toContain('Hop');
  });

  it('shows an empty list as a place to drop a statement', () => {
    mountEditor();
    expect(item('drop statement here, in if').textContent).toBe('drop statement here');
  });

  it('names each value pill by its value and describes what it is for', () => {
    mountEditor();
    const move = item('cat move forward 1 how long 2');
    expect(describedBy(pill(move, '1'))).toBe('amount');
    expect(describedBy(pill(move, 'forward'))).toBe('direction');
    expect(describedBy(pill(move, '2'))).toBe('how long');
  });

  it('draws a question in a value as a question tile', () => {
    mountEditor();
    const condition = item('if cat is touching chair').querySelector('.tl-pill-question')!;
    expect(visible(condition)).toBe('cat is touching chair');
    // Its value is a pill inside it (3b.1, nested.test.tsx).
    expect(pill(item('if cat is touching chair'), 'chair')).toBeTruthy();
  });
});

describe('the keyboard (spec 14, 3d)', () => {
  it('gives one row the tab stop, the first by default', () => {
    mountEditor();
    const stops = [...screen.getByRole('tree').querySelectorAll('[tabindex="0"]')];
    expect(stops.map((e) => e.getAttribute('data-key'))).toEqual([IDS.say]);
  });

  it('moves between rows with the arrows, Home and End', async () => {
    const user = userEvent.setup();
    mountEditor();
    item('cat say Hello').focus();
    await user.keyboard('{ArrowDown}');
    expect(document.activeElement).toBe(item('do together'));
    await user.keyboard('{ArrowDown}');
    expect(document.activeElement).toBe(item('cat move forward 1 how long 2'));
    await user.keyboard('{End}');
    expect(document.activeElement).toBe(item('Now the cat looks around'));
    await user.keyboard('{Home}');
    expect(document.activeElement).toBe(item('cat say Hello'));
  });

  it('moves into a row’s pills and back out', async () => {
    const user = userEvent.setup();
    mountEditor({ method: IDS.main, selection: [], focus: IDS.move });
    item('cat move forward 1 how long 2').focus();
    await user.keyboard('{ArrowRight}');
    expect(document.activeElement?.textContent).toBe('forward');
    await user.keyboard('{ArrowRight}');
    expect(document.activeElement?.textContent).toBe('1');
    await user.keyboard('{ArrowLeft}{ArrowLeft}');
    expect(document.activeElement).toBe(item('cat move forward 1 how long 2'));
  });

  it('keeps the tab stop where the learner is', async () => {
    const user = userEvent.setup();
    mountEditor();
    item('cat say Hello').focus();
    await user.keyboard('{ArrowDown}');
    expect(item('do together').tabIndex).toBe(0);
    expect(item('cat say Hello').tabIndex).toBe(-1);
  });
});

describe('the contract (spec 14, 1)', () => {
  it('redraws when the program changes, whatever changed it', () => {
    const { host } = mountEditor();
    const edit = {
      kind: 'setArgument',
      node: IDS.move,
      slot: 'args',
      param: 'amount',
      value: { id: 'twotwo', kind: 'number', value: 2 },
      label: 'Change 1 to 2 in cat move',
    } as const;
    act(() => void host.apply([edit as never], edit.label, 'blocks'));
    expect(item('cat move forward 2 how long 2')).toBeTruthy();
  });

  it('opens where the other editor left off, and hands back where the learner was', () => {
    const { editor: e } = mountEditor({ method: IDS.main, selection: [], focus: IDS.count });
    expect(item('count up to 2').tabIndex).toBe(0);
    expect(e.selection()).toEqual([IDS.count]);
    let view: ReturnType<TileEditor['unmount']> | null = null;
    act(() => void (view = e.unmount()));
    editor = null;
    expect(view).toEqual({ method: IDS.main, selection: [IDS.count], focus: IDS.count });
  });

  it('hands back the first row when the learner tabbed to it and moved no further', () => {
    const { editor: e } = mountEditor();
    act(() => item('cat say Hello').focus());
    expect(e.selection()).toEqual([IDS.say]);
    let view: ReturnType<TileEditor['unmount']> | null = null;
    act(() => void (view = e.unmount()));
    editor = null;
    expect(view).toEqual({ method: IDS.main, selection: [IDS.say], focus: IDS.say });
  });

  it('moves focus to a block when asked', () => {
    const { editor: e } = mountEditor();
    act(() => e.focus(IDS.ouch));
    expect(document.activeElement).toBe(item('cat say Ouch'));
  });

  it('shows highlights of each kind, and clears them', () => {
    const { editor: e } = mountEditor();
    act(() => e.highlight([{ node: IDS.say }], 'rehearse'));
    act(() => e.highlight([{ node: IDS.say }], 'prompter'));
    // The Prompter's highlight wears the AI badge, which is part of the row's name.
    const row = screen.getByRole('treeitem', { name: 'cat say Hello add detail AI' });
    expect(row.className).toContain('tl-hl-rehearse');
    expect(row.className).toContain('tl-hl-prompter');
    act(() => e.highlight([], 'rehearse'));
    act(() => e.highlight([], 'prompter'));
    expect(item('cat say Hello').className).not.toContain('tl-hl-rehearse');
    expect(item('cat say Hello').textContent).not.toContain('AI');
  });

  describe('the saved mark "made with AI" (spec 14, 3j)', () => {
    const mark = (host: TestHost, node: NodeId, ai: 'made' | 'changed' | null) =>
      act(() => host.apply([{ kind: 'setAi', node, ai, label: '' }], 'Mark', 'blocks'));
    const badge = (row: Element) => row.querySelector(':scope .tl-ai-badge');
    const named = (name: string) => screen.getByRole('treeitem', { name });

    it('is outlined after the row’s words and heard last, with the pencil once changed', () => {
      const { host } = mountEditor();
      const row = item('cat say Hello');
      mark(host, IDS.say, 'made');
      // The same row: marking it doesn't remount it, so focus stays.
      expect(named('cat say Hello add detail , Made with AI')).toBe(row);
      expect(badge(row)!.className).toContain('tl-ai-saved');
      expect(badge(row)!.getAttribute('title')).toBe('Made with AI');
      expect(row.querySelector('svg.tl-ai-pencil')).toBeNull();
      mark(host, IDS.say, 'changed');
      expect(named('cat say Hello add detail , Made with AI, then changed')).toBe(row);
      expect(badge(row)!.getAttribute('title')).toBe('Made with AI, then changed');
      expect(row.querySelector('svg.tl-ai-pencil')).not.toBeNull();
      // Only to read: no tab stop, and nothing else in the film has one.
      expect(badge(row)!.querySelector('button, [tabindex]')).toBeNull();
      expect(document.querySelectorAll('.tl-ai-badge')).toHaveLength(1);
      mark(host, IDS.say, null);
      expect(badge(item('cat say Hello'))).toBeNull();
    });

    it('is one badge with the Prompter’s, solid until its next request', () => {
      const { host, editor: e } = mountEditor();
      mark(host, IDS.say, 'changed');
      act(() => e.highlight([{ node: IDS.say }], 'prompter'));
      const row = named('cat say Hello add detail , Made with AI, then changed');
      expect(row.querySelectorAll('.tl-ai-badge')).toHaveLength(1);
      expect(badge(row)!.className).toBe('tl-ai-badge');
      expect(row.querySelector('svg.tl-ai-pencil')).not.toBeNull();
      act(() => e.highlight([], 'prompter'));
      expect(badge(row)!.className).toContain('tl-ai-saved');
    });

    it('is on a box’s own header, and beside the title for the method', () => {
      const { host } = mountEditor();
      mark(host, IDS.count, 'made');
      expect(badge(named('count up to 2 , Made with AI'))).not.toBeNull();
      mark(host, IDS.main, 'made');
      expect(
        screen.getByRole('tree', { name: 'When the scene starts , Made with AI' }),
      ).toBeTruthy();
      expect(document.querySelectorAll('.tl-ai-badge')).toHaveLength(2);
    });
  });

  it('marks the blocks the current frame links to, and clears them', () => {
    const { editor: e } = mountEditor();
    act(() => e.highlight([{ node: IDS.say }], 'link'));
    expect(item('cat say Hello').className).toContain('tl-hl-link');
    act(() => e.highlight([], 'link'));
    expect(item('cat say Hello').className).not.toContain('tl-hl-link');
  });

  it('highlights a container’s whole box', () => {
    const { editor: e } = mountEditor();
    act(() => e.highlight([{ node: IDS.count }], 'error'));
    expect(item('count up to 2').closest('li')?.className).toContain('tl-hl-error');
  });

  it('shows an error’s words beside its statement, in its name too', () => {
    const { editor: e } = mountEditor();
    const words = 'There’s no scene called Beach';
    act(() => e.highlight([{ node: IDS.say, message: words }], 'error'));
    const row = screen.getByRole('treeitem', { name: `cat say Hello add detail ${words}` });
    expect(row.className).toContain('tl-hl-error');
    act(() => e.highlight([], 'error'));
    expect(item('cat say Hello').textContent).not.toContain(words);
  });

  it('is called Tiles', () => {
    const { editor: e } = mountEditor();
    expect(e.displayName).toBe('Tiles');
  });
});

describe('in the studio (spec 14, 4.1)', () => {
  const studio = { studio: true } as const;
  const view = { method: IDS.main, selection: [], focus: null };

  it('draws no object picker, palette tabs or method tabs: the studio’s bar has them', () => {
    const { element } = mountEditor(view, studio);
    expect(within(element).queryByRole('tablist')).toBeNull();
    expect(within(element).queryByRole('button', { name: /Blocks for/ })).toBeNull();
    expect(within(element).queryByRole('button', { name: /add event/ })).toBeNull();
    // Its palette list, the control tiles and the code stay.
    expect(within(element).getByRole('listbox', { name: 'Blocks for the scene' })).toBeTruthy();
    expect(within(element).getByRole('button', { name: /^do together$/ })).toBeTruthy();
    expect(item('cat say Hello')).toBeTruthy();
  });

  it('takes the palette’s object and tab from the bar, as Blocks does', () => {
    const { element, editor } = mountEditor(view, studio);
    const self = { id: 'palself' as NodeId, kind: 'this' } as const;
    act(() =>
      editor.setPalette(
        { id: 'palobj' as NodeId, kind: 'fieldRef', target: self, field: IDS.cat },
        'questions',
      ),
    );
    const list = within(element).getByRole('listbox', { name: 'Blocks for cat' });
    expect(list.querySelector('.tl-question')).toBeTruthy();
    expect(list.querySelector('.tl-tile')).toBeNull();
    act(() => editor.setPalette(self, 'actions'));
    expect(within(element).getByRole('listbox', { name: 'Blocks for the scene' })).toBeTruthy();
  });

  it('keeps the tabs on its own test page', () => {
    const { element } = mountEditor(view);
    expect(within(element).getAllByRole('tablist').length).toBeGreaterThan(0);
  });
});
