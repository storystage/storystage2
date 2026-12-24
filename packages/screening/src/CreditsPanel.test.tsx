import type { CreditBlock } from '@storystage/export';
import type { FilmOwnCredits } from '@storystage/production';
import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CreditsPanel, type CreditsPanelProps } from './CreditsPanel.tsx';

const CAST: CreditBlock = {
  heading: 'Cast',
  lines: [
    {
      text: 'Knight by Kay Lousberg, KayKit (CC BY 4.0)',
      licence: { name: 'CC BY 4.0', url: 'https://creativecommons.org/licenses/by/4.0/' },
    },
    { text: 'Robot by our class', imported: true },
  ],
};
const END: CreditBlock = { heading: null, lines: [{ text: 'Made with StoryStage 2' }] };
const FILM: FilmOwnCredits = {
  above: [
    { heading: 'Story', names: ['Ana', 'Sam'] },
    { heading: 'Music', names: ['Priya'] },
  ],
  below: [],
};

function setup(credits: FilmOwnCredits = FILM, over: Partial<CreditsPanelProps> = {}) {
  const steps: { label: string; key?: string }[] = [];
  let latest = credits;
  let undo = () => {};
  const onDone = vi.fn();
  function Panel() {
    const [now, setNow] = useState(credits);
    undo = () => setNow(credits);
    return (
      <CreditsPanel
        credits={now}
        mandatory={{ kind: 'ready', blocks: [CAST], roll: [CAST, END] }}
        onChange={(next, step) => {
          steps.push(step);
          latest = next;
          setNow(next);
        }}
        onDone={onDone}
        {...over}
      />
    );
  }
  render(<Panel />);
  return { steps, onDone, latest: () => latest, undo: () => act(() => undo()) };
}

const first = () => screen.getByRole('region', { name: 'Above StoryStage’s credits' });
const last = () => screen.getByRole('region', { name: 'Below StoryStage’s credits' });

afterEach(() => vi.unstubAllGlobals());

describe('CreditsPanel: the learners’ own credits', () => {
  it('adds a heading with its names below the film’s, going straight to the new heading', async () => {
    const t = setup();
    await userEvent.click(
      within(last()).getByRole('button', { name: 'Add a heading below StoryStage’s credits' }),
    );
    const heading = within(last()).getByRole('textbox', { name: 'Heading' });
    expect(document.activeElement).toBe(heading);
    await userEvent.keyboard('Thanks to');
    await userEvent.tab();
    expect(t.onDone).toHaveBeenCalled();
    await userEvent.keyboard('Mr Khan{Enter}Jo');
    expect(t.latest().below).toEqual([{ heading: 'Thanks to', names: ['Mr Khan', 'Jo'] }]);
    expect(t.latest().above).toEqual(FILM.above);
    // One undo step for each field's typing, and one for adding the heading.
    expect(new Set(t.steps.map((s) => s.key ?? s.label))).toEqual(
      new Set(['Add a credits heading', 'credits:below:0:heading', 'credits:below:0:names']),
    );
  });

  it('moves a heading by keyboard, keeping the focus on it and saying where it went', async () => {
    const t = setup({ ...FILM, above: [...FILM.above, { heading: 'Voices', names: ['Jo'] }] });
    screen.getByRole('button', { name: 'Move the heading Story down' }).focus();
    await userEvent.keyboard('{Enter}');
    expect(t.latest().above.map((s) => s.heading)).toEqual(['Music', 'Story', 'Voices']);
    expect(document.activeElement).toBe(
      screen.getByRole('button', { name: 'Move the heading Story down' }),
    );
    expect(screen.getByText('Moved to 2 of 3.')).toBeTruthy();
    await userEvent.keyboard('{Enter}');
    // At the end it can't go further down, so the focus is on its other arrow, not lost.
    expect(document.activeElement).toBe(
      screen.getByRole('button', { name: 'Move the heading Story up' }),
    );
  });

  it('removes a heading, and leaves the focus on what’s left', async () => {
    const t = setup();
    await userEvent.click(screen.getByRole('button', { name: 'Remove the heading Story' }));
    expect(t.latest().above).toEqual([FILM.above[1]]);
    expect(document.activeElement).toBe(within(first()).getByRole('textbox', { name: 'Heading' }));
    await userEvent.click(screen.getByRole('button', { name: 'Remove the heading Music' }));
    expect(document.activeElement).toBe(
      screen.getByRole('button', { name: 'Add a heading above StoryStage’s credits' }),
    );
  });

  it('says beside the box when a pasted list is cut (S1)', async () => {
    const t = setup();
    const box = within(first()).getAllByRole('textbox', { name: 'Names, one on each line' })[0]!;
    const told = () => document.getElementById(box.getAttribute('aria-describedby')!)!.textContent;
    await userEvent.click(box);
    await userEvent.paste('\n' + 'x'.repeat(41));
    expect(t.latest().above[0]!.names).toEqual(['Ana', 'Sam', 'x'.repeat(40)]);
    expect(told()).toContain(
      'A name can have 40 characters at most, so a longer one was cut short.',
    );
    expect(told()).toContain('Use first names only');
    await userEvent.keyboard('{Backspace}');
    expect(told()).not.toContain('cut short');
    await userEvent.paste('\n' + Array(120).fill('Jo').join('\n'));
    // 99 with the one under Music.
    expect(t.latest().above[0]!.names).toHaveLength(99);
    expect(told()).toContain('some names were left off the end of your list');
  });

  it('keeps a keyboard’s place when undo takes the heading away (S5)', async () => {
    const t = setup();
    const add = screen.getByRole('button', { name: 'Add a heading below StoryStage’s credits' });
    await userEvent.click(add);
    expect(document.activeElement).not.toBe(add);
    t.undo();
    expect(within(last()).queryByRole('textbox')).toBeNull();
    expect(document.activeElement).toBe(add);
  });

  it('stops saying a heading was removed once undo brings it back', async () => {
    const t = setup(FILM);
    await userEvent.click(screen.getAllByRole('button', { name: /^Remove / })[0]!);
    expect(screen.getByText('Removed.')).toBeTruthy();
    t.undo();
    expect(screen.queryByText('Removed.')).toBeNull();
  });

  it('keeps the first-names reminder beside every list of names, and tied to it', () => {
    setup({ ...FILM, below: [{ heading: 'Thanks to', names: [] }] });
    const names = screen.getAllByRole('textbox', { name: 'Names, one on each line' });
    expect(names).toHaveLength(3);
    for (const box of names) {
      const told = (box.getAttribute('aria-describedby') ?? '')
        .split(' ')
        .map((id) => document.getElementById(id)?.textContent)
        .join(' ');
      expect(told).toContain('Use first names only');
    }
  });

  it('can’t be changed in a film open to look at', () => {
    setup(FILM, { readOnly: true });
    expect(screen.queryByRole('button', { name: /Add a heading|Move|Remove/ })).toBeNull();
    for (const box of screen.getAllByRole('textbox'))
      expect(box.hasAttribute('readonly')).toBe(true);
    // It has none below, and none can be added, so there's no empty part for them (S5).
    expect(first()).toBeTruthy();
    expect(screen.queryByRole('region', { name: 'Below StoryStage’s credits' })).toBeNull();
  });
});

