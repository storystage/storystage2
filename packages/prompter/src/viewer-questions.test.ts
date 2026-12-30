/**
 * Questions to the viewer (spec 04, sections 3.1 and 6.13): films can ask them, and the Prompter
 * can't plan one yet, in either kind of film. Each kind has its own reason.
 */
import { describe, expect, it } from 'vitest';
import {
  ProductionSession,
  exampleProduction,
  sceneId,
  withFilmKind,
} from '@storystage/production';
import { checkProgram } from '@storystage/story-api/program-check';
import type { PlanStep } from './plans.ts';
import { PrompterRunner } from './runner.ts';
import type { Json, JsonObject } from './transport.ts';

const step = (s: Partial<PlanStep>): PlanStep => ({
  words: 'A step.',
  kind: 'do',
  actor: 'penguin',
  action: 'move',
  target: '',
  details: [],
  line: '',
  sketch: '',
  together: false,
  repeat: 1,
  holds: 0,
  why: '',
  ...s,
});
const ASK = 'getBooleanFromUser';
const steps = [
  step({
    kind: 'if',
    action: ASK,
    holds: 1,
    details: [
      { name: 'message', value: 'Shall we go?' },
      { name: 'is', value: 'true' },
    ],
  }),
  step({
    details: [
      { name: 'direction', value: 'up' },
      { name: 'amount', value: '1' },
    ],
  }),
];

function setUp(kind: 'interactive' | 'linear') {
  const runner = new PrompterRunner({
    session: new ProductionSession<string>(withFilmKind(exampleProduction(), kind), {
      check: (p) => checkProgram(p),
    }),
    source: 'prompter',
    scene: () => sceneId('s2'),
    backstageClass: () => 'Prop',
  });
  runner.begin('Ask "Shall we go?"', {
    agreedPlan: { plan: 'p1', frame: null, steps } as unknown as Json,
  });
  const build = () =>
    runner.run(
      'insert_control' as never,
      {
        narration: 'A question.',
        plan_step: 1,
        kind: 'if',
        method: 'myFirstMethod',
        position: 'end',
        condition: {
          target: 'penguin',
          function: ASK,
          arguments: [{ name: 'message', value: 'Shall we go?' }],
          is: 'true',
          value: '',
        },
      } as unknown as JsonObject,
    );
  const asked = runner.stepQuestions('penguin', [], null).map((q) => q.name);
  return { build, asked, problems: runner.checkSteps(steps, null).map((p) => p.message) };
}

describe('a question to the viewer', () => {
  it('is never planned, offered or built in a linear film, which has nobody to answer', () => {
    const { build, asked, problems } = setUp('linear');
    expect(problems).toEqual([expect.stringMatching(/^This film is linear/)]);
    expect(asked).not.toContain(ASK);
    expect(asked).toContain('isFacing');
    expect(build()).toMatchObject({ ok: false, error: 'not_allowed_here' });
  });

  it('is left to the learner to add in an interactive one', () => {
    const { build, asked, problems } = setUp('interactive');
    const why = /^You can’t build a question to the viewer yet/;
    expect(problems).toEqual([expect.stringMatching(why)]);
    expect(asked).not.toContain(ASK);
    expect(build()).toMatchObject({ ok: false, message: expect.stringMatching(why) });
  });
});
