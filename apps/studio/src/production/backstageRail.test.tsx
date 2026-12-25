import type { BackstageItem } from '@storystage/backstage';
import { ThemeRoot } from '@storystage/ui';
import { render, screen, waitFor, within } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { BackstageRail } from './BackstageRail.tsx';

const alice = (displayName: string, key: string, variant: string) =>
  ({
    id: `alice/Prop/${displayName.toLowerCase().replace(/\W+/g, '-')}`,
    section: 'props',
    class: 'Prop',
    displayName,
    themes: ['alice'],
    licence: 'permission',
    alice: { key, variant },
  }) as unknown as BackstageItem;
const DRAGON = ['blue', 'green', 'tutu blue'].map((look, i) =>
  alice(`Dragon, ${look}`, 'Prop/Dragon', `D${i}`),
);
const TERRAIN = Array.from({ length: 13 }, (_, i) =>
  alice(`Terrain, ${i === 4 ? 'beach' : `hill ${i + 1}`}`, 'Prop/Terrain', `T${i}`),
);
const TEAPOT = alice('Teapot', 'Prop/Teapot', 'DEFAULT');

async function opened(canAdd = true) {
  const onUse = vi.fn<(item: BackstageItem) => void>();
  const rail = (catalogue: readonly BackstageItem[]) => (
    <ThemeRoot theme="dark">
      <BackstageRail
        catalogue={catalogue}
        thumbnail={(id) => `/${id}.webp`}
        onUse={onUse}
        canAdd={canAdd}
      />
    </ThemeRoot>
  );
  const { rerender } = render(rail([...DRAGON, ...TERRAIN, TEAPOT]));
  const user = userEvent.setup();
  await user.click(screen.getByRole('button', { name: 'Props' }));
  const show = (catalogue: readonly BackstageItem[]) => rerender(rail(catalogue));
  return { onUse, user, show, list: screen.getByRole('grid', { name: 'Props' }) };
}

describe('a model’s looks (0096)', () => {
  it('shows each model once, and Looks only where there’s a choice', async () => {
    const { list } = await opened();
    expect(within(list).getAllByRole('row')).toHaveLength(3);
    expect(
      within(list)
        .getAllByRole('button', { name: /looks for/ })
        .map((b) => [b.textContent?.includes('looks'), b.getAttribute('aria-label')]),
    ).toEqual([
      [true, '3 looks for Dragon'],
      [true, '13 looks for Terrain'],
    ]);
  });

  it('adds the usual look from the card', async () => {
    const { list, onUse, user } = await opened();
    await user.click(within(list).getByRole('button', { name: 'Add Dragon to the scene' }));
    expect(onUse.mock.calls).toEqual([[DRAGON[0]]]);
  });

  it('opens the looks as named pictures, adds the one picked, and goes back to the card', async () => {
    const { list, onUse, user } = await opened();
    await user.click(within(list).getByRole('button', { name: '3 looks for Dragon' }));
    const looks = screen.getByRole('dialog', { name: 'Dragon: 3 looks' });
    expect(within(looks).queryByRole('searchbox')).toBeNull();
    const rows = within(looks).getAllByRole('row');
    expect(rows.map((r) => r.textContent)).toEqual(['blue', 'green', 'tutu blue']);
    expect(rows[1]!.getAttribute('aria-label')).toBe('Add Dragon, green to the scene');
    expect(rows[1]!.querySelector('img')?.getAttribute('src')).toBe(
      '/alice/Prop/dragon-green.webp',
    );
    await user.click(rows[1]!);
    expect(onUse.mock.calls).toEqual([[DRAGON[1]]]);
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await waitFor(() => expect(document.activeElement?.getAttribute('aria-label')).toBe('Dragon'));
  });

  it('goes to a card still in the list when the model’s own has gone meanwhile', async () => {
    const { list, show, user } = await opened();
    await user.click(within(list).getByRole('button', { name: '3 looks for Dragon' }));
    show([TEAPOT]);
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await waitFor(() => expect(document.activeElement?.getAttribute('aria-label')).toBe('Teapot'));
  });

  it('finds a look among many, and says when none match', async () => {
    const { list, user } = await opened();
    await user.click(within(list).getByRole('button', { name: '13 looks for Terrain' }));
    const looks = screen.getByRole('dialog', { name: 'Terrain: 13 looks' });
    const find = within(looks).getByRole('searchbox', { name: 'Find a look' });
    await user.type(find, 'BEA');
    expect(within(looks).getAllByRole('row')).toHaveLength(1);
    await user.type(find, 'x');
    expect(within(looks).queryByRole('row')).toBeNull();
    expect(within(looks).getByRole('status').textContent).toBe('No looks match. Try another word.');
  });

  it('offers nothing to pick in a film that can’t be changed', async () => {
    const { list } = await opened(false);
    expect(
      within(list).getByRole('button', { name: '3 looks for Dragon' }).hasAttribute('disabled'),
    ).toBe(true);
  });
});
