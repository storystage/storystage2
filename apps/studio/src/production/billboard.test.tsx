import {
  addObject,
  exampleProduction,
  isInteractive,
  PICTURE_REFUSALS,
  withPicture,
  type FilmPicture,
  type Production,
} from '@storystage/production';
import { IDENTITY, STARTING_SIZE } from '@storystage/story-api';
import { ThemeRoot } from '@storystage/ui';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { FilmPictures } from '../picture/filmPictures.ts';
import { SettingsFromContext, type SettingsFrom } from '../settings/settingsFrom.ts';
import { useStudio, type Studio } from '../studio.ts';
import { BackstageRail } from './BackstageRail.tsx';
import type { PictureTools } from './BillboardFields.tsx';
import { stageFolds } from './folds.ts';
import { ObjectsPanel } from './ObjectsPanel.tsx';

// jsdom has no addresses for bytes.
const { createObjectURL, revokeObjectURL } = URL;
beforeAll(() => {
  URL.createObjectURL = () => 'blob:picture';
  URL.revokeObjectURL = () => {};
});
afterAll(() => {
  URL.createObjectURL = createObjectURL;
  URL.revokeObjectURL = revokeObjectURL;
});
beforeEach(() => stageFolds.set({ objects: false, check: false }));

/** A whole PNG's chunks; `seed` makes another picture of the same size. */
function png(w: number, h: number, seed = 0): Uint8Array {
  const be32 = (n: number) => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
  const chunk = (name: string, data: number[]) => [
    ...be32(data.length),
    ...[...name].map((c) => c.charCodeAt(0)),
    ...data,
    ...[0, 0, 0, 0],
  ];
  return new Uint8Array([
    ...[0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a],
    ...chunk('IHDR', [...be32(w), ...be32(h), 8, 6, 0, 0, 0]),
    ...chunk('IDAT', [seed, 1, 2, 3]),
    ...chunk('IEND', []),
  ]);
}

function withBoard(): Production {
  const p = exampleProduction();
  const added = addObject(
    p,
    p.scenes[0]!.id,
    {
      model: { standIn: 'Billboard', shape: 'billboard', size: STARTING_SIZE.billboard },
      class: 'Billboard',
      name: 'billboard',
      transform: IDENTITY,
    },
    'Add billboard',
  );
  if (!added.ok) throw new Error(added.refusal.code);
  return added.step.production;
}

/** A picture an Alice world brought in, as S6's import leaves it. */
const PICTURE: FilmPicture = {
  id: 'picture1',
  file: 'picture1.png',
  label: 'A picture',
  width: 200,
  height: 100,
  bytes: 9,
  licence: 'not-sure',
  credit: 'Picture, source not checked',
};

/** A ball called billboard, which the import gave a picture. */
function withBall(): Production {
  const p = exampleProduction();
  const added = addObject(
    p,
    p.scenes[0]!.id,
    {
      model: { standIn: 'Ball', shape: 'ball', size: STARTING_SIZE.ball },
      class: 'Prop',
      name: 'billboard',
      transform: IDENTITY,
    },
    'Add ball',
  );
  if (!added.ok) throw new Error(added.refusal.code);
  const pictured = withPicture(
    added.step.production,
    p.scenes[0]!.id,
    'billboard',
    'front',
    PICTURE,
  );
  if ('code' in pictured) throw new Error(pictured.code);
  return pictured;
}

