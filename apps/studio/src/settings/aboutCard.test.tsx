import { backstageId } from '@storystage/story-api';
import { ThemeRoot } from '@storystage/ui';
import type { OpenLink } from '@storystage/host';
import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { ShippedCredits } from '../stage/useModelSource.ts';
import { AboutCard } from './AboutCard.tsx';

// Settings › About StoryStage (the owner's choice of 29 Nov 2026; spec 17 section 3a, rule 7):
// the version, and every shipped model's and shelf sound's credit with its licence and page.

const CREDITS: ShippedCredits = {
  models: [
    {
      section: 'cast',
      title: 'Cast',
      lines: [
        {
          id: backstageId('poly/fox'),
          text: 'Fox by Quaternius, from Poly Pizza (CC BY 4.0), changed for StoryStage',
          licence: { name: 'CC BY 4.0', url: 'https://creativecommons.org/licenses/by/4.0/' },
          source: 'https://poly.pizza/m/fox',
        },
        { id: backstageId('cast/owl'), text: 'Owl from the StoryStage Cast (CC0)' },
      ],
    },
    {
      section: 'props',
      title: 'Props',
      lines: [{ id: backstageId('kenney/chair'), text: 'Chair from Kenney (CC0)' }],
    },
  ],
  sounds: [
    {
      kind: 'Music',
      title: 'Music',
      lines: [
        {
          id: 'macleod/Music/waves',
          text: 'Waves by Kevin MacLeod (CC BY 4.0)',
          licence: { name: 'CC BY 4.0', url: 'https://creativecommons.org/licenses/by/4.0/' },
          source: 'https://incompetech.com/waves',
        },
      ],
    },
    {
      kind: 'Effect',
      title: 'Sound effects',
      lines: [{ id: 'kenney/Effect/door', text: 'Door creak from Kenney (CC0)' }],
    },
  ],
};

function open(
  credits: ShippedCredits = CREDITS,
  version: string | null = '1.2.3',
  openLink: OpenLink | null = null,
) {
  render(
    <ThemeRoot>
      <AboutCard version={version} credits={credits} openLink={openLink} />
    </ThemeRoot>,
  );
  return screen.getByRole('region', { name: 'About StoryStage' });
}

const dialog = () => screen.getByRole('dialog', { name: 'Credits' });

describe('AboutCard', () => {
  it('gives the owner’s dedication first, after the heading', () => {
    const card = open();
    const first = card.querySelector('h2')?.nextElementSibling;
    expect(first?.textContent).toBe(
      'Dedicated to my daughter Sigfrieda “Ziggy” Dakers who was my inspiration for building StoryStage, and collaborator in testing, as well as Randy Pausch and the Alice team for providing the foundations',
    );
  });

  it('says the version, or that this is the browser version', () => {
    expect(within(open()).getByText('Version 1.2.3')).toBeTruthy();
  });

  it('says it’s the browser version when there is no installed version', () => {
    expect(within(open(CREDITS, null)).getByText('The browser version')).toBeTruthy();
  });

  it('lists the models’ credits by section, then the shelf’s music and sound effects', async () => {
    const user = userEvent.setup();
    await user.click(within(open()).getByRole('button', { name: 'Credits…' }));
    const headings = within(dialog())
      .getAllByRole('heading', { level: 3 })
      .map((h) => h.textContent);
    expect(headings).toEqual(['Cast', 'Props', 'Music', 'Sound effects']);
    const cast = within(dialog()).getByRole('list', { name: 'Cast' });
    expect(
      within(cast)
        .getAllByRole('listitem')
        .map((li) => li.querySelector('.st-credit-text')?.textContent),
    ).toEqual([
      'Fox by Quaternius, from Poly Pizza (CC BY 4.0), changed for StoryStage',
      'Owl from the StoryStage Cast (CC0)',
    ]);
  });

  it('links a line’s licence and its page, opening outside StoryStage', async () => {
    const user = userEvent.setup();
    await user.click(within(open()).getByRole('button', { name: 'Credits…' }));
    const music = within(dialog()).getByRole('list', { name: 'Music' });
    const licence = within(music).getByRole('link', { name: 'CC BY 4.0' });
    expect(licence.getAttribute('href')).toBe('https://creativecommons.org/licenses/by/4.0/');
    const page = within(music).getByRole('link', {
      name: 'Where it came from: Waves by Kevin MacLeod (CC BY 4.0)',
    });
    expect(page.getAttribute('href')).toBe('https://incompetech.com/waves');
    for (const link of [licence, page]) {
      expect(link.getAttribute('target')).toBe('_blank');
      expect(link.getAttribute('rel')).toBe('noopener noreferrer');
    }
    // A CC0 line has no links.
    const effects = within(dialog()).getByRole('list', { name: 'Sound effects' });
    expect(within(effects).queryAllByRole('link')).toEqual([]);
  });

  it('opens a link through the app when it can (spec 07 section 9.6a), keeping the link', async () => {
    const user = userEvent.setup();
    const openLink = vi.fn<OpenLink>(() => Promise.resolve(true));
    await user.click(
      within(open(CREDITS, '1.2.3', openLink)).getByRole('button', { name: 'Credits…' }),
    );
    const music = within(dialog()).getByRole('list', { name: 'Music' });
    const licence = within(music).getByRole('link', { name: 'CC BY 4.0' });
    const page = within(music).getByRole('link', {
      name: 'Where it came from: Waves by Kevin MacLeod (CC BY 4.0)',
    });
    // The app opens it in the system's browser, so the page itself goes nowhere.
    expect(fireEvent.click(licence)).toBe(false);
    expect(fireEvent.click(page)).toBe(false);
    expect(openLink.mock.calls).toEqual([
      ['https://creativecommons.org/licenses/by/4.0/'],
      ['https://incompetech.com/waves'],
    ]);
    // Still a link, showing where it goes.
    expect(page.getAttribute('href')).toBe('https://incompetech.com/waves');
    expect(page.getAttribute('target')).toBe('_blank');
  });

  it('says the credits come once the models have loaded, and closes', async () => {
    const user = userEvent.setup();
    await user.click(
      within(open({ models: [], sounds: [] })).getByRole('button', { name: 'Credits…' }),
    );
    expect(
      within(dialog()).getByText('The credits show once StoryStage’s models have loaded.'),
    ).toBeTruthy();
    await user.click(within(dialog()).getByRole('button', { name: 'Close' }));
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});
