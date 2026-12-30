/** The film's own variables (`docs/spec/01-ast.md`, section 1.1; spec 22, section 2). */
import { describe, expect, it } from 'vitest';
import { applyEdit, EditRefused, type EditOperation } from './edits.ts';
import { filmValues, fitsFilm } from './film-variables.ts';
import { nodeId, type NodeId } from './ids.ts';
import { aiChanges, markAll, withoutMarks } from './mark.ts';
import type { Expression, FieldDecl, Program, Statement } from './nodes.ts';
import { serializeProgram } from './serialize.ts';
import { filmIds, filmProgram, ids, sampleProgram } from './testing.ts';
import { programText } from './text.ts';
import { validateProgram } from './validate.ts';
import { openProgram } from './versions.ts';
import { indexProgram, walkProgram } from './walk.ts';

const label = 'Change';
let made = 0;
const newId = () => nodeId(`new${(made++).toString(36).padStart(4, '0')}`);
const number = (value: number): Expression => ({ id: newId(), kind: 'number', value });
const text = (value: string): Expression => ({ id: newId(), kind: 'text', value });
const film = (field: NodeId): Expression => ({ id: newId(), kind: 'filmRef', field });
const variable = (type: string, initial: Expression | null, name = 'lives'): FieldDecl => ({
  id: newId(),
  kind: 'field',
  name,
  type: { kind: 'story', name: type },
  initial,
});
const declare = (node: FieldDecl, index = 0): EditOperation => ({
  kind: 'declare',
  label,
  parent: null,
  index,
  node,
});

const code = (program: Program, edit: EditOperation) => {
  try {
    applyEdit(program, edit);
    return null;
  } catch (e) {
    if (e instanceof EditRefused) return e.code;
    throw e;
  }
};
const problems = (p: Program) => validateProgram(p).map((x) => x.code);

