import {
  applyEdits,
  type EditOperation,
  type Expression,
  type FieldDecl,
  type NodeId,
  type Program,
  type Statement,
} from '@storystage/ast';
import { filmIds, filmProgram, ids } from '@storystage/ast/testing';
import { describe, expect, it } from 'vitest';
import { checkProgram } from '../catalog/program-check.ts';
import { newAssign } from './build.ts';
import { cascadeFor, scopeAt, variableValue } from './cascade.ts';
import { canDrop } from './drop.ts';
import {
  addFilmVariable,
  canShow,
  filmVariableNameProblem,
  filmVariablesOf,
  isFilmVariableName,
  notSavedWords,
  showVariable,
  shownProblem,
  shownProblemWords,
  viewerWords,
} from './film-variables.ts';
import { freshName, namesAt } from './names.ts';
import { addParameter, parameterNameProblem, PARAMETER_TYPES } from './parameters.ts';
import {
  addSceneVariable,
  removeSceneVariable,
  renameSceneVariable,
  restartSceneVariable,
  sceneVariableNameProblem,
  sceneVariableUses,
} from './scene-variables.ts';
import { ID, mint, scene } from './testing.ts';

const type = (name: string) => ({ kind: 'story', name }) as const;
const WHOLE = type('WholeNumber');
const TEXT = type('Text');
const whole = (value: number): Expression => ({ id: mint(), kind: 'wholeNumber', value });

/** The scene, with `coins` for the whole film. */
function withCoins(body: Statement[] = []) {
  const program = scene(body);
  const added = addFilmVariable(program, 'coins', WHOLE)!;
  return { program: applyEdits(program, added.edits), id: added.id };
}
const variable = (p: Program, id: NodeId) => filmVariablesOf(p).find((v) => v.id === id)!;
const label = (edits: readonly EditOperation[] | null) => edits?.map((e) => e.label);

it('says why a variable isn’t saved for later, for a number and for yes or no (section 3.1)', () => {
  const { program, id } = withCoins();
  const coins = variable(program, id);
  const key: FieldDecl = { ...coins, type: type('Boolean') };
  const reasons = ['typed', 'usedElsewhere', 'notWritten', 'unknown'] as const;
  const lines = reasons.map((why) => notSavedWords(why, coins));
  expect(new Set(lines).size).toBe(4);
  for (const line of lines)
    expect(line).toMatch(/^When a viewer carries on later, this goes back to its starting value/);
  expect(notSavedWords('usedElsewhere', coins)).toMatch(/doesn’t save its numbers\.$/);
  expect(notSavedWords('usedElsewhere', key)).toMatch(/doesn’t save its yes or no answers\.$/);
});

describe('the film’s variables (27.1; spec 22, section 2)', () => {
  it('adds one after the others, starting at 0, as one step', () => {
    const { program, id } = withCoins();
    expect(program.variables).toMatchObject([
      { id, kind: 'field', name: 'coins', type: WHOLE, initial: { kind: 'wholeNumber', value: 0 } },
    ]);
    const more = addFilmVariable(program, 'lives', WHOLE, whole(3))!;
    expect(label(more.edits)).toEqual(['Add film variable lives']);
    const both = applyEdits(program, more.edits);
    expect(filmVariablesOf(both).map((v) => v.name)).toEqual(['coins', 'lives']);
    expect(checkProgram(both)).toEqual([]);
  });

  it('takes only a number, words, or true or false, and one written value to start with', () => {
    const p = scene();
    for (const t of PARAMETER_TYPES) expect(addFilmVariable(p, 'thing', t)).not.toBeNull();
    expect(addFilmVariable(p, 'pet', type('Biped'))).toBeNull();
    expect(addFilmVariable(p, 'list', { kind: 'array', of: WHOLE })).toBeNull();
    const words: Expression = { id: mint(), kind: 'text', value: 'x' };
    expect(addFilmVariable(p, 'lives', WHOLE, words)).toBeNull();
    const chance: Expression = {
      id: mint(),
      kind: 'randomNumber',
      gives: 'WholeNumber',
      from: whole(1),
      to: whole(6),
    };
    expect(addFilmVariable(p, 'lives', WHOLE, chance)).toBeNull();
  });

  it('is renamed, restarted and removed as a scene’s is, and not removed while it’s used', () => {
    const { program, id } = withCoins();
    const renamed = renameSceneVariable(program, id, 'gems');
    expect(label(renamed)).toEqual(['Rename film variable coins to gems']);
    expect(variable(applyEdits(program, renamed!), id).name).toBe('gems');
    const restarted = applyEdits(program, restartSceneVariable(program, id, whole(5))!);
    expect(variable(restarted, id).initial).toMatchObject({ value: 5 });
    const gone = removeSceneVariable(program, id)!;
    if (!('edits' in gone)) throw new Error('in use');
    expect(label(gone.edits)).toEqual(['Remove film variable coins']);
    expect(filmVariablesOf(applyEdits(program, gone.edits))).toEqual([]);

    // Its uses are found in any scene, whether it's read or set.
    const used = filmProgram();
    const uses = sceneVariableUses(used, filmIds.coins);
    expect(uses).toHaveLength(2);
    expect(removeSceneVariable(used, filmIds.coins)).toEqual({ usedBy: uses });
  });
});

