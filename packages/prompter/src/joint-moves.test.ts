import { describe, expect, it } from 'vitest';
import { nodeId, type Expression, type Statement } from '@storystage/ast';
import {
  ProductionSession,
  exampleProduction,
  sceneId,
  type Production,
} from '@storystage/production';
import type { BackstageId } from '@storystage/story-api';
import { checkProgram } from '@storystage/story-api/program-check';
import { PrompterPanel } from './panel.ts';
import type { PlanStep } from './plans.ts';
import { PrompterRunner } from './runner.ts';
import { PrompterSession } from './session.ts';
import { buildSystem } from './system-prompt.ts';
import { testReply } from './testing.ts';
import { TOOLS } from './tools.ts';
import { scriptedTransport, type Json, type JsonObject, type PrompterEvent } from './transport.ts';

// A joint that moves comes only from Alice (spec 25; spec 04, section 6.11). Claude reads one in a
// film's code, can't plan or build one, and leaves one that's there as it is.

type NameValues = { name: string; value: string }[];

/** Each of the three, as a step gives its settings. */
const MOVES: [string, NameValues][] = [
  [
    'move',
    [
      { name: 'direction', value: 'left' },
      { name: 'amount', value: '0.1' },
    ],
  ],
  [
    'moveToward',
    [
      { name: 'target', value: 'fox' },
      { name: 'amount', value: '0.1' },
    ],
  ],
  [
    'moveAwayFrom',
    [
      { name: 'target', value: 'fox' },
      { name: 'amount', value: '0.1' },
    ],
  ],
];

const step = (s: Partial<PlanStep>): PlanStep => ({
  words: 'The penguin moves forward.',
  kind: 'do',
  actor: 'penguin',
  action: 'move',
  target: '',
  details: [
    { name: 'direction', value: 'forward' },
    { name: 'amount', value: '1' },
  ],
  line: '',
  sketch: '',
  together: false,
  repeat: 1,
  holds: 0,
  why: 'So she can reach the fox.',
  ...s,
});

/** The example film, whose penguin has Backstage's joints and whose script moves three of them. */
function film(): Production {
  const p = exampleProduction();
  const scene = p.scenes.find((s) => s.id === 's2')!;
  const type = p.program.types.find((t) => t.methods.some((m) => m.id === scene.method))!;
  let n = 0;
  const id = () => nodeId(`jm${String(++n).padStart(4, '0')}`);
  const object = (name: string): Expression => ({
    id: id(),
    kind: 'fieldRef',
    target: { id: id(), kind: 'this' },
    field: type.fields.find((f) => f.name === name)!.id,
  });
  const moved = MOVES.map(([name]): Statement => ({
    id: id(),
    kind: 'call',
    target: {
      id: id(),
      kind: 'functionCall',
      target: object('penguin'),
      callee: { kind: 'story', name: 'getJoint' },
      args: { joint: { id: id(), kind: 'enum', type: 'JointId', value: 'head' } },
      details: {},
    },
    callee: { kind: 'story', name },
    args: {
      ...(name === 'move'
        ? { direction: { id: id(), kind: 'enum', type: 'MoveDirection', value: 'left' } }
        : { target: object('fox') }),
      amount: { id: id(), kind: 'number', value: 0.1 },
    },
    details: {},
  }));
  return {
    ...p,
    scenes: p.scenes.map((s) =>
      s !== scene
        ? s
        : {
            ...s,
            setup: {
              ...s.setup,
              objects: s.setup.objects.map((o) =>
                o.id === 'penguin' ? { ...o, model: 'sketchfab/Flyer/penguin' as BackstageId } : o,
              ),
            },
          },
    ),
    program: {
      ...p.program,
      types: p.program.types.map((t) =>
        t !== type
          ? t
          : {
              ...t,
              methods: t.methods.map((m) =>
                m.id === scene.method ? { ...m, body: [...moved, ...m.body] } : m,
              ),
            },
      ),
    },
  };
}

