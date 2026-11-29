import type { ShelfSound } from '@storystage/backstage';
import { ThemeRoot } from '@storystage/ui';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { SoundPlayer } from './player.ts';
import { ShelfDialog } from './ShelfDialog.tsx';
import { shelfSound, SHELF_DOOR, SHELF_WAVES } from './testing.ts';

// The sound shelf's dialog (the owner's choice, 29 Nov 2026): Find, Music and Sound effects, Play
// to hear each, and choosing one.

const RAIN_FX = { ...shelfSound('kenney/Effect/rain', 'Rain', 4), themes: ['weather'] };

function open(
  overrides: {
    bytes?: (id: string) => Promise<Uint8Array | null>;
    sounds?: readonly ShelfSound[];
  } = {},
) {
  const onChoose = vi.fn();
  const onClose = vi.fn();
  const player: SoundPlayer = { play: vi.fn(), stop: vi.fn() };
  const bytes = vi.fn(overrides.bytes ?? (async () => new Uint8Array([1, 2, 3])));
  render(
    <ThemeRoot>
      <ShelfDialog
        sounds={overrides.sounds ?? [SHELF_WAVES, SHELF_DOOR, RAIN_FX]}
        bytes={bytes}
        player={player}
        choose="Add"
        chooseNamed={(name) => `Add ${name}`}
        onChoose={onChoose}
        onClose={onClose}
      />
    </ThemeRoot>,
  );
  return { onChoose, onClose, player, bytes };
}

const dialog = () => screen.getByRole('dialog', { name: 'The sound shelf' });
const names = (list: string) =>
  within(within(dialog()).getByRole('list', { name: list }))
    .getAllByRole('listitem')
    .map((li) => li.querySelector('.sd-name')?.textContent);

describe('ShelfDialog', () => {
  it('lists the shelf’s music and sound effects by name, with their lengths', () => {
    open();
    expect(names('Music')).toEqual(['Waves']);
    expect(names('Sound effects')).toEqual(['Door creak', 'Rain']);
    expect(within(dialog()).getByText('30 seconds')).toBeTruthy();
  });

  it('lists each kind by name, whatever order Backstage has them in', () => {
    open({
      sounds: [
        shelfSound('commons/Music/trinidad', 'Trinidad (paseo)', 170.1),
        shelfSound('commons/Music/aloha', 'Aloha ʻOe waltz medley', 220.5),
        shelfSound('musopen/Music/lark', 'String Quartet "The Lark"', 91.5),
        shelfSound('kenney/Music/eight-bit', '8-bit jingles 1', 12),
        SHELF_DOOR,
        { ...RAIN_FX, displayName: 'applause' },
      ],
    });
    expect(names('Music')).toEqual([
      '8-bit jingles 1',
      'Aloha ʻOe waltz medley',
      'String Quartet "The Lark"',
      'Trinidad (paseo)',
    ]);
    expect(names('Sound effects')).toEqual(['applause', 'Door creak']);
  });

  it('says a length of a minute or more in minutes and seconds', () => {
    open({ sounds: [shelfSound('commons/Music/aloha', 'Aloha', 220.5), SHELF_WAVES] });
    expect(within(dialog()).getByText('3 min 41 s')).toBeTruthy();
    expect(within(dialog()).getByText('30 seconds')).toBeTruthy();
  });

  it('finds a word from its start: "rain" is not in "steam train"', async () => {
    const user = userEvent.setup();
    open({
      sounds: [
        RAIN_FX,
        {
          ...shelfSound('freesound/Effect/steam-whistle', 'Steam whistle', 3.2),
          themes: ['steam train'],
        },
        { ...shelfSound('kenney/Effect/drizzle', 'Drizzle', 3), themes: ['light rain'] },
      ],
    });
    await user.type(within(dialog()).getByRole('searchbox', { name: 'Find a sound' }), 'rain');
    expect(names('Sound effects')).toEqual(['Drizzle', 'Rain']);
  });

  it('finds a sound by its name or its themes, and says when nothing matches', async () => {
    const user = userEvent.setup();
    open();
    const find = within(dialog()).getByRole('searchbox', { name: 'Find a sound' });
    await user.type(find, 'door');
    expect(within(dialog()).queryByRole('list', { name: 'Music' })).toBeNull();
    expect(names('Sound effects')).toEqual(['Door creak']);
    await user.clear(find);
    await user.type(find, 'WEATHER');
    expect(names('Sound effects')).toEqual(['Rain']);
    await user.clear(find);
    await user.type(find, 'trumpet');
    expect(within(dialog()).getByText('No sounds on the shelf match “trumpet”.')).toBeTruthy();
  });

  it('plays a sound whole when asked, reading its file then, and stops', async () => {
    const user = userEvent.setup();
    const { player, bytes } = open();
    expect(bytes).not.toHaveBeenCalled();
    await user.click(within(dialog()).getByRole('button', { name: 'Play Door creak' }));
    expect(bytes).toHaveBeenCalledWith(SHELF_DOOR.id);
    expect(player.play).toHaveBeenCalledWith(
      new Uint8Array([1, 2, 3]),
      'mp3',
      0,
      1.5,
      expect.any(Function),
    );
    await user.click(within(dialog()).getByRole('button', { name: 'Stop Door creak' }));
    expect(player.stop).toHaveBeenCalled();
  });

  it('chooses a sound, or nothing on Cancel or Esc', async () => {
    const user = userEvent.setup();
    const { onChoose, onClose } = open();
    await user.click(within(dialog()).getByRole('button', { name: 'Add Waves' }));
    expect(onChoose).toHaveBeenCalledWith(SHELF_WAVES);
    await user.click(within(dialog()).getByRole('button', { name: 'Cancel' }));
    await user.keyboard('{Escape}');
    expect(onClose).toHaveBeenCalled();
  });

  it('says so when a sound’s file can’t be read', async () => {
    const user = userEvent.setup();
    const { player } = open({ bytes: async () => null });
    await user.click(within(dialog()).getByRole('button', { name: 'Play Rain' }));
    expect(player.play).not.toHaveBeenCalled();
    expect(within(dialog()).getByText('Rain can’t be played on this device.')).toBeTruthy();
  });
});
