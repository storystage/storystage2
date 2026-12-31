import { describe, expect, it } from 'vitest';
import { checkPlan, mismatch, targetOf, type PlanStep, type PlanWorld } from './plans.ts';

const step = (s: Partial<PlanStep>): PlanStep => ({
  words: 'The owl walks to the tree.',
  kind: 'do',
  actor: 'owl',
  action: 'moveTo',
  target: 'tree',
  details: [],
  line: '',
  sketch: '',
  together: false,
  repeat: 1,
  holds: 0,
  why: 'Your sketch has the owl by the tree.',
  ...s,
});

const world: PlanWorld = {
  objects: new Map([
    ['this', 'Scene'],
    ['owl', 'Flyer'],
    ['cat', 'Quadruped'],
    ['tree', 'Prop'],
  ]),
  lines: new Map([['l4', 'Here is the key.']]),
  sketches: new Set(['k4']),
  scenes: new Set(['s1', 's2']),
  isBackstageItem: (id) => id === 'Quadruped/Fox/RedFox',
  interactive: true,
  hasSound: () => true,
};

describe('checkPlan (spec 04, section 6.3)', () => {
  it('refuses a setting given twice', () => {
    const details = [
      { name: 'direction', value: 'forward' },
      { name: 'amount', value: '1' },
      { name: 'amount', value: '99' },
    ];
    expect(checkPlan([step({ action: 'move', target: '', details })], world)).toEqual([
      { step: 1, message: 'A move block can have amount only once.' },
    ]);
  });

  it("passes the workplan's frame 2.3 plan", () => {
    expect(
      checkPlan(
        [
          step({}),
          step({ words: 'The owl turns to face the cat.', action: 'turnToFace', target: 'cat' }),
          step({ words: "The owl says 'Here is the key.'", action: 'say', target: '', line: 'l4' }),
          step({
            words: 'The cat jumps.',
            actor: 'cat',
            action: 'move',
            target: '',
            details: [
              { name: 'direction', value: 'up' },
              { name: 'amount', value: '0.5' },
            ],
            together: true,
          }),
        ],
        world,
      ),
    ).toEqual([]);
  });

  it('says, on the step, when who does it is missing, in plain words', () => {
    expect(checkPlan([step({}), step({ actor: 'fox' })], world)).toEqual([
      {
        step: 2,
        message: 'There’s no fox in this scene yet. Add one first, or change who does this.',
      },
    ]);
  });

  it('lets a step use an object an earlier step adds, but not a later one', () => {
    const add = step({
      words: 'Add a fox.',
      kind: 'add',
      actor: 'fox',
      action: 'Quadruped/Fox/RedFox',
      target: '',
    });
    const use = step({ actor: 'fox', action: 'move', target: '' });
    expect(checkPlan([add, use], world)).toEqual([]);
    expect(checkPlan([use, add], world).map((p) => p.step)).toEqual([1]);
  });

  it('finds a block the actor does not have, and a setting the block does not have', () => {
    expect(checkPlan([step({ action: 'fly' })], world)[0]?.message).toBe(
      'The owl has no fly block.',
    );
    expect(
      checkPlan([step({ details: [{ name: 'colour', value: 'red' }] })], world)[0]?.message,
    ).toBe('A moveTo block has no colour setting.');
    expect(checkPlan([step({ details: [{ name: 'duration', value: '2' }] })], world)).toEqual([]);
  });

  it("refuses a value the build can't use, before the learner agrees to it (6.3)", () => {
    const move = (values: Record<string, string>) =>
      checkPlan(
        [
          step({
            action: 'move',
            target: '',
            details: Object.entries({ direction: 'forward', amount: '1', ...values }).map(
              ([name, value]) => ({ name, value }),
            ),
          }),
        ],
        world,
      )[0]?.message ?? null;
    expect(move({})).toBeNull();
    expect(
      move({ amount: '-0.5', duration: '2', animationStyle: 'beginGentlyAndEndAbruptly' }),
    ).toBeNull();
    expect(move({ asSeenBy: 'cat' })).toBeNull();
    expect(move({ amount: 'score' })).toBe('A move block’s amount can’t be score.');
    expect(move({ amount: '1 metre' })).toBe('A move block’s amount can’t be 1 metre.');
    expect(move({ direction: 'sideways' })).toBe('A move block’s direction can’t be sideways.');
    expect(move({ duration: 'slow' })).toMatch(/^A move block’s .+ can’t be slow\.$/);
    expect(move({ asSeenBy: 'dragon' })).toMatch(/^A move block’s .+ can’t be dragon\.$/);
  });

  it('wants every setting the block needs, each with a value; the target and line fill theirs', () => {
    const cat = step({ actor: 'cat', action: 'move', target: '' });
    expect(checkPlan([cat], world)[0]?.message).toBe('A move block needs a value for direction.');
    const half = { ...cat, details: [{ name: 'direction', value: 'up' }] };
    expect(checkPlan([half], world)[0]?.message).toBe('A move block needs a value for amount.');
    const empty = {
      ...cat,
      details: [
        { name: 'direction', value: 'up' },
        { name: 'amount', value: ' ' },
      ],
    };
    expect(checkPlan([empty], world)[0]?.message).toBe('A move block needs a value for amount.');
    // The target is a moveTo's object, and a line is a say's words.
    expect(checkPlan([step({})], world)).toEqual([]);
    expect(checkPlan([step({ action: 'moveTo', target: '' })], world)[0]?.message).toMatch(
      /needs a value for target/,
    );
    expect(checkPlan([step({ action: 'say', target: '', line: 'l4' })], world)).toEqual([]);
    expect(checkPlan([step({ action: 'say', target: '' })], world)[0]?.message).toBe(
      'A say block needs a value for words.',
    );
  });

  it('finds a missing target, line or sketch', () => {
    expect(checkPlan([step({ target: 'moon' })], world)[0]?.message).toMatch(/no moon/);
    expect(checkPlan([step({ line: 'l9' })], world)[0]?.message).toMatch(/script/);
    expect(checkPlan([step({ sketch: 'k9' })], world)[0]?.message).toMatch(/sketch/);
  });

  it('checks adds, changes, events and staging', () => {
    const problems = checkPlan(
      [
        step({ kind: 'add', actor: 'dragon', action: 'Dragon/Red', target: '' }),
        step({ kind: 'add', actor: 'cat', action: 'Quadruped/Fox/RedFox', target: '' }),
        step({ kind: 'change', actor: 'cat', action: 'logline', target: '' }),
        // Set-up steps go before any when step (section 6.10).
        step({ kind: 'stage', actor: 'scene', action: 's9', target: '' }),
        step({ kind: 'when', actor: 'cat', action: 'mouse_click_on_object', target: '' }),
      ],
      world,
    );
    expect(problems.map((p) => p.message)).toEqual([
      'Dragon/Red isn’t in Backstage.',
      'There’s already something called cat here.',
      'logline isn’t something a step can set.',
      'There’s no scene s9.',
      'There’s no mouse_click_on_object event.',
    ]);
  });

  it('never uses the words rule 9 keeps from learners', () => {
    const all = checkPlan(
      [
        step({ actor: 'fox' }),
        step({ action: 'fly' }),
        step({ kind: 'when', action: 'x', target: '' }),
      ],
      world,
    );
    for (const { message } of all) expect(message).not.toMatch(/\b(AST|node|token|schema|API)\b/);
  });
});

