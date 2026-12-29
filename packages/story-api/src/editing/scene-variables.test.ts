import { applyEdits, type Expression, type Statement } from '@storystage/ast';
import { describe, expect, it } from 'vitest';
import { checkProgram } from '../catalog/program-check.ts';
import { newAssign } from './build.ts';
import { cascadeFor, scopeAt } from './cascade.ts';
import { namesAt } from './names.ts';
import {
  addSceneVariable,
  isSceneVariable,
  removeSceneVariable,
  renameSceneVariable,
  restartSceneVariable,
  sceneVariableNameProblem,
  sceneVariablesOf,
  sceneVariableUses,
} from './scene-variables.ts';
import { ID, mint, scene } from './testing.ts';

const NUMBER = { kind: 'story', name: 'Number' } as const;
const WHOLE = { kind: 'story', name: 'WholeNumber' } as const;
const whole = (value: number): Expression => ({ id: mint(), kind: 'wholeNumber', value });

/** The scene with a new scene variable `guesses`, a whole number starting at 0. */
function withGuesses(body: Statement[] = []) {
  const program = scene(body);
  const added = addSceneVariable(program, ID.scene, 'guesses', WHOLE);
  expect(added).not.toBeNull();
  return { program: applyEdits(program, added!.edits), id: added!.id };
}

describe('scene variables (the owner’s choice of 2 Dec 2026; 7.18)', () => {
  it('are the fields with a starting value, not the objects', () => {
    const program = scene();
    expect(sceneVariablesOf(program, ID.scene).map((f) => f.name)).toEqual(['score']);
    const fields = program.types.find((t) => t.id === ID.scene)!.fields;
    expect(fields.filter((f) => !isSceneVariable(f)).map((f) => f.name)).toContain('cat');
  });

  it('adds one after the objects, starting at 0, as one step', () => {
    const { program, id } = withGuesses();
    const fields = program.types.find((t) => t.id === ID.scene)!.fields;
    expect(fields.at(-1)).toMatchObject({
      id,
      kind: 'field',
      name: 'guesses',
      type: WHOLE,
      initial: { kind: 'wholeNumber', value: 0 },
    });
    expect(checkProgram(program)).toEqual([]);
  });

  it('takes a starting value of its type, and refuses one that isn’t', () => {
    const p = scene();
    expect(addSceneVariable(p, ID.scene, 'lives', WHOLE, whole(3))).not.toBeNull();
    expect(
      addSceneVariable(p, ID.scene, 'lives', WHOLE, { id: mint(), kind: 'text', value: 'x' }),
    ).toBeNull();
    // A whole number fits a number; a list or an object isn't a scene variable's type.
    expect(addSceneVariable(p, ID.scene, 'speed', NUMBER, whole(2))).not.toBeNull();
    expect(addSceneVariable(p, ID.scene, 'pet', { kind: 'story', name: 'Biped' })).toBeNull();
  });

  it('refuses a name that’s empty, badly shaped, or taken by anything in the scene', () => {
    const p = scene();
    expect(sceneVariableNameProblem(p, ID.scene, '')).toBe('empty');
    expect(sceneVariableNameProblem(p, ID.scene, '2nd')).toBe('shape');
    expect(sceneVariableNameProblem(p, ID.scene, 'cat')).toBe('taken');
    expect(sceneVariableNameProblem(p, ID.scene, 'Score')).toBe('taken');
    expect(sceneVariableNameProblem(p, ID.scene, 'secret')).toBeNull();
    expect(addSceneVariable(p, ID.scene, 'cat', WHOLE)).toBeNull();
  });

  it('is in scope in every method of the scene, read and set as the scene’s field', () => {
    const { program, id } = withGuesses();
    const at = { kind: 'statement', parent: ID.main, slot: 'body', index: 0 } as const;
    const names = namesAt(program, at);
    expect(names.find((v) => v.name === 'guesses')).toMatchObject({ id, field: true });
    const set = newAssign(id, mint, { field: true });
    expect(set).toMatchObject({
      kind: 'assign',
      target: { kind: 'fieldRef', target: { kind: 'this' }, field: id },
    });
    // "set guesses to guesses + 1": the value's menu offers guesses, as the scene's field.
    const plus: Expression = {
      id: mint(),
      kind: 'arithmetic',
      op: 'add',
      left: { id: mint(), kind: 'none' },
      right: whole(1),
    };
    const counted = applyEdits(program, [
      {
        kind: 'insert',
        parent: ID.main,
        slot: 'body',
        index: 0,
        node: { ...set, value: plus } as Statement,
        label: '',
      },
    ]);
    const left = { kind: 'value', node: plus.id, slot: 'left' } as const;
    const guesses = cascadeFor(counted, left, mint).find((c) => c.words === 'guesses');
    expect(guesses?.value).toMatchObject({ kind: 'fieldRef', field: id });
    expect(scopeAt(counted, plus.id).some((v) => v.id === id)).toBe(true);
  });

  it('renames it, and what reads it follows', () => {
    const { program, id } = withGuesses();
    expect(renameSceneVariable(program, id, 'tries')).toEqual([
      expect.objectContaining({ kind: 'rename', node: id, name: 'tries' }),
    ]);
    expect(renameSceneVariable(program, id, 'cat')).toBeNull();
    expect(renameSceneVariable(program, ID.cat, 'kitty')).toBeNull();
  });

  it('changes what it starts as, to a value of its type only', () => {
    const { program, id } = withGuesses();
    const edits = restartSceneVariable(program, id, whole(5))!;
    const after = applyEdits(program, edits);
    expect(sceneVariablesOf(after, ID.scene).at(-1)?.initial).toMatchObject({ value: 5 });
    expect(
      restartSceneVariable(program, id, { id: mint(), kind: 'boolean', value: true }),
    ).toBeNull();
  });

  it('removes it, but not while the code uses it, saying where', () => {
    const { program, id } = withGuesses();
    const removed = removeSceneVariable(program, id);
    expect(removed && 'edits' in removed && applyEdits(program, removed.edits)).toBeTruthy();
    const set = { ...newAssign(id, mint, { field: true }), value: whole(1) } as Statement;
    const using = applyEdits(program, [
      { kind: 'insert', parent: ID.main, slot: 'body', index: 0, node: set, label: '' },
    ]);
    const refused = removeSceneVariable(using, id);
    expect(refused).toEqual({ usedBy: sceneVariableUses(using, id) });
    expect(sceneVariableUses(using, id)).toHaveLength(1);
    expect(removeSceneVariable(program, ID.cat)).toBeNull();
  });
});
