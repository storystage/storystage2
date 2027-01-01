import { applyEdits, indexProgram, nodeId, type Expression, type NodeId } from '@storystage/ast';
import { TestHost } from '@storystage/editor-contract/testing';
import { act, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';
import { TileEditor } from './editor.tsx';
import { fixture, IDS } from './fixture.ts';

let editor: TileEditor | null = null;

function setup(focus: NodeId = IDS.say, program = fixture()) {
  const host = new TestHost(program, { apply: (p, edits) => applyEdits(p, edits) });
  const element = document.createElement('div');
  document.body.append(element);
  editor = new TileEditor();
  act(() => editor!.mount(element, host, { method: IDS.main, selection: [], focus }));
  return { host, editor, user: userEvent.setup() };
}

afterEach(() => {
  if (editor) act(() => void editor!.unmount());
  editor = null;
  document.body.innerHTML = '';
});

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, (c) => `\\${c}`);
const item = (name: string) =>
  screen.getByRole('treeitem', { name: new RegExp(`^${escape(name)}( add detail)?$`) });
const queryItem = (name: string) =>
  screen.queryByRole('treeitem', { name: new RegExp(`^${escape(name)}( add detail)?$`) });
const pill = (row: HTMLElement, text: string) =>
  within(row).getByText(text, { selector: '.tl-pill' });
/** The statements of `myFirstMethod`, as the host now holds them. */
const body = (host: TestHost) => host.program().types[0]!.methods[0]!.body.map((s) => s.id);
const last = (host: TestHost) => host.announcements.at(-1);
/** A menu choice: a `menuitemradio` where the menu marks the value there now, else a `menuitem`. */
async function option(name: string) {
  await screen.findByRole('menu');
  return screen.queryByRole('menuitem', { name }) ?? screen.getByRole('menuitemradio', { name });
}

describe('deleting, switching off, duplicating (spec 14, 3d)', () => {
  it('deletes a statement with Delete, as one undoable step', async () => {
    const { host, user } = setup();
    item('cat say Hello').focus();
    await user.keyboard('{Delete}');
    expect(queryItem('cat say Hello')).toBeNull();
    expect(last(host)).toBe('Delete cat say Hello');
    act(() => host.undo());
    expect(item('cat say Hello')).toBeTruthy();
  });

  it('moves focus to the next statement after a delete', async () => {
    const { user } = setup();
    item('cat say Hello').focus();
    await user.keyboard('{Delete}');
    expect(document.activeElement).toBe(item('do together'));
  });

  it('switches a statement off and on with Ctrl+/', async () => {
    const { host, user } = setup();
    item('cat say Hello').focus();
    await user.keyboard('{Control>}/{/Control}');
    expect(item('cat say Hello (switched off)')).toBeTruthy();
    expect(last(host)).toBe('Switch off cat say Hello');
    await user.keyboard('{Control>}/{/Control}');
    expect(item('cat say Hello')).toBeTruthy();
  });

  it('duplicates with Ctrl+D, below the original', async () => {
    const { host, user } = setup();
    item('cat say Hello').focus();
    await user.keyboard('{Control>}d{/Control}');
    expect(screen.getAllByRole('treeitem', { name: /^cat say Hello/ })).toHaveLength(2);
    expect(body(host)).toHaveLength(6);
    expect(last(host)).toBe('Make cat say Hello');
  });

  it('copies and pastes with new ids', async () => {
    const { host, user } = setup(IDS.ouch);
    item('cat say Ouch').focus();
    await user.keyboard('{Control>}c{/Control}');
    expect(last(host)).toBe('Copied cat say Ouch');
    item('drop statement here, in if').focus();
    await user.keyboard('{Control>}v{/Control}');
    const ids = [...indexProgram(host.program()).keys()];
    expect(new Set(ids).size).toBe(ids.length);
    expect(screen.getAllByRole('treeitem', { name: /^cat say Ouch/ })).toHaveLength(2);
  });

  it('moves a statement down within its list with Alt+↓, and says when it can’t', async () => {
    const { host, user } = setup();
    item('cat say Hello').focus();
    await user.keyboard('{Alt>}{ArrowDown}{/Alt}');
    expect(body(host).slice(0, 2)).toEqual([IDS.together, IDS.say]);
    await user.keyboard('{Alt>}{ArrowUp}{ArrowUp}{/Alt}');
    expect(last(host)).toBe('It’s already at the top.');
  });
});