function show({
  film = withBoard(),
  canAdd = true,
  from = 'school',
  readOnly = false,
  redraw = async (bytes) => ({ bytes, width: 200, height: 100 }),
}: {
  film?: Production;
  canAdd?: boolean;
  from?: SettingsFrom;
  readOnly?: boolean;
  redraw?: NonNullable<PictureTools['redraw']>;
} = {}) {
  const p = film;
  const files = new FilmPictures();
  const said: string[] = [];
  let latest: Studio;
  function View({ on }: { on: boolean }) {
    const studio = (latest = useStudio(p));
    return (
      <ThemeRoot>
        <SettingsFromContext value={from}>
          <ObjectsPanel
            studio={readOnly ? { ...studio, readOnly: 'newer' } : studio}
            scene={p.scenes[0]!.id}
            chosen="billboard"
            onChoose={() => {}}
            modelName={() => 'Billboard'}
            onAnnounce={(w) => said.push(w)}
            onAnother={() => {}}
            pictures={{ files, canAdd: on, redraw }}
          />
        </SettingsFromContext>
      </ThemeRoot>
    );
  }
  const { rerender } = render(<View on={canAdd} />);
  const board = () => latest.production.scenes[0]!.setup.objects.find((o) => o.id === 'billboard')!;
  const pictures = () => latest.production.manifest.pictures ?? [];
  const side = (name: 'Front picture' | 'Back picture') =>
    within(screen.getByRole('group', { name }));
  return {
    files,
    said,
    studio: () => latest,
    board,
    pictures,
    side,
    allow: (on: boolean) => rerender(<View on={on} />),
  };
}

const give = (which: 'front' | 'back', bytes = png(200, 100), name = 'Aisha Khan 7B.png') =>
  fireEvent.change(screen.getByTestId(`picture-${which}`), {
    target: { files: [new File([bytes.slice()], name)] },
  });
/** Answers where it's from, and adds it. */
async function finish(user: ReturnType<typeof userEvent.setup>, licence = 'Made it myself') {
  const dialog = await screen.findByRole('dialog', { name: 'Where the picture came from' });
  await user.click(within(dialog).getByText(licence, { exact: true }));
  await user.click(within(dialog).getByRole('button', { name: 'Add picture' }));
}

