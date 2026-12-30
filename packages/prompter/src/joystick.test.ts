/** The joystick and its two buttons in a plan (spec 04, section 6.10; spec 22, section 5.2). */
import { describe, expect, it, vi } from 'vitest';
import type { ListenerDecl } from '@storystage/ast';
import {
  ProductionSession,
  exampleProduction,
  sceneId,
  withFilmKind,
} from '@storystage/production';
import { wordsOnButton, type EVENTS } from '@storystage/story-api';
import { checkProgram } from '@storystage/story-api/program-check';
import type { PlanStep } from './plans.ts';
import { PrompterRunner } from './runner.ts';
import type { Json, JsonObject } from './transport.ts';

// Both count as built here, before the stage and the runtime have them (S2, WP27.4).
vi.mock('@storystage/story-api', async (original) => {
  const api = await original<{ EVENTS: typeof EVENTS }>();
  return { ...api, OFFERED_EVENTS: api.EVENTS.filter((e) => e.name !== 'sceneStart') };
});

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
  why: '',
  ...s,
});
const press = (d: Details, s: Partial<PlanStep> = {}) =>
  step({ kind: 'when', actor: 'scene', action: 'buttonPress', ...s }, d);
const steer = (d: Details = {}, s: Partial<PlanStep> = {}) =>
  step({ kind: 'when', action: 'steerWithJoystick', ...s }, d);
const hop = step({ action: 'move' }, { direction: 'up', amount: '1' });

const REQUEST = 'Steer the penguin, with a button that says Jump, or Pick the egg up';
function setUp(steps: PlanStep[] = [], kind: 'interactive' | 'linear' = 'interactive') {
  const session = new ProductionSession<string>(withFilmKind(exampleProduction(), kind), {
    check: (p) => checkProgram(p),
  });
  const runner = new PrompterRunner({
    session,
    source: 'prompter',
    scene: () => sceneId('s2'),
    backstageClass: () => 'Prop',
  });
  const plan = { plan: 'p1', frame: null, steps } as unknown as Json;
  runner.begin(REQUEST, steps.length > 0 ? { agreedPlan: plan } : {});
  const run = (name: string, input: object) =>
    runner.run(name as never, { narration: 'A block.', ...input } as unknown as JsonObject);
  const listeners = () => session.program().types.find((t) => t.name === 'Scene2')!.listeners;
  return { session, runner, run, listeners };
}
const says = (steps: PlanStep[], kind?: 'linear') =>
  setUp([], kind)
    .runner.checkSteps(steps, null)
    .map((p) => p.message);
/** What Claude is told of a plan it proposes, whose words aren't taken for the learner's own. */
const proposed = (...steps: PlanStep[]) => {
  const result = setUp().run('propose_plan', { steps });
  return result.ok ? '' : result.message;
};
const worded = (s: PlanStep) => setUp().runner.stepWords(s, null, []);

/** The first step's event, built as Claude would, in a film that's sound, with its step ticked. */
function listen(s: PlanStep, objects: string[] = []): ListenerDecl {
  const t = setUp([s, ...(s.action === 'buttonPress' ? [hop] : [])]);
  const input = { event: s.action, objects, other_objects: [], plan_step: 1 };
  expect(t.run('add_event_listener', input)).toMatchObject({ ok: true });
  expect(checkProgram(t.session.program())).toEqual([]);
  expect(t.runner.progress([s], null, new Set())[0]).toBe(true);
  return t.listeners().at(-1)!;
}