describe('moving by keyboard: pick up, move, put down (spec 14, 3d)', () => {
  it('picks up with Space, moves with the arrows and puts down with Space', async () => {
    const { host, user } = setup();
    item('cat say Hello').focus();
    await user.keyboard(' ');
    expect(last(host)).toMatch(/^Moving cat say Hello/);
    expect(item('cat say Hello').className).toContain('tl-lifted');
    await user.keyboard('{ArrowDown}');
    expect(last(host)).toBe('Drops at 1 of 3 in do together');
    await user.keyboard('{ArrowUp}');
    expect(last(host)).toBe('Drops at 1 of 6 in When the scene starts');
    await user.keyboard('{ArrowDown}');
    await user.keyboard(' ');
    expect(last(host)).toBe('Move cat say Hello into do together');
    const together = host.program().types[0]!.methods[0]!.body.find((s) => s.id === IDS.together)!;
    expect((together as unknown as { body: { id: string }[] }).body[0]!.id).toBe(IDS.say);
    expect(document.activeElement).toBe(item('cat say Hello'));
  });

  it('puts it back where it was with Escape', async () => {
    const { host, user } = setup();
    item('cat say Hello').focus();
    await user.keyboard(' {ArrowDown}{Escape}');
    expect(last(host)).toBe('Left where it was');
    expect(body(host)[0]).toBe(IDS.say);
    expect(item('cat say Hello').className).not.toContain('tl-lifted');
  });

  it('never stops anywhere the statement can’t go, such as inside itself', async () => {
    const { host, user } = setup(IDS.together);
    item('do together').focus();
    await user.keyboard(' ');
    for (let i = 0; i < 4; i++) await user.keyboard('{ArrowDown}');
    expect(host.announcements.filter((a) => a.includes('in do together'))).toEqual([]);
  });
});

describe('values (spec 14, 3e)', () => {
  it('opens the menu of values that fit with Enter, and changes the value', async () => {
    const { host, user } = setup(IDS.move);
    const move = item('cat move forward 1 how long 2');
    move.focus();
    await user.keyboard('{ArrowRight}{Enter}');
    const menu = await screen.findByRole('menu', { name: 'direction' });
    expect(
      within(menu).getByRole('menuitemradio', { name: 'forward' }).getAttribute('aria-checked'),
    ).toBe('true');
    await user.click(await option('backward'));
    expect(item('cat move backward 1 how long 2')).toBeTruthy();
    expect(last(host)).toBe('Change forward to backward in cat move');
  });

  it('opens it with a click too', async () => {
    const { user } = setup(IDS.move);
    await user.click(pill(item('cat move forward 1 how long 2'), '1'));
    expect(await screen.findByRole('menu', { name: 'amount' })).toBeTruthy();
  });

  it('closes with Escape and changes nothing', async () => {
    const { host, user } = setup(IDS.move);
    await user.click(pill(item('cat move forward 1 how long 2'), '1'));
    await screen.findByRole('menu', { name: 'amount' });
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('menu')).toBeNull();
    expect(host.changes).toHaveLength(0);
  });

  it('takes a typed number, and refuses one that isn’t', async () => {
    const { host, user } = setup(IDS.move);
    await user.click(pill(item('cat move forward 1 how long 2'), '1'));
    await user.click(await option('Other number…'));
    const field = await screen.findByRole('textbox', { name: 'amount' });
    await user.type(field, 'far{Enter}');
    expect((await screen.findByRole('alert')).textContent).toBe(
      'That isn’t a number. Type digits, like 2 or 0.5.',
    );
    await user.clear(field);
    await user.type(field, '2.5{Enter}');
    expect(item('cat move forward 2.5 how long 2')).toBeTruthy();
    expect(last(host)).toBe('Change 1 to 2.5 in cat move');
  });

  describe('a colour by its code', () => {
    const CALL = nodeId('skyset');
    const withSky = (color: Expression) =>
      applyEdits(fixture(), [
        {
          kind: 'insert',
          parent: IDS.main,
          slot: 'body',
          index: 0,
          label: '',
          node: {
            id: CALL,
            kind: 'call',
            target: { id: nodeId('skythi'), kind: 'this' },
            callee: { kind: 'story', name: 'setAtmosphereColor' },
            args: { color },
            details: {},
          },
        },
      ]);
    const red: Expression = { id: nodeId('skyred'), kind: 'enum', type: 'Color', value: 'red' };
    const sky = (host: TestHost) => {
      const found = indexProgram(host.program()).get(CALL)?.node;
      return found?.kind === 'call' ? found.args['color'] : undefined;
    };
    async function opened() {
      const made = setup(CALL, withSky(red));
      await made.user.click(screen.getByText('red', { selector: '.tl-pill' }));
      await made.user.click(await option('Type a colour code…'));
      const field = await screen.findByRole<HTMLInputElement>('textbox', {
        name: 'Colour code (hex)',
      });
      return { ...made, field };
    }

    it('starts with the code there now, shows the colour, and sets it in one step', async () => {
      const { host, user, field } = await opened();
      expect(field.value).toBe('#FF0000');
      await user.clear(field);
      await user.type(field, '3a7bd5');
      expect(screen.getByRole('status').textContent).toBe('mixed blue');
      expect(document.querySelector<HTMLElement>('.tl-ask-patch')!.style.background).toBe(
        '#3a7bd5',
      );
      expect(host.changes).toHaveLength(0);
      await user.keyboard('{Enter}');
      expect(sky(host)).toMatchObject({ kind: 'text', value: '#3a7bd5' });
      expect(host.changes).toHaveLength(1);
      expect(screen.getByText('mixed blue (#3A7BD5)', { selector: '.tl-pill' })).toBeTruthy();
    });

    it('says why a wrong one isn’t taken, only once it’s used, and keeps what was typed', async () => {
      const { host, user, field } = await opened();
      await user.clear(field);
      await user.type(field, 'bluish');
      expect(screen.queryByRole('alert')).toBeNull();
      await user.click(screen.getByRole('button', { name: 'Use this colour' }));
      expect(screen.getByRole('alert').textContent).toMatch(/^That isn’t a colour code\./);
      expect(field.value).toBe('bluish');
      expect(host.changes).toHaveLength(0);
    });

    it('leaves the colour as it was with Escape or Cancel', async () => {
      const { host, user, field } = await opened();
      await user.clear(field);
      await user.type(field, '#3a7bd5{Escape}');
      expect(screen.queryByRole('textbox')).toBeNull();
      await user.click(screen.getByText('red', { selector: '.tl-pill' }));
      await user.click(await option('Type a colour code…'));
      await screen.findByRole('textbox', { name: 'Colour code (hex)' });
      await user.click(screen.getByRole('button', { name: 'Cancel' }));
      expect(screen.queryByRole('textbox')).toBeNull();
      expect(sky(host)).toEqual(red);
      expect(host.changes).toHaveLength(0);
    });
  });

  it('adds a detail, then asks for its value', async () => {
    const { host, user } = setup(IDS.say);
    await user.click(within(item('cat say Hello')).getByRole('button', { name: 'add detail' }));
    await user.click(await option('how long'));
    await user.click(await option('2'));
    expect(item('cat say Hello how long 2')).toBeTruthy();
    expect(last(host)).toBe('Add how long to cat say');
  });

  it('takes a detail back out from its own menu', async () => {
    const { host, user } = setup(IDS.move);
    await user.click(pill(item('cat move forward 1 how long 2'), '2'));
    await user.click(await option('Take how long out'));
    expect(item('cat move forward 1')).toBeTruthy();
    expect(last(host)).toBe('Take how long out of cat move');
  });
});

