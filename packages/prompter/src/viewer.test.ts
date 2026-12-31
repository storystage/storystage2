/**
 * What a plan does for the film's viewer, and across scenes (spec 04, section 6.13; WP27.1, 27.3
 * and 27.6): film variables, a score on the screen, questions, and going along a track.
 */
import { describe, expect, it, vi } from 'vitest';
import type { Program, Statement } from '@storystage/ast';
import {
  ProductionSession,
  exampleProduction,
  sceneId,
  withFilmKind,
} from '@storystage/production';
import { addFilmVariable, addSceneVariable, showVariable } from '@storystage/story-api/editing';
import { checkProgram } from '@storystage/story-api/program-check';
import { productionData } from './context.ts';
import type { PlanStep } from './plans.ts';
import { PrompterRunner } from './runner.ts';
import type { Json, JsonObject } from './transport.ts';

// `goAlong` counts as built here, whether or not the stage has it yet.
vi.mock('@storystage/story-api', async (original) => ({
  ...(await original<object>()),
  isBuilt: () => true,
}));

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
const make = (name: string, type: string, value: string, d: Details = {}) =>
  step({ kind: 'variable', actor: 'this', action: name }, { type, value, ...d });
const set = (name: string, d: Details) => step({ kind: 'set', actor: 'this', action: name }, d);
const iff = (actor: string, d: Details, s: Partial<PlanStep> = {}) =>
  step({ kind: 'if', actor, action: '', holds: 1, ...s }, d);
const say = (text: string) => step({}, { text });

const REQUEST =
  'Ask "Which door?" with the left door, or Yes, please. Then "Shall we go?" It says Well done and Coins in the bag. You have so many';
const coins = make('coinsFound', 'WholeNumber', '0', { for: 'film' });
const door = make('door', 'Text', '');
const which = set('door', { ask: 'Which door?', choice1: 'the left door', choice2: 'Yes, please' });
const go = iff('this', { message: 'Shall we go?', is: 'true' }, { action: 'getBooleanFromUser' });

type Kind = 'interactive' | 'linear';
function setUp(
  steps: PlanStep[] = [],
  kind: Kind = 'interactive',
  before?: (p: Program) => object,
) {
  const session = new ProductionSession<string>(withFilmKind(exampleProduction(), kind), {
    check: (p) => checkProgram(p),
  });
  const film = () => session.program();
  const scene = () => film().types.find((t) => t.name === 'Scene2')!;
  if (before) {
    const { edits } = before(film()) as { edits: Parameters<typeof session.apply>[0] };
    expect(session.apply(edits, 'Add', 'studio').ok).toBe(true);
  }
  const runner = new PrompterRunner({
    session,
    source: 'prompter',
    scene: () => sceneId('s2'),
    backstageClass: () => 'Prop',
  });
  const run = (name: string, input: object) =>
    runner.run(name as never, { narration: 'A block.', ...input } as unknown as JsonObject);
  const begin = () =>
    runner.begin(REQUEST, { agreedPlan: { plan: 'p1', frame: null, steps } as unknown as Json });
  return { session, runner, run, begin, film, scene };
}

/** What the plan check says of these steps, as the learner reads it. */
function says(steps: PlanStep[], kind: Kind = 'interactive'): string[] {
  const { runner, begin } = setUp([], kind);
  begin();
  return runner.checkSteps(steps, null).map((p) => p.message);
}
/** What Claude is told of a plan it proposes, whose words aren't taken for the learner's own. */
function proposed(...steps: PlanStep[]): string {
  const { runner, run } = setUp();
  runner.begin(REQUEST, {});
  const result = run('propose_plan', { steps });
  return result.ok ? '' : result.message;
}
/** The last step's words, after the ones before it. */
const worded = (...steps: PlanStep[]) =>
  setUp().runner.stepWords(steps.at(-1)!, null, steps.slice(0, -1));

