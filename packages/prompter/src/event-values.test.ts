import { describe, expect, it } from 'vitest';
import type { Statement } from '@storystage/ast';
import {
  ProductionSession,
  exampleProduction,
  sceneId,
  withFilmKind,
} from '@storystage/production';
import { addSceneVariable } from '@storystage/story-api/editing';
import { checkProgram } from '@storystage/story-api/program-check';
import type { PlanStep } from './plans.ts';
import { stepsDone } from './progress.ts';
import { PrompterRunner } from './runner.ts';
import type { Json, JsonObject } from './transport.ts';

type Details = Readonly<Record<string, string>>;
const step = (s: Partial<PlanStep>, d: Details = {}): PlanStep => ({
  words: 'A step.',
  kind: 'do',
  actor: 'penguin',
  action: 'move',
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
const when = (action: string, s: Partial<PlanStep> = {}, d: Details = {}) =>
  step({ kind: 'when', actor: 'this', action, ...s }, d);
const clicked = when('clickOnObject', { actor: 'penguin', target: 'fox' });
const pressed = when('numberKeyPress');
const touching = when('collisionStart', { actor: 'penguin', target: 'fox' });
const forward = { direction: 'forward', amount: '1' };
const make = (name: string) =>
  step({ kind: 'variable', actor: 'this', action: name }, { type: 'WholeNumber', value: '0' });
const set = (name: string, d: Details) => step({ kind: 'set', actor: 'this', action: name }, d);
const iff = (actor: string, d: Details, s: Partial<PlanStep> = {}) =>
  step({ kind: 'if', actor, action: '', holds: 1, ...s }, d);
const otherwise = (actor = '', d: Details = {}) => iff(actor, d, { kind: 'otherwise' });
const say = (text: string, s: Partial<PlanStep> = {}) => step({ action: 'say', ...s }, { text });

/** The Gate (spec 04, section 6.13), without its move to another scene. */
const gate = [
  make('secret'),
  make('guesses'),
  set('secret', { lowest: '1', highest: '9' }),
  pressed,
  set('guesses', { by: '1' }),
  iff('{number}', { is: 'equal', value: '{secret}' }),
  say('Right! You took {guesses} guesses.'),
  otherwise('{number}', { is: 'less', value: '{secret}' }),
  say('Higher!'),
  otherwise(),
  say('Lower!'),
];

function setUp(variable?: string) {
  const session = new ProductionSession<string>(withFilmKind(exampleProduction(), 'interactive'), {
    check: (p) => checkProgram(p),
  });
  const scene = () => session.program().types.find((t) => t.name === 'Scene2')!;
  if (variable) {
    const type = { kind: 'story', name: 'WholeNumber' } as const;
    const added = addSceneVariable(session.program(), scene().id, variable, type)!;
    expect(session.apply(added.edits, 'Add', 'studio').ok).toBe(true);
  }
  const runner = new PrompterRunner({
    session,
    source: 'prompter',
    scene: () => sceneId('s2'),
    backstageClass: () => 'Prop',
  });
  const begin = (steps: PlanStep[]) =>
    runner.begin('Right! You took guesses. Higher! Lower! Ouch', {
      agreedPlan: { plan: 'p1', frame: null, steps } as unknown as Json,
    });
  const run = (name: string, input: object) =>
    runner.run(name as never, { narration: 'A block.', ...input } as unknown as JsonObject);
  return { session, runner, begin, run, scene };
}
const problems = (steps: PlanStep[], variable?: string) =>
  setUp(variable).runner.checkSteps(steps, null);
const says = (...steps: PlanStep[]) => {
  const found = problems(steps);
  expect(found.length).toBeLessThan(2);
  return found[0]?.message ?? null;
};
const worded = (...steps: PlanStep[]) =>
  setUp().runner.stepWords(steps.at(-1)!, null, steps.slice(0, -1));

describe('what an event gives, inside it', () => {
  it('can do what everyone it could be can do', () => {
    expect(says(clicked, say('Ouch', { actor: '{model}' }))).toBeNull();
    expect(says(clicked, step({ actor: '{model}' }, forward))).toBeNull();
    expect(says(clicked, step({ actor: '{model}', action: 'walkTo', target: 'fox' }))).toBe(
      'The one clicked could be any of the things in this event, so it may not be able to “walk to”. Name who does this step instead.',
    );
    // A click on anything, then on one thing (D, 28 Dec 2026).
    const walks = step({ actor: '{model}', action: 'walkTo', target: 'fox' });
    expect(says(when('clickOnObject'), walks)).toBe(
      'The one clicked could be anything in the scene, so it may not be able to “walk to”. Name who does this step instead.',
    );
    expect(says(when('clickOnObject', { actor: 'penguin' }), walks)).toBe(
      'To have the one clicked “walk to”, name penguin instead.',
    );
  });

  it('can be who a block or a question is about', () => {
    expect(says(clicked, step({ action: 'turnToFace', target: '{model}' }))).toBeNull();
    expect(
      says(clicked, iff('penguin', {}, { action: 'isFacing', target: '{model}' }), say('Ouch')),
    ).toBeNull();
    expect(
      says(clicked, iff('{model}', {}, { action: 'isFacing', target: 'fox' }), say('Ouch')),
    ).toBeNull();
  });

  it('can be a value, where it’s the right kind', () => {
    expect(says(make('n'), pressed, set('n', { to: '{number}' }))).toBeNull();
    expect(says(pressed, step({}, { ...forward, amount: '{number}' }))).toBeNull();
    const arrow = when('arrowKeyPress');
    expect(says(arrow, step({}, { ...forward, direction: '{moveDirection}' }))).toBeNull();
    expect(says(arrow, step({}, { ...forward, direction: '{turnDirection}' }))).toMatch(/can’t be/);
    expect(says(make('n'), clicked, set('n', { to: '{model}' }))).toBe(
      'The one clicked is someone or something, and this needs a whole number.',
    );
  });

  it('can be compared with somebody', () => {
    const ask = (d: Details) => says(clicked, iff('{model}', d), say('Ouch'));
    expect(ask({ is: 'equal', value: 'fox' })).toBeNull();
    expect(ask({ is: 'notEqual', value: 'fox' })).toBeNull();
    expect(ask({ is: 'equal', value: 'owl' })).toBe('There’s no owl in this scene.');
    expect(ask({ is: 'less', value: 'fox' })).toMatch(
      /^Say who or what the one clicked should be, such as “is \w+” or “isn’t \w+”\.$/,
    );
    expect(ask({})).toMatch(
      /^Say who or what the one clicked should be, such as “is \w+” or “isn’t \w+”\.$/,
    );
    expect(says(touching, iff('{a}', { is: 'equal', value: '{b}' }), say('Ouch'))).toBeNull();
    const key = when('keyPress');
    expect(says(key, iff('{key}', { is: 'equal', value: 'space' }), say('Ouch'))).toBe(
      'A step can’t compare the key pressed yet. To use one key, choose it in “when a key is pressed”.',
    );
  });

  it('is there only in its own event', () => {
    const gone =
      'This step uses something that only an event gives, so it has to go inside that event.';
    expect(says(say('Ouch', { actor: '{model}' }))).toBe(gone);
    expect(says(clicked, pressed, say('Ouch', { actor: '{model}' }))).toBe(gone);
    expect(says(step({ action: 'turnToFace', target: '{model}' }))).toBe(gone);
    expect(says(iff('{number}', { is: 'equal', value: '1' }), say('Ouch'))).toBe(
      'This step uses the number pressed, so it has to go inside “when a number key is pressed”.',
    );
    expect(says(pressed, say('Ouch', { actor: '{number}' }))).toBe(
      'The number pressed is a whole number, so it can’t do a step. Name who does this instead.',
    );
  });
});

describe('one name, one thing (S6’s rule)', () => {
  it('refuses a new variable with the name of a value any event in the plan gives', () => {
    for (const name of ['number', 'Number'])
      expect(problems([make(name), pressed, say('Ouch')])).toEqual([
        {
          step: 1,
          message:
            '“When a number key is pressed” already gives a value called “number”. Choose another name for yours.',
        },
      ]);
    expect(says(make('number'), clicked, say('Ouch'))).toBeNull();
  });

  it('asks for a rename where the scene has a variable called that already', () => {
    const use = step({}, { ...forward, amount: '{number}' });
    expect(problems([pressed, use], 'Number')).toEqual([
      {
        step: 2,
        message:
          'This scene has a variable called “Number”, and this event gives a value with the same name. Rename the variable first.',
      },
    ]);
    // It's only in the way of a step that uses it.
    expect(problems([pressed, say('Ouch')], 'number')).toEqual([]);
    expect(problems([clicked, use], 'number')).toEqual([]);
  });
});

describe('its words', () => {
  it.each([
    [
      [pressed, iff('{number}', { is: 'equal', value: '{secret}' })],
      'If the number pressed is equal to secret:',
    ],
    [[clicked, step({ actor: '{model}' }, forward)], 'The one clicked move forward 1.'],
    [[touching, iff('{a}', { is: 'equal', value: 'fox' })], 'If the first one is fox:'],
    [
      [clicked, iff('penguin', {}, { action: 'isFacing', target: '{model}' })],
      'If penguin is facing the one clicked:',
    ],
    [
      [when('viewEnter', { actor: 'fox' }), iff('{model}', { is: 'notEqual', value: 'fox' })],
      'If the one that came into shot isn’t fox:',
    ],
    [
      [clicked, iff('{x}', { is: 'less', value: '0.5' })],
      'If the click’s distance from the left is less than 0.5:',
    ],
    // Outside an event, it's a variable's name.
    [[set('n', { to: '{number}' })], 'Set n to number.'],
  ] as [PlanStep[], string][])('%j', (steps, words) => {
    expect(worded(...steps)).toBe(words);
  });
});

describe('building and ticking', () => {
  const ticks = (scene: ReturnType<ReturnType<typeof setUp>['scene']>, steps: PlanStep[]) =>
    stepsDone(steps, {
      type: scene,
      classOf: (name) => (name === 'this' ? 'Scene' : 'Flyer'),
      objects: [],
      lines: new Map(),
      counts: () => true,
      staged: false,
    });
  type Built = { readonly ok: boolean; readonly ids?: Record<string, string> };
  const id = (r: Built, name = 'block') => (r.ok && r.ids?.[name]) || '';
  const at = { method: 'myFirstMethod', position: 'end' };

  it('builds The Gate as its plan says, and ticks every step', () => {
    expect(problems(gate)).toEqual([]);
    const t = setUp();
    t.begin(gate);
    const results: Built[] = [];
    const go = (tool: string, plan_step: number, input: object) => {
      const r = t.run(tool, { plan_step, ...input }) as Built;
      results.push(r);
      return r;
    };
    const type = { type: 'WholeNumber', value: '0' };
    go('add_variable', 1, { name: 'secret', ...type });
    go('add_variable', 2, { name: 'guesses', ...type });
    const block = (n: number, target: string, procedure: string, parent = '') =>
      go('insert_statement', n, {
        ...at,
        target,
        procedure,
        arguments: gate[n - 1]!.details,
        ...(parent ? { parent_block: parent } : {}),
      });
    block(3, '{secret}', 'set');
    const listener = go('add_event_listener', 4, {
      event: 'numberKeyPress',
      objects: [],
      other_objects: [],
    });
    block(5, '{guesses}', 'set', id(listener));
    const ask = (n: number, parent: string, is: string) =>
      go('insert_control', n, {
        ...at,
        parent_block: parent,
        kind: 'if',
        condition: { target: '{number}', function: '', arguments: [], is, value: '{secret}' },
      });
    const first = ask(6, id(listener), 'equal');
    block(7, 'penguin', 'say', id(first, 'then'));
    const second = ask(8, id(first, 'else'), 'less');
    block(9, 'penguin', 'say', id(second, 'then'));
    block(11, 'penguin', 'say', id(second, 'else'));
    expect(results.filter((r) => !r.ok)).toEqual([]);
    expect(t.runner.unfinished()).toBeNull();
    t.runner.end();
    expect(checkProgram(t.session.program())).toEqual([]);

    const made = t.scene().listeners.at(-1)!;
    const outer = made.body.at(-1) as Extract<Statement, { kind: 'if' }>;
    expect(outer.condition).toMatchObject({
      kind: 'compare',
      op: 'equal',
      left: { kind: 'variableRef', variable: made.params[0]!.id },
      right: { kind: 'fieldRef' },
    });
    expect(ticks(t.scene(), gate)).toEqual(gate.map(() => true));
    // One about another number isn't the plan's.
    const other = gate.map((s, i) =>
      i === 5 ? iff('{number}', { is: 'equal', value: '{guesses}' }) : s,
    );
    expect(ticks(t.scene(), other)[5]).toBe(false);
  });

  it('builds whoever is clicked as who acts, who it’s about and who’s compared', () => {
    const steps = [
      clicked,
      say('Ouch', { actor: '{model}' }),
      step({ action: 'turnToFace', target: '{model}' }),
      iff('{model}', { is: 'equal', value: 'fox' }),
      say('Ouch'),
    ];
    expect(problems(steps)).toEqual([]);
    const t = setUp();
    t.begin(steps);
    const listener = t.run('add_event_listener', {
      event: 'clickOnObject',
      objects: ['penguin', 'fox'],
      other_objects: [],
      plan_step: 1,
    });
    const inside = { ...at, parent_block: id(listener) };
    const results = [
      listener,
      t.run('insert_statement', {
        ...inside,
        target: '{model}',
        procedure: 'say',
        arguments: steps[1]!.details,
        plan_step: 2,
      }),
      t.run('insert_statement', {
        ...inside,
        target: 'penguin',
        procedure: 'turnToFace',
        arguments: [{ name: 'target', value: '{model}' }],
        plan_step: 3,
      }),
    ];
    const ask = t.run('insert_control', {
      ...inside,
      kind: 'if',
      condition: { target: '{model}', function: '', arguments: [], is: 'equal', value: 'fox' },
      plan_step: 4,
    });
    results.push(
      ask,
      t.run('insert_statement', {
        ...at,
        parent_block: id(ask, 'then'),
        target: 'penguin',
        procedure: 'say',
        arguments: steps[4]!.details,
        plan_step: 5,
      }),
    );
    expect(results.filter((r) => !r.ok)).toEqual([]);
    t.runner.end();
    expect(checkProgram(t.session.program())).toEqual([]);
    expect(ticks(t.scene(), steps)).toEqual(steps.map(() => true));
  });
});
