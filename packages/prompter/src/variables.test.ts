import { describe, expect, it } from 'vitest';
import type { Expression, NodeId, Program, Statement } from '@storystage/ast';
import { ProductionSession, exampleProduction, sceneId } from '@storystage/production';
import { addSceneVariable } from '@storystage/story-api/editing';
import { checkProgram } from '@storystage/story-api/program-check';
import { piecesOf } from './names.ts';
import { mismatch, type PlanStep } from './plans.ts';
import { stepsDone } from './progress.ts';
import { PrompterRunner } from './runner.ts';
import type { Json, JsonObject } from './transport.ts';

type Details = Readonly<Record<string, string>>;
const pairsOf = (d: Details) => Object.entries(d).map(([name, value]) => ({ name, value }));
const step = (s: Partial<PlanStep>, d: Details = {}): PlanStep => ({
  words: 'A step.',
  kind: 'do',
  actor: 'penguin',
  action: 'move',
  target: '',
  details: pairsOf(d),
  line: '',
  sketch: '',
  together: false,
  repeat: 1,
  holds: 0,
  why: '',
  ...s,
});
const make = (name: string, type: string, value: string, s: Partial<PlanStep> = {}) =>
  step({ kind: 'variable', actor: 'this', action: name, ...s }, { type, value });
const set = (name: string, d: Details, s: Partial<PlanStep> = {}) =>
  step({ kind: 'set', actor: 'this', action: name, ...s }, d);
const iff = (actor: string, d: Details, s: Partial<PlanStep> = {}) =>
  step({ kind: 'if', actor, action: '', holds: 1, ...s }, d);
const otherwise = (actor = '', d: Details = {}) => iff(actor, d, { kind: 'otherwise' });
const say = (text: string, s: Partial<PlanStep> = {}) => step({ action: 'say', ...s }, { text });

const secret = make('secret', 'WholeNumber', '0');
const guesses = make('guesses', 'WholeNumber', '0');
const reply = make('reply', 'Text', '');
const found = make('found', 'Boolean', 'false');
const gap = make('gap', 'Number', '1.5');

/** The Gate's plan (spec 04, section 6.13), with a variable where the number pressed will be. */
const gate = [
  secret,
  guesses,
  make('guess', 'WholeNumber', '5'),
  set('secret', { lowest: '1', highest: '9' }),
  set('guesses', { by: '1' }),
  iff('{guess}', { is: 'equal', value: '{secret}' }),
  say('Right! You took {guesses} guesses.'),
  otherwise('{guess}', { is: 'less', value: '{secret}' }),
  say('Higher!'),
  otherwise(),
  say('Lower!'),
];
const REQUEST = 'She says Right! You took so many guesses. or Higher! or Lower! Yes please';

function setUp(steps: PlanStep[] = [], frame: string | null = null) {
  const session = new ProductionSession<string>(exampleProduction(), {
    check: (p) => checkProgram(p),
  });
  const runner = new PrompterRunner({
    session,
    source: 'prompter',
    scene: () => sceneId('s2'),
    backstageClass: () => 'Prop',
  });
  const begin = () =>
    runner.begin(REQUEST, { agreedPlan: { plan: 'p1', frame, steps } as unknown as Json });
  const run = (name: string, input: object) =>
    runner.run(name as never, { narration: 'A block.', ...input } as unknown as JsonObject);
  const scene = () => session.program().types.find((t) => t.name === 'Scene2')!;
  return { session, runner, begin, run, scene };
}

/** What the plan check says of the last of these steps, as the learner reads it. */
function says(...steps: PlanStep[]): string | null {
  const { runner, begin } = setUp();
  begin();
  const found = runner.checkSteps(steps, null);
  runner.end();
  expect(found.filter((p) => p.step !== steps.length)).toEqual([]);
  return found[0]?.message ?? null;
}
/** What Claude is told of a plan it proposes, whose words aren't taken for the learner's own. */
function proposed(...steps: PlanStep[]): string | null {
  const { runner, run } = setUp();
  runner.begin(REQUEST, {});
  const result = run('propose_plan', { steps });
  runner.end();
  return result.ok ? null : result.message;
}
/** The words written for the last step, after the ones before it. */
const worded = (...steps: PlanStep[]) =>
  setUp().runner.stepWords(steps.at(-1)!, null, steps.slice(0, -1));

