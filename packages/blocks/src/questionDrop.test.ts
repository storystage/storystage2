import {
  walk,
  type Expression,
  type ListenerDecl,
  type MethodDecl,
  type Program,
} from '@storystage/ast';
import { sampleProgram } from '@storystage/ast/testing';
import { valuePlacesIn } from '@storystage/story-api/editing';
import * as Blockly from 'blockly/core';
import { beforeAll, describe, expect, it } from 'vitest';
import { defineBlocks } from './definitions.ts';
import { blockStateOf, expressionOf, toBlocks } from './mapping.ts';
import { inputOfPlace, missedQuestion, questionFits } from './questionDrop.ts';

beforeAll(() => defineBlocks());

const owners = (p: Program): (MethodDecl | ListenerDecl)[] =>
  p.types.flatMap((t) => [...t.methods, ...t.listeners]);

describe('a question dragged in Blocks (the owner’s choice of 30 Nov; spec 14, 3i.4)', () => {
  const program = sampleProgram();

  it('finds the input for every value a question could take the place of, values in values too', () => {
    let places = 0;
    for (const owner of owners(program)) {
      const ws = new Blockly.Workspace();
      Blockly.serialization.workspaces.load(toBlocks(program, owner), ws);
      for (const place of valuePlacesIn(program, owner.id)) {
        places++;
        const input = ws.getBlockById(place.node)?.getInput(inputOfPlace(place));
        expect(input?.connection, `${place.node} ${place.slot} ${place.param ?? ''}`).toBeTruthy();
        expect(input!.connection!.type).toBe(Blockly.ConnectionType.INPUT_VALUE);
      }
      ws.dispose();
    }
    // The sample has values inside values, lists' items and details among them.
    expect(places).toBeGreaterThan(20);
  });

  it('reads a palette block back as the question it is', () => {
    for (const owner of owners(program))
      for (const s of owner.body)
        if (s.kind === 'local')
          expect(expressionOf(blockStateOf(program, s.value))).toEqual(s.value);
  });

  it('checks a palette question with the program’s own ids, as a drop gives it', () => {
    // The palette's blocks have short ids of their own ("pal11"), which no program may hold.
    let n = 0;
    const short = <T>(node: T): T =>
      JSON.parse(JSON.stringify(node), (k, v) => (k === 'id' ? `pal${++n}` : v));
    let checked = 0;
    for (const owner of owners(program))
      for (const s of owner.body)
        walk(s, (node) => {
          if (node.kind !== 'functionCall') return;
          // A copy of a question the method already holds fits at least where that one is.
          const question = short(node as Expression);
          const fits = questionFits(program, owner.id, blockStateOf(program, question));
          expect(fits.length, (question as { callee: unknown }).callee as string).toBeGreaterThan(
            0,
          );
          checked++;
        });
    expect(checked).toBeGreaterThan(0);
  });

  it('says a question goes into a value, or that no value here can take it', () => {
    expect(missedQuestion(3)).toBe(
      'A question goes into a value: drop it on one of the marked values.',
    );
    expect(missedQuestion(0)).toBe(
      'A question goes into a value, and no value here can take this one.',
    );
  });
});