describe('CreditsPanel: the credits the film must have', () => {
  it('lists the export’s own lines, read-only, saying why', () => {
    setup();
    const must = screen.getByRole('region', { name: 'StoryStage’s credits' });
    expect(within(must).getByText(/You can’t change them/)).toBeTruthy();
    expect(within(must).getByText('Robot by our class · Imported')).toBeTruthy();
    expect(within(must).getByText('creativecommons.org/licenses/by/4.0')).toBeTruthy();
    expect(within(must).queryByRole('textbox')).toBeNull();
    expect(within(must).queryByRole('button')).toBeNull();
  });

  it('says so when the film needs none', () => {
    setup(FILM, { mandatory: { kind: 'ready', blocks: [], roll: [END] } });
    expect(screen.getByText('Nothing in your film needs a credit yet.')).toBeTruthy();
    expect(screen.queryByText(/You can’t change them/)).toBeNull();
  });

  it.each([
    ['working', 'Finding out what your film uses…'],
    ['stops', 'Your film stops with an error. Fix that, and its credits will show here.'],
  ] as const)('shows no list or roll while it isn’t known (%s)', (kind, words) => {
    setup(FILM, { mandatory: { kind } });
    expect(screen.getByText(words)).toBeTruthy();
    expect(screen.queryByRole('img')).toBeNull();
    // Their own can be written meanwhile.
    expect(screen.getAllByRole('textbox')).toHaveLength(4);
  });
});

describe('CreditsRoll', () => {
  const long: CreditBlock[] = [
    { heading: 'Class 5', lines: Array.from({ length: 20 }, (_, i) => ({ text: `Name ${i}` })) },
  ];
  const motion = (less: boolean) =>
    vi.stubGlobal('matchMedia', () => ({
      matches: less,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    }));

  it('rests on a still screen, and turns to the next', async () => {
    motion(false);
    setup(FILM, { mandatory: { kind: 'ready', blocks: long, roll: long } });
    expect(screen.getByRole('img', { name: 'The credits, screen 1 of 2' })).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Next screen of the credits' }));
    expect(screen.getByRole('img', { name: 'The credits, screen 2 of 2' })).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Play the credits' }));
    expect(screen.getByRole('img', { name: 'The credits, rolling' })).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Stop' }));
    expect(screen.getByRole('img', { name: /screen/ })).toBeTruthy();
  });

  it('never moves where the device asks for less motion', () => {
    motion(true);
    setup(FILM, { mandatory: { kind: 'ready', blocks: long, roll: long } });
    expect(screen.queryByRole('button', { name: 'Play the credits' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Next screen of the credits' })).toBeTruthy();
  });
});