describe('mismatch (spec 04, section 6.4)', () => {
  const walk = step({});

  it('accepts the call that does exactly the step', () => {
    expect(
      mismatch(
        'insert_statement',
        {
          target: 'owl',
          procedure: 'moveTo',
          arguments: [{ name: 'target', value: 'tree' }],
        },
        walk,
      ),
    ).toBeNull();
  });

  it('refuses a different actor, block or target', () => {
    for (const input of [
      { target: 'cat', procedure: 'moveTo', arguments: [{ name: 'target', value: 'tree' }] },
      { target: 'owl', procedure: 'move', arguments: [{ name: 'target', value: 'tree' }] },
      { target: 'owl', procedure: 'moveTo', arguments: [{ name: 'target', value: 'cat' }] },
    ])
      expect(mismatch('insert_statement', input, walk)).toMatch(/Build exactly the agreed step/);
  });

  it('holds a value the learner changed: 3 metres, not 2', () => {
    const edited = step({ action: 'move', target: '', details: [{ name: 'amount', value: '3' }] });
    const call = (amount: string) => ({
      target: 'owl',
      procedure: 'move',
      arguments: [
        { name: 'direction', value: 'forward' },
        { name: 'amount', value: amount },
      ],
    });
    expect(mismatch('insert_statement', call('3'), edited)).toBeNull();
    expect(mismatch('insert_statement', call('2'), edited)).not.toBeNull();
  });

  it('wants the line the step names, and no other', () => {
    const say = step({ action: 'say', target: '', line: 'l4' });
    const call = {
      target: 'owl',
      procedure: 'say',
      arguments: [{ name: 'text', value: 'Here is the key.' }],
    };
    expect(mismatch('insert_statement', { ...call, line: 'l4' }, say)).toBeNull();
    expect(mismatch('insert_statement', call, say)).not.toBeNull();
  });

  it('allows the blocks that hold a step together or repeat it, and nothing else', () => {
    const together = step({ together: true });
    const thrice = step({ repeat: 3 });
    expect(mismatch('insert_control', { kind: 'doTogether' }, together)).toBeNull();
    expect(mismatch('insert_control', { kind: 'count', count: 3 }, thrice)).toBeNull();
    expect(mismatch('insert_control', { kind: 'count', count: 2 }, thrice)).not.toBeNull();
    expect(mismatch('insert_control', { kind: 'doTogether' }, walk)).not.toBeNull();
    expect(mismatch('insert_control', { kind: 'while' }, together)).not.toBeNull();
  });

  it("reads a step whose target is its own actor as acting on nothing else (the first pilot's plans)", () => {
    const glide = step({
      action: 'move',
      target: 'owl',
      details: [
        { name: 'direction', value: 'forward' },
        { name: 'amount', value: '2' },
      ],
    });
    const call = {
      target: 'owl',
      procedure: 'move',
      arguments: [
        { name: 'direction', value: 'forward' },
        { name: 'amount', value: '2' },
      ],
    };
    expect(mismatch('insert_statement', call, glide)).toBeNull();
    expect(targetOf(glide)).toBe('');
    expect(targetOf(walk)).toBe('tree');
  });

  it('allows the do together for the step the next one runs together with', () => {
    const first = step({ together: false });
    const second = step({ actor: 'cat', together: true });
    expect(mismatch('insert_control', { kind: 'doTogether' }, first, second)).toBeNull();
    expect(mismatch('insert_control', { kind: 'doTogether' }, first, walk)).not.toBeNull();
    expect(mismatch('insert_control', { kind: 'doTogether' }, first)).not.toBeNull();
  });

  it('says what differs, so Claude can build the step again', () => {
    const edited = step({ action: 'move', target: '', details: [{ name: 'amount', value: '3' }] });
    const move = { target: 'owl', procedure: 'move', arguments: [{ name: 'amount', value: '2' }] };
    expect(mismatch('insert_statement', move, edited)).toMatch(/sets amount to 3/);
    expect(mismatch('insert_statement', { ...move, procedure: 'turn' }, edited)).toMatch(
      /is the owl's move block/,
    );
    expect(
      mismatch('insert_statement', { target: 'owl', procedure: 'moveTo', arguments: [] }, walk),
    ).toMatch(/acts on the tree: give tree as the block's object/);
    expect(
      mismatch(
        'insert_statement',
        { ...move, arguments: [{ name: 'amount', value: '3' }], line: 'l2' },
        edited,
      ),
    ).toMatch(/says no script line/);
    expect(mismatch('insert_control', { kind: 'doTogether' }, walk)).toMatch(/runs on its own/);
  });

  it('matches adds, changes, events and staging to their steps', () => {
    const add = step({ kind: 'add', actor: 'fox', action: 'Quadruped/Fox/RedFox' });
    expect(
      mismatch('add_model', { name: 'fox', backstage_item: 'Quadruped/Fox/RedFox' }, add),
    ).toBeNull();
    expect(
      mismatch('add_model', { name: 'dog', backstage_item: 'Quadruped/Fox/RedFox' }, add),
    ).not.toBeNull();
    const fade = step({
      kind: 'change',
      actor: 'cat',
      action: 'opacity',
      details: [{ name: 'value', value: '0.5' }],
    });
    expect(
      mismatch('set_property', { object: 'cat', property: 'opacity', value: '0.5' }, fade),
    ).toBeNull();
    expect(
      mismatch('set_property', { object: 'cat', property: 'opacity', value: '1' }, fade),
    ).not.toBeNull();
    const click = step({ kind: 'when', action: 'clickOnObject' });
    expect(
      mismatch('add_event_listener', { event: 'clickOnObject', objects: ['owl'] }, click),
    ).toBeNull();
    expect(mismatch('add_event_listener', { event: 'keyPress' }, click)).not.toBeNull();
    expect(
      mismatch('stage_scene', { scene: 's2' }, step({ kind: 'stage', action: 's2' })),
    ).toBeNull();
    expect(
      mismatch('insert_statement', { target: 'owl', procedure: 'moveTo' }, click),
    ).not.toBeNull();
  });
});

describe('a plan that repeats several steps (spec 04, section 6.8)', () => {
  const loop = (s: Partial<PlanStep> = {}): PlanStep =>
    step({
      words: 'Repeat 3 times:',
      kind: 'repeat',
      actor: '',
      action: '',
      target: '',
      repeat: 3,
      holds: 2,
      why: 'You asked for three hops.',
      ...s,
    });
  const messages = (steps: PlanStep[]) =>
    checkPlan(steps, world).map((p) => `${p.step}: ${p.message}`);

  it('passes a repeat holding the block steps after it', () => {
    expect(messages([loop(), step({}), step({ target: 'cat' }), step({})])).toEqual([]);
  });

  it("refuses a repeat that can't run, or holds what it can't", () => {
    expect(messages([loop({ repeat: 1 }), step({}), step({})])).toEqual([
      '1: A repeat needs to run at least 2 times.',
    ]);
    expect(messages([loop({ holds: 0 }), step({})])).toEqual([
      '1: A repeat needs at least one step inside it.',
    ]);
    expect(messages([loop({ holds: 3 }), step({}), step({})])).toEqual([
      '1: This repeat holds more steps than come after it.',
    ]);
    expect(messages([loop({ actor: 'owl' }), step({}), step({})])).toEqual([
      '1: A repeat step only says how many times, and which steps are inside.',
    ]);
    expect(messages([step({ holds: 1 }), step({})])).toEqual([
      '1: This kind of step can’t hold other steps.',
    ]);
  });

  it('lets only block steps repeat, or go with the step before', () => {
    const when = { kind: 'when', action: 'clickOnObject', target: '' } as const;
    expect(messages([step({}), step(when)])).toEqual([]);
    expect(messages([step({}), step({ ...when, repeat: 3 })])).toEqual([
      '2: This kind of step can’t repeat.',
    ]);
    expect(messages([step({}), step({ ...when, together: true })])).toEqual([
      '2: This kind of step can’t happen at the same time as another.',
    ]);
    expect(messages([step({}), step({ repeat: 3, together: true })])).toEqual([]);
  });

  it('holds only block steps, once each, and not at the same time as the repeat', () => {
    expect(
      messages([loop(), step({ kind: 'when', action: 'clickOnObject', target: '' }), step({})]),
    ).toEqual(['2: A repeat can only hold steps that are blocks.']);
    expect(messages([loop(), step({ repeat: 2 }), step({})])).toEqual([
      '2: A step inside a repeat can’t repeat on its own as well.',
    ]);
    expect(messages([loop(), step({ together: true }), step({})])).toEqual([
      '2: The first step inside a repeat can’t happen at the same time as the step before it.',
    ]);
    expect(messages([loop(), step({}), step({ together: true })])).toEqual([]);
    expect(messages([loop(), loop({ holds: 1 }), step({})])).toEqual([
      '2: A repeat can’t go inside another repeat yet.',
    ]);
  });

  it('builds a repeat as a count block with its times, and says so if asked for a block', () => {
    expect(mismatch('insert_control', { kind: 'count', count: 3 }, loop())).toBeNull();
    expect(mismatch('insert_control', { kind: 'count', count: 2 }, loop())).toMatch(
      /repeats 3 times/,
    );
    expect(mismatch('insert_statement', { target: 'owl', procedure: 'moveTo' }, loop())).toMatch(
      /is a repeat: build it as a count block with count 3/,
    );
  });
});

describe('a step with nobody or nothing to do', () => {
  it('says so, now that the tool lets a repeat step leave them empty (6.8)', () => {
    expect(checkPlan([step({ actor: '' })], world)).toEqual([
      { step: 1, message: 'Say who does this step.' },
    ]);
    expect(checkPlan([step({ action: '' })], world)).toEqual([
      { step: 1, message: 'Say what this step does.' },
    ]);
  });
});

describe('a joint does a step (spec 04, section 6.11)', () => {
  const jointed: PlanWorld = {
    ...world,
    jointsOf: (object) =>
      object === 'owl' ? ['neck', 'head'] : object === 'cat' ? 'standIn' : 'unknown',
  };
  const turn = (s: Partial<PlanStep>) =>
    step({
      words: 'The owl turns its head.',
      actor: 'owl.head',
      action: 'turn',
      target: '',
      details: [
        { name: 'direction', value: 'left' },
        { name: 'amount', value: '0.25' },
      ],
      ...s,
    });

  it("passes a turn of one of the model's joints", () => {
    expect(checkPlan([turn({})], jointed)).toEqual([]);
  });

  it("refuses a joint the model hasn't got, a stand-in's, a missing object, and a move", () => {
    expect(checkPlan([turn({ actor: 'owl.tail' })], jointed)).toEqual([
      { step: 1, message: 'The owl has no joint called tail.' },
    ]);
    expect(checkPlan([turn({ actor: 'cat.head' })], jointed)).toEqual([
      {
        step: 1,
        message: 'The cat is a stand-in, so it has no joints yet. Choose its model first.',
      },
    ]);
    expect(checkPlan([turn({ actor: 'fox.head' })], jointed)).toEqual([
      {
        step: 1,
        message: 'There’s no fox in this scene yet. Add one first, or change who does this.',
      },
    ]);
    const move = turn({
      action: 'move',
      details: [
        { name: 'direction', value: 'forward' },
        { name: 'amount', value: '1' },
      ],
    });
    expect(checkPlan([move], jointed)).toEqual([
      {
        step: 1,
        message: 'A joint can turn, but it can’t move. Turn it, or have the whole owl do it.',
      },
    ]);
  });

  it("holds the build to the step's joint (6.4)", () => {
    const input = {
      target: 'owl',
      procedure: 'turn',
      arguments: [
        { name: 'direction', value: 'left' },
        { name: 'amount', value: '0.25' },
      ],
      line: '',
    };
    expect(mismatch('insert_statement', input, turn({}))).toMatch(/with target owl\.head/);
    expect(mismatch('insert_statement', { ...input, target: 'owl.head' }, turn({}))).toBeNull();
  });
});
