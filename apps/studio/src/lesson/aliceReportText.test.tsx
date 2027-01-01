// The Alice report as a text file (the owner's ask, 31 Dec 2026).
import type { Program } from '@storystage/ast';
import { FileError } from '@storystage/host';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { exampleProduction } from '@storystage/production';
import { AliceReport } from './AliceReport.tsx';
import { hasCaptions, reportFileName, reportText } from './aliceReportText.ts';

afterEach(cleanup);

const none = { model: 0, setUp: 0, class: 0, block: 0, value: 0, event: 0, unknown: 0 };
const orchid = { what: 'orchid', model: 'Fern' };
const full = {
  title: 'Moon walk',
  filmKind: 'interactive' as const,
  captions: true,
  report: {
    gaps: [
      { kind: 'block' as const, what: 'ground set paint', where: 'Scene.dusk', why: 'It stays.' },
      { kind: 'model' as const, what: 'the gnome', where: 'Scene', why: 'Not here yet.' },
    ],
    counts: { ...none, model: 1, block: 1 },
    swaps: [orchid, orchid],
    waits: ['Cat.chase', 'Scene.dance', 'Cat.chase'],
  },
  models: ['Rocket'],
  sounds: ['Rain', 'Wind'],
  pictures: 2,
};

describe('reportText', () => {
  it('says all the dialog says, in its order', () => {
    const text = reportText(full);
    const { container } = render(<AliceReport {...full} onClose={() => {}} />);
    expect(container).toBeTruthy();
    const dialog = screen.getByRole('dialog', { name: 'From Alice: Moon walk' });
    const shown = [
      ...dialog.querySelectorAll('.al-report h3, .al-report p, .al-what, .al-why, .al-came > li'),
    ]
      .map((e) => e.textContent ?? '')
      .filter(Boolean);
    expect(shown.length).toBeGreaterThan(15);
    let from = 0;
    for (const line of shown) {
      const at = text.indexOf(line, from);
      expect(at, line).toBeGreaterThanOrEqual(from);
      from = at + line.length;
    }
  });

  it('is laid out to be read as plain text', () => {
    const text = reportText(full);
    expect(
      text.startsWith('From Alice: Moon walk\n=====================\n\nThis is an interactive'),
    ).toBe(true);
    expect(text).toContain('\n\nModels (1)\n- the gnome (Scene)\n  Not here yet.\n\nBlocks (1)\n');
    expect(text).toContain('\n- orchid in Alice: Fern here (2 of them)\n');
    expect(text).toContain('\n- Cat.chase: 2 loops\n- Scene.dance: one loop\n');
    expect(
      text.endsWith(
        'Sounds that came across (2)\n- Rain\n- Wind\n\n2 pictures came in with the world.\n',
      ),
    ).toBe(true);
  });

  it('says that words show as captions only when somebody says or thinks something', () => {
    const line =
      'What characters say or think shows as captions, not in speech bubbles as in Alice.';
    expect(reportText(full)).toContain(`\n\n${line}\n\n`);
    expect(reportText({ ...full, captions: false })).not.toContain(line);
    // The example has one character saying one thing: the same film, with another block there.
    const saying = (block: string) =>
      JSON.parse(
        JSON.stringify(exampleProduction().program).replaceAll('"name":"say"', `"name":"${block}"`),
      ) as Program;
    expect(hasCaptions(saying('say'))).toBe(true);
    expect(hasCaptions(saying('think'))).toBe(true);
    expect(hasCaptions(saying('speakLine'))).toBe(false);
  });

  it('says so when everything came across, or all but the swaps', () => {
    const report = { gaps: [], counts: none, swaps: [], waits: [] };
    const bare = { title: 'Garden', filmKind: 'linear' as const, report };
    expect(reportText(bare)).toMatch(/\n\nEverything in this world came across\.\n$/);
    expect(reportText({ ...bare, report: { ...report, swaps: [orchid] } })).toMatch(
      /- orchid in Alice: Fern here\n\nEverything else in this world came across\.\n$/,
    );
  });

  it('is named after the world, as any device can save it', () => {
    expect(reportFileName('Moon walk')).toBe('Moon walk - Alice report.txt');
    expect(reportFileName('Who? What/where')).toBe('Who What where - Alice report.txt');
    expect(reportFileName('')).toBe('My world - Alice report.txt');
    expect(reportFileName('a'.repeat(200))).toMatch(/^a+ - Alice report\.txt$/);
  });
});

describe('the report’s Export as .txt', () => {
  const press = async (saveCopy: (name: string, bytes: Uint8Array) => Promise<void>) => {
    const onClose = vi.fn();
    render(<AliceReport {...full} picker={{ saveCopy }} onClose={onClose} />);
    await userEvent.click(screen.getByRole('button', { name: 'Export as .txt' }));
    // The report stays open: it's the only chance to read it here.
    expect(onClose).not.toHaveBeenCalled();
    return screen.getByRole('status').textContent;
  };

  it('saves the report where the learner picks, and says so', async () => {
    const saveCopy = vi.fn((_name: string, _bytes: Uint8Array) => Promise.resolve());
    expect(await press(saveCopy)).toBe('The report is saved as a text file.');
    const [name, bytes] = saveCopy.mock.calls[0]!;
    expect(name).toBe('Moon walk - Alice report.txt');
    // For Word and older Notepads: a mark that says it's UTF-8, and Windows's line ends.
    expect([...bytes.slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
    const lines = new TextDecoder().decode(bytes).split('\r\n');
    expect(lines.join('\n')).toBe(reportText(full));
    expect(lines.join('')).not.toMatch(/[\r\n]/);
    // The keyboard stays where it was.
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Export as .txt' }));
  });

  it('says when it couldn’t, and nothing when the learner changed their mind', async () => {
    expect(await press(() => Promise.reject(new FileError('full')))).toMatch(/isn’t room/);
    cleanup();
    expect(await press(() => Promise.reject(new Error('no')))).toMatch(/couldn’t be saved/);
    cleanup();
    expect(await press(() => Promise.reject(new FileError('cancelled')))).toMatch(
      /^You can’t open this report again/,
    );
  });

  it('opens one save box at a time', async () => {
    const saveCopy = vi.fn(() => new Promise<void>(() => {}));
    await press(saveCopy);
    await userEvent.click(screen.getByRole('button', { name: 'Export as .txt' }));
    expect(saveCopy).toHaveBeenCalledTimes(1);
  });
});
