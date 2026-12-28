import { describe, expect, it } from 'vitest';
import type { Expression, NodeId, Statement } from '@storystage/ast';
import {
  ProductionSession,
  exampleProduction,
  sceneId,
  type Production,
} from '@storystage/production';
import { checkProgram } from '@storystage/story-api/program-check';
import { mismatch, type PlanStep } from './plans.ts';
import { stepsDone } from './progress.ts';
import { PrompterRunner } from './runner.ts';
import { chainOf, holderOf, stepBefore } from './shape.ts';
import type { Json, JsonObject } from './transport.ts';

const moving = [
  { name: 'direction', value: 'forward' },
  { name: 'amount', value: '1' },
];
const step = (s: Partial<PlanStep> = {}): PlanStep => ({
  words: 'The penguin moves.',
  kind: 'do',
  actor: 'penguin',
  action: 'move',
  target: '',
  details: moving,
  line: '',
  sketch: '',
  together: false,
  repeat: 1,
  holds: 0,
  why: 'To go.',
  ...s,
});
const no = { name: 'is', value: 'false' };
const iff = (holds: number, s: Partial<PlanStep> = {}) =>
  step({ words: 'If?', kind: 'if', action: 'isFacing', target: 'fox', details: [], holds, ...s });
const elseIf = (holds: number, s: Partial<PlanStep> = {}) =>
  iff(holds, { words: 'Otherwise, if?', kind: 'otherwise', action: 'isBehind', ...s });
const otherwise = (holds: number) =>
  iff(holds, { words: 'Otherwise:', kind: 'otherwise', actor: '', action: '', target: '' });

/** 1 If facing, 2 a, 3 b; 4 Otherwise if not behind, 5 c; 6 Otherwise, 7 d; 8 e */
const chain = [
  iff(2),
  step(),
  step({ actor: 'fox', together: true }),
  elseIf(1, { details: [no] }),
  step(),
  otherwise(1),
  step({ actor: 'fox' }),
  step(),
];

function setUp(steps: PlanStep[]) {
  const session = new ProductionSession<string>(exampleProduction(), {
    check: (p) => checkProgram(p),
  });
  const runner = new PrompterRunner({
    session,
    source: 'prompter',
    scene: () => sceneId('s2'),
    backstageClass: () => null,
  });
  runner.begin('go', { agreedPlan: { plan: 'p1', frame: null, steps } as unknown as Json });
  const run = (name: string, input: object) =>
    runner.run(name as never, input as unknown as JsonObject);
  const at = { method: 'myFirstMethod', position: 'end', narration: 'A block.' };
  const move = (plan_step: number, parent_block = '', target = 'penguin') =>
    run('insert_statement', {
      ...at,
      target,
      procedure: 'move',
      arguments: moving,
      plan_step,
      ...(parent_block ? { parent_block } : {}),
    });
  const ask = (plan_step: number, parent_block = '', condition: object = {}, kind = 'if') =>
    run('insert_control', {
      ...at,
      kind,
      condition: {
        target: 'penguin',
        function: 'isFacing',
        arguments: [{ name: 'other', value: 'fox' }],
        ...condition,
      },
      plan_step,
      ...(parent_block ? { parent_block } : {}),
    });
  const scene = () => session.program().types.find((t) => t.name === 'Scene2')!;
  return { session, runner, run, move, ask, scene };
}
type Built = { readonly ok: boolean; readonly ids?: Record<string, string> };
const id = (r: Built, name = 'block') => (r.ok && r.ids?.[name]) || '';

/** Builds the whole chain as an agreed plan. */
function build() {
  const t = setUp(chain);
  const first = t.ask(1);
  const group = t.run('insert_control', {
    method: 'myFirstMethod',
    position: 'end',
    parent_block: id(first, 'then'),
    kind: 'doTogether',
    narration: 'Together.',
    plan_step: 2,
  });
  const results = [first, group, t.move(2, id(group)), t.move(3, id(group), 'fox')];
  const second = t.ask(4, id(first, 'else'), { function: 'isBehind', is: 'false' });
  results.push(second, t.move(5, id(second, 'then')), t.move(7, id(second, 'else'), 'fox'));
  results.push(t.move(8));
  return { ...t, first, second, results };
}
const kinds = (body: readonly Statement[]) => body.map((s) => s.kind);

