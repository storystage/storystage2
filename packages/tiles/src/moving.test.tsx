import { applyEdits, nodeId } from '@storystage/ast';
import type { Expression, ListenerDecl, NodeId, Statement } from '@storystage/ast';
import { TestHost } from '@storystage/editor-contract/testing';
import { act, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';
import { TileEditor } from './editor.tsx';
import { fixture, IDS } from './fixture.ts';

// The events for moving things in Tiles (spec 23, sections 3 and 9): their objects are chosen one
// at a time, and one that holds no blocks has no place for them.

let editor: TileEditor | null = null;
afterEach(() => {
  if (editor) act(() => void editor!.unmount());
  editor = null;
  document.body.innerHTML = '';
});

let next = 0;
const id = () => nodeId(`mv${(next++).toString(36).padStart(4, '0')}`);
const ref = (field: NodeId): Expression => ({
  id: id(),
  kind: 'fieldRef',
  target: { id: id(), kind: 'this' },
  field,
});
const things = (...fields: NodeId[]): Expression => ({
  id: id(),
  kind: 'arrayOf',
  of: { kind: 'story', name: 'Model' },
  items: fields.map(ref),
});
const LISTENER = nodeId('mvlist');

function setup(event: string, args: Record<string, Expression>, body: Statement[] = []) {
  const listener: ListenerDecl = {
    id: LISTENER,
    kind: 'listener',
    event,
    args,
    details: {},
    params: [],
    body,
  };
  const program = applyEdits(fixture(), [
    { kind: 'declare', parent: IDS.scene, index: 0, node: listener, label: '' },
  ]);
  const host = new TestHost(program, { apply: (p, edits) => applyEdits(p, edits) });
  const element = document.createElement('div');
  document.body.append(element);
  editor = new TileEditor();
  act(() => editor!.mount(element, host, { method: LISTENER, selection: [], focus: null }));
  return { host, user: userEvent.setup() };
}
const listenerOf = (host: TestHost) => host.program().types[0]!.listeners[0]!;
const title = () => document.querySelector('.tl-title')!.textContent;
const hello = (): Statement => ({
  id: id(),
  kind: 'call',
  target: ref(IDS.cat),
  callee: { kind: 'story', name: 'say' },
  args: { text: { id: id(), kind: 'text', value: 'Hello' } },
  details: {},
});

describe('let the viewer move, in Tiles', () => {
  it('chooses its objects one at a time, and has no place for blocks', async () => {
    const { host, user } = setup('letViewerMove', { objects: { id: id(), kind: 'none' } });
    expect(screen.queryByRole('tree')).toBeNull();
    await user.click(screen.getByRole('button', { name: /what the viewer moves/ }));
    await user.click(await screen.findByRole('menuitem', { name: 'cat' }));
    expect(title()).toContain('let the viewer move cat and');
    // Ready for the next one, as there's no row for focus to go to.
    expect(document.activeElement?.getAttribute('aria-label')).toMatch(/add another to/);
    await user.click(screen.getByRole('button', { name: /add another to what the viewer moves/ }));
    await user.click(await screen.findByRole('menuitem', { name: 'chair' }));
    expect(title()).toContain('let the viewer move cat and chair and');
    const objects = listenerOf(host).args['objects']!;
    expect(objects.kind === 'arrayOf' && objects.items.length).toBe(2);
  });

  it('says why a tile from the palette doesn’t go in', async () => {
    const { host, user } = setup('letViewerMove', { objects: things(IDS.cat) });
    await user.click(screen.getByRole('button', { name: /do together/ }));
    expect(listenerOf(host).body).toEqual([]);
    expect(host.announcements.at(-1)).toBe(
      'This event works by itself, so no blocks go inside it.',
    );
  });
});

describe('blocks that never run, in Tiles', () => {
  it('are still shown in an older film, with why, and the place goes with the last one', () => {
    const old = hello();
    const { host } = setup('moveWithArrowKeys', { object: ref(IDS.cat) }, [old]);
    const why =
      'What’s in here never runs. Move it to “when an arrow key is pressed”, or take it out.';
    expect(screen.getByText(why)).toBeTruthy();
    expect(screen.getByRole('tree').getAttribute('aria-describedby')).toBe(
      screen.getByText(why).id,
    );
    expect(screen.getByRole('treeitem', { name: /^cat say Hello/ })).toBeTruthy();
    act(() => host.apply([{ kind: 'remove', node: old.id, label: '' }], 'Take it out', 'blocks'));
    expect(screen.queryByText(why)).toBeNull();
    expect(screen.queryByRole('tree')).toBeNull();
  });

  it('says so of a drop that nothing can cause, with its place for blocks', () => {
    setup('droppedOn', { objects: things(IDS.cat), onto: things(IDS.chair) });
    expect(title()).toContain('when cat or');
    expect(
      screen.getByText(
        'The viewer can’t move cat, so this never runs. Add it to “let the viewer move”.',
      ),
    ).toBeTruthy();
    expect(screen.getByRole('tree')).toBeTruthy();
  });
});

describe('the joystick, in Tiles (spec 22, section 5.2)', () => {
  const button1 = (): Expression => ({
    id: id(),
    kind: 'enum',
    type: 'JoystickButton',
    value: 'button1',
  });

  it('has no place for blocks where it steers', () => {
    setup('steerWithJoystick', { object: ref(IDS.cat) });
    expect(title()).toMatch(/steer .*cat.* with the joystick/);
    expect(screen.queryByRole('tree')).toBeNull();
  });

  it('asks for a button’s words with a hint, and says when there are too many', async () => {
    const { host, user } = setup('buttonPress', { button: button1() }, [hello()]);
    await user.click(screen.getAllByRole('button', { name: /add detail/i })[0]!);
    await user.click(await screen.findByRole('menuitem', { name: 'words on the button' }));
    const other = await screen.findByRole('menuitem', { name: 'Other words…' });
    await user.click(other);
    const box = await screen.findByRole('textbox');
    const hint = document.getElementById(box.getAttribute('aria-describedby') ?? '');
    expect(hint?.textContent).toMatch(/One or two short words/);
    await user.type(box, 'Pick it up now{Enter}');
    expect(screen.getByRole('alert').textContent).toBe('Keep it to 12 characters or fewer.');
    await user.clear(box);
    await user.type(box, 'Jump{Enter}');
    expect(listenerOf(host).details).toMatchObject({ buttonWords: { value: 'Jump' } });
  });
});
