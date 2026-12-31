import {
  validateProgram,
  type Expression,
  type NodeId,
  type Program,
  type Statement,
  type TypeRef,
} from '@storystage/ast';
import { demoProduction } from '@storystage/production';
import { checkProgram } from '@storystage/story-api/program-check';
import { describe, expect, it } from 'vitest';
import type { ImportGap } from './gaps.ts';
import { variablesInReach } from './reach.ts';

// Spec 19, 5.4: Alice's variables last until the procedure ends, ours until their block does.

const id = (name: string) => name as NodeId;
let n = 0;
const next = () => id(`x${String((n += 1)).padStart(5, '0')}`);
const story = (name: string): TypeRef => ({ kind: 'story', name });
const whole = (value: number): Expression => ({ id: next(), kind: 'wholeNumber', value });
const yes = (): Expression => ({ id: next(), kind: 'boolean', value: true });
const get = (variable: string) =>
  ({ id: next(), kind: 'variableRef', variable: id(variable) }) as const;
const make = (name: string, value: Expression, type = story('WholeNumber')): Statement => ({
  id: id(name),
  kind: 'local',
  name,
  type,
  value,
});
const add = (name: string): Statement => ({
  id: next(),
  kind: 'assign',
  target: get(name),
  value: { id: next(), kind: 'arithmetic', op: 'add', left: get(name), right: whole(1) },
});
const chance = (): Expression => ({
  id: next(),
  kind: 'randomNumber',
  gives: 'WholeNumber',
  from: whole(1),
  to: whole(6),
});
const when = (then: Statement[], otherwise: Statement[] = []): Statement => ({
  id: next(),
  kind: 'if',
  condition: yes(),
  then,
  else: otherwise,
});
const inside = (kind: 'doInOrder' | 'doTogether', body: Statement[]): Statement => ({
  id: next(),
  kind,
  body,
});

const demo = demoProduction().program;
const scene = demo.types.find((t) => t.name === 'Scene1')!;
function reach(body: Statement[]) {
  const [first, ...others] = scene.methods;
  const program: Program = {
    ...demo,
    types: demo.types.map((t) =>
      t.id === scene.id ? { ...scene, methods: [{ ...first!, body }, ...others] } : t,
    ),
  };
  const gaps: ImportGap[] = [];
  const made = variablesInReach(program, next, (g) => gaps.push(g));
  const now = made.types.find((t) => t.id === scene.id)!.methods[0]!.body;
  const problems = [...validateProgram(made), ...checkProgram(made)];
  return { now, gaps, problems };
}

describe('variables made in one block and used after it', () => {
  it('makes one of plain values just before the block, and says so', () => {
    const { now, gaps, problems } = reach([when([make('score1', whole(5))]), add('score1')]);
    expect(now).toMatchObject([
      { kind: 'local', id: 'score1', value: { value: 5 } },
      { kind: 'if', then: [] },
      { kind: 'assign' },
    ]);
    expect(problems).toEqual([]);
    expect(gaps).toHaveLength(1);
    expect(gaps[0]).toMatchObject({ kind: 'block', what: 'the variable score1' });
  });

  it('gives one that’s worked out its value where Alice did', () => {
    const { now, problems } = reach([when([make('dice01', chance())]), add('dice01')]);
    expect(now).toMatchObject([
      { kind: 'local', id: 'dice01', value: { kind: 'wholeNumber', value: 0 } },
      {
        kind: 'if',
        then: [{ kind: 'assign', target: { variable: 'dice01' }, value: { kind: 'randomNumber' } }],
      },
      { kind: 'assign' },
    ]);
    expect(problems).toEqual([]);
  });

  it('starts one again each time round a loop, as Alice does', () => {
    const loop: Statement = {
      id: next(),
      kind: 'count',
      times: whole(3),
      body: [make('steps1', whole(0)), add('steps1')],
    };
    const { now, problems } = reach([loop, add('steps1')]);
    expect(now).toMatchObject([
      { kind: 'local', id: 'steps1' },
      { kind: 'count', body: [{ kind: 'assign', value: { value: 0 } }, { kind: 'assign' }] },
      { kind: 'assign' },
    ]);
    expect(problems).toEqual([]);
  });

  it('takes one no further out than it’s used, and counts them in one line', () => {
    const list: Expression = { id: next(), kind: 'arrayOf', of: story('Text'), items: [] };
    const words = { kind: 'array', of: story('Text') } as const;
    const inner = when([make('dice01', chance()), make('words1', list, words)]);
    const use = make('count1', { id: next(), kind: 'arrayLength', array: get('words1') });
    const { now, gaps, problems } = reach([when([inner, add('dice01'), use]), when([])]);
    expect(now).toMatchObject([
      {
        kind: 'if',
        then: [
          { id: 'dice01' },
          { id: 'words1' },
          { kind: 'if', then: [{ kind: 'assign' }] },
          { kind: 'assign' },
          { id: 'count1' },
        ],
      },
      { kind: 'if' },
    ]);
    expect(problems).toEqual([]);
    expect(gaps.map((g) => g.what)).toEqual(['2 variables']);
  });

  it('can take one through several blocks', () => {
    const deep = inside('doInOrder', [when([], [make('dice01', chance())])]);
    const { now, problems } = reach([deep, add('dice01')]);
    expect(now[0]).toMatchObject({ kind: 'local', id: 'dice01' });
    expect(problems).toEqual([]);
  });

  it('leaves everything else exactly as it was', () => {
    const lasts = [when([make('score1', whole(5)), add('score1')])];
    expect(reach(lasts)).toMatchObject({ now: lasts, gaps: [] });
    // Alice runs these side by side, each with variables of its own.
    const together = [inside('doTogether', [make('score1', whole(5))]), add('score1')];
    expect(reach(together)).toMatchObject({ now: together, gaps: [] });
    // Nothing it could hold before the block: it's left for the last check to report.
    const who: Statement = {
      ...(make('friend', { id: next(), kind: 'none' }) as Extract<Statement, { kind: 'local' }>),
      type: story('Biped'),
      value: {
        id: next(),
        kind: 'functionCall',
        target: { id: next(), kind: 'this' },
        callee: { kind: 'story', name: 'getVehicle' },
        args: {},
        details: {},
      },
    };
    const unknown = [when([who]), add('friend')];
    expect(reach(unknown)).toMatchObject({ now: unknown, gaps: [] });
  });
});