describe('a billboard’s pictures', () => {
  it('go on once the learner says where they’re from, and Undo takes them off', async () => {
    const user = userEvent.setup();
    const { board, pictures, files, side, studio, said } = show();
    give('front');
    const dialog = await screen.findByRole('dialog', { name: 'Where the picture came from' });
    // Nothing's in the film before that's answered.
    await user.click(within(dialog).getByRole('button', { name: 'Add picture' }));
    expect(within(dialog).getByRole('alert').textContent).toBe(
      'Choose where the picture came from.',
    );
    expect(pictures()).toEqual([]);
    await finish(user);

    const [picture] = pictures();
    expect(board().frontPicture).toBe(picture!.id);
    expect(picture).toMatchObject({ label: 'A picture', licence: 'own-work' });
    // As tall as it was, and as wide as the picture makes it.
    expect(board().model).toMatchObject({ size: { x: 2, y: 1, z: 0.01 } });
    expect(files.bytes(picture!)).toEqual(png(200, 100));
    expect(side('Front picture').getByRole('img', { name: 'A picture' })).toBeTruthy();
    expect(said).toContain('The picture is on the front of billboard.');

    act(() => studio().undo());
    expect(board().frontPicture).toBeUndefined();
    act(() => studio().redo());
    expect(files.bytes(pictures()[0]!)).toEqual(png(200, 100));
  });

  it('never bring their file’s name into the film', async () => {
    const user = userEvent.setup();
    const { studio } = show();
    give('back');
    await finish(user);
    expect(JSON.stringify(studio().production)).not.toMatch(/Aisha|Khan|7B/);
    expect(document.body.textContent).not.toMatch(/Aisha|Khan|7B/);
  });

  it('aren’t asked about again when the film shows the same one already', async () => {
    const user = userEvent.setup();
    const { board, pictures } = show();
    give('front');
    await finish(user);
    give('back');
    await waitFor(() => expect(board().backPicture).toBe(board().frontPicture));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(pictures()).toHaveLength(1);
  });

  it('come off one side with its own button, and focus goes to Add', async () => {
    const user = userEvent.setup();
    const { board, side, said } = show();
    give('front');
    await finish(user);
    await user.click(
      side('Front picture').getByRole('button', {
        name: 'Remove picture from the front of billboard',
      }),
    );
    expect(board().frontPicture).toBeUndefined();
    expect(said).toContain('The front of billboard has no picture now.');
    expect(document.activeElement).toBe(
      side('Front picture').getByRole('button', {
        name: 'Add a picture to the front of billboard',
      }),
    );
    // The whole billboard's own Remove is another.
    expect(screen.getByRole('button', { name: 'Remove billboard from the scene' })).toBeTruthy();
  });

  it('say what’s in them in the learner’s words, as one step', async () => {
    const user = userEvent.setup();
    const { pictures, side, studio } = show();
    give('front');
    await finish(user);
    const box = side('Front picture').getByRole('textbox', { name: /What’s in the picture/ });
    await user.clear(box);
    // Cleared, it's what it was called to begin with, and the box stays empty to type in.
    expect(pictures()[0]!.label).toBe('A picture');
    expect((box as HTMLInputElement).value).toBe('');
    await user.type(box, 'A boat at sea');
    expect(pictures()[0]!.label).toBe('A boat at sea');
    expect(pictures()[0]!.credit).not.toContain('boat');
    await user.tab();
    act(() => studio().undo());
    expect(pictures()[0]!.label).toBe('A picture');
  });

  it('can have where they’re from changed later', async () => {
    const user = userEvent.setup();
    const { pictures, side } = show();
    give('front');
    await finish(user, 'Not sure');
    expect(side('Front picture').getByText('Not sure')).toBeTruthy();
    await user.click(side('Front picture').getByRole('button', { name: /^Where it came from…/ }));
    const dialog = await screen.findByRole('dialog', { name: 'Where the picture came from' });
    await user.click(within(dialog).getByText('Made it myself', { exact: true }));
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    expect(pictures()[0]!.licence).toBe('own-work');
  });

  it('aren’t asked about in another film, opened while one was being read (S8)', async () => {
    let drawn = (_: { bytes: Uint8Array; width: number; height: number }) => {};
    const redraw = vi.fn(() => new Promise<Parameters<typeof drawn>[0]>((done) => (drawn = done)));
    const { files, side } = show({ redraw });
    give('front');
    await waitFor(() => expect(redraw).toHaveBeenCalled());
    files.reset(undefined);
    await act(async () => drawn({ bytes: png(200, 100), width: 200, height: 100 }));
    await waitFor(() => expect(side('Front picture').queryByRole('status')).toBeNull());
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('say why one can’t be added', async () => {
    const { side, pictures } = show({ redraw: () => Promise.reject(new Error('no')) });
    give('front', new Uint8Array([1, 2, 3]));
    await waitFor(() =>
      expect(side('Front picture').getByRole('alert').textContent).toBe(
        PICTURE_REFUSALS.notPicture,
      ),
    );
    give('front');
    await waitFor(() =>
      expect(side('Front picture').getByRole('alert').textContent).toBe(PICTURE_REFUSALS.wontOpen),
    );
    expect(pictures()).toEqual([]);
  });
});

describe('how big a picture is best (the owner, 30 Dec 2026)', () => {
  const small = (w: number, h: number) =>
    `This picture is small (${w} × ${h} pixels), so it may look blurry in your film. You can still use it.`;
  const sized = (width: number, height: number) =>
    show({ redraw: async (bytes) => ({ bytes, width, height }) });

  it('is said beside Add a picture, and read out with it', () => {
    show();
    expect(
      screen.getByRole('button', {
        name: 'Add a picture to the front of billboard',
        description:
          'Best size: about 2,000 pixels on the longer side. Most photos taken on a phone or tablet are big enough.',
      }),
    ).toBeTruthy();
  });

  it('a small one says so before it’s added and after, and still goes on', async () => {
    const user = userEvent.setup();
    const { side, pictures, allow } = sized(999, 400);
    give('front', png(999, 400));
    // Read out as the window opens, and with Change… as it closes.
    await screen.findByRole('dialog', {
      name: 'Where the picture came from',
      description: small(999, 400),
    });
    await finish(user);
    expect(pictures()).toHaveLength(1);
    expect(
      side('Front picture')
        .getByRole('button', { name: /^Change/ })
        .getAttribute('aria-describedby'),
    ).toContain(side('Front picture').getByText(small(999, 400)).closest('[id]')!.id);
    // Nobody could choose a bigger one.
    allow(false);
    expect(side('Front picture').queryByText(small(999, 400))).toBeNull();
  });

  it('goes by the longer side, so a tall one isn’t called small', async () => {
    const user = userEvent.setup();
    const { side } = sized(400, 1000);
    give('front', png(400, 1000));
    await finish(user);
    expect(side('Front picture').getByRole('img')).toBeTruthy();
    expect(screen.queryByText(/^This picture is small/)).toBeNull();
  });
});

describe('a picture on a shape (the owner, 31 Dec 2026)', () => {
  const plain = () => {
    const film = withPicture(withBall(), withBall().scenes[0]!.id, 'billboard', 'front', null);
    if ('code' in film) throw new Error(film.code);
    return film;
  };
  const row = () => within(screen.getByRole('group', { name: 'Picture' }));

  it('is added as a billboard’s is: where it’s from first, then one undo step', async () => {
    const user = userEvent.setup();
    const { board, pictures, said, studio } = show({ film: plain() });
    const size = (board().model as { size: object }).size;
    expect(row().getByRole('button', { name: 'Add a picture to billboard' })).toBeTruthy();
    expect(screen.getByText(/^Best size: about 2,000 pixels/)).toBeTruthy();
    expect(screen.getByText(/^Ask a teacher, parent or carer before you add a photo/)).toBeTruthy();
    // Nothing to say of where the colour shows, with no picture over it.
    expect(screen.queryByText('The colour shows where there’s no picture.')).toBeNull();

    give('front');
    await screen.findByRole('dialog', { name: 'Where the picture came from' });
    expect(pictures()).toEqual([]);
    await finish(user);
    expect(board().frontPicture).toBe(pictures()[0]!.id);
    // A billboard takes its picture's shape. A ball stays as it is.
    expect(board().model).toMatchObject({ shape: 'ball', size });
    expect(said.at(-1)).toBe('The picture is on billboard.');
    expect(screen.getByText('The colour shows where there’s no picture.')).toBeTruthy();
    act(() => void studio().undo());
    expect(board().frontPicture).toBeUndefined();
    expect(pictures()).toEqual([]);
  });

  it('that came with an Alice world can be described, sourced, changed and taken off', async () => {
    const user = userEvent.setup();
    const { board, pictures, said } = show({ film: withBall() });
    expect(screen.getByText(/^This picture is small/)).toBeTruthy();
    await user.type(row().getByRole('textbox', { name: 'What’s in the picture?' }), '!');
    expect(pictures()[0]!.label).toBe('A picture!');
    await user.click(
      row().getByRole('button', { name: 'Where it came from… (the picture on billboard)' }),
    );
    const dialog = screen.getByRole('dialog', { name: 'Where the picture came from' });
    await user.click(within(dialog).getByText('Made it myself', { exact: true }));
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    expect(pictures()[0]!.licence).toBe('own-work');

    expect(row().getByRole('button', { name: 'Change the picture on billboard' })).toBeTruthy();
    give('front', png(200, 100, 9));
    await finish(user);
    expect(pictures().map((c) => c.id)).toEqual([board().frontPicture]);
    expect(board().frontPicture).not.toBe('picture1');

    await user.click(row().getByRole('button', { name: 'Remove picture from billboard' }));
    expect(board().frontPicture).toBeUndefined();
    expect(said.at(-1)).toBe('billboard has no picture now.');
    expect(document.activeElement?.getAttribute('aria-label')).toBe('Add a picture to billboard');
  });

  it('goes on whole in place of an Alice world’s, and Undo brings Alice’s way back', async () => {
    const user = userEvent.setup();
    const start = withBall();
    const film = withPicture(start, start.scenes[0]!.id, 'billboard', 'front', PICTURE, 'net');
    if ('code' in film) throw new Error(film.code);
    const { board, studio } = show({ film });
    expect(board().pictureLayout).toBe('net');
    give('front', png(200, 100, 9));
    await finish(user);
    expect(board().frontPicture).not.toBe('picture1');
    expect(board().pictureLayout).toBeUndefined();
    act(() => void studio().undo());
    expect(board()).toMatchObject({ frontPicture: 'picture1', pictureLayout: 'net' });
  });

  it('that’s half-way through isn’t added once adding is switched off', async () => {
    const user = userEvent.setup();
    const { board, pictures, allow } = show({ film: plain() });
    give('front');
    await screen.findByRole('dialog', { name: 'Where the picture came from' });
    allow(false);
    await finish(user);
    expect(board().frontPicture).toBeUndefined();
    expect(pictures()).toEqual([]);
    expect(row().queryByRole('button', { name: /Add a picture/ })).toBeNull();
  });

  it('can’t be added or changed with adding switched off, but can still come off', async () => {
    const user = userEvent.setup();
    const { board } = show({ film: withBall(), canAdd: false });
    expect(row().queryByRole('button', { name: /^(Add|Change)/ })).toBeNull();
    expect(document.querySelector('input[type="file"]')).toBeNull();
    expect(screen.getByText(/^Your school has switched off adding pictures/)).toBeTruthy();
    // Nobody can choose a bigger one here.
    expect(screen.queryByText(/^(This picture is small|Best size)/)).toBeNull();
    await user.click(row().getByRole('button', { name: 'Remove picture from billboard' }));
    expect(board().frontPicture).toBeUndefined();
  });
});

describe('how bright a shape’s picture is (the owner, 31 Dec 2026)', () => {
  const choices = () => screen.queryByRole('radiogroup', { name: 'Picture’s brightness' });
  const choice = (name: string) =>
    within(choices()!).getByRole<HTMLInputElement>('radio', { name });

  it('is the same day and night to begin with, and can be dimmer at night, in one step', async () => {
    const user = userEvent.setup();
    const { board, studio } = show({ film: withBall() });
    expect(choice('The same day and night').checked).toBe(true);
    const line = document.getElementById(choices()!.getAttribute('aria-describedby')!);
    expect(line?.textContent).toBe('By day, the picture is as bright as the original.');

    await user.click(choice('Dimmer at night'));
    expect(board().pictureLight).toBe('scene');
    expect(choice('Dimmer at night').checked).toBe(true);
    expect(studio().undoLabel).toBe('Change how bright the picture on billboard is');
    act(() => void studio().undo());
    expect(board().pictureLight).toBeUndefined();

    act(() => void studio().redo());
    await user.click(choice('The same day and night'));
    expect('pictureLight' in board()).toBe(false);
  });

  it('is only for a shape that has a picture', async () => {
    const user = userEvent.setup();
    const { board } = show({ film: withBall() });
    await user.click(choice('Dimmer at night'));
    await user.click(screen.getByRole('button', { name: 'Remove picture from billboard' }));
    expect(choices()).toBeNull();
    expect(board().pictureLight).toBeUndefined();
  });

  it('isn’t for a billboard, which is always as bright as the original', async () => {
    const user = userEvent.setup();
    show();
    give('front');
    await finish(user);
    expect(choices()).toBeNull();
  });

  it('stays with adding pictures switched off, as it adds none', async () => {
    const user = userEvent.setup();
    const { board } = show({ film: withBall(), canAdd: false });
    await user.click(choice('Dimmer at night'));
    expect(board().pictureLight).toBe('scene');
  });

  it('can’t be changed in a film that’s only for reading', () => {
    show({ film: withBall(), readOnly: true });
    expect(screen.getByRole('group', { name: 'Picture' })).toBeTruthy();
    expect(choices()).toBeNull();
  });
});

describe('with adding pictures switched off (spec 05 section 3.3)', () => {
  it.each([
    ['school', /^Your school has switched off adding pictures/],
    ['device', /^You can’t add pictures on this device/],
    ['unreadable', /^You can’t add pictures on this device/],
  ] as const)('nothing adds one, and it says so: %s', (from, why) => {
    show({ canAdd: false, from });
    expect(screen.getByText(why)).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Add a picture|Change the picture/ })).toBeNull();
    expect(document.querySelector('input[type=file]')).toBeNull();
  });

  it('those already there can still come off, and one being added doesn’t go in', async () => {
    const user = userEvent.setup();
    const { side, board, allow } = show();
    give('front');
    await finish(user);
    give('back', png(200, 100, 9));
    await screen.findByRole('dialog', { name: 'Where the picture came from' });
    allow(false);
    await finish(user);
    expect(board().backPicture).toBeUndefined();
    expect(side('Front picture').queryByRole('button', { name: /Change/ })).toBeNull();
    await user.click(side('Front picture').getByRole('button', { name: /^Remove picture/ }));
    expect(board().frontPicture).toBeUndefined();
  });
});

