import type { Expression, ListenerDecl, Program } from '@storystage/ast';
import { describe, expect, it } from 'vitest';
import { BUTTON_WORDS_LIMIT, wordsOnButtons } from '../button-words.ts';
import { catalogText, EVENTS, OFFERED_EVENTS } from '../catalog/index.ts';
import { checkProgram } from '../catalog/program-check.ts';
import { answerAt, cascadeFor, detailsToAdd, hintAt, rangeAt, type Choice } from './cascade.ts';
import { neverRuns } from './never-runs.ts';
import { choice, field, ID, mint, none, num, scene, text } from './testing.ts';
import { describer } from './words.ts';

// Spec 22, section 5.2: the joystick, and the two buttons beside it.

const event = (
  name: string,
  args: Record<string, Expression>,
  details: Record<string, Expression> = {},
): ListenerDecl => ({
  id: mint(),
  kind: 'listener',
  event: name,
  args,
  details,
  params: [],
  body: [],
});
const steer = (details: Record<string, Expression> = {}) =>
  event('steerWithJoystick', { object: field(ID.cat) }, details);
const press = (button: string, details: Record<string, Expression> = {}) =>
  event('buttonPress', { button: choice('JoystickButton', button) }, details);
const named = (button: string, words: string) => press(button, { buttonWords: text(words) });
function having(...listeners: ListenerDecl[]): Program {
  const made = scene();
  return { ...made, types: made.types.map((t) => (t.id === ID.scene ? { ...t, listeners } : t)) };
}
const keys = (...listeners: ListenerDecl[]) => checkProgram(having(...listeners)).map((p) => p.key);
const names = (choices: readonly Choice[]): string[] =>
  choices.flatMap((c) => [c.words, ...names(c.choices ?? [])]);

describe('the joystick’s two events', () => {
  it('read as the owner’s drawings say', () => {
    const words = (l: ListenerDecl) => describer(having(l)).inside(l, ID.scene);
    expect(words(steer())).toBe('steer cat with the joystick');
    expect(words(press('button1'))).toBe('when button 1 is pressed');
    expect(words(event('buttonPress', { button: none() }))).toBe('when ??? is pressed');
  });

  it('are fine as they are, and with every detail', () => {
    expect(keys(steer(), press('button1'))).toEqual([]);
    const button = press('button2', {
      buttonWords: text('Jump'),
      heldKeyPolicy: choice('HeldKeyPolicy', 'fireMultiple'),
      multipleEventPolicy: choice('MultipleEventPolicy', 'combine'),
    });
    expect(keys(steer({ speed: num(3) }), button)).toEqual([]);
  });

  it('steer the camera too, but only above zero', () => {
    const l = event('steerWithJoystick', { object: field(ID.camera) }, { speed: num(1) });
    expect(keys(l)).toEqual([]);
    const at = { kind: 'value', node: l.id, slot: 'details', param: 'speed' } as const;
    expect(rangeAt(having(l), at)).toBe('positive');
    expect(answerAt(having(l), at, 'number', '0', mint).ok).toBe(false);
    expect(answerAt(having(l), at, 'number', '1.5', mint).ok).toBe(true);
    const bare = steer();
    expect(detailsToAdd(having(bare), bare.id)).toEqual([{ name: 'speed', words: 'how fast' }]);
  });

  it('are offered by nothing until a film can run them', () => {
    const waiting = EVENTS.filter((e) => e.from.startsWith('needs:')).map((e) => e.name);
    expect(waiting).toEqual(['steerWithJoystick', 'buttonPress']);
    expect(EVENTS.filter((e) => !OFFERED_EVENTS.includes(e)).map((e) => e.name)).toEqual([
      'sceneStart',
      ...waiting,
    ]);
    for (const name of waiting) expect(catalogText()).not.toContain(name);
  });
});

describe('which button, and its words', () => {
  it('are chosen and written in the event, not worked out as it plays', () => {
    const l = press('button1', { buttonWords: text('Jump') });
    const at = { kind: 'value', node: l.id } as const;
    const button = { ...at, slot: 'args', param: 'button' } as const;
    expect(names(cascadeFor(having(l), button, mint))).toEqual(['button 1', 'button 2']);
    const words = { ...at, slot: 'details', param: 'buttonWords' } as const;
    expect(cascadeFor(having(l), words, mint).map((c) => c.ask ?? c.words)).toEqual(['text']);

    const joined: Expression = { id: mint(), kind: 'join', left: text('Ju'), right: text('mp') };
    expect(keys(press('button1', { buttonWords: joined }))).toEqual(['writtenWords']);
    expect(keys(press('button1', { buttonWords: num(1) }))).toEqual(['wrongType']);
    // A setting just added, which its menu is about to ask for.
    expect(keys(press('button1', { buttonWords: none() }))).toEqual([]);

    const either: Expression = {
      id: mint(),
      kind: 'randomItem',
      list: {
        id: mint(),
        kind: 'arrayOf',
        of: { kind: 'story', name: 'JoystickButton' },
        items: ['button1', 'button2'].map((b) => choice('JoystickButton', b)),
      },
    };
    expect(keys(event('buttonPress', { button: either }))).toEqual(['wrongHere']);
  });

  it('fit the button, counting letters as they’re read and no spaces at the ends', () => {
    const l = named('button1', '');
    const place = { kind: 'value', node: l.id, slot: 'details', param: 'buttonWords' } as const;
    const typed = (words: string) => answerAt(having(l), place, 'text', words, mint);
    expect(typed('a'.repeat(BUTTON_WORDS_LIMIT)).ok).toBe(true);
    expect(typed(`  ${'é'.repeat(BUTTON_WORDS_LIMIT)}  `).ok).toBe(true);
    expect(typed('🦊'.repeat(BUTTON_WORDS_LIMIT)).ok).toBe(true);
    expect(typed('a'.repeat(BUTTON_WORDS_LIMIT + 1))).toEqual({
      ok: false,
      reason: `Keep it to ${BUTTON_WORDS_LIMIT} characters or fewer.`,
    });
    expect(hintAt(place)).toMatch(/such as Jump/);
    expect(hintAt({ ...place, param: 'heldKeyPolicy' })).toBeNull();

    expect(keys(named('button1', 'Pick it up now'))).toEqual(['longButton']);
    expect(keys(named('button1', '   '))).toEqual([]);
  });

  it('are the first event’s to say, and the others are told', () => {
    const [silent, jump, hop, same, other] = [
      press('button1'),
      named('button1', ' Jump '),
      named('button1', 'Hop'),
      named('button1', 'Jump'),
      named('button2', 'Hop'),
    ] as const;
    const all = [silent, jump, hop, same, other];
    expect([...wordsOnButtons(all)]).toEqual([
      ['button1', 'Jump'],
      ['button2', 'Hop'],
    ]);
    const program = having(...all);
    expect(all.map((l) => neverRuns(program, l))).toEqual([
      null,
      null,
      'Button 1 already says “Jump”, so it won’t say this.',
      null,
      null,
    ]);
    // Words that don't fit are never shown, so they don't stop the next event's.
    expect([...wordsOnButtons([named('button1', 'far too many words'), hop])]).toEqual([
      ['button1', 'Hop'],
    ]);
  });
});
