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
  const FILM = {};
  const onUse = vi.fn<(item: BackstageItem) => void>();
  const rail = (catalogue: readonly BackstageItem[], film: object = FILM) => (
    <ThemeRoot theme="dark">
      <BackstageRail
        film={film}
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
  const show = (catalogue: readonly BackstageItem[], film?: object) =>
    rerender(rail(catalogue, film));
  return { onUse, user, show, list: screen.getByRole('grid', { name: 'Props' }) };
}

describe('the picture of a model the class imported', () => {
  const row = () => screen.getByRole('row', { name: 'Teapot' });
  const railOf = (readThumbnail: (id: BackstageItem['id']) => Promise<string | null>) => (
    <ThemeRoot theme="dark">
      <BackstageRail
        film={{}}
        catalogue={[TEAPOT]}
        thumbnail={() => null}
        readThumbnail={readThumbnail}
        onUse={() => {}}
        canAdd
      />
    </ThemeRoot>
  );

  it('is read as its card is shown, and an icon stands in until then', async () => {
    let arrive: (url: string | null) => void = () => {};
    const read = vi.fn(() => new Promise<string | null>((resolve) => (arrive = resolve)));
    render(railOf(read));
    expect(read).not.toHaveBeenCalled();
    await userEvent.setup().click(screen.getByRole('button', { name: 'Props' }));
    expect(read.mock.calls).toEqual([[TEAPOT.id]]);
    expect(row().querySelector('img')).toBeNull();
    arrive('blob:teapot');
    await waitFor(() =>
      expect(row().querySelector('img')?.getAttribute('src')).toBe('blob:teapot'),
    );
  });

  it('stays an icon if it can’t be read', async () => {
    render(railOf(async () => null));
    await userEvent.setup().click(screen.getByRole('button', { name: 'Props' }));
    await new Promise((r) => setTimeout(r, 20));
    expect(row().querySelector('img')).toBeNull();
    expect(row().querySelector('.pr-backstage-thumb svg')).not.toBeNull();
  });
});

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
    await waitFor(() =>
      expect(document.activeElement?.getAttribute('aria-label')).toBe('Dragon, green'),
    );
  });

  it('shows the look picked last on the card, which Add then adds, for this film', async () => {
    const { list, onUse, user, show } = await opened();
    const picture = (row: number) =>
      within(list).getAllByRole('row')[row]!.querySelector('img')?.getAttribute('src');
    const pick = async (look: string) => {
      await user.click(within(list).getByRole('button', { name: '3 looks for Dragon' }));
      const looks = screen.getByRole('dialog', { name: 'Dragon: 3 looks' });
      await user.click(
        within(looks).getByRole('row', { name: `Add Dragon, ${look} to the scene` }),
      );
      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    };
    expect(picture(0)).toBe('/alice/Prop/dragon-blue.webp');
    await pick('green');
    expect(picture(0)).toBe('/alice/Prop/dragon-green.webp');
    // Focus is on the same card, under its new name; the other cards are as they were.
    await waitFor(() =>
      expect(document.activeElement?.getAttribute('aria-label')).toBe('Dragon, green'),
    );
    expect(picture(1)).toBe('/alice/Prop/terrain-hill-1.webp');
    onUse.mockClear();
    await user.click(within(list).getByRole('button', { name: 'Add Dragon, green to the scene' }));
    expect(onUse.mock.calls).toEqual([[DRAGON[1]]]);

    // A search it doesn't match shows one that does, and then it's back.
    const find = screen.getByRole('searchbox', { name: 'Search Backstage' });
    await user.type(find, 'tutu');
    await waitFor(() => expect(picture(0)).toBe('/alice/Prop/dragon-tutu-blue.webp'));
    await user.clear(find);
    await waitFor(() => expect(picture(0)).toBe('/alice/Prop/dragon-green.webp'));
    // The panel closed and opened, on this tab or the Storyboard's.
    await user.click(screen.getByRole('button', { name: 'Props' }));
    await user.click(screen.getByRole('button', { name: 'Props' }));
    expect(screen.getByRole('button', { name: 'Add Dragon, green to the scene' })).toBeTruthy();
    // Picked again, the usual look has the model's own name.
    await user.click(screen.getByRole('button', { name: '3 looks for Dragon' }));
    await user.click(screen.getByRole('row', { name: 'Add Dragon, blue to the scene' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await user.click(screen.getByRole('button', { name: '3 looks for Dragon' }));
    await user.click(screen.getByRole('row', { name: 'Add Dragon, green to the scene' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    // Another film starts with the usual looks.
    show([...DRAGON, TEAPOT], {});
    expect(screen.getByRole('button', { name: 'Add Dragon to the scene' })).toBeTruthy();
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
