/** A scene's variable that holds a list (27.9): read by Claude, and not planned with yet. */
import { describe, expect, it, vi } from 'vitest';
import type { FieldDecl, NodeId, Statement, TypeRef } from '@storystage/ast';
import { ProductionSession, exampleProduction, sceneId } from '@storystage/production';
import { checkProgram } from '@storystage/story-api/program-check';
import { productionData } from './context.ts';
import { variablesOn } from './names.ts';
import type { PlanStep } from './plans.ts';
import { PrompterRunner } from './runner.ts';
import { INSTRUCTIONS } from './system-prompt.ts';

// Lists count as scene variables here, as they may once learners can make them: a plan must still
// pass over them (S6, 30 Dec 2026).
vi.mock('@storystage/story-api/editing', async (original) => ({
  ...(await original<object>()),
  isSceneVariable: (f: FieldDecl) => f.initial !== null,
}));

const REQUEST = 'Put X in the board, then the penguin says {board} and Next is {board[1]}';
const TEXT: TypeRef = { kind: 'story', name: 'Text' };
let made = 0;
const id = () => `lst${String(++made).padStart(5, '0')}` as NodeId;
const words = (value: string) => ({ id: id(), kind: 'text' as const, value });

/** The example, with a list in its second scene, one item changed, and a loop through it. */
function setUp() {
  const film = exampleProduction();
  const board: FieldDecl = {
    id: id(),
    kind: 'field',
    name: 'board',
    type: { kind: 'array', of: TEXT },
    initial: { id: id(), kind: 'arrayOf', of: TEXT, items: [words('X'), words('O')] },
  };
  const read = () => ({
    id: id(),
    kind: 'fieldRef' as const,
    target: { id: id(), kind: 'this' as const },
    field: board.id,
  });
  const index = { id: id(), kind: 'wholeNumber' as const, value: 1 };
  const steps: Statement[] = [
    {
      id: id(),
      kind: 'assign',
      target: { id: id(), kind: 'arrayItem', array: read(), index },
      value: words('X'),
    },
    {
      id: id(),
      kind: 'forEach',
      item: { id: id(), kind: 'loopItem', name: 'square', type: TEXT },
      items: read(),
      body: [],
    },
  ];
  const types = film.program.types.map((t) =>
    t.name !== 'Scene2'
      ? t
      : {
          ...t,
          fields: [...t.fields, board],
          methods: t.methods.map((m, i) => (i === 0 ? { ...m, body: [...m.body, ...steps] } : m)),
        },
  );
  const production = { ...film, program: { ...film.program, types } };
  const session = new ProductionSession<string>(production, { check: (p) => checkProgram(p) });
  const runner = new PrompterRunner({
    session,
    source: 'prompter',
    scene: () => sceneId('s2'),
    backstageClass: () => 'Prop',
  });
  runner.begin(REQUEST, {});
  return { production, session, runner };
}
const step = (s: Partial<PlanStep>, d: Readonly<Record<string, string>> = {}): PlanStep => ({
  words: 'A step.',
  kind: 'do',
  actor: 'penguin',
  action: 'say',
  target: '',
  details: Object.entries(d).map(([name, value]) => ({ name, value })),
  line: '',
  sketch: '',
  together: false,
  repeat: 1,
  holds: 0,
  why: '',
  ...s,
});
const on = (kind: 'variable' | 'set', action: string, d: Readonly<Record<string, string>>) =>
  step({ kind, actor: 'this', action }, d);
const says = (...steps: PlanStep[]) =>
  setUp()
    .runner.checkSteps(steps, null)
    .map((p) => p.message);

describe("a scene's list", () => {
  it('is in a sound film, and Claude reads it, its change and its loop', () => {
    const { production, session } = setUp();
    expect(checkProgram(session.program())).toEqual([]);
    const sent = JSON.stringify(productionData(production, { scene: sceneId('s2') }));
    expect(sent).toContain('board: Text[] = [\\"X\\", \\"O\\"]');
    expect(sent).toContain('self.board[1] = \\"X\\"');
    expect(sent).toContain('for square in self.board:');
  });

  it('is refused by name wherever a plan uses it, never said to be missing', () => {
    const ask = (s: Partial<PlanStep>) =>
      step({ kind: 'if', holds: 1, ...s }, { is: 'equal', value: 'X' });
    const inside = step({}, { text: 'X' });
    for (const steps of [
      // Its name in words would only show the braces.
      [step({}, { text: '{board}' })],
      [step({}, { text: 'Next is {board[1]}' })],
      [on('set', 'board', { to: 'X' })],
      [on('set', 'board[1]', { to: 'X' })],
      [on('set', 'board', { by: '1' })],
      [ask({ actor: '{board}', action: '' }), inside],
      [ask({ actor: 'this', action: 'board' }), inside],
      [step({ action: 'moveTo', target: '{board[1]}' })],
    ])
      expect(says(...steps)).toEqual([
        'board holds a list, and a plan can’t use a list yet. The learner can do this part in Blocks or Tiles.',
      ]);
  });

  it('isn’t made by a plan, and its name is still taken', () => {
    for (const type of ['Text[]', 'WholeNumber[]', 'List', 'list of Text'])
      expect(says(on('variable', 'squares', { type, value: 'X' }))).toEqual([
        'A plan can’t make a list yet. The learner can make one in Blocks or Tiles, or this plan can use one variable for each item.',
      ]);
    expect(says(on('variable', 'board', { type: 'Text', value: 'X' }))).toEqual([
      'There’s already something called board in this scene. Choose another name.',
    ]);
  });

  it('counts from 0, to the learner as in the program text (the owner, 30 Dec 2026)', () => {
    expect(INSTRUCTIONS).toContain('its first item is item 0');
    expect(INSTRUCTIONS).not.toMatch(/count(s)? from 1/);
  });

  it("isn't among the variables a plan can use, whatever the editors count as one", () => {
    const { production } = setUp();
    const type = production.program.types.find((t) => t.name === 'Scene2')!;
    expect(variablesOn({ type, film: type.fields }).map((v) => v.field.name)).toEqual([]);
  });

  it('gets in the way of nothing else', () => {
    // Words with the same letters, a longer name, and another scene's list are all as they were.
    expect(says(step({}, { text: 'the board' }))).toEqual([]);
    expect(says(on('set', 'boards', { to: 'X' }))).toEqual([
      'There’s no variable called boards yet. Make it first, or choose another.',
    ]);
  });
});