/** Builds steps as Claude would: each call exactly what its step says. */
function build(steps: PlanStep[]) {
  const t = setUp(steps);
  t.begin();
  const ids: Record<string, string>[] = [];
  const results = steps.flatMap((s, i) => {
    const at = { method: 'myFirstMethod', plan_step: i + 1, position: 'end' };
    // The list this step goes in: the last holder before it, whose steps reach this far.
    const holder = steps.findLastIndex((h, j) => j < i && h.holds > 0 && j + h.holds >= i);
    const above = steps.findLastIndex(
      (h, j) => j < i && (h.kind === 'if' || h.actor !== '') && h.holds > 0,
    );
    const arm = (j: number, part: string) => ({ parent_block: ids[j]![part] });
    const place =
      s.kind === 'otherwise'
        ? arm(above, 'else')
        : holder < 0
          ? {}
          : steps[holder]!.actor === ''
            ? arm(
                steps.findLastIndex((h, j) => j < holder && h.holds > 0),
                'else',
              )
            : arm(holder, 'then');
    let result: { ok: boolean; ids?: Record<string, string> } | null;
    switch (s.kind) {
      case 'variable':
        result = t.run('add_variable', {
          name: s.action,
          for: 'scene',
          ...Object.fromEntries(s.details.map((d) => [d.name, d.value])),
          plan_step: i + 1,
        });
        break;
      case 'set':
        result = t.run('insert_statement', {
          ...at,
          ...place,
          target: `{${s.action}}`,
          procedure: 'set',
          arguments: s.details,
        });
        break;
      case 'do':
        result = t.run('insert_statement', {
          ...at,
          ...place,
          target: s.actor,
          procedure: s.action,
          arguments: s.details,
        });
        break;
      default: {
        const setting = (n: string) => s.details.find((d) => d.name === n)?.value;
        result =
          s.actor === ''
            ? null
            : t.run('insert_control', {
                ...at,
                ...place,
                kind: 'if',
                condition: {
                  target: s.actor,
                  function: s.action,
                  arguments: s.target ? [{ name: 'other', value: s.target }] : [],
                  ...(setting('is') ? { is: setting('is') } : {}),
                  ...(setting('value') === undefined ? {} : { value: setting('value') }),
                },
              });
      }
    }
    ids.push(result?.ids ?? {});
    return result ? [result] : [];
  });
  const unfinished = t.runner.unfinished();
  t.runner.end();
  return { ...t, results, unfinished };
}
const built = (steps: PlanStep[]) => {
  const t = build(steps);
  expect(t.results.filter((r) => !r.ok)).toEqual([]);
  expect(t.unfinished).toBeNull();
  expect(checkProgram(t.session.program())).toEqual([]);
  return t;
};
const lastOf = (body: readonly Statement[]) => body.at(-1)!;
const ticks = (scene: ReturnType<ReturnType<typeof setUp>['scene']>, steps: PlanStep[]) =>
  stepsDone(steps, {
    type: scene,
    classOf: (name) => (name === 'this' ? 'Scene' : 'Flyer'),
    objects: [],
    lines: new Map(),
    counts: () => true,
    staged: false,
  });

describe('a name in braces', () => {
  it('splits words at the names in scope, and leaves other braces as they’re typed', () => {
    const isName = (n: string) => n === 'score';
    expect(piecesOf('You have {score} {points}!', isName)).toEqual([
      { words: 'You have ' },
      { name: 'score' },
      { words: ' {points}!' },
    ]);
    expect(piecesOf('{score}{score}', isName)).toEqual([{ name: 'score' }, { name: 'score' }]);
    expect(piecesOf('', isName)).toEqual([]);
  });

  it('is looked up wherever a step gives a value of its kind', () => {
    const go = (amount: string) => step({}, { direction: 'forward', amount });
    expect(says(gap, go('{gap}'))).toBeNull();
    expect(says(guesses, go('{guesses}'))).toBeNull();
    expect(says(reply, go('{reply}'))).toBe('A move block’s amount can’t be {reply}.');
    expect(says(go('{score}'))).toBe('A move block’s amount can’t be {score}.');
    expect(worded(gap, go('{gap}'))).toBe('Penguin move forward gap.');
    const t = built([gap, go('{gap}')]);
    const call = lastOf(t.scene().methods[0]!.body) as Extract<Statement, { kind: 'call' }>;
    expect(call.args.amount).toMatchObject({ kind: 'fieldRef', target: { kind: 'this' } });
  });
});