/** Builds a plan as Claude would, and checks that it's a sound film and that every step ticks. */
function built(steps: PlanStep[]) {
  expect(says(steps)).toEqual([]);
  const t = setUp(steps);
  t.begin();
  let then: string | undefined;
  steps.forEach((s, i) => {
    const at = {
      method: 'myFirstMethod',
      position: 'end',
      plan_step: i + 1,
      ...(then ? { parent_block: then } : {}),
    };
    then = undefined;
    const d = Object.fromEntries(s.details.map(({ name, value }) => [name, value]));
    const result = (
      s.kind === 'variable'
        ? t.run('add_variable', { name: s.action, for: 'scene', ...d, plan_step: i + 1 })
        : s.kind === 'if'
          ? t.run('insert_control', {
              ...at,
              kind: 'if',
              condition: {
                target: s.actor,
                function: s.action,
                arguments: s.details.filter((x) => x.name !== 'is' && x.name !== 'value'),
                is: d.is ?? 'true',
                ...(d.value === undefined ? {} : { value: d.value }),
              },
            })
          : t.run('insert_statement', {
              ...at,
              target: s.kind === 'set' ? `{${s.action}}` : s.actor,
              procedure: s.kind === 'set' ? 'set' : s.action,
              arguments: s.details,
            })
    ) as { ok: boolean; ids?: Record<string, string> };
    expect(result).toMatchObject({ ok: true });
    if (s.kind === 'if') then = result.ids!.then;
  });
  expect(t.runner.unfinished()).toBeNull();
  t.runner.end();
  expect(checkProgram(t.film())).toEqual([]);
  expect(t.runner.progress(steps, null, new Set())).toEqual(steps.map(() => true));
  return t;
}
const lastBlock = (t: { scene: () => { methods: readonly { body: readonly Statement[] }[] } }) =>
  t.scene().methods[0]!.body.at(-1)!;

describe('a film variable in a plan', () => {
  it('is made for the whole film, set, said and asked about', () => {
    const t = built([
      coins,
      set('coinsFound', { by: '1' }),
      iff('{coinsFound}', { is: 'greater', value: '0' }),
      say('You have {coinsFound}'),
    ]);
    const [variable] = t.film().variables!;
    expect(variable).toMatchObject({ name: 'coinsFound', ai: 'made' });
    expect(t.scene().fields.map((f) => f.name)).not.toContain('coinsFound');
    const text = JSON.stringify(t.scene().methods[0]!.body);
    expect(text.match(/"kind":"filmRef"/g)).toHaveLength(4);
  });

  it('says whose it is, and a scene’s keeps its words', () => {
    expect(worded(coins)).toBe(
      'Make a film variable, coinsFound: a whole number that starts as 0.',
    );
    expect(worded(door)).toBe('Make a scene variable, door: text that starts with no words.');
    expect(says([make('a1', 'Text', '', { for: 'everyone' })])).toEqual([
      'Say whether the variable is for this scene or for the whole film.',
    ]);
  });

  const lives = (p: Program) =>
    addFilmVariable(p, 'lives', { kind: 'story', name: 'WholeNumber' })!;

  it('can use one the film has already, and can’t make it again', () => {
    const t = setUp([], 'interactive', lives);
    t.begin();
    const check = (...steps: PlanStep[]) => t.runner.checkSteps(steps, null).map((p) => p.message);
    expect(check(set('lives', { by: '-1' }))).toEqual([]);
    expect(t.runner.stepNames([], null).map((n) => n.value)).toContain('{lives}');
    for (const d of [{}, { for: 'film' }] as Details[])
      expect(check(make('Lives', 'WholeNumber', '3', d))[0]).toMatch(
        /^There’s already something called Lives in this/,
      );
  });

  it('is never guessed at, where the scene has one of the same name', () => {
    const t = setUp([], 'interactive', (p) => {
      const film = lives(p);
      const scene = addSceneVariable(p, p.types.find((x) => x.name === 'Scene2')!.id, 'spare', {
        kind: 'story',
        name: 'WholeNumber',
      })!;
      // As a film made elsewhere could have them: the editors refuse the second.
      const twin = scene.edits.map((e) =>
        e.kind === 'declare' ? { ...e, node: { ...e.node, id: 'twin01', name: 'lives' } } : e,
      );
      return { edits: [...film.edits, ...twin] };
    });
    t.begin();
    const why = /each have a variable called lives, so this step could mean either\. Rename one/;
    for (const s of [set('lives', { by: '1' }), say('You have {lives}')])
      expect(t.runner.checkSteps([s], null).map((p) => p.message)).toEqual([
        expect.stringMatching(why),
      ]);
  });

  it('isn’t built as the scene’s, or the other way round', () => {
    for (const [planned, tried] of [
      [coins, 'scene'],
      [make('coinsFound', 'WholeNumber', '0'), 'film'],
    ] as const) {
      const t = setUp([planned]);
      t.begin();
      const input = { name: 'coinsFound', type: 'WholeNumber', value: '0', plan_step: 1 };
      expect(t.run('add_variable', { ...input, for: tried })).toMatchObject({
        ok: false,
        error: 'not_in_plan',
      });
    }
  });
});

