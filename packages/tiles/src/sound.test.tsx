import { applyEdits, nodeId, type Expression, type Program } from '@storystage/ast';
import type { ReferenceType } from '@storystage/story-api/editing';
import { TestHost } from '@storystage/editor-contract/testing';
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { duplicate, moveBy, putAt, removeStatement, setValue, toggleEnabled } from './actions.ts';
import { ValueMenu } from './cascade.ts';
import { TileEditor, type TileEditorOptions } from './editor.tsx';
import { fixture, IDS } from './fixture.ts';

// Choosing a block's sound (decision 0076, workplan 7.17): the studio gives the film's sounds
// and their labels; a sound is written as its id and shown by its label.

const PLAY = nodeId('playsd');

/** The fixture with the cat playing `sound`, or an empty sound, first in its script. */
function withPlay(sound?: string): Program {
  const value: Expression = sound
    ? { id: nodeId('soundv'), kind: 'text', value: sound }
    : { id: nodeId('soundv'), kind: 'none' };
  return applyEdits(fixture(), [
    {
      kind: 'insert',
      parent: IDS.main,
      slot: 'body',
      index: 0,
      label: '',
      node: {
        id: PLAY,
        kind: 'call',
        target: {
          id: nodeId('catply'),
          kind: 'fieldRef',
          target: { id: nodeId('thisply'), kind: 'this' },
          field: IDS.cat,
        },
        callee: { kind: 'story', name: 'playAudio' },
        args: { audioSource: value },
        details: {},
      },
    },
  ]);
}

const SOUNDS = [
  { value: 'sn1', words: 'Splash' },
  { value: 'kenney-audio/Sound/door-creak', words: 'Door' },
];
const studio: TileEditorOptions = {
  references: (type) => (type === 'Audio' ? SOUNDS : []),
  referenceWord: (type, value) =>
    type === 'Audio' ? SOUNDS.find((s) => s.value === value)?.words : undefined,
};

function anchor() {
  const button = document.createElement('button');
  document.body.append(button);
  return button;
}

let editor: TileEditor | null = null;
let mounted: HTMLElement | null = null;
// Only what this file mounts itself: Testing Library cleans up what it renders.
afterEach(() => {
  if (editor) act(() => void editor!.unmount());
  editor = null;
  mounted?.remove();
  mounted = null;
});

describe('a block’s sound in Tiles (7.17)', () => {
  it('offers the film’s sounds by label, and chooses one by its id', async () => {
    const onChoose = vi.fn<(value: Expression) => void>();
    render(
      <ValueMenu
        program={withPlay()}
        place={{ kind: 'value', node: PLAY, slot: 'args', param: 'audioSource' }}
        label="sound"
        anchor={anchor()}
        options={studio}
        onChoose={onChoose}
        onAsk={() => undefined}
        onClose={() => undefined}
      />,
    );
    await screen.findByRole('menu', { name: 'sound' });
    expect(screen.getByRole('menuitem', { name: 'Door' })).toBeTruthy();
    await userEvent.setup().click(screen.getByRole('menuitem', { name: 'Splash' }));
    expect(onChoose).toHaveBeenCalledWith(expect.objectContaining({ kind: 'text', value: 'sn1' }));
  });

  it('says where sounds come from when the film has none', async () => {
    render(
      <ValueMenu
        program={withPlay()}
        place={{ kind: 'value', node: PLAY, slot: 'args', param: 'audioSource' }}
        label="sound"
        anchor={anchor()}
        onChoose={() => undefined}
        onAsk={() => undefined}
        onClose={() => undefined}
      />,
    );
    await screen.findByRole('menu', { name: 'sound' });
    const note = screen.getByRole('menuitem', { name: /No sounds in this film yet/ });
    expect(note.getAttribute('aria-disabled')).toBe('true');
  });

  it('offers From the shelf… only where the editor opens the picker (29 Nov 2026)', async () => {
    const onPick = vi.fn<(type: ReferenceType) => void>();
    const menu = (pick?: typeof onPick) => (
      <ValueMenu
        program={withPlay()}
        place={{ kind: 'value', node: PLAY, slot: 'args', param: 'audioSource' }}
        label="sound"
        anchor={anchor()}
        options={{ ...studio, pickReference: () => Promise.resolve(null) }}
        onChoose={() => undefined}
        onAsk={() => undefined}
        {...(pick ? { onPick: pick } : {})}
        onClose={() => undefined}
      />
    );
    const { unmount } = render(menu());
    await screen.findByRole('menu', { name: 'sound' });
    expect(screen.queryByRole('menuitem', { name: 'From the shelf…' })).toBeNull();
    unmount();
    render(menu(onPick));
    await screen.findByRole('menu', { name: 'sound' });
    await userEvent.setup().click(screen.getByRole('menuitem', { name: 'From the shelf…' }));
    expect(onPick).toHaveBeenCalledWith('Audio');
  });

  it('shows a chosen sound by its label on the block', () => {
    const host = new TestHost(withPlay('sn1'), { apply: (p, edits) => applyEdits(p, edits) });
    const element = document.createElement('div');
    document.body.append(element);
    mounted = element;
    editor = new TileEditor(studio);
    act(() => editor!.mount(element, host, { method: IDS.main, selection: [], focus: null }));
    const row = document.querySelector<HTMLElement>(`[data-key="${PLAY}"]`)!;
    expect((row.textContent ?? '').replace(/\s+/g, ' ')).toContain('play Splash');
    expect(row.textContent).not.toContain('sn1');
  });
});