describe('making a variable', () => {
  it('takes each kind, with a plain starting value', () => {
    for (const s of [secret, gap, reply, found, make('lives', 'WholeNumber', '-3')])
      expect(says(s), s.action).toBeNull();
    expect(says(make('cheer', 'Text', 'Yes please'))).toBeNull();
  });

  it.each([
    [make('penguin', 'WholeNumber', '0'), /^There’s already something called penguin/],
    [make('Penguin', 'WholeNumber', '0'), /^There’s already something called Penguin/],
    [
      make('my score', 'WholeNumber', '0'),
      'A variable can’t be called “my score”. Its name is one word that starts with a letter, with only letters, numbers and _.',
    ],
    [make('score', 'Colour', 'red'), /^Say what the variable holds/],
    [
      step({ kind: 'variable', actor: 'this', action: 'n' }, { type: 'Text' }),
      'Say what the variable starts as.',
    ],
    [make('score', 'WholeNumber', '1.5'), '1.5 isn’t a whole number.'],
    [make('score', 'Number', 'lots'), 'lots isn’t a number.'],
    [make('found', 'Boolean', 'maybe'), 'maybe isn’t true or false.'],
    [
      make('score', 'WholeNumber', '{secret}'),
      'A variable has to start as a fixed value, such as 0 or “Yes”. To use another variable or a random number, set it in a later step.',
    ],
    [
      step(
        { kind: 'variable', actor: 'this', action: 'n' },
        { type: 'WholeNumber', lowest: '1', highest: '9' },
      ),
      'A variable has to start as a fixed value, such as 0 or “Yes”. To use another variable or a random number, set it in a later step.',
    ],
    [make('score', 'WholeNumber', '0', { actor: 'penguin' }), /belongs to the scene/],
    [make('score', 'WholeNumber', '0', { together: true }), /made once/],
    [make('score', 'WholeNumber', '0', { target: 'fox' }), /only a name and a value/],
  ] as [PlanStep, string | RegExp][])('refuses %j', (s, message) => {
    expect(says(secret, s)).toMatch(message);
  });

  it('refuses two of a name, in any capitals, and one made after a when step', () => {
    expect(says(secret, make('Secret', 'Text', ''))).toMatch(/already something called Secret/);
    const when = step({ kind: 'when', actor: 'this', action: 'timer' }, { seconds: '2' });
    expect(says(when, secret)).toBe('Steps that set up the scene go before any when step.');
  });

  it('is there for the steps after it, and one the scene has already is there too', () => {
    expect(says(set('score', { by: '1' }))).toMatch(/^There’s no variable called score yet/);
    const t = setUp();
    const add = (p: Program) =>
      addSceneVariable(p, t.scene().id, 'score', { kind: 'story', name: 'WholeNumber' })!.edits;
    expect(t.session.apply(add(t.session.program()), 'Add score', 'studio').ok).toBe(true);
    t.begin();
    expect(t.runner.checkSteps([set('score', { by: '1' })], null)).toEqual([]);
    expect(t.runner.checkSteps([make('score', 'Text', '')], null)[0]?.message).toMatch(
      /already something called score/,
    );
  });
});