describe('a score the viewer sees', () => {
  const shown = (words: string, name = 'coinsFound') =>
    make(name, 'WholeNumber', '0', { for: 'film', shown: words });

  it('has the variable’s name in words, or the learner’s own', () => {
    expect(built([shown('')]).film().variables![0]).toMatchObject({ shown: 'Coins found' });
    expect(built([shown('Coins in the bag')]).film().variables![0]).toMatchObject({
      shown: 'Coins in the bag',
    });
    expect(worded(shown(''))).toBe(
      'Make a film variable, coinsFound: a whole number that starts as 0, shown on the screen as “Coins found”.',
    );
  });

  it('never has Claude’s words, or more than fit, a long name’s own included', () => {
    expect(proposed(shown('Treasure!'))).toMatch(/The viewer reads these words/);
    expect(proposed(shown('Coins found'))).toBe('');
    expect(proposed(shown('Coins in the bag'))).toBe('');
    expect(says([shown('', 'coinsThePirateHasFoundInTheCave')])).toEqual([
      'The words the viewer sees for coinsThePirateHasFoundInTheCave can have 30 letters and spaces at most. Make them shorter.',
    ]);
  });

  it('isn’t in a linear film, where nobody would see it', () => {
    expect(says([shown('')], 'linear')[0]).toMatch(/^This film is linear/);
    expect(says([coins], 'linear')).toEqual([]);
  });

  it('is built only if the step says so', () => {
    const t = setUp([coins]);
    t.begin();
    const input = { name: 'coinsFound', type: 'WholeNumber', value: '0', for: 'film' };
    expect(t.run('add_variable', { ...input, shown: '', plan_step: 1 })).toMatchObject({
      error: 'not_in_plan',
    });
  });

  it('is in what Claude is told, with nothing where none is shown', () => {
    const t = built([shown('')]);
    const place = { scene: sceneId('s2') };
    expect(productionData(t.session.production(), place).shownToViewer).toEqual({
      coinsFound: 'Coins found',
    });
    const hidden = showVariable(t.film(), t.film().variables![0]!.id, null)!;
    t.session.apply(hidden, 'Hide', 'studio');
    expect(productionData(t.session.production(), place)).not.toHaveProperty('shownToViewer');
  });
});