describe('a billboard’s other settings', () => {
  it('are its sides, its opacity and a colour for each side', async () => {
    const user = userEvent.setup();
    const { board, studio } = show();
    const type = async (name: string, value: string) => {
      const box = screen.getByRole('textbox', { name });
      await user.clear(box);
      await user.type(box, `${value}{Enter}`);
      await user.tab();
    };
    await type('Thickness (m)', '0.05');
    await type('Width (m)', '3');
    expect(board().model).toMatchObject({ size: { x: 3, y: 1, z: 0.05 } });
    expect((screen.getByRole('textbox', { name: 'Opacity' }) as HTMLInputElement).value).toBe(
      '100%',
    );
    await type('Opacity', '40');
    expect(board().opacity).toBeCloseTo(0.4);
    await user.click(screen.getByRole('button', { name: /Back colour/ }));
    await user.click(await screen.findByRole('option', { name: /^brown$/i }));
    expect(board()).toMatchObject({ backPaint: 'brown' });
    expect(board().paint).toBeUndefined();
    act(() => studio().undo());
    expect(board().backPaint).toBeUndefined();
    // Any colour by its code, and the box says which side it's for.
    await user.click(screen.getByRole('button', { name: /Back colour/ }));
    await user.click(await screen.findByRole('option', { name: 'Type a colour code…' }));
    expect(screen.getByRole('form', { name: 'Back colour' })).toBeTruthy();
    await user.type(screen.getByRole('textbox', { name: 'Colour code (hex)' }), '#3A7BD5{Enter}');
    expect(board()).toMatchObject({ backPaint: '#3a7bd5' });
    expect(board().paint).toBeUndefined();
    // A board isn't a model, and its sides say how big it is.
    expect(screen.queryByRole('button', { name: /Choose another model/ })).toBeNull();
    expect(screen.queryByRole('textbox', { name: 'Size' })).toBeNull();
  });
});

describe('Billboard in Backstage', () => {
  it('is under Set in a linear film, and found by what it’s for', async () => {
    expect(isInteractive(exampleProduction())).toBe(false);
    const user = userEvent.setup();
    const onAdd = vi.fn();
    render(
      <ThemeRoot>
        <BackstageRail
          film={{}}
          catalogue={[]}
          thumbnail={() => null}
          onUse={() => {}}
          canAdd
          billboard={{ label: 'Add a billboard to the scene', onAdd }}
        />
      </ThemeRoot>,
    );
    const add = () => screen.queryByRole('button', { name: 'Add a billboard to the scene' });
    await user.click(screen.getByRole('button', { name: 'Props' }));
    expect(add()).toBeNull();
    await user.type(screen.getByRole('searchbox'), 'poster');
    await waitFor(() => expect(add()).toBeTruthy());
    await user.click(screen.getByRole('button', { name: 'Set' }));
    await user.click(add()!);
    expect(onAdd).toHaveBeenCalledOnce();
  });
});
