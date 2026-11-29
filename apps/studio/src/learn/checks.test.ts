import { exampleProduction, type Production } from '@storystage/production';
import { describe, expect, it } from 'vitest';
import { newProduction } from '../storyboard/edits.ts';
import { CHECKS, passes, type LearnView } from './checks.ts';
import { FILMS, filmNamed } from './films.ts';

// Learn's guided films (decision 0077; D's words in docs/learn): each step's check, read from the
// film and the screen, as its `check` says in plain words.

const view = (production: Production, more: Partial<LearnView> = {}): LearnView => ({
  production,
  mode: 'storyboard',
  ...more,
});

/** The example, with scene 1's card, first frame and storyboard changed by `change`. */
function example(change: (p: Production) => Production = (p) => p): Production {
  return change(exampleProduction());
}

const scene1 = (p: Production) => p.manifest.runningOrder[0]!.scene;
const withCard = (p: Production, card: Partial<Production['storyboard']['cards'][number]>) => ({
  ...p,
  storyboard: {
    ...p.storyboard,
    cards: p.storyboard.cards.map((c) => (c.id === scene1(p) ? { ...c, ...card } : c)),
  },
});
const firstFrameOf = (p: Production) =>
  p.frames.filter((f) => f.scene === scene1(p)).sort((a, b) => a.order - b.order)[0]!;
const withFirstFrame = (p: Production, frame: Partial<Production['frames'][number]>) => {
  const first = firstFrameOf(p);
  return { ...p, frames: p.frames.map((f) => (f.id === first.id ? { ...f, ...frame } : f)) };
};

describe('the guided films', () => {
  it('are D’s four, in order, each with its steps', () => {
    expect(FILMS.map((f) => f.film.id)).toEqual([
      'first-frame',
      'make-them-speak',
      'same-code-tiles',
      'check-and-export',
    ]);
    for (const { film } of FILMS) expect(film.steps.length).toBeGreaterThan(0);
  });

  it('give every step of a film that’s offered a check', () => {
    for (const { film, offered } of FILMS)
      if (offered) for (const s of film.steps) expect(CHECKS[film.id]?.[s.id], s.id).toBeDefined();
  });
});

describe('film 1, Plan your first frame', () => {
  const check = (step: string, v: LearnView, start?: LearnView) =>
    passes(CHECKS['first-frame']![step]!, v, start ?? v);

  it('checks the Storyboard is open', () => {
    expect(check('open-storyboard', view(newProduction(), { mode: 'production' }))).toBe(false);
    expect(check('open-storyboard', view(newProduction()))).toBe(true);
  });

  it('checks the title, logline and synopsis have words, not just spaces', () => {
    const empty = newProduction();
    for (const step of ['title', 'logline', 'synopsis'])
      expect(check(step, view(empty)), step).toBe(false);
    const spaces = {
      ...empty,
      manifest: { ...empty.manifest, title: '  ' },
      storyboard: { ...empty.storyboard, logline: ' ', synopsis: ' ' },
    };
    for (const step of ['title', 'logline', 'synopsis'])
      expect(check(step, view(spaces)), step).toBe(false);
    for (const step of ['title', 'logline', 'synopsis'])
      expect(check(step, view(example())), step).toBe(true);
  });

  it('checks scene 1 is there, with a heading and a cast', () => {
    expect(check('add-scene', view(newProduction()))).toBe(false);
    expect(check('add-scene', view(example()))).toBe(true);
    expect(check('heading', view(example((p) => withCard(p, { heading: '' }))))).toBe(false);
    expect(check('heading', view(example()))).toBe(true);
    expect(check('cast', view(example((p) => withCard(p, { cast: [] }))))).toBe(false);
    expect(check('cast', view(example()))).toBe(true);
  });

  it('checks scene 1 has a frame, with one of its cast sketched on it and a caption', () => {
    const noFrames = example((p) => ({
      ...p,
      frames: p.frames.filter((f) => f.scene !== scene1(p)),
    }));
    expect(check('add-frame', view(noFrames))).toBe(false);
    expect(check('add-frame', view(example()))).toBe(true);
    const p = example();
    const cast = p.storyboard.cards.find((c) => c.id === scene1(p))!.cast;
    const sketch = { ...firstFrameOf(p).sketches[0]!, item: cast[0]! };
    expect(check('sketch', view(withFirstFrame(p, { sketches: [] })))).toBe(false);
    expect(check('sketch', view(withFirstFrame(p, { sketches: [sketch] })))).toBe(true);
    const notCast = { ...sketch, item: 'example/Prop/nobody' as never };
    expect(check('sketch', view(withFirstFrame(p, { sketches: [notCast] })))).toBe(false);
    expect(check('caption', view(withFirstFrame(p, { caption: ' ' })))).toBe(false);
    expect(check('caption', view(withFirstFrame(p, { caption: 'The penguin looks up.' })))).toBe(
      true,
    );
  });

  it('checks the shot changed since the step began', () => {
    const p = withFirstFrame(example(), { shot: 'medium' });
    expect(check('shot', view(p), view(p))).toBe(false);
    expect(check('shot', view(withFirstFrame(p, { shot: 'closeUp' })), view(p))).toBe(true);
  });
});

describe('filmNamed', () => {
  it('finds a film by its id', () => {
    expect(filmNamed('first-frame')?.film.title).toBe('Plan your first frame');
    expect(filmNamed('nothing')).toBeUndefined();
  });
});