describe('a question to the viewer', () => {
  it('keeps a choice in a variable, a comma in it and all', () => {
    const t = built([
      door,
      which,
      iff('{door}', { is: 'equal', value: 'Yes, please' }),
      say('Well done'),
    ]);
    const asked = t.scene().methods[0]!.body.find((s) => s.kind === 'assign')!;
    expect(asked).toMatchObject({
      ai: 'made',
      value: {
        callee: { name: 'getChoiceFromUser' },
        target: { kind: 'this' },
        args: {
          message: { value: 'Which door?' },
          choices: { items: [{ value: 'the left door' }, { value: 'Yes, please' }] },
        },
      },
    });
    expect(worded(door, which)).toBe(
      'Ask the viewer “Which door?”, with “the left door” or “Yes, please” to choose from, and set door to the answer.',
    );
  });

  it.each([
    ['Text', '', 'getStringFromUser'],
    ['Number', '0', 'getDoubleFromUser'],
    ['WholeNumber', '0', 'getIntegerFromUser'],
    ['Boolean', 'false', 'getBooleanFromUser'],
  ])('asks for %s, by what its variable holds', (type, value, name) => {
    const t = built([make('reply', type, value), set('reply', { ask: 'Which door?' })]);
    expect(lastBlock(t)).toMatchObject({ value: { callee: { name } } });
  });

  it('is an if’s own question for a yes or no, and no other', () => {
    built([go, say('Well done')]);
    expect(worded(go)).toBe('If the viewer says yes to “Shall we go?”:');
    const no = iff('this', { message: 'Shall we go?', is: 'false' }, { action: go.action });
    expect(worded({ ...no, kind: 'otherwise' })).toBe(
      'Otherwise, if the viewer says no to “Shall we go?”:',
    );
    const typed = iff(
      'this',
      { message: 'Which door?', is: 'equal', value: 'the left door' },
      { action: 'getStringFromUser' },
    );
    expect(says([typed, say('Well done')])[0]).toMatch(
      /^An “If” can only ask the viewer a yes-or-no question/,
    );
    const { runner } = setUp();
    const offered = runner.stepQuestions('this', [], null).map((q) => q.name);
    expect(offered.filter((n) => n.endsWith('FromUser'))).toEqual(['getBooleanFromUser']);
  });

  it('ticks for the learner’s own, whoever they have ask it', () => {
    const steps = [go, say('Well done')];
    const t = built(steps);
    const program = JSON.stringify(t.film());
    const block = t.scene().methods[0]!.body.findIndex((s) => s.kind === 'if');
    expect(block).toBeGreaterThanOrEqual(0);
    expect(program).toContain('getBooleanFromUser');
    const penguin = steps.map((s) => (s.kind === 'if' ? { ...s, actor: 'penguin' } : s));
    expect(t.runner.progress(penguin, null, new Set())).toEqual([true, true]);
  });

  it('has the learner’s words, in the question and in each choice', () => {
    const mine = /These words must come from the script/;
    expect(proposed(door, set('door', { ask: 'What is your name?' }))).toMatch(mine);
    const choices = { ask: 'Which door?', choice1: 'the left door', choice2: 'a trapdoor' };
    expect(proposed(door, set('door', choices))).toMatch(mine);
    const asked = iff('this', { message: 'Ready?', is: 'true' }, { action: go.action });
    expect(proposed(asked, say('Well done'))).toMatch(mine);
    expect(proposed(door, which, go, say('Well done'))).toBe('');
  });

  it.each([
    [{ ask: ' ' }, /^Say what this step asks/],
    [{ choice1: 'the left door' }, /^Say what this step asks/],
    [{ ask: 'Which door?', to: 'x' }, /^Choose one thing/],
    [{ ask: 'Which door?', choice1: 'the left door' }, /at least two choices/],
    [{ ask: 'Which door?', choice1: 'the left door', choice3: 'Yes' }, /^Number the choices/],
    [{ ask: 'Which door?', choice1: 'Yes', choice2: 'yes' }, /read the same/],
  ] as [Details, RegExp][])('refuses %j', (d, why) => {
    expect(says([door, set('door', d)])).toEqual([expect.stringMatching(why)]);
  });

  it('offers choices only for words', () => {
    const { details } = which;
    expect(says([coins, { ...which, action: 'coinsFound', details }])).toEqual([
      expect.stringMatching(/coinsFound doesn’t hold text/),
    ]);
  });

  it('isn’t compared with words nobody could choose', () => {
    const asks = (d: Details) => says([door, which, iff('{door}', d), say('Well done')]);
    expect(asks({ is: 'equal', value: 'the left' })).toEqual([
      '“the left” isn’t one of the viewer’s choices, so the answer can never be “the left”. Use one of these: “the left door”, “Yes, please”.',
    ]);
    expect(asks({ is: 'equal', value: 'The left door' })[0]).toMatch(
      /isn’t one of the viewer’s choices/,
    );
    expect(asks({ is: 'sameWord', value: 'the left door' })).toEqual([]);
    // How it starts, before anybody has answered.
    expect(asks({ is: 'equal', value: '' })).toEqual([]);
    // Something else in the plan sets it too, so it could hold anything.
    const other = set('door', { to: 'Well done' });
    expect(
      says([
        door,
        other,
        which,
        iff('{door}', { is: 'equal', value: 'Well done' }),
        say('Well done'),
      ]),
    ).toEqual([]);
  });

  it('is never planned, offered or built in a linear film', () => {
    for (const steps of [
      [go, say('Well done')],
      [door, which],
    ])
      expect(says(steps, 'linear')).toEqual([expect.stringMatching(/^This film is linear/)]);
    const t = setUp([door, which], 'linear');
    expect(t.runner.stepQuestions('this', [], null).map((q) => q.name)).not.toContain(go.action);
    t.begin();
    t.run('add_variable', { name: 'door', type: 'Text', value: '', for: 'scene', plan_step: 1 });
    const input = { target: '{door}', procedure: 'set', arguments: which.details, plan_step: 2 };
    expect(
      t.run('insert_statement', { method: 'myFirstMethod', position: 'end', ...input }),
    ).toMatchObject({ ok: false });
    expect(JSON.stringify(t.film())).not.toContain('FromUser');
  });
});