describe('setting a variable', () => {
  it('takes its three ways', () => {
    for (const d of [
      { to: '3' },
      { to: '{secret}' },
      { by: '-1' },
      { by: '{secret}' },
    ] as Details[])
      expect(says(secret, guesses, set('guesses', d)), JSON.stringify(d)).toBeNull();
    expect(says(secret, set('secret', { lowest: '1', highest: '9' }))).toBeNull();
    expect(says(found, set('found', { to: 'true' }))).toBeNull();
    expect(says(secret, reply, set('reply', { to: 'Yes {secret}' }))).toBeNull();
    expect(says(gap, secret, set('gap', { to: '{secret}' }))).toBeNull();
  });

  it.each([
    [
      set('secret', {}),
      'Choose one thing for this step to do: set the variable to a value, add a number to it, set it to a random whole number, or ask the viewer.',
    ],
    [
      set('secret', { to: '1', by: '1' }),
      'Choose one thing for this step to do: set the variable to a value, add a number to it, set it to a random whole number, or ask the viewer.',
    ],
    [
      set('secret', { lowest: '1' }),
      'Choose one thing for this step to do: set the variable to a value, add a number to it, set it to a random whole number, or ask the viewer.',
    ],
    [set('secret', { times: '2' }), 'A set step has no times setting.'],
    [set('secret', { to: 'high' }), 'high isn’t a whole number.'],
    [set('secret', { to: '{gap}' }), 'gap holds a number, and this needs a whole number.'],
    [set('secret', { to: '{nobody}' }), /^There’s no variable called nobody yet/],
    [set('secret', { by: '0.5' }), '0.5 isn’t a whole number.'],
    [set('reply', { by: '1' }), 'reply holds text, so you can’t add a number to it.'],
    [
      set('found', { lowest: '1', highest: '2' }),
      'found holds true or false, so it can’t be set to a random number.',
    ],
    [
      set('secret', { lowest: '9', highest: '1' }),
      'The highest number has to be more than the lowest, which is 9.',
    ],
  ] as [PlanStep, string | RegExp][])('refuses %j', (s, message) => {
    expect(says(secret, gap, reply, found, s)).toMatch(message);
  });
});

describe('a question that compares', () => {
  const near = (d: Details) => iff('penguin', d, { action: 'getDistanceTo', target: 'fox' });
  const asks = (s: PlanStep) => {
    const { runner, begin } = setUp();
    begin();
    const all = runner.checkSteps(
      [secret, gap, reply, found, s, step({}, { direction: 'forward', amount: '1' })],
      null,
    );
    return all[0] ?? null;
  };

  it('asks about a variable, or about a Story API function with an answer to compare', () => {
    for (const s of [
      iff('{secret}', { is: 'greater', value: '9' }),
      iff('{secret}', { is: 'less', value: '{gap}' }),
      iff('{secret}', { is: 'less', value: '2.5' }),
      iff('{reply}', { is: 'equal', value: 'Yes please' }),
      iff('{reply}', { is: 'notEqual', value: '' }),
      iff('{found}', {}),
      iff('{found}', { is: 'false' }),
      near({ is: 'less', value: '2' }),
      near({ is: 'greaterOrEqual', value: '{gap}' }),
    ])
      expect(asks(s), JSON.stringify(s.details)).toBeNull();
  });

  it.each([
    [iff('{nobody}', { is: 'true' }), /^There’s no variable called nobody yet/],
    [
      iff('{secret}', {}),
      'secret isn’t true or false, so say what to compare it with, such as “is equal to 5”.',
    ],
    [
      iff('{secret}', { is: 'true' }),
      'secret isn’t true or false, so say what to compare it with, such as “is equal to 5”.',
    ],
    [iff('{secret}', { is: 'equal' }), 'Say what to compare secret with.'],
    [iff('{secret}', { is: 'equal', value: 'red' }), 'red isn’t a number.'],
    [iff('{secret}', { is: 'equal', value: '{reply}' }), /^reply holds text, and this needs a nu/],
    [
      iff('{secret}', { is: 'equal', value: '1', other: 'fox' }),
      'A question has no other setting.',
    ],
    [
      iff('{secret}', { is: 'equal', value: '1' }, { target: 'fox' }),
      'This question is only about secret, so it doesn’t need a block or an object.',
    ],
    [iff('{reply}', { is: 'less', value: 'Yes' }), /can’t be less or more/],
    [
      iff('{reply}', { is: 'equal', value: '{secret}' }),
      'reply holds text and secret holds a whole number, so they can never be equal.',
    ],
    [
      iff('{found}', { is: 'equal', value: 'true' }),
      'found is already true or false, so there’s nothing to compare it with. Ask only if it’s true, or if it’s false.',
    ],
    [
      iff('{found}', { is: 'true', value: '1' }),
      'found is already true or false, so there’s nothing to compare it with. Ask only if it’s true, or if it’s false.',
    ],
    [near({ is: 'less' }), 'Say what to compare “distance to” with.'],
    [
      iff('{secret}', { is: 'sameWord', value: '3' }),
      'secret is a number, so it has no capitals to ignore. Use “is equal to” instead.',
    ],
  ] as [PlanStep, string | RegExp][])('refuses %j', (s, message) => {
    expect(asks(s)).toMatchObject({ step: 5 });
    expect(asks(s)!.message).toMatch(message);
  });
});