describe('a button beside the joystick', () => {
  it('is one the step says, with the words the viewer sees on it', () => {
    const jump = press({ button: 'button1', buttonWords: 'Jump' });
    expect(says([jump, hop])).toEqual([]);
    expect(worded(jump)).toBe('When button 1, which says “Jump”, is pressed.');
    const built = listen(jump);
    expect(built.args.button).toMatchObject({ type: 'JoystickButton', value: 'button1' });
    expect(wordsOnButton(built)).toBe('Jump');
  });

  it('needs no words, and shows its number without them', () => {
    const two = press({ button: 'button2' });
    expect(says([two, hop])).toEqual([]);
    expect(worded(two)).toBe('When button 2 is pressed.');
    expect(wordsOnButton(listen(two))).toBe(null);
  });

  it('has to say which button, and only one there is', () => {
    expect(worded(press({}))).toBe('When … is pressed.');
    const which = ['Say which button this is for: button1 or button2.'];
    expect(says([press({}), hop])).toEqual(which);
    expect(says([press({ button: 'button3' }), hop])).toEqual(which);
    expect(says([press({ button: 'button1', objects: 'penguin' }), hop])).toEqual([
      '“when … is pressed” has no objects setting.',
    ]);
  });

  it('is about no object, even where the call lists one', () => {
    const built = listen(press({ button: 'button1' }), ['penguin']);
    expect(Object.keys(built.args)).toEqual(['button']);
    expect(built.details).toEqual({});
  });

  it('has room for 12 characters, and only for written ones', () => {
    const on = (buttonWords: string) => says([press({ button: 'button1', buttonWords }), hop]);
    expect(on('Pick up nowww')).toEqual(['Keep it to 12 characters or fewer.']);
    expect(on('Pick up now!')).toEqual([]);
    expect(on('Go {score}')).toEqual([
      'Type the button’s words here. They can’t come from a variable or another block.',
    ]);
    expect(on(' ')).toEqual(['To show the button’s number, leave its words out (buttonWords).']);
  });

  it('never has words of Claude’s own', () => {
    expect(proposed(press({ button: 'button1', buttonWords: 'Jump' }), hop)).toBe('');
    expect(proposed(press({ button: 'button1', buttonWords: 'Leap' }), hop)).toContain(
      'These words must come from the script, or be the learner’s own.',
    );
  });

  it('is ticked only for its own button and words', () => {
    const t = setUp([press({ button: 'button1', buttonWords: 'Jump' }), hop]);
    const input = { event: 'buttonPress', objects: [], other_objects: [], plan_step: 1 };
    t.run('add_event_listener', input);
    const ticks = (d: Details) => t.runner.progress([press(d)], null, new Set())[0];
    expect(ticks({ button: 'button1' })).toBe(true);
    expect(ticks({ button: 'button2' })).toBe(false);
    expect(ticks({ button: 'button1', buttonWords: 'Hop' })).toBe(false);
  });

  it('can be held to go on, as a key can', () => {
    const held = press({ button: 'button1', heldKeyPolicy: 'fireMultiple' });
    expect(listen(held).details.heldKeyPolicy).toMatchObject({ value: 'fireMultiple' });
    expect(says([press({ button: 'button1', heldKeyPolicy: 'always' }), hop])).toHaveLength(1);
  });
});

describe('steering with the joystick', () => {
  it('moves one thing, at a speed if the learner says one', () => {
    expect(says([steer()])).toEqual([]);
    expect(worded(steer())).toBe('Steer penguin with the joystick.');
    expect(worded(steer({ speed: '3' }))).toBe(
      'Steer penguin with the joystick, at 3 metres a second.',
    );
    expect(worded(steer({ speed: '1' }))).toBe(
      'Steer penguin with the joystick, at 1 metre a second.',
    );
    expect(listen(steer(), ['penguin']).details).toEqual({});
    expect(listen(steer({ speed: '3' }), ['penguin']).details.speed).toMatchObject({ value: 3 });
  });

  it('can move the camera too', () => {
    expect(says([steer({}, { actor: 'camera' })])).toEqual([]);
    expect(listen(steer({}, { actor: 'camera' }), ['camera']).event).toBe('steerWithJoystick');
  });

  it('takes the plan its instructions advise for a maze, as no wall stops it', () => {
    const touches = step({ kind: 'when', action: 'collisionStart', target: 'fox' });
    const back = step({ action: 'moveTo', target: 'camera' }, { duration: '0' });
    expect(says([steer(), touches, back])).toEqual([]);
  });

  it('has a speed that’s a number more than 0', () => {
    for (const speed of ['fast', '0', '-2', '{score}', ''])
      expect(says([steer({ speed })])).toEqual(['The speed has to be a number more than 0.']);
  });

  it('works by itself, so nothing goes inside it', () => {
    expect(says([steer(), hop])).toHaveLength(1);
  });

  it('is ticked only at its own speed', () => {
    const t = setUp([steer({ speed: '3' })]);
    const input = { event: 'steerWithJoystick', objects: ['penguin'], other_objects: [] };
    t.run('add_event_listener', { ...input, plan_step: 1 });
    const ticks = (d: Details) => t.runner.progress([steer(d)], null, new Set())[0];
    expect([ticks({}), ticks({ speed: '3' }), ticks({ speed: '4' })]).toEqual([true, true, false]);
  });
});

it('neither is for a linear film, which nobody plays', () => {
  for (const steps of [[steer()], [press({ button: 'button1' }), hop]])
    expect(says(steps, 'linear')[0]).toMatch(/linear/);
});