describe('Tiles’ labels name a sound, as Blocks’ do (S6’s check of #787)', () => {
  const program = withPlay('sn1');
  const words = (label: string) => {
    expect(label).toContain('Splash');
    expect(label).not.toContain('sn1');
  };

  it('in each of a row’s edits', () => {
    for (const change of [
      removeStatement(program, PLAY, studio),
      toggleEnabled(program, PLAY, studio),
      duplicate(program, PLAY, studio),
      moveBy(program, PLAY, 1, studio),
      putAt(
        program,
        { kind: 'statement', parent: IDS.main, slot: 'body', index: 2 },
        { existing: PLAY },
        studio,
      ),
    ]) {
      expect(change.ok).toBe(true);
      if (change.ok) words(change.label);
    }
  });

  it('when a sound is chosen', () => {
    const change = setValue(
      withPlay(),
      { kind: 'value', node: PLAY, slot: 'args', param: 'audioSource' },
      { id: nodeId('newsnd'), kind: 'text', value: 'sn1' },
      studio,
    );
    expect(change.ok && change.label).toContain('Splash');
  });

  it('as the id, without the studio’s words', () => {
    const change = removeStatement(program, PLAY);
    expect(change.ok && change.label).toContain('sn1');
  });
});

describe('a sound from the shelf in Tiles (the owner, 29 Nov 2026)', () => {
  const DOOR = 'kenney-audio/Sound/door-creak';

  /** The editor on the cat playing `sound`, with a picker that resolves when told to. */
  function mountWith(program: Program) {
    let resolve: (id: string | null) => void = () => undefined;
    const pickReference = vi.fn(
      (_type: ReferenceType) => new Promise<string | null>((r) => (resolve = r)),
    );
    const host = new TestHost(program, { apply: (p, edits) => applyEdits(p, edits) });
    const element = document.createElement('div');
    document.body.append(element);
    mounted = element;
    editor = new TileEditor({ ...studio, pickReference });
    act(() => editor!.mount(element, host, { method: IDS.main, selection: [], focus: null }));
    return { host, pickReference, resolve: (id: string | null) => resolve(id) };
  }

  async function openShelf() {
    const user = userEvent.setup();
    const row = document.querySelector<HTMLElement>(`[data-key="${PLAY}"]`)!;
    const pill = row.querySelector<HTMLElement>('[data-key="soundv"]')!;
    await user.click(pill);
    await screen.findByRole('menu', { name: /sound/ });
    await user.click(screen.getByRole('menuitemradio', { name: 'From the shelf…' }));
  }

  it('puts the chosen shelf sound in the block as its id, one undo step', async () => {
    const { host, pickReference, resolve } = mountWith(withPlay('sn1'));
    await openShelf();
    expect(pickReference).toHaveBeenCalledWith('Audio');
    expect(screen.queryByRole('menu')).toBeNull();
    const before = host.changes.length;
    await act(async () => resolve(DOOR));
    const play = host.program().types[0]!.methods[0]!.body[0]!;
    expect(play).toMatchObject({ args: { audioSource: { kind: 'text', value: DOOR } } });
    expect(host.changes.length).toBe(before + 1);
    // Its label names it, as Blocks' does (S6's check of #787).
    expect(host.announcements.at(-1)).toContain('Door');
    expect(host.announcements.at(-1)).not.toContain('kenney');
    const row = document.querySelector<HTMLElement>(`[data-key="${PLAY}"]`)!;
    expect((row.textContent ?? '').replace(/\s+/g, ' ')).toContain('play Door');
  });

  it('changes nothing when the picker is cancelled', async () => {
    const { host, resolve } = mountWith(withPlay('sn1'));
    const program = host.program();
    await openShelf();
    await act(async () => resolve(null));
    expect(host.program()).toBe(program);
  });

  /** Puts in the cat's play block from the palette, then chooses From the shelf… for its sound. */
  async function playFromPalette() {
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: /Blocks for/ }));
    await user.click(await screen.findByRole('option', { name: 'cat' }));
    await user.click(screen.getByRole('option', { name: /^cat play (?!animation)/ }));
    await screen.findByRole('menu');
    await user.click(screen.getByRole('menuitem', { name: 'From the shelf…' }));
  }

  it('answers a new block’s sound, putting the block in as one step', async () => {
    const { host, resolve } = mountWith(fixture());
    await playFromPalette();
    expect(host.changes).toHaveLength(0);
    await act(async () => resolve(DOOR));
    expect(host.changes).toHaveLength(1);
    expect(host.announcements.at(-1)).toBe('Make cat play Door');
    expect(host.program().types[0]!.methods[0]!.body.at(-1)).toMatchObject({
      callee: { name: 'playAudio' },
      args: { audioSource: { kind: 'text', value: DOOR } },
    });
  });

  it('puts nothing in when the picker is cancelled for a new block, as Escape does', async () => {
    const { host, resolve } = mountWith(fixture());
    await playFromPalette();
    await act(async () => resolve(null));
    expect(host.changes).toHaveLength(0);
    expect(host.announcements.at(-1)).toBe('Nothing added');
  });

  it('sets nothing if the block has gone by the time the picker closes', async () => {
    const { host, resolve } = mountWith(withPlay('sn1'));
    await openShelf();
    act(() => {
      host.apply([{ kind: 'remove', node: PLAY, label: '' }], '', 'tiles');
    });
    const program = host.program();
    await act(async () => resolve(DOOR));
    expect(host.program()).toBe(program);
  });
});
