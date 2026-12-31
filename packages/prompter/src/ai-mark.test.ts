/** The saved mark "made with AI", on what the Prompter builds (spec 01, section 4.7). */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { isMarkable, markAll, walk, type AstNode, type Program } from '@storystage/ast';
import {
  ProductionSession,
  exampleProduction,
  sceneId,
  withFilmKind,
  type Production,
} from '@storystage/production';
import { checkProgram } from '@storystage/story-api/program-check';
import { PrompterPanel } from './panel.ts';
import type { PlanStep } from './plans.ts';
import { PrompterRunner } from './runner.ts';
import { PrompterSession } from './session.ts';
import { buildSystem } from './system-prompt.ts';
import { testReply } from './testing.ts';
import { TOOLS } from './tools.ts';
import { scriptedTransport, type Json, type PrompterEvent } from './transport.ts';

type Details = Readonly<Record<string, string>>;
const pairs = (d: Details) => Object.entries(d).map(([name, value]) => ({ name, value }));
const step = (s: Partial<PlanStep>, d: Details = {}): PlanStep => ({
  words: 'The penguin waddles forward.',
  kind: 'do',
  actor: 'penguin',
  action: 'move',
  target: '',
  details: pairs(d),
  line: '',
  sketch: '',
  together: false,
  repeat: 1,
  holds: 0,
  why: 'To reach the fox.',
  ...s,
});
const forward: Details = { direction: 'forward', amount: '1' };
const use = (name: string, input: unknown) =>
  testReply([{ type: 'tool_use', id: `t-${name}`, name, input }]);
const say = (text: string) => testReply([{ type: 'text', text }]);
const proposes = (steps: PlanStep[]) => [use('propose_plan', { steps }), say('The plan.')];
const moves = (amount = '1') =>
  use('insert_statement', {
    method: 'myFirstMethod',
    position: 'end',
    target: 'penguin',
    procedure: 'move',
    arguments: pairs({ ...forward, amount }),
    narration: 'The penguin waddles.',
    plan_step: 1,
  });

const nodesOf = (program: Program): AstNode[] => {
  const nodes: AstNode[] = [];
  for (const type of program.types) walk(type, (n) => nodes.push(n));
  return nodes;
};

function setUp(
  replies: PrompterEvent[][],
  production: Production = withFilmKind(exampleProduction(), 'interactive'),
) {
  const before = new Set(nodesOf(production.program).map((n) => n.id));
  const transport = scriptedTransport(() => replies.shift() ?? say('No more.'));
  const session = new ProductionSession<string>(production, { check: (p) => checkProgram(p) });
  const scene = () => sceneId('s2');
  const runner = new PrompterRunner({
    session,
    source: 'prompter',
    scene,
    backstageClass: () => null,
  });
  let id = 0;
  const prompter = new PrompterSession({
    transport,
    system: buildSystem({ storyApi: 'class Scene', backstage: 'Cast: cat' }),
    tools: TOOLS as unknown as Json[],
    runner,
    newId: () => `r${++id}`,
  });
  const panel = new PrompterPanel({
    prompter,
    runner,
    transport,
    production: session,
    source: 'prompter',
    level: () => 'full',
    scene,
  });
  /** What the Prompter has added that can have the mark, each with its mark. */
  const added = () =>
    nodesOf(session.program())
      .filter((n) => !before.has(n.id) && isMarkable(n))
      .map((n) => [n.kind, 'ai' in n ? n.ai : undefined]);
  return { panel, session, sent: transport.sent, added };
}

/** Asks for a plan of these steps, and builds it. */
async function built(
  request: string,
  steps: PlanStep[],
  builds: PrompterEvent[][],
  change?: (panel: PrompterPanel) => void,
) {
  const t = setUp([...proposes(steps), ...builds, say('Built.')]);
  await t.panel.refresh();
  t.panel.setMode('showMeHow');
  await t.panel.ask(request);
  change?.(t.panel);
  await t.panel.build();
  return t;
}