describe('where a decision’s steps go (spec 04, section 6.13)', () => {
  it('gives an if one block, a plain otherwise none, and each step its list', () => {
    expect(chain.map((_, i) => chainOf(chain, i))).toEqual([
      ['if'],
      ['doTogether', 'block'],
      ['block'],
      ['if'],
      ['block'],
      [],
      ['block'],
      ['block'],
    ]);
    expect([1, 2, 3, 4, 6, 7].map((i) => holderOf(chain, i))).toEqual([
      { kind: 'then', of: 0 },
      { kind: 'group', of: 1 },
      { kind: 'else', of: 0 },
      { kind: 'then', of: 3 },
      { kind: 'else', of: 3 },
      { kind: 'script' },
    ]);
    // What follows the chain goes after its if block.
    expect(stepBefore(chain, 7)).toBe(0);
    expect(stepBefore(chain, 3)).toBeNull();
  });
});

describe('building a decision', () => {
  it('builds the chain as one if in the other’s else, and passes the program check', () => {
    const { results, runner, scene, session } = build();
    expect(results.filter((r) => !r.ok)).toEqual([]);
    expect(runner.unfinished()).toBeNull();
    runner.end();
    expect(checkProgram(session.program())).toEqual([]);
    const body = scene().methods[0]!.body;
    const at = body.findIndex((s) => s.kind === 'if');
    const outer = body[at] as Extract<Statement, { kind: 'if' }>;
    expect(body[at - 1]).toMatchObject({ kind: 'comment', text: 'If?' });
    expect(outer.condition).toMatchObject({ kind: 'functionCall', callee: { name: 'isFacing' } });
    expect(kinds(outer.then)).toEqual(['comment', 'doTogether']);
    expect(kinds(outer.else)).toEqual(['comment', 'if']);
    const inner = outer.else[1] as Extract<Statement, { kind: 'if' }>;
    // The answer no is built with "not".
    expect(inner.condition).toMatchObject({
      kind: 'not',
      value: { kind: 'functionCall', callee: { name: 'isBehind' } },
    });
    expect(kinds(inner.then)).toEqual(['comment', 'call']);
    expect(kinds(inner.else)).toEqual(['comment', 'call']);
    expect(kinds(body.slice(at + 1))).toEqual(['comment', 'call']);
  });

  it('says which of an if’s lists a step goes in, when it is given another', () => {
    const t = setUp([iff(1), step(), otherwise(1), step()]);
    const first = t.ask(1);
    const block = id(first);
    expect(t.move(2)).toMatchObject({
      error: 'not_in_plan',
      message: expect.stringContaining(`build it at position 0 in ${block}:then`),
    });
    expect(t.move(2, id(first, 'else'))).toMatchObject({ error: 'not_in_plan' });
    expect(t.move(2, id(first, 'then'))).toMatchObject({ ok: true });
    expect(t.move(4, id(first, 'then'))).toMatchObject({
      error: 'not_in_plan',
      message: expect.stringContaining(`build it at position 0 in ${block}:else`),
    });
    expect(t.runner.unfinished()).toBe(4);
    expect(t.move(4, id(first, 'else'))).toMatchObject({ ok: true });
    expect(t.runner.unfinished()).toBeNull();
    t.runner.end();
  });

  it('holds the if block to the question the learner agreed to', () => {
    const refused = (condition: object, kind?: string) => {
      const t = setUp([iff(1), step()]);
      const before = t.session.program();
      const result = t.ask(1, '', condition, kind);
      t.runner.end();
      expect(t.session.program()).toBe(before);
      return result;
    };
    const cases: [object, string?][] = [
      [{ function: 'isBehind' }],
      [{ target: 'fox' }],
      [{ arguments: [{ name: 'other', value: 'tree' }] }],
      [{ is: 'false' }],
      [{ target: '', function: 'true', arguments: [] }],
      [{}, 'while'],
      [{}, 'doTogether'],
    ];
    for (const [condition, kind] of cases)
      expect(refused(condition, kind), JSON.stringify([condition, kind])).toMatchObject({
        ok: false,
        error: 'not_in_plan',
      });
  });

  it('tells Claude how to build one it builds another way', () => {
    const says = (tool: string, s: PlanStep, kind = 'if') => mismatch(tool, { kind }, s);
    expect(says('insert_statement', iff(1))).toMatch(/build it as an if block/);
    expect(says('insert_control', otherwise(1))).toMatch(/builds no block of its own/);
    expect(says('insert_control', step())).toMatch(/runs on its own/);
  });

  it('goes inside an event', () => {
    const t = setUp([
      step({ kind: 'when', action: 'timer', details: [{ name: 'seconds', value: '2' }] }),
      iff(1),
      step(),
    ]);
    const listener = t.run('add_event_listener', {
      event: 'timer',
      objects: [],
      other_objects: [],
      number: 2,
      narration: 'It waits.',
      plan_step: 1,
    });
    expect(listener).toMatchObject({ ok: true });
    const block = t.ask(2, id(listener));
    expect(block).toMatchObject({ ok: true });
    expect(t.move(3, id(block, 'then'))).toMatchObject({ ok: true });
    t.runner.end();
    expect(checkProgram(t.session.program())).toEqual([]);
  });
});