function setUp() {
  const session = new ProductionSession<string>(film(), { check: (p) => checkProgram(p) });
  const runner = new PrompterRunner({
    session,
    source: 'prompter',
    scene: () => sceneId('s2'),
    backstageClass: () => null,
  });
  const method = session.production().scenes.find((s) => s.id === 's2')!.method;
  const body = () =>
    session
      .program()
      .types.flatMap((t) => t.methods)
      .find((m) => m.id === method)!.body;
  return { session, runner, body };
}

const insert = (s: PlanStep): JsonObject => ({
  method: 'myFirstMethod',
  position: 'end',
  target: s.actor,
  procedure: s.action,
  arguments: s.details as unknown as Json,
  narration: s.words,
  plan_step: 1,
});

describe("a joint's move, which only a film from Alice has", () => {
  it('is no fault in the film', () => {
    expect(checkProgram(film().program)).toEqual([]);
  });

  it.each(MOVES)(
    'refuses a plan with %s, in the words a learner reads today',
    (action, details) => {
      const { runner, session } = setUp();
      const before = session.program();
      const steps = [step({ actor: 'penguin.head', action, details })];
      expect(runner.run('propose_plan', { steps: steps as unknown as Json })).toMatchObject({
        ok: false,
        message: expect.stringContaining(
          `A joint can turn, but it can’t ${action}. Turn it, or have the whole penguin do it.`,
        ),
      });
      expect(session.program()).toBe(before);
    },
  );

  it.each(MOVES)('refuses to build %s, even in a plan that has it', (action, details) => {
    const { runner, session } = setUp();
    const before = session.program();
    const s = step({ actor: 'penguin.head', action, details });
    runner.begin('go', { agreedPlan: { plan: 'p1', frame: null, steps: [s] } as unknown as Json });
    expect(runner.run('insert_statement', insert(s))).toMatchObject({
      ok: false,
      error: 'unknown_method',
      message: `A Joint has no ${action} block.`,
    });
    expect(session.program()).toBe(before);
  });

  it("isn't offered in Change step, where a joint still turns and the penguin still moves", () => {
    const { runner } = setUp();
    const names = (actor: string) => runner.stepBlocks(actor, [], null).map((b) => b.name);
    const moves = MOVES.map(([name]) => name);
    expect(names('penguin.head')).toContain('turn');
    expect(names('penguin.head').filter((n) => moves.includes(n))).toEqual([]);
    expect(names('penguin')).toEqual(expect.arrayContaining(moves));
  });

  it('is sent with the code, and left as it was when Claude builds beside it', async () => {
    const { session, runner, body } = setUp();
    const before = body();
    const wanted = step({});
    const replies: PrompterEvent[][] = [
      testReply([
        {
          type: 'tool_use',
          id: 't1',
          name: 'propose_plan',
          input: { steps: [wanted] as unknown as Json },
        },
      ]),
      testReply([{ type: 'text', text: 'Here’s my plan.' }]),
      testReply([{ type: 'tool_use', id: 't2', name: 'insert_statement', input: insert(wanted) }]),
    ];
    const scripted = scriptedTransport(
      () => replies.shift() ?? testReply([{ type: 'text', text: 'Done.' }]),
    );
    const transport = {
      status: async () => ({ available: true }) as const,
      send: scripted.send.bind(scripted),
    };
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
      level: () => 'full' as const,
      scene: () => sceneId('s2'),
    });
    panel.setMode('buildIt');
    await panel.ask('Make the penguin move forward.');
    const sent = JSON.stringify(scripted.sent[0]);
    for (const [name] of MOVES)
      expect(sent).toContain(`self.penguin.getJoint(joint=JointId.head).${name}(`);

    expect(panel.state.canBuild).toBe(true);
    await panel.build();
    const after = body();
    expect(after.length).toBeGreaterThan(before.length);
    // The same nodes, each setting of each included, in the same order.
    expect(after.slice(0, before.length)).toEqual(before);
    expect(checkProgram(session.program())).toEqual([]);
  });
});
