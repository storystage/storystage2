import { nodeId, type Expression, type ListenerDecl } from '@storystage/ast';
import { describe, expect, it } from 'vitest';
import { exampleProduction } from './example.ts';
import { withFilmKind } from './film-kind.ts';
import { filmHasKeys, MOST_KEY_BUTTONS, sceneKeys } from './scene-keys.ts';
import type { FilmKind, Production, SceneId } from './types.ts';

let n = 0;
const id = () => nodeId(`skeys${++n}`);
const named = (type: string, value: string): Expression => ({
  id: id(),
  kind: 'enum',
  type,
  value,
});
const list = (...keys: string[]): Expression => ({
  id: id(),
  kind: 'arrayOf',
  of: { kind: 'story', name: 'Key' },
  items: keys.map((k) => named('Key', k)),
});
const on = (event: string, details: Record<string, Expression> = {}): ListenerDecl => ({
  id: id(),
  kind: 'listener',
  event,
  args: {},
  details,
  params: [],
  body: [],
});

const example = exampleProduction();
const scene = example.manifest.runningOrder[0]!.scene;

/** The example with these events in its first scene. */
function film(listeners: ListenerDecl[], kind: FilmKind = 'interactive'): Production {
  const method = example.scenes.find((s) => s.id === scene)!.method;
  const p = withFilmKind(example, kind);
  return {
    ...p,
    program: {
      ...p.program,
      types: p.program.types.map((t) =>
        t.methods.some((m) => m.id === method) ? { ...t, listeners } : { ...t, listeners: [] },
      ),
    },
  };
}
const keys = (...listeners: ListenerDecl[]) => sceneKeys(film(listeners), scene);

describe('the keys a scene uses (spec 22, 5.1)', () => {
  it('has each key its events name, once, however many events share it', () => {
    const found = keys(
      on('keyPress', { keys: list('space', 'e') }),
      on('keyPress', { keys: list('e', 'right') }),
    );
    expect(found).toMatchObject({ arrows: ['right'], others: ['space', 'e'], named: 3 });
    expect(found.anyKey).toBe(false);
  });

  it('has none for “any key”, and says there is one', () => {
    expect(keys(on('keyPress'))).toMatchObject({ arrows: [], others: [], named: 0, anyKey: true });
  });

  it('has all four arrows, and all ten numbers, where an event names none of them', () => {
    const four = ['up', 'left', 'down', 'right'];
    expect(keys(on('arrowKeyPress')).arrows).toEqual(four);
    expect(keys(on('moveWithArrowKeys')).arrows).toEqual(four);
    expect(keys(on('arrowKeyPress', { keys: list('right', 'left') })).arrows).toEqual([
      'left',
      'right',
    ]);
    expect(keys(on('numberKeyPress')).others.join()).toBe(
      'digit1,digit2,digit3,digit4,digit5,digit6,digit7,digit8,digit9,digit0',
    );
  });

  it('has the first ten named besides the arrows, and counts them all', () => {
    const twelve = [...'abcdefghijkl'];
    const found = keys(on('arrowKeyPress'), on('keyPress', { keys: list(...twelve) }));
    expect(found.others).toEqual(twelve.slice(0, MOST_KEY_BUTTONS));
    expect(found.arrows).toHaveLength(4);
    expect(found.named).toBe(16);
  });

  it('has the numbers from 1 where there isn’t room for all ten', () => {
    const { others } = keys(on('keyPress', { keys: list('space', 'e') }), on('numberKeyPress'));
    expect(others.slice(0, 3)).toEqual(['space', 'e', 'digit1']);
    expect(others.at(-1)).toBe('digit8');
  });

  it('knows which keys repeat while they’re held', () => {
    const once = { heldKeyPolicy: named('HeldKeyPolicy', 'fireOnceOnPress') };
    const found = keys(
      on('keyPress', { keys: list('space', 'e'), ...once }),
      on('keyPress', { keys: list('e') }),
      on('moveWithArrowKeys'),
    );
    expect([...found.repeats].sort()).toEqual(['down', 'e', 'left', 'right', 'up']);
  });

  it('is only for an interactive film, and only for the scene with the events', () => {
    const listeners = [on('arrowKeyPress')];
    expect(sceneKeys(film(listeners, 'linear'), scene).arrows).toEqual([]);
    expect(filmHasKeys(film(listeners, 'linear'))).toBe(false);
    expect(filmHasKeys(film(listeners))).toBe(true);
    expect(filmHasKeys(film([on('keyPress')]))).toBe(false);
    expect(sceneKeys(film(listeners), 'nowhere' as SceneId).arrows).toEqual([]);
  });
});