describe('words with a variable in them (section 6.5)', () => {
  it('holds each piece between the names to the learner’s own words', () => {
    expect(proposed(guesses, say('Right! You took {guesses} guesses.'))).toBeNull();
    expect(proposed(guesses, say('{guesses}!'))).toBeNull();
    const words = /step 2: Words in the film come from the script/;
    expect(proposed(guesses, say('Well done, {guesses} guesses.'))).toMatch(words);
    // Without the variable, the braces are only words, and not the learner's.
    expect(proposed(gap, say('You took {guesses} guesses.'))).toMatch(words);
  });

  it('refuses a sentence stitched from pieces of theirs (S1’s review)', () => {
    const plan = (words: string) => {
      const { runner, run } = setUp();
      runner.begin('make a guessing game where the wizard says something when you win', {});
      return run('propose_plan', { steps: [make('e', 'Text', ''), say(words)] });
    };
    for (const words of ['you {e}h{e}a{e}t{e}e {e}game{e}s', 'wizard {e}win {e}you'])
      expect(plan(words), words).toMatchObject({
        ok: false,
        message: expect.stringMatching(/step 2: Words in the film come from the script/) as string,
      });
    expect(plan('you win')).toMatchObject({ ok: true });
  });

  it('holds a variable’s words to the same, wherever they come in', () => {
    const theirs = /step 2: These words must come from the script/;
    expect(proposed(gap, make('cheer', 'Text', 'Yes please'))).toBeNull();
    expect(proposed(gap, make('cheer', 'Text', 'Hooray'))).toMatch(theirs);
    expect(proposed(reply, set('reply', { to: 'Yes please' }))).toBeNull();
    expect(proposed(reply, set('reply', { to: 'Go away' }))).toMatch(theirs);
    const ask = (value: string) => [reply, iff('{reply}', { is: 'equal', value }), say('Higher!')];
    expect(proposed(...ask('Yes please'))).toBeNull();
    expect(proposed(...ask('Go away'))).toMatch(theirs);
  });

  it('keeps them out of speak line, whose voice is made before the scene runs', () => {
    const line = step({ action: 'speakLine' }, { text: 'You took {guesses} guesses.' });
    expect(says(guesses, line)).toMatch(/^Speak line says a line exactly/);
  });
});

describe('the words of the new steps', () => {
  it.each([
    [[secret], 'Make a scene variable, secret: a whole number that starts as 0.'],
    [[gap], 'Make a scene variable, gap: a number that starts as 1.5.'],
    [[reply], 'Make a scene variable, reply: text that starts with no words.'],
    [[make('cheer', 'Text', 'Yes')], 'Make a scene variable, cheer: text that starts as “Yes”.'],
    [[found], 'Make a scene variable, found: true or false, starting as false.'],
    [
      [set('secret', { lowest: '1', highest: '9' })],
      'Set secret to a random whole number from 1 to 9.',
    ],
    [[set('guesses', { by: '1' })], 'Add 1 to guesses.'],
    [[set('lives', { by: '-2' })], 'Take 2 from lives.'],
    [[set('score', { by: '{bonus}' })], 'Add bonus to score.'],
    [[reply, set('reply', { to: 'Yes' })], 'Set reply to “Yes”.'],
    [[secret, set('secret', { to: '{guess}' })], 'Set secret to guess.'],
    [[iff('{guess}', { is: 'equal', value: '{secret}' })], 'If guess is equal to secret:'],
    [[otherwise('{guess}', { is: 'less', value: '3' })], 'Otherwise, if guess is less than 3:'],
    [[reply, iff('{reply}', { is: 'equal', value: 'Yes' })], 'If reply is equal to “Yes”:'],
    [
      [reply, iff('{reply}', { is: 'sameWord', value: 'Yes' })],
      'If reply is equal to “Yes”, ignoring capitals:',
    ],
    [[iff('{found}', { is: 'false' })], 'If found is false:'],
    [
      [iff('penguin', { is: 'less', value: '2' }, { action: 'getDistanceTo', target: 'fox' })],
      'If penguin distance to fox is less than 2:',
    ],
  ] as [PlanStep[], string][])('%j', (steps, words) => {
    expect(worded(...steps)).toBe(words);
  });
});

