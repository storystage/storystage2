import type { BroughtModel } from '@storystage/a3p-import';
import { nodeId } from '@storystage/ast';
import type { BackstageItem } from '@storystage/backstage';
import { exampleProduction, type Production } from '@storystage/production';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { RAIN } from '../sound/testing.ts';
import { AliceLicences } from './AliceLicences.tsx';
import { AliceReport } from './AliceReport.tsx';
import { asksOf, filmModelAsks, withAnswers } from './aliceAsk.ts';

// The licence questions for what an Alice file brought in (decision 0095), and the report's lists.

const ROCKET = 'class/Prop/rocket';
const CAT = 'class/Quadruped/cat';

const item = (id: string, displayName: string, licence: string) =>
  ({
    id,
    displayName,
    licence,
    credit: `${displayName}, source not checked`,
    origin: 'imported',
  }) as unknown as BackstageItem;

/** A film as the import leaves it: a learner's own model, a gallery model and a sound. */
function world(): Production {
  const p = exampleProduction();
  return {
    ...p,
    manifest: {
      ...p.manifest,
      models: [
        { folder: 'm-0', item: item(ROCKET, 'Rocket', 'not-sure') },
        { folder: 'm-1', item: item(CAT, 'Cat', 'alice-gallery') },
      ],
      sounds: [RAIN],
    },
  };
}
const CAME: readonly BroughtModel[] = [
  { id: ROCKET, name: 'Rocket', origin: 'own', maker: 'Pip' },
  { id: CAT, name: 'Cat', origin: 'gallery' },
];

function ask() {
  const onDone = vi.fn<(p: Production) => void>();
  const onCancel = vi.fn();
  const p = world();
  render(
    <AliceLicences
      production={p}
      asks={asksOf(p, CAME, new Map())}
      onDone={onDone}
      onCancel={onCancel}
    />,
  );
  return { onDone, onCancel, dialog: screen.getByRole('dialog') };
}
const row = (name: RegExp) => screen.getByRole('button', { name });
const press = (name: string) => userEvent.click(screen.getByRole('button', { name }));
const film = (onDone: ReturnType<typeof ask>['onDone']) => onDone.mock.calls[0]![0].manifest;

