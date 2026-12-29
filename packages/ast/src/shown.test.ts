/** A variable the viewer sees (`docs/spec/22-games-and-rides.md`, section 2.1). */
import { describe, expect, it } from 'vitest';
import { applyEdit, applyStep, defaultLabel, EditRefused, type EditOperation } from './edits.ts';
import { nodeId, type NodeId } from './ids.ts';
import { markAll, withoutShown } from './mark.ts';
import type { FieldDecl, Program } from './nodes.ts';
import { serializeProgram } from './serialize.ts';
import { filmIds, filmProgram, ids, sampleProgram } from './testing.ts';
import { validateProgram } from './validate.ts';
import { openProgram } from './versions.ts';
import { indexProgram } from './walk.ts';

const show = (node: NodeId, words: string | null): EditOperation => ({
  kind: 'setShown',
  label: 'Change',
  node,
  words,
});
const field = (p: Program, id: NodeId) => indexProgram(p).get(id)!.node as FieldDecl;

describe('a variable the viewer sees', () => {
  it.each([
    ['a scene’s', sampleProgram, ids.score],
    ['the film’s', filmProgram, filmIds.coins],
  ])('can be %s: its words are saved, changed and taken off, and undone', (_, make, id) => {
    const start = make();
    const on = applyEdit(start, show(id, 'Coins found'));
    expect(field(on.program, id).shown).toBe('Coins found');
    expect(validateProgram(on.program)).toEqual([]);
    expect(openProgram(JSON.parse(serializeProgram(on.program)))).toMatchObject({
      program: on.program,
    });
    const other = applyEdit(on.program, show(id, 'Coins'));
    expect(applyEdit(other.program, other.inverse).program).toEqual(on.program);
    const off = applyEdit(other.program, show(id, null));
    expect(field(off.program, id)).not.toHaveProperty('shown');
    expect(applyEdit(off.program, off.inverse).program).toEqual(other.program);
    expect(serializeProgram(applyEdit(on.program, on.inverse).program)).toBe(
      serializeProgram(start),
    );
  });

  it('keeps its words when it’s renamed', () => {
    const on = applyEdit(sampleProgram(), show(ids.score, 'Points')).program;
    const rename = { kind: 'rename', label: 'Change', node: ids.score, name: 'goals' } as const;
    expect(field(applyEdit(on, rename).program, ids.score)).toMatchObject({
      name: 'goals',
      shown: 'Points',
    });
  });

  it('is never a scene object, nor anything else', () => {
    for (const id of [ids.cat, ids.say, ids.main])
      expect(() => applyEdit(sampleProgram(), show(id, 'Points'))).toThrow(EditRefused);
    const p = sampleProgram();
    const types = p.types.map((t) => ({
      ...t,
      fields: t.fields.map((f) => (f.id === ids.cat ? { ...f, shown: 'Cat' } : f)),
    }));
    expect(validateProgram({ ...p, types }).map((x) => x.code)).toEqual(['bad_shown']);
  });

  it('has words of a length any text can have, and nothing but words', () => {
    for (const words of ['x'.repeat(10_001), 7, true, undefined])
      expect(() => applyEdit(sampleProgram(), show(ids.score, words as string))).toThrow(
        EditRefused,
      );
  });

  it('counts as a change to one made with AI', () => {
    const { program } = applyStep(markAll(sampleProgram()), [show(ids.score, 'Points')]);
    expect(field(program, ids.score).ai).toBe('changed');
  });

  it('comes off for what looks only at the story', () => {
    const start = filmProgram();
    expect(withoutShown(start)).toBe(start);
    const on = applyStep(start, [show(filmIds.coins, 'Coins'), show(filmIds.name, 'Word')]);
    expect(withoutShown(on.program)).toEqual(start);
    // Showing one that's worked out can change when that happens, so it still counts.
    const scene = applyEdit(sampleProgram(), show(ids.score, 'Points')).program;
    expect(withoutShown(scene)).toEqual(sampleProgram());
    const workedOut: Program = {
      ...scene,
      types: scene.types.map((t) => ({
        ...t,
        fields: t.fields.map((f) =>
          f.shown === undefined
            ? f
            : {
                ...f,
                initial: { id: nodeId('workd0'), kind: 'random', from: null, to: null } as never,
              },
        ),
      })),
    };
    expect(withoutShown(workedOut)).toBe(workedOut);
  });

  it('says what it does', () => {
    expect(defaultLabel(sampleProgram(), show(ids.score, 'Points'))).toBe(
      'Show score to the viewer',
    );
    expect(defaultLabel(sampleProgram(), show(ids.score, null))).toBe(
      'Stop showing score to the viewer',
    );
  });
});
