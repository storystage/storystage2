/** Renaming a plan's variable in Change step (spec 04, section 6.13; S5's ask, 28 Dec 2026). */
import { describe, expect, it } from 'vitest';
import {
  ProductionSession,
  exampleProduction,
  sceneId,
  withFilmKind,
} from '@storystage/production';
import { checkProgram } from '@storystage/story-api/program-check';
import { PrompterPanel } from './panel.ts';
import type { PlanStep } from './plans.ts';
import { PrompterRunner } from './runner.ts';
import { PrompterSession } from './session.ts';
import { buildSystem } from './system-prompt.ts';
import { testReply } from './testing.ts';
import { TOOLS } from './tools.ts';
import { scriptedTransport, type Json } from './transport.ts';

type Details = Readonly<Record<string, string>>;
const step = (s: Partial<PlanStep>, d: Details = {}): PlanStep => ({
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
  why: 'It makes the game.',
  ...s,
});
const make = (name: string, type = 'WholeNumber', value = '0') =>
  step({ kind: 'variable', actor: 'this', action: name }, { type, value });
const set = (name: string, d: Details) => step({ kind: 'set', actor: 'this', action: name }, d);
const pressed = step({ kind: 'when', actor: 'this', action: 'numberKeyPress' });
const iff = (actor: string, d: Details) => step({ kind: 'if', actor, action: '', holds: 1 }, d);

const game = [
  make('secret'),
  make('guesses'),
  set('secret', { lowest: '1', highest: '9' }),
  pressed,
  set('guesses', { by: '1' }),
  iff('{number}', { is: 'equal', value: '{secret}' }),
  step({}, { text: 'You took {guesses} guesses.' }),
];

async function panelWith(steps: PlanStep[]) {
  const session = new ProductionSession<string>(withFilmKind(exampleProduction(), 'interactive'), {
    check: (p) => checkProgram(p),
  });
  const runner = new PrompterRunner({
    session,
    source: 'prompter',
    scene: () => sceneId('s2'),
    backstageClass: () => 'Prop',
  });
  const replies = [
    testReply([{ type: 'tool_use', id: 't1', name: 'propose_plan', input: { steps } }]),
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
  await panel.ask('Make a guessing game that says You took 5 guesses.');
  expect(panel.state.plan?.steps).toHaveLength(steps.length);
  const plan = () => panel.state.plan!;
  return { panel, plan, value: (i: number) => plan().steps[i]!.details.at(-1)!.value };
}

describe('a variable’s new name', () => {
  it('goes into every step that uses it, words and all', async () => {
    const { panel, plan, value } = await panelWith(game);
    expect(panel.changeStep(1, { action: 'tries' })).toEqual({ ok: true });
    expect(plan().steps[4]!.action).toBe('tries');
    expect(value(6)).toBe('You took {tries} guesses.');
    expect(plan().steps[4]!.words).toBe('Add 1 to tries.');
    expect(plan().steps[1]!.words).toContain('tries');
    expect(plan().steps[2]).toEqual(game[2]);
    expect(plan().problems).toEqual([]);

    expect(panel.changeStep(0, { action: 'answer' })).toEqual({ ok: true });
    expect(value(5)).toBe('{answer}');
    expect(plan().steps[5]!.actor).toBe('{number}');
    expect(plan().problems).toEqual([]);
  });

  it.each([
    ['guesses', /^There’s already something called guesses/],
    ['penguin', /^There’s already something called penguin/],
    ['my score', /^A variable can’t be called “my score”/],
    ['number', /already gives a value called “number”/],
    ['', /^A variable can’t be called/],
  ])('isn’t taken when it can’t be used: “%s”', async (name, why) => {
    const { panel, plan } = await panelWith(game);
    const before = plan().steps;
    const edit = panel.changeStep(0, { action: name });
    expect(edit.ok).toBe(false);
    expect(edit.words).toMatch(why);
    expect(edit.words).toMatch(/It’s still called “secret”\.$/);
    expect(plan().steps).toEqual(before);
  });

  it('keeps the rest of the change when the name can’t be used', async () => {
    const { panel, plan, value } = await panelWith(game);
    const details = make('x', 'WholeNumber', '5').details;
    expect(panel.changeStep(0, { action: 'guesses', details })).toMatchObject({ ok: true });
    expect(plan().steps[0]!.action).toBe('secret');
    expect(value(0)).toBe('5');
    expect(plan().steps[0]!.words).toContain('5');
  });

  it('is taken with a value that’s wrong, which the step then says', async () => {
    const { panel, plan, value } = await panelWith(game);
    const details = make('x', 'WholeNumber', 'lots').details;
    expect(panel.changeStep(0, { action: 'answer', details })).toEqual({ ok: true });
    expect(value(5)).toBe('{answer}');
    expect(plan().problems.map((p) => p.step)).toEqual([1]);
  });
});