describe('a film variable', () => {
  it('is in the program, and is read and set without a target', () => {
    const p = filmProgram();
    expect(problems(p)).toEqual([]);
    expect(openProgram(JSON.parse(serializeProgram(p)))).toMatchObject({
      program: { variables: [{ name: 'coins' }, { name: 'word' }, { name: 'found' }] },
    });
    const seen: string[] = [];
    walkProgram(p, (n) => seen.push(n.id));
    for (const id of [filmIds.coins, filmIds.name, filmIds.found]) expect(seen).toContain(id);
    expect(indexProgram(p).get(filmIds.name)).toMatchObject({
      parent: null,
      slot: 'variables',
      key: 1,
    });
  });

  it('is declared, renamed, given another start and removed, and undo gives the same bytes', () => {
    const start = sampleProgram();
    const lives = variable('Number', number(3));
    const edits: EditOperation[] = [
      declare(lives),
      { kind: 'rename', label, node: lives.id, name: 'goes' },
      { kind: 'setArgument', label, node: lives.id, slot: 'initial', value: number(5) },
      { kind: 'remove', label, node: lives.id },
    ];
    const states = [serializeProgram(start)];
    const inverses: EditOperation[] = [];
    let p = start;
    for (const edit of edits) {
      const step = applyEdit(p, edit);
      p = step.program;
      inverses.push(step.inverse);
      states.push(serializeProgram(p));
    }
    // With the last one gone there's no list, so a film without any is as it always was.
    expect(p).not.toHaveProperty('variables');
    expect(states.at(-1)).toBe(states[0]);
    for (const inverse of inverses.reverse()) {
      expect(serializeProgram(p)).toBe(states.pop());
      p = applyEdit(p, inverse).program;
    }
    expect(serializeProgram(p)).toBe(states[0]);
  });

  it('can’t be removed while something uses it', () => {
    const remove = (node: NodeId): EditOperation => ({ kind: 'remove', label, node });
    expect(code(filmProgram(), remove(filmIds.coins))).not.toBeNull();
    expect(code(filmProgram(), remove(filmIds.found))).toBeNull();
  });

  it('holds a number, words, or yes or no, and starts with one written value', () => {
    const whole = (value: number): Expression => ({ id: newId(), kind: 'wholeNumber', value });
    const yes: Expression = { id: newId(), kind: 'boolean', value: true };
    const sum: Expression = {
      id: newId(),
      kind: 'arithmetic',
      op: 'add',
      left: number(1),
      right: number(2),
    };
    const good = [
      variable('Number', number(1.5)),
      variable('Number', whole(1)),
      variable('WholeNumber', whole(1)),
      variable('Text', text('')),
      variable('Boolean', yes),
    ];
    const bad = [
      variable('WholeNumber', number(1.5)),
      variable('Text', whole(1)),
      variable('Boolean', text('true')),
      variable('Number', sum),
      variable('Number', film(filmIds.coins)),
      variable('Number', null),
      variable('Quadruped', null),
      variable('toString', number(1)),
      {
        ...variable('Text', text('a')),
        type: { kind: 'array', of: { kind: 'story', name: 'Text' } },
      },
      { ...variable('Text', text('a')), type: { kind: 'user', type: ids.scene } },
    ] as const;
    for (const v of good) {
      expect(fitsFilm(v), v.type.kind).toBe(true);
      expect(code(filmProgram(), declare(v))).toBeNull();
    }
    for (const v of bad) {
      expect(fitsFilm(v)).toBe(false);
      expect(problems({ ...filmProgram(), variables: [v] })).toContain('bad_variable');
      expect(code(filmProgram(), declare(v))).toBe('would_break');
    }
    const start = (value: Expression): EditOperation => ({
      kind: 'setArgument',
      label,
      node: filmIds.coins,
      slot: 'initial',
      value,
    });
    expect(code(filmProgram(), start(whole(9)))).toBeNull();
    expect(code(filmProgram(), start(sum))).toBe('would_break');
    // Its type and its start change together, in one step, or not at all.
    const retyped: EditOperation = {
      kind: 'retype',
      label,
      node: filmIds.coins,
      type: { kind: 'story', name: 'Text' },
    };
    expect(code(filmProgram(), retyped)).toBe('would_break');
  });

  it('is never taken for a scene’s variable, nor a scene’s for one', () => {
    const using = (value: Expression): EditOperation => ({
      kind: 'insert',
      label,
      parent: ids.main,
      slot: 'body',
      index: 0,
      node: { id: newId(), kind: 'assign', target: value, value: number(1) } as Statement,
    });
    const target: Expression = { id: newId(), kind: 'this' };
    expect(code(filmProgram(), using(film(filmIds.coins)))).toBeNull();
    expect(code(filmProgram(), using(film(ids.score)))).toBe('would_break');
    expect(code(filmProgram(), using(film(nodeId('nosuch'))))).toBe('would_break');
    expect(
      code(filmProgram(), using({ id: newId(), kind: 'fieldRef', target, field: filmIds.coins })),
    ).toBe('would_break');
  });

  it('has a name of its own among the film’s, and the program no empty list of them', () => {
    expect(code(filmProgram(), declare(variable('Text', text(''), 'coins')))).not.toBeNull();
    expect(problems({ ...sampleProgram(), variables: [] })).toEqual(['shape']);
  });

  it('is marked "made with AI", and says so once its start is changed', () => {
    const p = markAll(filmProgram());
    expect(p.variables!.map((v) => v.ai)).toEqual(['made', 'made', 'made']);
    expect(serializeProgram(withoutMarks(p))).toBe(serializeProgram(withoutMarks(filmProgram())));
    const edit: EditOperation = {
      kind: 'setArgument',
      label,
      node: filmIds.name,
      slot: 'initial',
      value: text('goodbye'),
    };
    const after = applyEdit(p, edit).program;
    expect(aiChanges(p, after, [edit])).toMatchObject([{ node: filmIds.name, ai: 'changed' }]);
  });

  it('is in the text as a class of its own', () => {
    const { text: words, spans } = programText(filmProgram());
    expect(words).toContain(`class Film:
    coins: WholeNumber = 0
    word: Text = "hello"
    found: Boolean = False

class Scene1(Scene):`);
    expect(words).toContain('Film.coins = Film.coins + 1');
    const span = spans.find((s) => s.node === filmIds.name)!;
    expect(words.slice(span.start, span.end)).toBe('word: Text = "hello"');
    expect(programText(sampleProgram()).text).not.toContain('Film');
  });
});

describe('filmValues', () => {
  const p = filmProgram();
  it('gives each variable’s start', () => {
    expect(filmValues(p)).toEqual({
      [filmIds.coins]: 0,
      [filmIds.name]: 'hello',
      [filmIds.found]: false,
    });
    expect(filmValues(sampleProgram())).toEqual({});
  });

  it('keeps what’s held, but not another kind of value, nor one for something else', () => {
    const held = {
      [filmIds.coins]: 4,
      [filmIds.name]: 7,
      [filmIds.found]: true,
      [ids.score]: 9,
      toString: 'x',
    };
    expect(filmValues(p, held)).toEqual({
      [filmIds.coins]: 4,
      [filmIds.name]: 'hello',
      [filmIds.found]: true,
    });
    for (const coins of [NaN, Infinity, null, [1], { value: 1 }, 0.5])
      expect(filmValues(p, { [filmIds.coins]: coins })[filmIds.coins]).toBe(0);
  });

  it('keeps part of one for a Number, but not for a WholeNumber', () => {
    const half = (name: string) => {
      const type = { kind: 'story', name } as const;
      const variables = p.variables!.map((v) => (v.id === filmIds.coins ? { ...v, type } : v));
      return filmValues({ ...p, variables }, { [filmIds.coins]: 0.5 })[filmIds.coins];
    };
    expect(half('Number')).toBe(0.5);
    expect(half('WholeNumber')).toBe(0);
  });
});