describe('names, across the film and its scenes (S6 and S7, 28 Dec 2026)', () => {
  it('refuses a film variable any name a scene or a class uses, whatever its capitals', () => {
    const p = scene();
    for (const name of ['cat', 'Cat', 'score', 'myFirstMethod'])
      expect(filmVariableNameProblem(p, name), name).toBe('taken');
    // The names inside the code too, in S2's sample: an input, a loop's item and a variable.
    const sample = filmProgram();
    for (const name of ['height', 'item', 'x', 'WORD'])
      expect(filmVariableNameProblem(sample, name), name).toBe('taken');
    expect(filmVariableNameProblem(sample, 'gems')).toBeNull();
    expect(filmVariableNameProblem(p, '')).toBe('empty');
    expect(filmVariableNameProblem(p, 'two words')).toBe('shape');
    expect(addFilmVariable(p, 'Cat', WHOLE)).toBeNull();
  });

  it('refuses a scene variable or an input a film variable’s name', () => {
    const { program, id } = withCoins();
    expect(sceneVariableNameProblem(program, ID.scene, 'Coins')).toBe('taken');
    expect(addSceneVariable(program, ID.scene, 'coins', WHOLE)).toBeNull();
    const sample = filmProgram();
    expect(parameterNameProblem(sample, ids.hop, 'coins')).toBe('taken');
    expect(addParameter(sample, ids.hop, 'Coins', WHOLE)).toBeNull();
    // What S5 asks of a new method's name.
    expect(isFilmVariableName(program, 'COINS')).toBe(true);
    expect(isFilmVariableName(program, 'score')).toBe(false);
    // Its own, with other capitals, is only a rename.
    expect(filmVariableNameProblem(program, 'Coins', id)).toBeNull();
    expect(renameSceneVariable(program, id, 'Coins')).toHaveLength(1);
    expect(renameSceneVariable(program, id, 'score')).toBeNull();
  });

  it('gives a new loop’s item a name that no variable has, whatever its capitals', () => {
    expect(freshName('item', ['Item', 'item2'])).toBe('item3');
  });
});

describe('film variables in the menus', () => {
  it('are offered after the scene’s own, and are the film’s where they’re read', () => {
    const { program, id } = withCoins();
    expect(scopeAt(program, ID.move).map((v) => v.name)).toEqual(['score', 'coins']);
    const amount = { kind: 'value', node: ID.move, slot: 'args', param: 'amount' } as const;
    const coins = cascadeFor(program, amount, mint).find((c) => c.words === 'coins')!;
    expect(coins.value).toMatchObject({ kind: 'filmRef', field: id });
    const value = { ...coins.value!, id: mint() } as Expression;
    const changed = applyEdits(program, [
      { kind: 'setArgument', label: '', node: ID.move, slot: 'args', param: 'amount', value },
    ]);
    expect(checkProgram(changed)).toEqual([]);
    // Words don't fit a distance, so a film variable of words isn't there.
    const word = applyEdits(program, addFilmVariable(program, 'password', TEXT)!.edits);
    expect(cascadeFor(word, amount, mint).map((c) => c.words)).not.toContain('password');
    expect(canDrop(program, amount, value)).toEqual(expect.objectContaining({ ok: true }));
  });

  it('are offered to set, and asked for a value of their type', () => {
    const { program, id } = withCoins();
    const at = { parent: ID.main, slot: 'body', index: 0 } as const;
    const held = namesAt(program, { kind: 'statement', ...at }).find((v) => v.id === id)!;
    expect(held).toMatchObject({ film: true, assignable: true });
    const set = newAssign(id, mint, held);
    expect(set).toMatchObject({ target: { kind: 'filmRef', field: id }, value: { kind: 'none' } });
    const p = applyEdits(program, [{ kind: 'insert', label: '', ...at, node: set }]);
    expect(checkProgram(p)).toEqual([]);
    const offered = cascadeFor(p, { kind: 'value', node: set.id, slot: 'value' }, mint);
    expect(offered.map((c) => c.words)).toContain('coins');
    expect(offered.map((c) => c.words)).toContain('Other whole number…');
  });

  it('keep an answer from "ask to choose", so a comparison offers the choices', () => {
    const start = scene();
    const added = addFilmVariable(start, 'way', TEXT)!;
    const read = () => variableValue({ id: added.id, film: true }, mint);
    const text = (value: string): Expression => ({ id: mint(), kind: 'text', value });
    const ask: Expression = {
      id: mint(),
      kind: 'functionCall',
      target: { id: mint(), kind: 'this' },
      callee: { kind: 'story', name: 'getChoiceFromUser' },
      args: {
        message: text('Which way?'),
        choices: { id: mint(), kind: 'arrayOf', of: TEXT, items: [text('left'), text('right')] },
      },
      details: {},
    };
    const compare: Expression = {
      id: mint(),
      kind: 'compare',
      op: 'equal',
      left: read(),
      right: { id: mint(), kind: 'none' },
    };
    const body: Statement[] = [
      { id: mint(), kind: 'assign', target: read(), value: ask },
      { id: mint(), kind: 'if', condition: compare, then: [], else: [] },
    ];
    const p = applyEdits(start, [
      ...added.edits,
      ...body.map((node, i): EditOperation => ({
        kind: 'insert',
        label: '',
        parent: ID.main,
        slot: 'body',
        index: i,
        node,
      })),
    ]);
    const offered = cascadeFor(p, { kind: 'value', node: compare.id, slot: 'right' }, mint);
    expect(offered.map((c) => c.words)).toEqual(expect.arrayContaining(['left', 'right']));
  });
});

