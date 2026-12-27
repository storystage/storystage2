// @vitest-environment node
import { readdirSync } from 'node:fs';
import type { EditOperation } from '@storystage/ast';
import {
  deleteScene,
  duplicateScene,
  exampleProduction,
  ProductionSession,
  type Production,
} from '@storystage/production';
import { describe, expect, it } from 'vitest';
import type { StudioSource } from '../studio.ts';
import { sceneHasCode, setUpOffers } from './setUpOffers.ts';
import { CLASS_FILMS, openFilm, STARTERS, uncoded } from './testFilms.ts';

// Which scenes the Production stage never asks "Set up this scene from your storyboard?" about:
// the ones that are somebody's finished work (07-ux section 7.2).

const example = exampleProduction();
const [one, two] = example.scenes;

const sessionOf = (p: Production) => new ProductionSession<StudioSource>(p, {});
const typeOf = (p: Production, method: string) =>
  p.program.types.find((t) => t.methods.some((m) => m.id === method))!;

/** The edit that puts scene 1's first block back in the emptied film. */
const firstBlock = (): EditOperation[] => {
  const node = typeOf(example, one!.method).methods.find((m) => m.id === one!.method)!.body[0]!;
  return [{ kind: 'insert', label: 'Add', parent: one!.method, slot: 'body', index: 0, node }];
};

describe('the set-up offer', () => {
  it('isn’t made for a scene that had code when the film was opened, Undo or not', () => {
    const session = sessionOf(example);
    expect(setUpOffers(session).has(one!.id)).toBe(true);
    // The learner’s work in this session doesn’t change that.
    const gone = deleteScene(session.production(), one!.id, 'Delete scene 1');
    if (!gone.ok) throw new Error('refused');
    session.step(gone.step, 'storyboard');
    session.undo();
    expect(setUpOffers(session).has(one!.id)).toBe(true);
  });

  it('counts a listener with blocks as code, though the scene’s own method is empty', () => {
    const empty = uncoded(example);
    const at = typeOf(empty, one!.method);
    const body = typeOf(example, one!.method).methods.find((m) => m.id === one!.method)!.body;
    const listener = (blocks: typeof body) =>
      ({
        kind: 'listener',
        id: 'heard1',
        event: 'clickOnObject',
        args: {},
        details: {},
        params: [],
        body: blocks,
      }) as never;
    const withListener = (blocks: typeof body): Production => ({
      ...empty,
      program: {
        ...empty.program,
        types: empty.program.types.map((t) =>
          t === at ? { ...t, listeners: [listener(blocks)] } : t,
        ),
      },
    });
    expect(sceneHasCode(empty, one!.id)).toBe(false);
    expect(sceneHasCode(withListener(body), one!.id)).toBe(true);
    // Added, with nothing in it yet.
    expect(sceneHasCode(withListener([]), one!.id)).toBe(false);
  });

  it('stays through the learner’s own first block, and goes when the Prompter builds', () => {
    for (const [source, settled] of [
      ['blocks', false],
      ['tiles', false],
      ['prompter', true],
    ] as const) {
      const session = sessionOf(uncoded(example));
      const offers = setUpOffers(session);
      expect(offers.has(one!.id)).toBe(false);
      expect(session.apply(firstBlock(), 'Add', source)).toEqual({ ok: true });
      expect([source, offers.has(one!.id)]).toEqual([source, settled]);
    }
  });

  it('goes for the scene the Prompter coded, not another the learner has begun', () => {
    const session = sessionOf(uncoded(example));
    const offers = setUpOffers(session);
    session.apply(firstBlock(), 'Add', 'blocks');
    // It sets scene 2 up, and changes nothing in scene 1.
    session.change('Set up', 'prompter', ({ program: _, ...rest }) => ({ ...rest }));
    expect(offers.has(one!.id)).toBe(false);
    expect(offers.has(two!.id)).toBe(false);
  });

  it('isn’t made for a copy of a coded scene, and is for a copy of one without code', () => {
    for (const [film, settled] of [
      [example, true],
      [uncoded(example), false],
    ] as const) {
      const session = sessionOf(film);
      const offers = setUpOffers(session);
      const copy = duplicateScene(session.production(), one!.id, {
        heading: 'Again',
        label: 'Duplicate scene 1',
      });
      if (!copy.ok) throw new Error('refused');
      session.step(copy.step, 'storyboard');
      const added = session
        .production()
        .scenes.find((s) => !film.scenes.some((x) => x.id === s.id))!;
      expect(offers.has(added.id)).toBe(settled);
    }
  });
});

const FILMS = [STARTERS, CLASS_FILMS].flatMap((folder) =>
  readdirSync(folder)
    .filter((f) => f.endsWith('.storystage'))
    .map((f) => [f, folder] as const),
);

describe('our own films', () => {
  it.each(FILMS)('%s', (file, folder) => {
    const film = openFilm(folder, file);
    const offers = setUpOffers(sessionOf(film));
    // The "-to-code" films are the lessons' storyboards and stages, for pupils to code.
    const finished = !file.includes('-to-code');
    expect(film.scenes.map((s) => offers.has(s.id))).toEqual(film.scenes.map(() => finished));
  });
});
