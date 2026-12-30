import type { Expression, ListenerDecl } from '@storystage/ast';
import { applyEdits, nodeId } from '@storystage/ast';
import { TestHost } from '@storystage/editor-contract/testing';
import { DETAILS, ENUMS, EVENTS } from '@storystage/story-api';
import { describer } from '@storystage/story-api/editing';
import { act, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';
import { TileEditor } from './editor.tsx';
import { fixture, IDS } from './fixture.ts';
import { partsOf } from './parts.ts';

// A detail that the event's own words have no place for, such as "when the key is held", shows
// after them, as Blocks has it (S4's find in the built app, 30 Dec 2026).

const listenerWith = (event: string, details: Record<string, Expression>): ListenerDecl => ({
  id: nodeId('lstnr1'),
  kind: 'listener',
  event,
  args: {},
  details,
  params: [],
  body: [],
});

const withListener = (listener: ListenerDecl) =>
  applyEdits(fixture(), [
    { kind: 'declare', parent: IDS.scene, index: 0, node: listener, label: '' },
  ]);

/** Something the detail can hold: the first of its choices, a number, some words or a list. */
function sample(name: string): Expression {
  const { type } = DETAILS[name as keyof typeof DETAILS] as { readonly type: string };
  const id = nodeId('detail');
  if (type.endsWith('[]'))
    return { id, kind: 'arrayOf', of: { kind: 'story', name: type.slice(0, -2) }, items: [] };
  if (type in ENUMS)
    return { id, kind: 'enum', type, value: ENUMS[type as keyof typeof ENUMS][0] as string };
  return type === 'Text' ? { id, kind: 'text', value: 'Jump' } : { id, kind: 'number', value: 2 };
}

let editor: TileEditor | null = null;

afterEach(() => {
  if (editor) act(() => void editor!.unmount());
  editor = null;
  document.body.innerHTML = '';
});

describe('an event’s details in Tiles', () => {
  it('shows every detail that every event can have, as a pill that can change it', () => {
    const missing: string[] = [];
    for (const event of EVENTS)
      for (const name of event.details) {
        const listener = listenerWith(event.name, { [name]: sample(name) });
        const parts = partsOf(listener, describer(withListener(listener)));
        const pill = parts.some(
          (p) =>
            p.kind === 'value' &&
            p.place.kind === 'value' &&
            p.place.node === listener.id &&
            p.place.slot === 'details' &&
            p.place.param === name,
        );
        if (!pill) missing.push(`${event.name}: ${name}`);
      }
    expect(missing).toEqual([]);
  });

  it('shows each thing in a list once: in the event’s own words, or after them', () => {
    const FULL = nodeId('fulllt');
    /** Two things for a list: keys, or objects. */
    const full = (type: string): Expression => ({
      id: FULL,
      kind: 'arrayOf',
      of: { kind: 'story', name: type.slice(0, -2) },
      items: [IDS.cat, IDS.chair].map((field, i) =>
        type === 'Key[]'
          ? { id: nodeId(`item0${i}`), kind: 'enum', type: 'Key', value: ['up', 'space'][i]! }
          : {
              id: nodeId(`item0${i}`),
              kind: 'fieldRef',
              target: { id: nodeId(`self0${i}`), kind: 'this' },
              field,
            },
      ),
    });
    const typeOf = (name: string) =>
      (DETAILS[name as keyof typeof DETAILS] as { readonly type: string }).type;
    const shown: string[] = [];
    for (const event of EVENTS)
      for (const [slot, name, type] of [
        ...event.args.map((a) => ['args', a.name, String(a.type)] as const),
        ...event.details.map((d) => ['details', d, typeOf(d)] as const),
      ]) {
        if (!type.endsWith('[]')) continue;
        const listener = { ...listenerWith(event.name, {}), [slot]: { [name]: full(type) } };
        const parts = partsOf(listener, describer(withListener(listener)));
        const times = ['0', '1'].map(
          (n) =>
            parts.filter(
              (p) =>
                p.kind === 'value' &&
                p.place.kind === 'value' &&
                p.place.node === FULL &&
                p.place.slot === 'items' &&
                p.place.param === n,
            ).length,
        );
        // Nor is the whole list there again as one pill.
        const whole = parts.filter(
          (p) =>
            p.kind === 'value' &&
            p.place.kind === 'value' &&
            p.place.node === listener.id &&
            p.place.param === name,
        ).length;
        expect([...times, whole], `${event.name}: ${name}`).toEqual([1, 1, 0]);
        shown.push(`${event.name}: ${name}`);
      }
    for (const one of ['keyPress: keys', 'clickOnObject: setOfVisuals', 'letViewerMove: objects'])
      expect(shown).toContain(one);
    expect(shown).toContain('droppedOn: onto');
  });

  it('says when a held key counts, after the event’s words, and lets it be changed and taken out', async () => {
    const user = userEvent.setup();
    const held = { id: nodeId('heldky'), kind: 'enum', type: 'HeldKeyPolicy' } as const;
    const listener = listenerWith('numberKeyPress', {
      heldKeyPolicy: { ...held, value: 'fireOnceOnPress' },
    });
    const host = new TestHost(withListener(listener), { apply: (p, e) => applyEdits(p, e) });
    const element = document.createElement('div');
    document.body.append(element);
    editor = new TileEditor();
    act(() => editor!.mount(element, host, { method: listener.id, selection: [], focus: null }));

    const title = element.querySelector('.tl-title')!;
    const reads = (words: string) =>
      waitFor(() => expect(title.textContent).toBe(`when a number key is pressed ${words}`));
    const press = async (name: string) => user.click(await screen.findByRole('button', { name }));

    await reads('when the key is held once, when pressed add detail ▾');
    await press('once, when pressed, when the key is held');
    await user.click(await screen.findByRole('menuitemradio', { name: 'once, when let go' }));
    await reads('when the key is held once, when let go add detail ▾');
    await press('once, when let go, when the key is held');
    const out = 'Take when the key is held out';
    await user.click(await screen.findByRole('menuitemradio', { name: out }));
    await reads('add detail ▾');
  });
});
