import { backstageId } from '@storystage/story-api';
import { ThemeRoot } from '@storystage/ui';
import type { OpenLink } from '@storystage/host';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { BROWSER_VERSION } from '../browserVersion.ts';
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
    expect(
      within(open(CREDITS, null)).getByText(`The browser version, ${BROWSER_VERSION}`),
    ).toBeTruthy();
  });

  it('links to the privacy notice, opening outside StoryStage (store review, #993)', () => {
    const privacy = within(open()).getByRole('link', { name: 'Privacy notice' });
    expect(privacy.getAttribute('href')).toBe('https://storystage.org/privacy-policy/');
    expect(privacy.getAttribute('target')).toBe('_blank');
    expect(privacy.getAttribute('rel')).toBe('noopener noreferrer');
  });

  it('opens the privacy notice through the app when it can, never inside StoryStage', () => {
    const openLink = vi.fn<OpenLink>(() => Promise.resolve(true));
    const privacy = within(open(CREDITS, '1.2.3', openLink)).getByRole('link', {
      name: 'Privacy notice',
    });
    expect(fireEvent.click(privacy)).toBe(false);
    expect(openLink.mock.calls).toEqual([['https://storystage.org/privacy-policy/']]);
  });

  it('lists the models’ credits by section, the shelf’s music and sound effects, then the voices', async () => {
    const user = userEvent.setup();
    await user.click(within(open()).getByRole('button', { name: 'Credits…' }));
    const headings = within(dialog())
      .getAllByRole('heading', { level: 3 })
      .map((h) => h.textContent);
    expect(headings).toEqual(['Cast', 'Props', 'Music', 'Sound effects', 'Voices']);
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

  it('credits Alice’s models once for the whole, when StoryStage has them (0096)', () => {
    const whole = /^The models from Alice 3 are by the Alice Project at Carnegie Mellon University/;
    expect(within(open()).queryByText(whole)).toBeNull();
    cleanup();
    const card = open({ ...CREDITS, alice: true });
    expect(within(card).getByText(whole).textContent).toBe(
      'The models from Alice 3 are by the Alice Project at Carnegie Mellon University (alice.org), and are used with permission. StoryStage isn’t part of the Alice Project, or endorsed by it.',
    );
    const link = within(card).getByRole('link', { name: 'alice.org' });
    expect(link.getAttribute('href')).toBe('https://www.alice.org/');
    expect(link.getAttribute('target')).toBe('_blank');
  });

  it('says a model is used with permission where it has no open licence to link to', async () => {
    const id = backstageId('alice/dragon-blue');
    const line = { id, text: 'Dragon from Alice 3', source: 'https://www.alice.org/' };
    open({
      models: [{ section: 'cast', title: 'Cast', lines: [line, ...CREDITS.models[0]!.lines] }],
      sounds: [],
      permitted: new Set([id]),
    });
    await userEvent.setup().click(screen.getByRole('button', { name: 'Credits…' }));
    const [dragon, fox] = within(dialog()).getAllByRole('listitem');
    expect(within(dragon!).getByText('Used with permission')).toBeTruthy();
    // Alice's own site isn't the model's page: the card links to it once.
    expect(within(dragon!).queryAllByRole('link')).toEqual([]);
    expect(within(fox!).queryByText('Used with permission')).toBeNull();
    expect(within(fox!).getAllByRole('link')).toHaveLength(2);
  });

  it('lists a credit once, however many looks share it', async () => {
    const line = (id: string, text: string, source: string) => ({
      id: backstageId(id),
      text,
      source,
    });
    const lines = [
      line('poly/dragon-blue', 'Dragon by Pat', 'https://poly.pizza/m/one'),
      line('poly/dragon-green', 'Dragon by Pat', 'https://poly.pizza/m/one'),
      // The same words, but another page: another model.
      line('poly/dragon', 'Dragon by Pat', 'https://poly.pizza/m/two'),
    ];
    open({ models: [{ section: 'cast', title: 'Cast', lines }], sounds: [] });
    await userEvent.setup().click(screen.getByRole('button', { name: 'Credits…' }));
    const cast = within(dialog()).getByRole('list', { name: 'Cast' });
    expect(
      within(cast)
        .getAllByRole('listitem')
        .map((li) => within(li).getByRole('link').getAttribute('href')),
    ).toEqual(['https://poly.pizza/m/one', 'https://poly.pizza/m/two']);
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

  it('credits the voices and what they were trained on, each with its licence and where the recordings came from (0083)', async () => {
    const user = userEvent.setup();
    await user.click(within(open()).getByRole('button', { name: 'Credits…' }));
    const voices = within(dialog()).getByRole('list', { name: 'Voices' });
    const lines = within(voices).getAllByRole('listitem');
    expect(lines.map((li) => li.querySelector('.st-credit-text')?.textContent)).toEqual([
      'Kokoro-82M by hexgrad',
      'Trained in part on readings by TV Nishi-Nippon’s announcers, from Koniwa',
      'Trained in part on the SIWIS French Speech Synthesis Database by Junichi Yamagishi, ' +
        'Pierre-Edouard Honnet, Philip Garner and Alexandros Lazaridis',
    ]);
    expect(
      lines.map((li) =>
        within(li)
          .getAllByRole('link')
          .map((link) => [link.textContent, link.getAttribute('href')]),
      ),
    ).toEqual([
      [['Apache License 2.0', 'https://www.apache.org/licenses/LICENSE-2.0']],
      [
        ['CC BY 3.0', 'https://creativecommons.org/licenses/by/3.0/'],
        ['Where it came from', 'https://github.com/koniwa/koniwa'],
      ],
      [
        ['CC BY 4.0', 'https://creativecommons.org/licenses/by/4.0/'],
        ['Where it came from', 'https://doi.org/10.7488/ds/1705'],
      ],
    ]);
    // Each says, to a screen reader, whose page it is (the owner's choice of 4 Dec 2026).
    expect(
      within(voices).getByRole('link', {
        name: 'Where it came from: Trained in part on readings by TV Nishi-Nippon’s announcers, from Koniwa',
      }),
    ).toBeTruthy();
  });

  it('credits the browser version’s sound encoder last, with its licences and source (0094)', async () => {
    const user = userEvent.setup();
    await user.click(within(open(CREDITS, null)).getByRole('button', { name: 'Credits…' }));
    const headings = within(dialog())
      .getAllByRole('heading', { level: 3 })
      .map((h) => h.textContent);
    expect(headings.slice(-2)).toEqual(['Voices', 'Sound in exported films']);
    const encoder = within(dialog()).getByRole('list', { name: 'Sound in exported films' });
    const lines = within(encoder).getAllByRole('listitem');
    expect(lines.map((li) => li.querySelector('.st-credit-text')?.textContent)).toEqual([
      'FFmpeg’s AAC encoder, by the FFmpeg developers',
      'Mediabunny’s AAC encoder, by Vanilagy and contributors',
    ]);
    expect(
      lines.map((li) =>
        within(li)
          .getAllByRole('link')
          .map((link) => [link.textContent, link.getAttribute('href')]),
      ),
    ).toEqual([
      [
        ['GNU LGPL 2.1 or later', 'https://www.gnu.org/licenses/old-licenses/lgpl-2.1.html'],
        ['Where it came from', 'https://app.storystage.org/aac-encoder/SOURCE.txt'],
      ],
      [
        ['MPL 2.0', 'https://www.mozilla.org/MPL/2.0/'],
        [
          'Where it came from',
          'https://github.com/Vanilagy/mediabunny/tree/v1.66.8/packages/aac-encoder',
        ],
      ],
    ]);
  });

  it('lists the encoder before the models have loaded, as it comes with the browser version', async () => {
    const user = userEvent.setup();
    await user.click(
      within(open({ models: [], sounds: [] }, null)).getByRole('button', { name: 'Credits…' }),
    );
    expect(within(dialog()).getByRole('list', { name: 'Sound in exported films' })).toBeTruthy();
  });

  it('never lists the encoder in the apps, which don’t carry it (0094)', async () => {
    const user = userEvent.setup();
    await user.click(within(open(CREDITS, '1.2.3')).getByRole('button', { name: 'Credits…' }));
    expect(within(dialog()).queryByText(/FFmpeg|Mediabunny/)).toBeNull();
    expect(within(dialog()).queryByRole('list', { name: 'Sound in exported films' })).toBeNull();
  });

  it('lists it in the Mac app, which carries it for macOS 15 (0106), and not on the iPad', async () => {
    const user = userEvent.setup();
    const listed = async (touch: number) => {
      vi.stubGlobal('__TAURI_INTERNALS__', {});
      const mac = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15';
      Object.defineProperty(navigator, 'userAgent', { value: mac, configurable: true });
      Object.defineProperty(navigator, 'maxTouchPoints', { value: touch, configurable: true });
      try {
        await user.click(within(open(CREDITS, '1.2.3')).getByRole('button', { name: 'Credits…' }));
        return within(dialog()).queryByRole('list', { name: 'Sound in exported films' }) !== null;
      } finally {
        cleanup();
        vi.unstubAllGlobals();
        // Its own two go, so the browser's show again.
        Reflect.deleteProperty(navigator, 'userAgent');
        Reflect.deleteProperty(navigator, 'maxTouchPoints');
      }
    };
    expect(await listed(0)).toBe(true);
    expect(await listed(5)).toBe(false);
  });

  it('says the credits come once the models have loaded, and closes', async () => {
    const user = userEvent.setup();
    await user.click(
      within(open({ models: [], sounds: [] })).getByRole('button', { name: 'Credits…' }),
    );
    expect(
      within(dialog()).getByText('The credits show once StoryStage’s models have loaded.'),
    ).toBeTruthy();
    // The voices come with StoryStage itself, so they're credited before the models load.
    expect(within(dialog()).getByRole('list', { name: 'Voices' })).toBeTruthy();
    await user.click(within(dialog()).getByRole('button', { name: 'Close' }));
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});