describe('building them', () => {
  it('passes The Gate’s plan, builds it, and ticks every step of it', () => {
    const { runner, begin } = setUp();
    begin();
    expect(runner.checkSteps(gate, null)).toEqual([]);
    const t = built(gate);
    const scene = t.scene();
    expect(scene.fields.slice(-3).map((f) => [f.name, f.initial])).toMatchObject([
      ['secret', { kind: 'wholeNumber', value: 0 }],
      ['guesses', { kind: 'wholeNumber', value: 0 }],
      ['guess', { kind: 'wholeNumber', value: 5 }],
    ]);
    const body = scene.methods[0]!.body;
    expect(body.slice(-6).map((s) => s.kind)).toEqual([
      'comment',
      'assign',
      'comment',
      'assign',
      'comment',
      'if',
    ]);
    const outer = lastOf(body) as Extract<Statement, { kind: 'if' }>;
    const right = lastOf(outer.then) as Extract<Statement, { kind: 'call' }>;
    expect(right.args.text).toMatchObject({
      kind: 'join',
      left: {
        kind: 'join',
        left: { kind: 'text', value: 'Right! You took ' },
        right: { kind: 'fieldRef' },
      },
      right: { kind: 'text', value: ' guesses.' },
    });
    expect(ticks(scene, gate)).toEqual(gate.map(() => true));
  });

  it('builds each way to set, and ticks it', () => {
    const ways = [
      secret,
      gap,
      reply,
      found,
      set('secret', { to: '4' }),
      set('secret', { by: '-1' }),
      set('gap', { by: '{secret}' }),
      set('reply', { to: '{secret}' }),
      set('found', { to: 'true' }),
    ];
    const t = built(ways);
    const values = t
      .scene()
      .methods[0]!.body.flatMap((s) => (s.kind === 'assign' ? [s.value] : []));
    expect(values).toMatchObject([
      { kind: 'wholeNumber', value: 4 },
      { kind: 'arithmetic', op: 'subtract', right: { kind: 'wholeNumber', value: 1 } },
      { kind: 'arithmetic', op: 'add', left: { kind: 'fieldRef' }, right: { kind: 'fieldRef' } },
      // Words that are only a number are still words.
      { kind: 'join', left: { kind: 'text', value: '' }, right: { kind: 'fieldRef' } },
      { kind: 'boolean', value: true },
    ]);
    expect(ticks(t.scene(), ways)).toEqual(ways.map(() => true));
    // Another amount, or another way, isn't the step.
    expect(ticks(t.scene(), [set('secret', { by: '1' }), set('secret', { to: '5' })])).toEqual([
      false,
      false,
    ]);
  });

  it('holds each block to what its step says', () => {
    const call = { target: '{score}', procedure: 'set', arguments: [{ name: 'by', value: '1' }] };
    const add = set('score', { by: '1' });
    expect(mismatch('insert_statement', call, add)).toBeNull();
    for (const change of [
      { target: '{lives}' },
      { target: 'score' },
      { procedure: 'add' },
      { arguments: [{ name: 'by', value: '2' }] },
      { arguments: [{ name: 'to', value: '1' }] },
      { details: [{ name: 'duration', value: '1' }] },
    ])
      expect(
        mismatch('insert_statement', { ...call, ...change }, add),
        JSON.stringify(change),
      ).toMatch(/Build exactly the agreed step/);
    const made = { name: 'secret', type: 'WholeNumber', value: '0' };
    expect(mismatch('add_variable', made, secret)).toBeNull();
    expect(mismatch('add_variable', { ...made, value: '1' }, secret)).toMatch(/value "0"/);
    expect(mismatch('add_variable', { ...made, name: 'other' }, secret)).toMatch(/secret/);
    const condition = { target: '{secret}', function: '', arguments: [], is: 'less', value: '3' };
    const less = iff('{secret}', { is: 'less', value: '3' });
    expect(mismatch('insert_control', { kind: 'if', condition }, less)).toBeNull();
    for (const change of [{ is: 'greater' }, { value: '4' }, { value: '' }, { target: 'secret' }])
      expect(
        mismatch('insert_control', { kind: 'if', condition: { ...condition, ...change } }, less),
        JSON.stringify(change),
      ).toMatch(/Build exactly the agreed step/);
  });
});