describe('ticking a decision the learner builds (Plan only, section 6.6)', () => {
  const ticks = (program: ReturnType<typeof build>, plan: readonly PlanStep[] = chain) =>
    stepsDone(plan, {
      type: program.scene(),
      classOf: (name) => (name === 'this' ? 'Scene' : 'Flyer'),
      objects: [],
      lines: new Map(),
      // Only what was built, not what the example film had.
      counts: (node) => !had.has(node),
      staged: false,
    });
  const had = new Set<NodeId>();
  const note = (body: readonly Statement[]) => {
    for (const s of body) had.add(s.id);
  };
  const example: Production = exampleProduction();
  for (const m of example.program.types.find((t) => t.name === 'Scene2')!.methods) note(m.body);

  it('ticks every step of a chain built as its plan says', () => {
    const t = build();
    t.runner.end();
    expect(ticks(t)).toEqual(chain.map(() => true));
  });

  it('wants the same answer, and each step in its own list', () => {
    const t = build();
    t.runner.end();
    // The same question with the answer no: neither it nor what it holds is ticked.
    const other = [iff(2, { details: [no] }), ...chain.slice(1)];
    expect(ticks(t, other).slice(0, 7)).toEqual(Array(7).fill(false));
    // The penguin's step is in the then, and the plan wants the fox's there.
    const swapped = [iff(1), step({ actor: 'fox' }), otherwise(1), step()];
    const u = setUp(swapped);
    const first = u.ask(1);
    u.move(2, id(first, 'then'), 'fox');
    u.move(4, id(first, 'else'));
    u.runner.end();
    const built = { ...t, scene: u.scene } as ReturnType<typeof build>;
    expect(ticks(built, swapped)).toEqual([true, true, true, true]);
    expect(ticks(built, [iff(1), step(), otherwise(1), step({ actor: 'fox' })])).toEqual([
      true,
      false,
      false,
      false,
    ]);
  });

  it('reads two nots as none', () => {
    const t = build();
    t.runner.end();
    const type = structuredClone(t.scene()) as ReturnType<typeof t.scene>;
    const outer = type.methods[0]!.body.find((s) => s.kind === 'if') as { condition: Expression };
    const wrap = (value: Expression, n: string): Expression => ({
      id: n as NodeId,
      kind: 'not',
      value,
    });
    outer.condition = wrap(wrap(outer.condition, 'not1'), 'not2');
    expect(ticks({ ...t, scene: () => type })).toEqual(chain.map(() => true));
  });
});