describe('a score the viewer sees (spec 22, section 2.1)', () => {
  it('has words made from its name until somebody writes others', () => {
    for (const [name, words] of [
      ['hasKey', 'Has key'],
      ['coins', 'Coins'],
      ['HP', 'HP'],
      ['player1_HP', 'Player 1 HP'],
      ['myHPLeft', 'My HP left'],
      ['times_tried', 'Times tried'],
      ['éclairsEaten', 'Éclairs eaten'],
      ['x', 'X'],
      ['level2', 'Level 2'],
    ] as const)
      expect(viewerWords(name), name).toBe(words);
  });

  it('is shown, reworded and hidden, for a scene’s variable and the film’s', () => {
    const { program, id } = withCoins();
    for (const [of, name] of [
      [id, 'coins'],
      [ID.score, 'score'],
    ] as const) {
      const on = showVariable(program, of, ' Coins found ')!;
      expect(on).toMatchObject([{ kind: 'setShown', node: of, words: 'Coins found' }]);
      expect(label(on)).toEqual([`Show ${name} to the viewer`]);
      const shown = applyEdits(program, on);
      expect(checkProgram(shown)).toEqual([]);
      expect(showVariable(shown, of, 'Coins found')).toEqual([]);
      expect(label(showVariable(shown, of, 'Coins'))).toEqual([
        `Change the words the viewer sees for ${name}`,
      ]);
      expect(label(showVariable(shown, of, null))).toEqual([`Stop showing ${name} to the viewer`]);
    }
  });

  it('refuses blank or long words, in the check’s own words', () => {
    const { program, id } = withCoins();
    expect(shownProblem('Coins found so far, all told')).toBeNull();
    expect(shownProblem('  ')).toBe('empty');
    expect(shownProblem('x'.repeat(31))).toBe('long');
    expect(shownProblem('é'.repeat(30))).toBeNull();
    expect(showVariable(program, id, ' ')).toBeNull();
    expect(shownProblemWords('long', 'coins')).toBe(
      'The words the viewer sees for coins can have 30 letters and spaces at most. Make them shorter.',
    );
  });

  it('can have a name whose own words are too long to show, which says why', () => {
    // A name has room for 60 letters, and the viewer's line for 30, so whoever fills the words in
    // from the name asks `shownProblem` before showing them.
    const { program, id } = withCoins();
    const name = 'coinsThePirateHasFoundInTheCave';
    expect(filmVariableNameProblem(program, name)).toBeNull();
    const words = viewerWords(name);
    expect(words).toBe('Coins the pirate has found in the cave');
    expect(shownProblem(words)).toBe('long');
    expect(showVariable(program, id, words)).toBeNull();
  });

  it('is never an object, a list, or one of a class’s own', () => {
    const { program } = withCoins();
    expect(canShow(program, ID.cat)).toBe(false);
    expect(showVariable(program, ID.cat, 'Cat')).toBeNull();
    const lives = { id: mint(), kind: 'field', name: 'lives', type: WHOLE, initial: whole(3) };
    const cls = {
      id: mint(),
      kind: 'type',
      name: 'Pirate',
      extends: type('Biped'),
      fields: [lives as FieldDecl],
      methods: [],
      listeners: [],
    } as const;
    const p: Program = { ...program, types: [...program.types, cls] };
    expect(canShow(p, lives.id)).toBe(false);
    const shown = (program: Program, field: NodeId, words: string): Program => ({
      ...program,
      types: program.types.map((t) => ({
        ...t,
        fields: t.fields.map((f) => (f.id === field ? { ...f, shown: words } : f)),
      })),
    });
    const keys = (q: Program) => checkProgram(q).map((x) => x.key);
    expect(keys(p)).toEqual([]);
    expect(keys(shown(p, lives.id, 'Lives'))).toEqual(['cantShow']);
    expect(keys(shown(p, ID.score, ' '))).toEqual(['emptyShown']);
    expect(keys(shown(p, ID.score, 'x'.repeat(31)))).toEqual(['longShown']);
    expect(keys(shown(p, ID.score, 'Score'))).toEqual([]);
  });
});
