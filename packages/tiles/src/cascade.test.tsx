import type { Expression, Program } from '@storystage/ast';
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { DetailMenu, ValueMenu } from './cascade.ts';
import { fixture, IDS } from './fixture.ts';

// The cascade on its own, as the Blocks editor uses it: no TileEditor, just an anchor.

function anchor() {
  const button = document.createElement('button');
  button.textContent = 'forward';
  document.body.append(button);
  return button;
}

describe('@storystage/tiles/cascade', () => {
  it('gives a slot’s values, opening on the one there now, and hands back the choice', async () => {
    const onChoose = vi.fn<(value: Expression) => void>();
    const onClose = vi.fn();
    render(
      <ValueMenu
        program={fixture()}
        place={{ kind: 'value', node: IDS.move, slot: 'args', param: 'direction' }}
        label="direction"
        current="forward"
        anchor={anchor()}
        onChoose={onChoose}
        onAsk={() => undefined}
        onClose={onClose}
      />,
    );
    const menu = await screen.findByRole('menu', { name: 'direction' });
    expect(menu).toBeTruthy();
    expect(
      screen.getByRole('menuitemradio', { name: 'forward' }).getAttribute('aria-checked'),
    ).toBe('true');
    await userEvent.setup().click(screen.getByRole('menuitemradio', { name: 'backward' }));
    expect(onChoose).toHaveBeenCalledWith(
      expect.objectContaining({ kind: 'enum', value: 'backward' }),
    );
  });

  // S5, 23 Dec 2026: "chop" is in "work and tools", and the menu opened on "jumps".
  it('opens on the group that holds the value there now, and marks the value in it', async () => {
    const chop = {
      id: IDS.move,
      kind: 'call',
      callee: { kind: 'story', name: 'doMove' },
      args: { move: { id: 'mvchop', kind: 'enum', type: 'BodyMove', value: 'chop' } },
      details: {},
    };
    // The fixture's move, as a Biped's `doMove`.
    const program = JSON.parse(JSON.stringify(fixture()), (_key, v) =>
      v?.id === IDS.move ? { ...v, ...chop } : v === 'Quadruped' ? 'Biped' : v,
    ) as Program;
    render(
      <ValueMenu
        program={program}
        place={{ kind: 'value', node: IDS.move, slot: 'args', param: 'move' }}
        label="move"
        current="chop"
        anchor={anchor()}
        onChoose={() => undefined}
        onAsk={() => undefined}
        onClose={() => undefined}
      />,
    );
    const group = await screen.findByRole('menuitem', { name: 'work and tools' });
    // Where the focus goes (happy-dom leaves it on the popover; tiles.e2e.ts sees it move).
    expect(group.tabIndex).toBe(0);
    expect(group.hasAttribute('data-selected')).toBe(true);
    expect(document.querySelectorAll('[data-selected]')).toHaveLength(1);

    await act(async () => {
      await userEvent.setup().click(group);
    });
    const inside = await screen.findByRole('menuitemradio', { name: 'chop' });
    expect(inside.getAttribute('aria-checked')).toBe('true');
    expect(screen.getByRole('menuitemradio', { name: 'dig' }).getAttribute('aria-checked')).toBe(
      'false',
    );
  });

  it('shows a choice’s picture, still until the choice has the focus', async () => {
    render(
      <ValueMenu
        program={fixture()}
        place={{ kind: 'value', node: IDS.move, slot: 'args', param: 'direction' }}
        label="direction"
        current="forward"
        options={{
          pictureOf: (type, value) =>
            value === 'up' ? null : { moving: `${type}.${value}.webp`, still: `${value}.still` },
        }}
        anchor={anchor()}
        onChoose={() => undefined}
        onAsk={() => undefined}
        onClose={() => undefined}
      />,
    );
    // The words alone name it: the picture's alt is empty, so it isn't read twice.
    const back = await screen.findByRole('menuitemradio', { name: 'backward' });
    const img = back.querySelector('img')!;
    expect(img.getAttribute('src')).toBe('backward.still');
    expect(img.getAttribute('alt')).toBe('');
    expect(back.querySelector('source')).toBeNull();
    expect(screen.getByRole('menuitemradio', { name: 'up' }).querySelector('img')).toBeNull();

    // Only one moves at a time, and never when the device asks for reduced motion.
    const user = userEvent.setup();
    await act(async () => {
      await user.hover(back);
    });
    const source = back.querySelector('source')!;
    expect(source.getAttribute('srcset')).toBe('MoveDirection.backward.webp');
    expect(source.getAttribute('media')).toBe('(prefers-reduced-motion: no-preference)');
    expect(document.querySelectorAll('.tl-menu-picture source')).toHaveLength(1);
    // The arrow keys leave the pointer behind: the picture under it stops.
    await act(async () => {
      await user.keyboard('{ArrowUp}');
    });
    expect(back.querySelector('source')).toBeNull();
    expect(document.querySelectorAll('.tl-menu-picture source')).toHaveLength(1);
  });

  it('gives the details a block can still take', async () => {
    const onChoose = vi.fn<(detail: string) => void>();
    render(
      <DetailMenu
        program={fixture()}
        node={IDS.say}
        anchor={anchor()}
        onChoose={onChoose}
        onClose={() => undefined}
      />,
    );
    const items = await screen.findAllByRole('menuitem');
    expect(items.length).toBeGreaterThan(0);
    await act(async () => {
      await userEvent.setup().click(items[0]!);
    });
    expect(onChoose).toHaveBeenCalledTimes(1);
  });

  // onClose means closed without a choice (S5, for Blocks): never after an item has acted. In a
  // browser React Aria closes the menu just after an action; happy-dom doesn't, so these hold the
  // contract rather than reproduce that close.
  const words = (onAsk: () => void, onChoose: () => void, onClose: () => void) =>
    render(
      <ValueMenu
        program={fixture()}
        place={{ kind: 'value', node: IDS.say, slot: 'args', param: 'text' }}
        label="words"
        current="Hello"
        anchor={anchor()}
        onChoose={onChoose}
        onAsk={onAsk}
        onClose={onClose}
      />,
    );

  it('doesn’t call onClose after an ask, such as “Other words…”', async () => {
    const onAsk = vi.fn();
    const onClose = vi.fn();
    words(onAsk, () => undefined, onClose);
    await screen.findByRole('menu', { name: 'words' });
    const other =
      screen.queryByRole('menuitem', { name: 'Other words…' }) ??
      screen.getByRole('menuitemradio', { name: 'Other words…' });
    await act(async () => {
      await userEvent.setup().click(other);
    });
    expect(onAsk).toHaveBeenCalledTimes(1);
    expect(onClose).not.toHaveBeenCalled();
  });

  it('calls onClose for Escape', async () => {
    const onClose = vi.fn();
    words(
      () => undefined,
      () => undefined,
      onClose,
    );
    await screen.findByRole('menu', { name: 'words' });
    await act(async () => {
      await userEvent.setup().keyboard('{Escape}');
    });
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