describe('Where did these come from? (decision 0095)', () => {
  it('asks about the learner’s own models and the sounds, never a gallery model', () => {
    ask();
    expect(row(/^Rocket Model Not answered yet$/).getAttribute('aria-expanded')).toBe('true');
    expect(row(/^Rain Sound Not answered yet$/).getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByText('Cat')).toBeNull();
  });

  it('says “this” when there’s only one', () => {
    const p = world();
    const asks = asksOf(p, [], new Map());
    render(<AliceLicences production={p} asks={asks} onDone={() => {}} onCancel={() => {}} />);
    expect(screen.getByRole('dialog', { name: 'Where did this come from?' })).toBeTruthy();
    expect(screen.getByText(/^This was added to the Alice world/)).toBeTruthy();
  });

  it('answers everything left with one press, and keeps what was answered', async () => {
    const { onDone } = ask();
    await userEvent.click(screen.getByRole('radio', { name: /Made it myself/ }));
    await press('Not sure about the rest');
    expect(row(/^Rocket Model Made it myself$/)).toBeTruthy();
    expect(row(/^Rain Sound Not sure$/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Not sure about the rest' })).toBeNull();
    await press('Open the film');
    expect(film(onDone).models.map((m) => m.item.licence)).toEqual(['own-work', 'alice-gallery']);
    expect(film(onDone).sounds!.map((s) => s.licence)).toEqual(['not-sure']);
  });

  it('opens the first one that still needs something, says what, and focuses it', async () => {
    const { onDone } = ask();
    await userEvent.click(screen.getByRole('radio', { name: /Made it myself/ }));
    await press('Open the film');
    expect(onDone).not.toHaveBeenCalled();
    const rain = row(/^Rain Sound/);
    expect(rain.getAttribute('aria-expanded')).toBe('true');
    expect(document.activeElement).toBe(rain);
    expect(screen.getByRole('alert').textContent).toBe('Choose where the sound came from.');
    // CC0 without its page: the sound's own words for what's missing.
    await userEvent.click(screen.getByRole('radio', { name: /CC0/ }));
    expect(screen.queryByRole('alert')).toBeNull();
    await press('Open the film');
    expect(screen.getByRole('alert').textContent).toContain('the sound');
    await userEvent.type(
      screen.getByRole('textbox', { name: /Where is it from/ }),
      'https://example.org/rain',
    );
    await press('Open the film');
    expect(film(onDone).sounds![0]).toMatchObject({
      licence: 'CC0-1.0',
      source: { url: 'https://example.org/rain' },
    });
  });

  it('shows who Alice says made a model, and puts the name in only when pressed', async () => {
    const { onDone } = ask();
    expect(screen.getByText('The Alice file says Pip made it.')).toBeTruthy();
    await userEvent.click(screen.getByRole('radio', { name: /^CC BY Free/ }));
    const maker = screen.getByRole<HTMLInputElement>('textbox', { name: /Who made it/ });
    expect(maker.value).toBe('');
    const use = screen.getByRole('button', { name: 'Use the name Pip' });
    expect(document.getElementById(use.getAttribute('aria-describedby')!)!.textContent).toContain(
      'use only their first name',
    );
    await userEvent.click(use);
    expect(maker.value).toBe('Pip');
    // Editable: a pupil's full name can be cut to a first name.
    await userEvent.type(maker, 'pa');
    await userEvent.type(
      screen.getByRole('textbox', { name: /Where is it from/ }),
      'https://example.org/rocket',
    );
    await press('Not sure about the rest');
    await press('Open the film');
    expect(film(onDone).models[0]!.item.credit).toContain('Rocket by Pippa, CC BY 4.0');
  });

  it('isn’t closed by Escape, which would lose the answers; Cancel closes it', async () => {
    const { onCancel, dialog } = ask();
    await userEvent.keyboard('{Escape}');
    expect(onCancel).not.toHaveBeenCalled();
    await userEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(onCancel).toHaveBeenCalledOnce();
  });
});

describe('a world that plays many parts of one sound file', () => {
  it('asks about the file once, and gives every part the answer', () => {
    const p = world();
    const part = (n: number) => ({ ...RAIN, id: `sn${n}`, file: `sn${n}.wav`, label: `Rain ${n}` });
    const sounds = [RAIN, part(2), part(3), { ...part(4), label: 'Bark' }];
    const film = { ...p, manifest: { ...p.manifest, sounds } };
    const [rain, bark] = [new Uint8Array([1]), new Uint8Array([1])];
    const files = new Map([
      ['sounds/sn1.wav', rain],
      ['sounds/sn2.wav', rain],
      ['sounds/sn3.wav', rain],
      ['sounds/sn4.wav', bark],
    ]);
    const asks = asksOf(film, [], files);
    expect(asks.map((a) => [a.name, a.ids])).toEqual([
      ['Rain', ['sn1', 'sn2', 'sn3']],
      ['Bark', ['sn4']],
    ]);
    const fields = { version: '4.0' as const, source: '', maker: '' };
    const made = withAnswers(film, asks, [
      { ...fields, choice: 'own-work' },
      { ...fields, choice: 'not-sure' },
    ]);
    expect(made.ok && made.production.manifest.sounds!.map((c) => c.licence)).toEqual([
      'own-work',
      'own-work',
      'own-work',
      'not-sure',
    ]);
  });
});

describe('Where the models came from… for a film that’s open', () => {
  const item = (name: string, more: object) => ({
    folder: name.toLowerCase(),
    item: {
      id: `class/Prop/${name.toLowerCase()}`,
      displayName: name,
      origin: 'imported',
      licence: 'not-sure',
      credit: name,
      ...more,
    },
  });
  const film = () => {
    const p = world();
    const models = [
      item('Kite', { licence: 'CC-BY-4.0', source: { url: 'https://example.org/kite' } }),
      item('Rocket', {}),
      item('Tiger', { licence: 'alice-gallery' }),
      item('Bench', {}),
    ] as never;
    return { ...p, manifest: { ...p.manifest, models } };
  };
  const setUp = () => {
    const p = film();
    const { asks, fields } = filmModelAsks(p, new Set(['class/Prop/bench']));
    const onDone = vi.fn();
    render(
      <AliceLicences
        production={p}
        asks={asks}
        before={fields}
        onDone={onDone}
        onCancel={() => {}}
      />,
    );
    return {
      p,
      asks,
      onDone,
      dialog: screen.getByRole('dialog', { name: 'Where the models came from' }),
    };
  };

  it('lists the film’s own models with their answers, not Alice’s gallery’s or the class’s', () => {
    const { asks, dialog } = setUp();
    expect(asks.map((a) => a.name)).toEqual(['Kite', 'Rocket']);
    expect(within(dialog).getByText(/^These models were added to this film\./)).toBeTruthy();
    // Every one has an answer, and the first "Not sure" is open.
    expect(within(dialog).queryByRole('button', { name: 'Not sure about the rest' })).toBeNull();
    expect(
      within(dialog)
        .getByRole('button', { name: /Rocket/ })
        .getAttribute('aria-expanded'),
    ).toBe('true');
  });

  it('saves only what’s changed: a credited model isn’t asked for its maker again', async () => {
    const { p, dialog, onDone } = setUp();
    await userEvent.click(within(dialog).getByRole('radio', { name: /Made it myself/ }));
    await userEvent.click(within(dialog).getByRole('button', { name: 'Save' }));
    const [kite, rocket] = onDone.mock.calls[0]![0].manifest.models;
    expect(kite).toBe(p.manifest.models[0]);
    expect(rocket.item.licence).toBe('own-work');
  });

  it('gives back the very same film when nothing changed, so there’s nothing to undo', async () => {
    const { p, dialog, onDone } = setUp();
    await userEvent.click(within(dialog).getByRole('button', { name: 'Save' }));
    expect(onDone).toHaveBeenCalledWith(p);
  });
});

describe('the report’s lists of what came in (decision 0095)', () => {
  const counts = { model: 0, setUp: 0, class: 0, block: 0, value: 0, event: 0, unknown: 0 };
  it('names each model and sound, and says nothing when there are none', () => {
    const report = { gaps: [], counts, swaps: [] };
    const { rerender } = render(
      <AliceReport
        title="Moon walk"
        filmKind="linear"
        report={report}
        models={['Rocket', 'Cat']}
        sounds={['Rain']}
        onClose={() => {}}
      />,
    );
    const models = screen.getByRole('region', { name: 'Models that came across (2)' });
    expect(
      within(models)
        .getAllByRole('listitem')
        .map((li) => li.textContent),
    ).toEqual(['Rocket', 'Cat']);
    expect(screen.getByRole('region', { name: 'Sounds that came across (1)' })).toBeTruthy();
    rerender(
      <AliceReport title="Moon walk" filmKind="linear" report={report} onClose={() => {}} />,
    );
    expect(screen.queryByText(/that came across/)).toBeNull();
    expect(screen.queryByText(/swapped/)).toBeNull();
  });

  it('offers a short wait for each loop that needs one, and has it again if one does (9.8)', async () => {
    const gap = (loop: string | null, where: string) => ({
      kind: 'block' as const,
      what: 'a while loop',
      where,
      why: 'Put a short wait inside it.',
      ...(loop ? { loop: nodeId(loop) } : {}),
    });
    const gaps = [gap('loopone', 'Scene.dance'), gap('looptwo', 'Cat.chase'), gap(null, 'Scene')];
    const report = { gaps, counts: { ...counts, block: 3 }, swaps: [] };
    const fine = new Set<string>();
    const add = vi.fn((loop: string) => void fine.add(loop));
    const page = () => (
      <AliceReport
        title="Moon walk"
        filmKind="linear"
        report={report}
        waits={{ needed: (loop) => !fine.has(loop), add }}
        onClose={() => {}}
      />
    );
    const { rerender } = render(page());
    const buttons = () => screen.queryAllByRole('button', { name: 'Add a short wait' });
    // A screen reader can tell them apart by the loop's own line.
    const lines = buttons().map(
      (b) => document.getElementById(b.getAttribute('aria-describedby')!)!.textContent,
    );
    expect(lines).toEqual(['a while loop Scene.dance', 'a while loop Cat.chase']);
    await userEvent.click(buttons()[1]!);
    expect(add).toHaveBeenCalledExactlyOnceWith('looptwo');
    rerender(page());
    expect(buttons()).toHaveLength(1);
    const said = screen.getByText(/^StoryStage added a wait of 0.1 seconds/);
    expect(document.activeElement).toBe(said);
    expect(said.closest('li')!.textContent).toContain('Cat.chase');
    // Undone: the loop would stop the film again.
    fine.clear();
    rerender(page());
    expect(buttons()).toHaveLength(2);
    expect(screen.queryByText(/^StoryStage added/)).toBeNull();
  });

  it('names every model swapped for StoryStage’s own, the same ones together (0095, point 3)', () => {
    const orchid = { what: 'orchid in a pot', model: 'Orchid' };
    const boat = { what: 'sailing boat', model: 'White rowing boat' };
    const swaps = [orchid, boat, orchid, { ...orchid, model: 'Fern' }, orchid];
    const { rerender } = render(
      <AliceReport
        title="Garden"
        filmKind="linear"
        report={{ gaps: [], counts, swaps }}
        onClose={() => {}}
      />,
    );
    const list = screen.getByRole('region', {
      name: 'Models swapped for StoryStage’s own (5)',
    });
    expect(
      within(list)
        .getAllByRole('listitem')
        .map((li) => li.textContent),
    ).toEqual([
      'orchid in a pot in Alice: Orchid here (3 of them)',
      'sailing boat in Alice: White rowing boat here',
      'orchid in a pot in Alice: Fern here',
    ]);
    expect(within(list).getByText(/^StoryStage can’t use some of Alice’s models/)).toBeTruthy();
    // Not everything came across as it was, so it doesn't say so.
    expect(screen.queryByText('Everything in this world came across.')).toBeNull();
    expect(screen.getByText('Everything else in this world came across.')).toBeTruthy();
    // With gaps as well, there's no "everything else" to say.
    const gap = { kind: 'model' as const, what: 'the gnome', where: 'Scene', why: 'Not here yet.' };
    const both = { gaps: [gap], counts: { ...counts, model: 1 }, swaps };
    rerender(<AliceReport title="Garden" filmKind="linear" report={both} onClose={() => {}} />);
    expect(screen.queryByText(/^Everything/)).toBeNull();
    expect(screen.getAllByRole('heading', { level: 3 }).map((h) => h.textContent)).toEqual([
      'Models (1)',
      'Models swapped for StoryStage’s own (5)',
    ]);
  });
});