describe('the contract’s commands (spec 14, 1)', () => {
  it('run on the statement in focus', () => {
    const { host, editor: e } = setup(IDS.ouch);
    act(() => void e.command('toggleEnabled'));
    expect(item('cat say Ouch (switched off)')).toBeTruthy();
    act(() => void e.command('delete'));
    expect(queryItem('cat say Ouch (switched off)')).toBeNull();
    expect(body(host)).toHaveLength(5);
  });

  it('say why when there’s nothing to paste', () => {
    const { host, editor: e } = setup();
    act(() => void e.command('paste'));
    expect(last(host)).toBe('Copy a block first, then paste it.');
  });
});

describe('undo and redo are the studio’s (07-ux §7.3, S5’s window handler)', () => {
  for (const keys of [
    '{Control>}z{/Control}',
    '{Control>}y{/Control}',
    '{Control>}{Shift>}z{/Shift}{/Control}',
  ]) {
    it(`leaves ${keys} to reach the window, untouched`, async () => {
      const { host, user } = setup();
      const before = host.program();
      const heard: KeyboardEvent[] = [];
      const listen = (e: KeyboardEvent) => heard.push(e);
      window.addEventListener('keydown', listen);
      try {
        item('cat say Hello').focus();
        await user.keyboard(keys);
      } finally {
        window.removeEventListener('keydown', listen);
      }
      const letter = heard.find((e) => e.key.toLowerCase() === 'z' || e.key.toLowerCase() === 'y');
      expect(letter?.defaultPrevented).toBe(false);
      expect(host.program()).toBe(before);
    });
  }
});

describe('the turning arrows on left and right (owner, 16 Nov; Blockly Games)', () => {
  it('draws ↺ after left and ↻ after right, but names and undo labels keep the plain words', async () => {
    const { host, user } = setup(IDS.turn);
    const turn = item('cat turn left 0.25 (switched off)');
    const left = within(turn).getByRole('button', { name: 'left' });
    expect(left.textContent).toBe('left↺');
    expect(left.querySelector('.tl-arrow')!.getAttribute('aria-hidden')).toBe('true');
    await user.click(left);
    const menu = await screen.findByRole('menu', { name: 'direction' });
    const right = within(menu).getByRole('menuitemradio', { name: 'right' });
    expect(right.textContent).toBe('right↻');
    // Forward and backward turn the other way about, so they have no arrow.
    expect(within(menu).getByRole('menuitemradio', { name: 'forward' }).textContent).toBe(
      'forward',
    );
    await user.click(right);
    expect(
      within(item('cat turn right 0.25 (switched off)')).getByRole('button', { name: 'right' })
        .textContent,
    ).toBe('right↻');
    expect(last(host)).toBe('Change left to right in cat turn');
  });
});
