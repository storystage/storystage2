import { applyEdits, EditRefused, nodeId, type Program, type Statement } from '@storystage/ast';
import { TestHost } from '@storystage/editor-contract/testing';
import { refusedWords } from '@storystage/story-api/editing';
import { act, fireEvent, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { TileEditor } from './editor.tsx';
import { fixture, IDS } from './fixture.ts';

// A change that isn't made says so on screen as well as aloud, in the words Blocks uses (7.20).

const HERE =
  'This block has a problem, so it can’t be copied yet. Put it right first, then copy it.';
const INSIDE =
  'This block can’t be copied yet, because a block inside it has a problem. Put that one right first, then copy this one.';
const BAD = nodeId('badsay');

/** The fixture with a say that has no words, last in its do together. */
function withProblem(): Program {
  const p = structuredClone(fixture()) as Program;
  const body = p.types[0]!.methods[0]!.body as unknown as { id: string; body: Statement[] }[];
  const say = body.find((s) => s.id === IDS.say) as unknown as Statement & { kind: 'call' };
  body
    .find((s) => s.id === IDS.together)!
    .body.push({
      ...say,
      id: BAD,
      target: {
        id: nodeId('badcat'),
        kind: 'fieldRef',
        target: { id: nodeId('badthi'), kind: 'this' },
        field: IDS.cat,
      },
      args: {},
    });
  return p;
}

let editor: TileEditor | null = null;

function setup(program: Program, refuse?: 'not_here') {
  const host = new TestHost(program, {
    apply: (p, edits) => {
      if (refuse) throw new EditRefused(refuse);
      return applyEdits(p, edits);
    },
  });
  const element = document.createElement('div');
  document.body.append(element);
  editor = new TileEditor();
  act(() => editor!.mount(element, host, { method: IDS.main, selection: [], focus: IDS.say }));
  return { host, user: userEvent.setup() };
}

afterEach(() => {
  vi.useRealTimers();
  if (editor) act(() => void editor!.unmount());
  editor = null;
  document.body.innerHTML = '';
});

const row = (id: string) => document.querySelector<HTMLElement>(`[data-key="${id}"]`)!;
const note = () => document.querySelector('.tl-drop-note')?.textContent ?? null;
const size = (host: TestHost) => JSON.stringify(host.program()).length;

describe('a change that isn’t made', () => {
  it('says why a block with a problem isn’t copied, and keeps what was copied before', async () => {
    const { host, user } = setup(withProblem());
    row(IDS.say).focus();
    await user.keyboard('{Control>}c{/Control}');
    expect(note()).toBeNull();
    const before = host.program();
    const said = host.announcements.length;
    row(BAD).focus();
    await user.keyboard('{Control>}c{/Control}');
    expect(note()).toBe(HERE);
    expect(host.announcements.slice(said)).toEqual([HERE]);
    row(IDS.together).focus();
    await user.keyboard('{Control>}c{/Control}');
    expect(note()).toBe(INSIDE);
    expect(host.program()).toBe(before);
    await user.keyboard('{Control>}v{/Control}');
    expect(host.announcements.at(-1)).toBe('Make cat say Hello');
    expect(size(host)).toBeGreaterThan(JSON.stringify(before).length);
  });

  it('says the same for Duplicate, by keyboard and from the menu, with focus on the row', async () => {
    const { host, user } = setup(withProblem());
    const before = host.program();
    row(BAD).focus();
    await user.keyboard('{Control>}d{/Control}');
    expect(note()).toBe(HERE);
    fireEvent.contextMenu(row(IDS.together));
    await user.click(screen.getByRole('menuitem', { name: 'Duplicate' }));
    expect(note()).toBe(INSIDE);
    expect(screen.queryByRole('menu')).toBeNull();
    expect(document.activeElement).toBe(row(IDS.together));
    expect(host.program()).toBe(before);
  });

  it('shows what the film’s own check says, once, then takes it away', () => {
    vi.useFakeTimers();
    const reason = 'That can’t go here.';
    const { host } = setup(fixture(), 'not_here');
    row(IDS.say).focus();
    act(() => void editor!.command('delete'));
    expect(note()).toBe(refusedWords(reason));
    expect(note()).toBe('That change wasn’t made. That can’t go here.');
    expect(host.announcements).toEqual([refusedWords(reason)]);
    expect(document.activeElement).toBe(row(IDS.say));
    act(() => void vi.advanceTimersByTime(20_000));
    expect(note()).toBeNull();
  });

  it('says it’s already at the top with nothing before it, as Blocks does', () => {
    setup(fixture());
    act(() => void editor!.command('moveUp'));
    expect(note()).toBe('It’s already at the top.');
  });
});
