import { nodeId, type Expression, type ListenerDecl } from '@storystage/ast';
import { describe, expect, it } from 'vitest';
import { exampleProduction } from './example.ts';
import { withFilmKind } from './film-kind.ts';
import {
  controlKeys,
  filmHasKeys,
  hasControls,
  MOST_KEY_BUTTONS,
  needsKeyboard,
  sceneControls,
  sceneKeys,
} from './scene-keys.ts';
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

  it('has those that an event for any key asks about in its code, as an Alice world does', () => {
    const key = id();
    const given: Expression = { id: id(), kind: 'variableRef', variable: key };
    const other: Expression = { id: id(), kind: 'variableRef', variable: id() };
    const is = (left: Expression, right: Expression, op: 'equal' | 'notEqual' = 'equal') => ({
      id: id(),
      kind: 'if' as const,
      condition: { id: id(), kind: 'compare' as const, op, left, right },
      then: [],
      else: [],
    });
    const any = (...body: ListenerDecl['body']): ListenerDecl => ({
      ...on('keyPress'),
      params: [
        {
          id: key,
          kind: 'parameter',
          name: 'key',
          type: { kind: 'story', name: 'Key' },
          default: null,
        },
      ],
      body,
    });
    const w = is(given, named('Key', 'w'));
    const inside = {
      ...is(named('Key', 'a'), given),
      else: [is(given, named('Key', 'up')), is(given, named('Key', 's'))],
    };
    expect(keys(any(w, inside))).toMatchObject({
      arrows: ['up'],
      others: ['w', 'a', 's'],
      named: 4,
      anyKey: false,
    });
    // Not one it isn't for, nor another value's.
    const none = any(is(given, named('Key', 'x'), 'notEqual'), is(other, named('Key', 'y')));
    expect(keys(none)).toMatchObject({ named: 0, anyKey: true });
    // An event that lists its keys is for those, whatever its code asks.
    expect(keys({ ...any(w), details: { keys: list('e') } }).others).toEqual(['e']);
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

  it('needs a keyboard only for a key that no button presses', () => {
    const needs = (...l: ListenerDecl[]) => needsKeyboard(film(l), scene);
    const twelve = on('keyPress', { keys: list(...'abcdefghijkl') });
    const e = on('keyPress', { keys: list('e') });
    expect([needs(), needs(e), needs(twelve)]).toEqual([false, false, true]);
    // An event for any key hears the button for E too.
    expect([needs(on('keyPress')), needs(on('keyPress'), e)]).toEqual([true, false]);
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

  // With "Press again to stop" on, one tap on a number in The Gate guessed it every 2 seconds
  // (S4, 30 Dec): a number is an answer, and goes on only where its event says so.
  it('has a number go on only if its event says so', () => {
    const goOn = { heldKeyPolicy: named('HeldKeyPolicy', 'fireMultiple') };
    const once = on('numberKeyPress', { keys: list('digit1', 'digit2') });
    expect([...keys(once).repeats]).toEqual([]);
    expect([...keys(on('numberKeyPress')).repeats]).toEqual([]);
    // The arrows beside them go on as before, so the choice is still offered for those.
    expect([...keys(once, on('arrowKeyPress', { keys: list('left') })).repeats]).toEqual(['left']);
    const chosen = on('numberKeyPress', { keys: list('digit1'), ...goOn });
    expect([...keys(chosen).repeats]).toEqual(['digit1']);
    // Two events for one number: it goes on if either says so.
    expect([...keys(once, chosen).repeats]).toEqual(['digit1']);
    // "When a key is pressed" that names a number is as it was.
    expect([...keys(on('keyPress', { keys: list('digit3') })).repeats]).toEqual(['digit3']);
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

describe('the keys that work the joystick and its buttons (spec 22, 5.2)', () => {
  const free = (...listeners: ListenerDecl[]) => {
    const { steer, buttons } = controlKeys(film(listeners), scene);
    return [[...steer.keys()].join(' '), [...buttons.keys()].join(' ')];
  };

  it('has the arrows and W, A, S and D, and two keys for each button', () => {
    const { steer, buttons } = controlKeys(film([]), scene);
    expect(steer.get('w')).toBe('up');
    expect(steer.get('right')).toBe('right');
    expect([...buttons]).toEqual([
      ['space', 1],
      ['digit1', 1],
      ['enter', 2],
      ['digit2', 2],
    ]);
  });

  it('leaves an event the keys it names, and never has part of a set', () => {
    expect(free(on('keyPress', { keys: list('a', 'space') }))).toEqual([
      'up left down right',
      'digit1 enter digit2',
    ]);
    expect(free(on('moveWithArrowKeys'), on('numberKeyPress'))).toEqual(['w a s d', 'space enter']);
    expect(
      free(on('arrowKeyPress', { keys: list('up') }), on('keyPress', { keys: list('s') }))[0],
    ).toBe('');
  });

  it('counts a key that has no button of its own', () => {
    const many = list(...'bcefghijkl', 'w');
    expect(free(on('keyPress', { keys: many }))[0]).toBe('up left down right');
  });

  it('loses none to an event for any key that asks about none', () => {
    expect(free(on('keyPress'))).toEqual([
      'up left down right w a s d',
      'space digit1 enter digit2',
    ]);
  });
});

describe('the joystick and buttons a scene has (spec 22, 5.2)', () => {
  const press = (button: string, words?: string, held?: string): ListenerDecl => ({
    ...on('buttonPress', {
      ...(words ? { buttonWords: { id: id(), kind: 'text', value: words } } : {}),
      ...(held ? { heldKeyPolicy: named('HeldKeyPolicy', held) } : {}),
    }),
    args: { button: named('JoystickButton', button) },
  });
  const controls = (...listeners: ListenerDecl[]) => sceneControls(film(listeners), scene);

  it('has what its events use, with the maker’s words, and holds only where they say', () => {
    expect(controls(on('keyPress'))).toEqual({ joystick: false, buttons: [] });
    expect(controls(on('steerWithJoystick'))).toEqual({ joystick: true, buttons: [] });
    expect(
      controls(press('button2', 'Jump'), press('button1'), press('button1', '', 'fireMultiple')),
    ).toEqual({
      joystick: false,
      buttons: [
        { button: 1, words: null, repeats: true },
        { button: 2, words: 'Jump', repeats: false },
      ],
    });
  });

  it('gives the film its row under the picture, but not in a linear film', () => {
    expect(filmHasKeys(film([on('steerWithJoystick')]))).toBe(true);
    const linear = film([on('steerWithJoystick'), press('button1')], 'linear');
    expect(filmHasKeys(linear)).toBe(false);
    expect(hasControls(sceneControls(linear, scene))).toBe(false);
  });
});
