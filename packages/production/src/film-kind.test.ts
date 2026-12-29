import { indexProgram, nodeId, validateRules, walkProgram } from '@storystage/ast';
import type { Expression, ListenerDecl, MethodDecl, Program, Statement } from '@storystage/ast';
import { VIEWER_EVENTS, VIEWER_QUESTIONS } from '@storystage/story-api';
import { describe, expect, it } from 'vitest';
import { readArchive, writeArchive } from './archive.ts';
import { exampleProduction } from './example.ts';
import {
  filmKindFor,
  hasInteractiveBlocks,
  isInteractive,
  isInteractiveBlock,
  playedProgram,
  withFilmKind,
} from './film-kind.ts';
import { openProduction, saveProduction } from './file.ts';
import type { FilmKind, Production } from './types.ts';

const p = exampleProduction();
const self = (id: string): Expression => ({ id: nodeId(id), kind: 'this' });

const listener = (event: string): ListenerDecl => ({
  id: nodeId('kindlis'),
  kind: 'listener',
  event,
  args: {},
  details: {},
  params: [],
  body: [],
});

const question = (name: string): Expression => ({
  id: nodeId('kindask'),
  kind: 'functionCall',
  target: self('kindthis'),
  callee: { kind: 'story', name },
  args: { message: { id: nodeId('kindmsg'), kind: 'text', value: 'Shall we go?' } },
  details: {},
});

/** "if (answer) { } else { }", so a question is inside another block. */
const asks = (condition: Expression): Statement => ({
  id: nodeId('kindif'),
  kind: 'if',
  condition,
  then: [],
  else: [],
});

const withTypes = (types: Program['types']): Production => ({
  ...p,
  program: { ...p.program, types },
});
const [scene1, ...others] = p.program.types;
const listening = (...events: ListenerDecl[]) =>
  withTypes([{ ...scene1!, listeners: events }, ...others]);
const asking = (condition: Expression) => {
  const [main, ...rest] = scene1!.methods;
  return withTypes([
    { ...scene1!, methods: [{ ...main!, body: [...main!.body, asks(condition)] }, ...rest] },
    ...others,
  ]);
};

/** `q`'s file as the version before 1.19.0 wrote it: with no kind. */
function before(q: Production, formatVersion = '1.18.0'): Uint8Array {
  const read = readArchive(saveProduction(q), { wanted: () => true });
  if (!read.ok) throw new Error(read.problem.code);
  return writeArchive(
    read.names.map((name) => {
      const bytes = read.entries.get(name)!;
      if (name !== 'manifest.json') return { name, bytes };
      const manifest = JSON.parse(new TextDecoder().decode(bytes)) as Record<string, unknown>;
      delete manifest['filmKind'];
      const old = JSON.stringify({ ...manifest, formatVersion });
      return { name, bytes: new TextEncoder().encode(old) };
    }),
  );
}
function opened(file: Uint8Array) {
  const film = openProduction(file);
  if (film.status === 'broken') throw new Error(film.problems.join(' / '));
  return film;
}

describe('a film made before 1.19.0 (decision 0097, point 11)', () => {
  it('is linear with no interactive block, and otherwise the same', () => {
    const film = opened(before(p));
    expect(film.status).toBe('migrated');
    expect(film.production).toEqual(withFilmKind(p, 'linear'));
  });

  it.each([...VIEWER_EVENTS])('is interactive with a listener for %s', (event) => {
    const film = opened(before(listening(listener(event))));
    expect(film.production.manifest.filmKind).toBe('interactive');
  });

  it.each([...VIEWER_QUESTIONS])('is interactive with %s, inside another block', (name) => {
    const film = opened(before(asking(question(name))));
    expect(film.production.manifest.filmKind).toBe('interactive');
  });

  it("is interactive with one in a method of a learner's own class", () => {
    const own: MethodDecl = {
      id: nodeId('kindown'),
      kind: 'method',
      name: 'decide',
      returns: null,
      params: [],
      body: [asks(question('getBooleanFromUser'))],
    };
    const q = withTypes([
      ...p.program.types,
      {
        id: nodeId('kindcls'),
        kind: 'type',
        name: 'Rabbit',
        extends: { kind: 'story', name: 'Quadruped' },
        fields: [],
        methods: [own],
        listeners: [],
      },
    ]);
    expect(validateRules(q.program)).toEqual([]);
    expect(opened(before(q)).production.manifest.filmKind).toBe('interactive');
  });

  it('is linear with a timer, collisions and the like, which happen by themselves', () => {
    for (const event of ['sceneStart', 'timer', 'collisionStart', 'proximityEnter', 'viewEnter'])
      expect(opened(before(listening(listener(event)))).production.manifest.filmKind).toBe(
        'linear',
      );
  });

  it("is linear with a learner's own function, whatever it's called", () => {
    const call: Expression = {
      ...question('getBooleanFromUser'),
      callee: { kind: 'user', method: scene1!.methods[0]!.id },
    } as Expression;
    expect(isInteractiveBlock(call)).toBe(false);
    expect(filmKindFor(asking(call).program)).toBe('linear');
  });

  it('goes by its blocks from the very first version too', () => {
    const film = opened(before(listening(listener('clickOnScreen')), '1.0.0'));
    expect(film.production.manifest.filmKind).toBe('interactive');
  });
});

