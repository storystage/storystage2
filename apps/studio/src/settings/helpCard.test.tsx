import type { OpenLink } from '@storystage/host';
import { ThemeRoot } from '@storystage/ui';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { HelpCard } from './HelpCard.tsx';
import HELP_LINKS from './help-links.json';

// Settings › Help and guides (decision 0077; workplan 12.6): the teacher guide and the teacher
// pack (16.9), on storystage.org, and where learners find Learn's help in the studio.

function open(openLink: OpenLink | null = null) {
  render(
    <ThemeRoot>
      <HelpCard openLink={openLink} />
    </ThemeRoot>,
  );
  return screen.getByRole('region', { name: 'Help and guides' });
}

describe('HelpCard', () => {
  it('links to the teacher guide and the teacher pack, and says they open in the browser', () => {
    const card = open();
    const guide = within(card).getByRole('link', { name: 'Open the teacher guide' });
    const pack = within(card).getByRole('link', { name: 'Open the teacher pack' });
    expect(guide.getAttribute('href')).toBe(HELP_LINKS.teacherGuide);
    expect(pack.getAttribute('href')).toBe(HELP_LINKS.teacherPack);
    expect(guide.getAttribute('target')).toBe('_blank');
    expect(guide.getAttribute('rel')).toBe('noopener noreferrer');
    expect(within(card).getByText(/open in your web browser/)).toBeTruthy();
  });

  it('points learners to Learn’s guided films and Show tips', () => {
    const card = open();
    expect(within(card).getByText(/guided films in Learn/)).toBeTruthy();
    expect(within(card).getByText(/with Show tips there/)).toBeTruthy();
  });

  it('opens a guide through the app when it can (spec 07 section 9.6a), keeping the link', () => {
    const openLink = vi.fn<OpenLink>(() => Promise.resolve(true));
    const card = open(openLink);
    const guide = within(card).getByRole('link', { name: 'Open the teacher guide' });
    const pack = within(card).getByRole('link', { name: 'Open the teacher pack' });
    // The app opens it in the system's browser, so the page itself goes nowhere.
    expect(fireEvent.click(guide)).toBe(false);
    expect(fireEvent.click(pack)).toBe(false);
    expect(openLink.mock.calls).toEqual([[HELP_LINKS.teacherGuide], [HELP_LINKS.teacherPack]]);
  });

  it('links only to storystage.org over https', () => {
    for (const url of Object.values(HELP_LINKS))
      expect(url).toMatch(/^https:\/\/storystage\.org\//);
  });
});