it('takes the plan its instructions advise for winning: the if straight after the score changes', () => {
  expect(
    says([
      make('score', 'WholeNumber', '0'),
      step({ kind: 'when', action: 'clickOnObject' }),
      set('score', { by: '1' }),
      iff('{score}', { is: 'equal', value: '5' }),
      step({ action: 'move' }, { direction: 'up', amount: '1' }),
    ]),
  ).toEqual([]);
});

describe('what the Prompter knows of an older film', () => {
  it('is told nothing new, so its requests are as they were', () => {
    const data = productionData(exampleProduction(), { scene: sceneId('s2') });
    expect(JSON.stringify(data)).not.toMatch(/shownToViewer|tracks|Film/);
  });
});

describe('going along a track', () => {
  const along = (d: Details) => step({ action: 'goAlong', target: 'loop1' }, d);
  const railway = (p: Program) => ({
    edits: [
      {
        kind: 'declare',
        parent: p.types.find((t) => t.name === 'Scene2')!.id,
        index: 0,
        node: {
          id: 'loop01',
          kind: 'field',
          name: 'loop1',
          type: { kind: 'story', name: 'Track' },
          initial: null,
        },
        label: 'A track',
      },
    ],
  });
  const check = (...steps: PlanStep[]) => {
    const t = setUp([], 'interactive', railway);
    t.begin();
    return t.runner.checkSteps(steps, null).map((p) => p.message);
  };

  it('takes how fast or how long, and never both', () => {
    expect(check(along({ speed: '2', laps: '1' }))).toEqual([]);
    expect(check(along({ duration: '10' }))).toEqual([]);
    expect(check(along({ speed: '2', duration: '10' }))).toEqual([
      'Choose how fast or how long, not both. Take one of them out first.',
    ]);
  });

  it('takes the plans its instructions advise: there and back, with someone riding', () => {
    expect(
      check(
        step({ action: 'setVehicle', target: 'fox' }),
        { ...along({}), actor: 'fox' },
        { ...along({ trackDirection: 'backwards' }), actor: 'fox' },
      ),
    ).toEqual([]);
  });

  it('goes along a track and nothing else, and a track does nothing itself', () => {
    expect(check({ ...along({}), target: 'camera' })).toEqual([
      'This step goes along a track. Choose one of this scene’s: loop1.',
    ]);
    expect(says([{ ...along({}), target: 'camera' }])).toEqual([
      'This scene has no track yet. The learner can add one in the scene view, with “Add a track”.',
    ]);
    expect(check({ ...along({}), target: '' })[0]).toMatch(/^This step goes along a track/);
    expect(check(step({ action: 'turnToFace', target: 'loop1' }))).toEqual([
      'A turnToFace block can’t use loop1, as a track is only a line to go along.',
    ]);
    const t = setUp([], 'interactive', railway);
    const blocks = t.runner.stepBlocks('penguin', [], null);
    expect(blocks.find((b) => b.name === 'goAlong')?.inputs[0]?.objects).toEqual(['loop1']);
    expect(t.runner.stepActors([], null)).not.toContain('loop1');
    expect(
      check(step({ actor: 'loop1', action: 'move' }, { direction: 'up', amount: '1' })),
    ).toEqual([
      'loop1 is a track, so it only shows the way and can’t do anything. Have something go along it.',
    ]);
  });
});
