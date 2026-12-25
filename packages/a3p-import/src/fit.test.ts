import {
  EditSession,
  validateProgram,
  type NodeId,
  type Program,
  type Statement,
} from '@storystage/ast';
import { demoProduction } from '@storystage/production';
import { checkProgram } from '@storystage/story-api/program-check';
import { describe, expect, it } from 'vitest';
import { fitProgram } from './fit.ts';
import type { ImportGap } from './gaps.ts';

// Spec 19, 5.4: what the import's own rules miss still never loses the world, or stops Blocks.

const id = (name: string) => name as NodeId;
const type = demoProduction().program.types.find((t) => t.name === 'Scene1')!;
const penguin = () => ({
  id: id('target01'),
  kind: 'fieldRef' as const,
  target: { id: id('self0001'), kind: 'this' as const },
  field: type.fields.find((f) => f.name === 'penguin')!.id,
});
const say = (name: string, words?: string): Statement => ({
  id: id(name),
  kind: 'call',
  target: { ...penguin(), id: id(`${name}t`), target: { id: id(`${name}s`), kind: 'this' } },
  callee: { kind: 'story', name: 'say' },
  args: words ? { text: { id: id(`${name}w`), kind: 'text', value: words } } : {},
  details: {},
});
const whole = (name: string, value: number) =>
  ({ id: id(name), kind: 'wholeNumber', value }) as const;
const use = (name: string, variable: string) =>
  ({ id: id(name), kind: 'variableRef', variable: id(variable) }) as const;

function fit(body: Statement[]) {
  const [first, ...others] = type.methods;
  const program: Program = {
    ...demoProduction().program,
    types: demoProduction().program.types.map((t) =>
      t.id === type.id ? { ...type, methods: [{ ...first!, body }, ...others] } : t,
    ),
  };
  const gaps: ImportGap[] = [];
  let n = 0;
  const fitted = fitProgram(
    program,
    () => id(`note${(n += 1)}xyz`),
    (g) => gaps.push(g),
  );
  const made = fitted.types.find((t) => t.id === type.id)!.methods[0]!.body;
  return { program, fitted, body: made, gaps };
}

describe('the last check on an imported program', () => {
  it('leaves a program that fits as it was', () => {
    const { program, fitted, gaps } = fit([say('sayhello', 'Hello')]);
    expect(fitted).toBe(program);
    expect(gaps).toEqual([]);
  });

  it('puts a note where a block can’t hold what’s in it, and keeps what’s round it', () => {
    const { body, gaps, fitted } = fit([
      {
        id: id('together'),
        kind: 'doTogether',
        body: [
          {
            id: id('count001'),
            kind: 'count',
            times: { id: id('three001'), kind: 'number', value: 3 },
            body: [say('sayhop01', 'Hop')],
            enabled: false,
          },
          say('sayhello', 'Hello'),
        ],
      },
    ]);
    expect(body).toMatchObject([
      {
        kind: 'doTogether',
        body: [
          {
            kind: 'comment',
            text: 'In Alice: a count loop. StoryStage’s block can’t hold what’s in it. The block inside it comes next, switched off.',
            enabled: false,
          },
          { kind: 'doInOrder', enabled: false, body: [{ kind: 'call', id: 'sayhop01' }] },
          { kind: 'call' },
        ],
      },
    ]);
    expect(gaps).toEqual([
      {
        kind: 'block',
        what: 'a count loop',
        where: 'Scene1.myFirstMethod',
        why: 'StoryStage’s block can’t hold what’s in it, so a note takes its place. The block inside it comes after the note, switched off.',
      },
    ]);
    expect(checkProgram(fitted)).toEqual([]);
  });

  it('follows a variable that goes to everything that used it', () => {
    const { body, gaps, fitted } = fit([
      {
        id: id('score001'),
        kind: 'local',
        name: 'bestScore',
        type: { kind: 'story', name: 'WholeNumber' },
        value: { id: id('words001'), kind: 'text', value: 'ten' },
      },
      {
        id: id('assign01'),
        kind: 'assign',
        target: use('use00001', 'score001'),
        value: whole('two00001', 2),
      },
      { ...say('sayscore'), args: { text: use('use00002', 'score001') } } as Statement,
      say('sayhello', 'Hello'),
    ]);
    expect(body.map((s) => s.kind)).toEqual(['comment', 'comment', 'comment', 'call']);
    expect(gaps.map((g) => g.what).sort()).toEqual([
      'giving a variable a value',
      'penguin say',
      'the variable best score',
    ]);
    expect(validateProgram(fitted)).toEqual([]);
  });

  // One value left out had every edit refused: "This block needs text. Fill that in."
  it('gives a block an empty value where one was left out, so the film can be edited', () => {
    const inner = say('sayinner');
    const { program, fitted, body, gaps } = fit([
      say('sayhello'),
      { id: id('together'), kind: 'doTogether', body: [inner] },
    ]);
    expect(checkProgram(program)).toHaveLength(2);
    expect(checkProgram(fitted)).toEqual([]);
    expect(body).toMatchObject([
      { kind: 'call', args: { text: { kind: 'none' } } },
      { kind: 'doTogether', body: [{ kind: 'call', args: { text: { kind: 'none' } } }] },
    ]);
    expect(gaps).toEqual([]);
    const session = new EditSession(fitted, { check: (p) => checkProgram(p) });
    const note = { id: id('newnote1'), kind: 'comment', text: 'Hello' } as const;
    const place = { parent: type.methods[0]!.id, slot: 'body', index: 0 } as const;
    expect(
      session.apply([{ kind: 'insert', label: 'note', node: note, ...place }], 'note', 'x'),
    ).toEqual({ ok: true });
  });
});