describe('the kind in a film file', () => {
  it.each(['linear', 'interactive'] as const)('%s is saved, and opens as it was', (kind) => {
    for (const q of [p, listening(listener('clickOnScreen'))]) {
      const film = opened(saveProduction(withFilmKind(q, kind)));
      expect(film.status).toBe('ok');
      expect(film.production).toEqual(withFilmKind(q, kind));
    }
  });

  it('is the learner’s choice, whatever blocks the film has', () => {
    for (const q of [p, listening(listener('clickOnScreen'))]) {
      expect(isInteractive(withFilmKind(q, 'interactive'))).toBe(true);
      expect(isInteractive(withFilmKind(q, 'linear'))).toBe(false);
    }
  });

  it('must be there, and be one of the two', () => {
    for (const filmKind of [undefined, 'game']) {
      const file = saveProduction(withFilmKind(p, filmKind as FilmKind));
      expect(openProduction(file).status).toBe('broken');
    }
  });

  it('opens to look at in a build that has no kinds', () => {
    expect(openProduction(saveProduction(p), { formatVersion: '1.18.0' }).status).toBe('readOnly');
  });
});

describe('playedProgram', () => {
  const click = listening(listener('clickOnScreen'));

  it("is the film's own program in an interactive film, and in one with nothing interactive", () => {
    const film = withFilmKind(click, 'interactive');
    expect(playedProgram(film)).toBe(film.program);
    expect(playedProgram(withFilmKind(p, 'linear'))).toBe(p.program);
  });

  it("leaves out the viewer's events in a linear film, and keeps the others", () => {
    const timer = { ...listener('timer'), id: nodeId('kindtim') };
    for (const event of VIEWER_EVENTS) {
      const played = playedProgram(withFilmKind(listening(listener(event), timer), 'linear'));
      expect(played.types[0]!.listeners, event).toEqual([timer]);
      expect(played.types.slice(1)).toEqual(others);
    }
  });

  it.each([
    ['getBooleanFromUser', { kind: 'boolean', value: false }],
    ['getStringFromUser', { kind: 'text', value: '' }],
    ['getChoiceFromUser', { kind: 'text', value: '' }],
    ['getDoubleFromUser', { kind: 'number', value: 0 }],
    ['getIntegerFromUser', { kind: 'wholeNumber', value: 0 }],
  ] as const)('answers %s for nobody in a linear film', (name, answer) => {
    const film = withFilmKind(asking(question(name)), 'linear');
    const played = playedProgram(film);
    expect(hasInteractiveBlocks(played)).toBe(false);
    expect(validateRules(played)).toEqual([]);
    // At the question's own id, and every other block as it was.
    expect(indexProgram(played).get(nodeId('kindask'))!.node).toEqual({
      id: 'kindask',
      ...answer,
    });
    const inQuestion = new Set(['kindask', 'kindthis', 'kindmsg']);
    const ids = (program: Program) => {
      const found: string[] = [];
      walkProgram(program, (n) => void (inQuestion.has(n.id) || found.push(n.id)));
      return found;
    };
    expect(ids(played)).toEqual(ids(film.program));
  });

  it("doesn't change the film, so its blocks work again when it's switched back", () => {
    const original = JSON.stringify(click.program);
    const film = withFilmKind(click, 'linear');
    playedProgram(film);
    expect(JSON.stringify(film.program)).toBe(original);
    expect(playedProgram(withFilmKind(film, 'interactive')).types[0]!.listeners).toHaveLength(1);
  });

  it('is the same object each time, to tell whether two runs played the same code', () => {
    const film = withFilmKind(click, 'linear');
    expect(playedProgram(film)).toBe(playedProgram({ ...film }));
    expect(playedProgram(film)).not.toBe(film.program);
  });
});