describe('the mark on what the Prompter builds', () => {
  it('is on a block and on the note over it, in the step that adds them', async () => {
    const t = await built('Move the penguin.', [step({}, forward)], [moves()]);
    expect(t.added()).toEqual([
      ['comment', 'made'],
      ['call', 'made'],
    ]);
    t.session.undo();
    expect(t.added()).toEqual([]);
  });

  it('is on a scene variable and an event', async () => {
    const steps = [
      step(
        { kind: 'variable', action: 'score', actor: 'this' },
        { type: 'WholeNumber', value: '0' },
      ),
      step({ kind: 'when', action: 'clickOnObject', words: 'When the penguin is clicked.' }),
    ];
    const t = await built('Count my clicks.', steps, [
      use('add_variable', {
        name: 'score',
        type: 'WholeNumber',
        value: '0',
        for: 'scene',
        narration: 'A score.',
        plan_step: 1,
      }),
      use('add_event_listener', {
        event: 'clickOnObject',
        objects: ['penguin'],
        other_objects: [],
        narration: 'A click.',
        plan_step: 2,
      }),
    ]);
    expect(t.added()).toEqual([
      ['field', 'made'],
      ['listener', 'made'],
    ]);
  });

  it('is on a control block', async () => {
    const t = await built(
      'Move the penguin.',
      [step({ words: 'The penguin waddles twice.', repeat: 2 }, forward)],
      [
        use('insert_control', {
          method: 'myFirstMethod',
          position: 'end',
          kind: 'count',
          count: 2,
          narration: 'Twice.',
          plan_step: 1,
        }),
      ],
    );
    expect(t.added()).toEqual([
      ['comment', 'made'],
      ['count', 'made'],
    ]);
  });

  it('isn’t on a note in the learner’s own words, though it’s on the block', async () => {
    const t = await built('the penguin waddles forward', [step({}, forward)], [moves()]);
    expect(t.added()).toEqual([
      ['comment', undefined],
      ['call', 'made'],
    ]);
  });

  it('isn’t on a note StoryStage wrote for a step the learner changed', async () => {
    const further = { details: pairs({ ...forward, amount: '2' }) };
    const t = await built('Move the penguin.', [step({}, forward)], [moves('2')], (panel) =>
      panel.changeStep(0, further),
    );
    expect(t.added()).toEqual([
      ['comment', undefined],
      ['call', 'made'],
    ]);
  });

  it('stays on the note when the learner’s change changed nothing', async () => {
    const t = await built('Move the penguin.', [step({}, forward)], [moves()], (panel) =>
      panel.changeStep(0, { details: pairs(forward) }),
    );
    expect(t.added()[0]).toEqual(['comment', 'made']);
  });
});

describe('Claude is never told of the mark', () => {
  afterEach(() => vi.restoreAllMocks());

  it('sends the same requests, byte for byte, for a film with marks and one without', async () => {
    const plain = withFilmKind(exampleProduction(), 'interactive');
    const talk = async (program: Program) => {
      // The same new ids each time, as Claude is told the id of each block it builds.
      let seed = 1;
      vi.spyOn(Math, 'random').mockImplementation(
        () => (seed = (seed * 16807) % 2147483647) / 2147483647,
      );
      const t = setUp(
        [
          use('read_project', {}),
          say('A penguin and a fox.'),
          ...proposes([step({}, forward)]),
          moves(),
          say('Built.'),
          use('read_project', {}),
          say('It waddles.'),
        ],
        { ...plain, program },
      );
      await t.panel.refresh();
      await t.panel.ask('What’s in my scene?');
      t.panel.setMode('buildIt');
      await t.panel.ask('Move the penguin.');
      await t.panel.build();
      await t.panel.ask('What does it do now?');
      expect(t.added()).toHaveLength(2);
      return t.sent.map((r) => JSON.stringify(r));
    };
    const marked = markAll(plain.program);
    expect(marked).not.toBe(plain.program);
    const [without, withMarks] = [await talk(plain.program), await talk(marked)];
    expect(without.length).toBeGreaterThanOrEqual(7);
    expect(withMarks).toEqual(without);
  });
});