describe('ticking the learner’s own', () => {
  it('reads a comparison either way round, and one turned by not', () => {
    const plan = [secret, iff('{secret}', { is: 'greater', value: '9' }), say('Higher!')];
    const t = built(plan);
    const with_ = (change: (c: Expression) => Expression) => {
      const scene = structuredClone(t.scene()) as ReturnType<typeof t.scene>;
      const made = lastOf(scene.methods[0]!.body) as { condition: Expression };
      made.condition = change(made.condition);
      return ticks(scene, plan);
    };
    const all = [true, true, true];
    type Compare = Extract<Expression, { kind: 'compare' }>;
    expect(with_((c) => c)).toEqual(all);
    const flipped = (c: Expression, op: Compare['op']): Expression => ({
      ...(c as Compare),
      op,
      left: (c as Compare).right,
      right: (c as Compare).left,
    });
    expect(with_((c) => flipped(c, 'less'))).toEqual(all);
    expect(with_((c) => flipped(c, 'greater'))).toEqual([true, false, false]);
    const not = (c: Expression, op: Compare['op']): Expression => ({
      id: 'notnode' as NodeId,
      kind: 'not',
      value: { ...(c as Compare), op },
    });
    expect(with_((c) => not(c, 'lessOrEqual'))).toEqual(all);
    expect(with_((c) => not(c, 'greater'))).toEqual([true, false, false]);
  });

  it('builds a random number on no object, as the editors do, and reads an older film’s too', () => {
    const plan = [secret, set('secret', { lowest: '1', highest: '9' })];
    const t = built(plan);
    const made = lastOf(t.scene().methods[0]!.body) as { value: Expression };
    expect(made.value).toMatchObject({ kind: 'randomNumber', gives: 'WholeNumber' });
    const with_ = (change: (r: RandomNumber) => Expression) => {
      const scene = structuredClone(t.scene()) as ReturnType<typeof t.scene>;
      const block = lastOf(scene.methods[0]!.body) as { value: Expression };
      block.value = change(block.value as RandomNumber);
      return ticks(scene, plan);
    };
    type RandomNumber = Extract<Expression, { kind: 'randomNumber' }>;
    expect(with_((r) => r)).toEqual([true, true]);
    // The learner's block takes its ends either way round.
    expect(with_((r) => ({ ...r, from: r.to, to: r.from }))).toEqual([true, true]);
    expect(with_((r) => ({ ...r, gives: 'Number' }))).toEqual([true, false]);
    expect(with_((r) => ({ ...r, to: r.from }))).toEqual([true, false]);
    const older = (r: RandomNumber): Expression => ({
      id: r.id,
      kind: 'functionCall',
      target: { id: 'thisnode' as NodeId, kind: 'this' },
      callee: { kind: 'story', name: 'getRandomWholeNumber' },
      args: { a: r.from, b: r.to },
      details: {},
    });
    expect(with_(older)).toEqual([true, true]);
  });

  it('builds and reads "ignoring capitals", which has no opposite', () => {
    const plan = [reply, iff('{reply}', { is: 'sameWord', value: '{reply}' }), say('Higher!')];
    const t = built(plan);
    const with_ = (change: (c: Expression) => Expression) => {
      const scene = structuredClone(t.scene()) as ReturnType<typeof t.scene>;
      const made = lastOf(scene.methods[0]!.body) as { condition: Expression };
      made.condition = change(made.condition);
      return ticks(scene, plan);
    };
    expect(with_((c) => c)).toEqual([true, true, true]);
    expect(lastOf(t.scene().methods[0]!.body)).toMatchObject({ condition: { op: 'sameWord' } });
    const not = (value: Expression): Expression => ({
      id: 'notnode' as NodeId,
      kind: 'not',
      value,
    });
    expect(with_(not)).toEqual([true, false, false]);
  });

  it('wants the variable to be the same kind, starting the same', () => {
    const t = built([secret]);
    expect(ticks(t.scene(), [make('secret', 'Number', '0')])).toEqual([false]);
    expect(ticks(t.scene(), [make('secret', 'WholeNumber', '1')])).toEqual([false]);
    expect(ticks(t.scene(), [guesses])).toEqual([false]);
  });
});
