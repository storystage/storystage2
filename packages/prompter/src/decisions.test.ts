import { describe, expect, it } from 'vitest';
import {
  DECISION_WORDS,
  askBeforeDelete,
  carriedBy,
  headOf,
  isDecision,
  partsFrom,
} from './decisions.ts';
import { checkPlan, type PlanStep, type PlanWorld } from './plans.ts';
import {
  addRepeat,
  canRepeat,
  deleteStep,
  heldBy,
  moveStep,
  placeToAdd,
  repeatFits,
  repeatStep,
  stepsInsideMax,
} from './repeats.ts';
import { stepWords } from './step-words.ts';

const block = (words: string, s: Partial<PlanStep> = {}): PlanStep => ({
  words,
  kind: 'do',
  actor: 'penguin',
  action: 'say',
  target: '',
  details: [{ name: 'text', value: 'Hello' }],
  line: '',
  sketch: '',
  together: false,
  repeat: 1,
  holds: 0,
  why: '',
  ...s,
});
const no = { name: 'is', value: 'false' };
const question = (kind: 'if' | 'otherwise', holds: number, s: Partial<PlanStep> = {}) =>
  block('?', { kind, holds, action: 'isFacing', target: 'tree', details: [], ...s });
const when = block('when', { kind: 'when', action: 'sceneStart', details: [] });
const iff = (holds: number, s?: Partial<PlanStep>) => question('if', holds, s);
const elseIf = (holds: number, s?: Partial<PlanStep>) => question('otherwise', holds, s);
const otherwise = (holds: number, s?: Partial<PlanStep>) =>
  question('otherwise', holds, { actor: '', action: '', target: '', ...s });

/** The plan as letters: I2 for an if holding 2, E1 for an "Otherwise, if", O1 for a plain one. */
const show = (steps: readonly PlanStep[] | null) =>
  steps
    ?.map((s) =>
      s.kind === 'repeat'
        ? `R${s.holds}`
        : s.kind === 'if'
          ? `I${s.holds}`
          : s.kind === 'otherwise'
            ? `${s.actor ? 'E' : 'O'}${s.holds}`
            : s.words,
    )
    .join(' ') ?? 'refused';

// The Gate's shape (spec 04, section 6.13): x, If (a b), Otherwise if (c), Otherwise (d), y
const gate = () => [
  block('x'),
  iff(2),
  block('a'),
  block('b'),
  elseIf(1),
  block('c'),
  otherwise(1),
  block('d'),
  block('y'),
];

const world: PlanWorld = {
  objects: new Map([
    ['this', 'Scene'],
    ['penguin', 'Biped'],
    ['owl', 'Flyer'],
    ['tree', 'Prop'],
    ['marker1', 'Marker'],
  ]),
  lines: new Map([['l1', 'Hello']]),
  sketches: new Set(['k1']),
  scenes: new Set(['s1']),
  isBackstageItem: () => true,
  interactive: true,
  hasSound: () => true,
};
const problems = (...steps: PlanStep[]) => checkPlan(steps, world);
const first = (...steps: PlanStep[]) => problems(...steps)[0];

describe('a chain of decisions (spec 04, section 6.13)', () => {
  it('knows its parts, its head, what each holds and what moves with it', () => {
    expect(partsFrom(gate(), 1)).toEqual([1, 4, 6]);
    expect(gate().map((_, i) => headOf(gate(), i))).toEqual([
      null,
      null,
      null,
      null,
      1,
      null,
      1,
      null,
      null,
    ]);
    expect(heldBy(gate())).toEqual([null, null, 1, 1, null, 4, null, 6, null]);
    expect(carriedBy(gate(), 1)).toBe(6);
    // A plain otherwise ends its chain, so another after it follows no if.
    expect(
      headOf([iff(1), block('a'), otherwise(1), block('b'), otherwise(1), block('c')], 4),
    ).toBe(null);
  });

  it('keeps Steps inside where the chain needs it', () => {
    const steps = gate();
    expect(stepsInsideMax(steps)).toEqual([null, 2, null, null, 1, null, 2, null, null]);
    // The if can't let go of a step, which would then stand between the parts.
    expect(repeatFits(steps, 1, { ...steps[1]!, holds: 1 })).toBe(false);
    expect(repeatFits(steps, 1, { ...steps[1]!, holds: 2 })).toBe(true);
    // The last part can take in the step after it, or none.
    expect(repeatFits(steps, 6, { ...steps[6]!, holds: 2 })).toBe(true);
    expect(repeatFits(steps, 6, { ...steps[6]!, holds: 0 })).toBe(false);
  });

  it('puts a new step after the chain, never between its parts', () => {
    expect([1, 2, 4, 6, 8, 99].map((at) => placeToAdd(gate(), at))).toEqual([1, 8, 8, 8, 8, 9]);
  });
});

describe('the plan check on decisions', () => {
  it('passes a chain in the script and one in an event', () => {
    expect(problems(...gate())).toEqual([]);
    expect(problems({ ...when, action: 'keyPress' }, ...gate())).toEqual([]);
  });

  it('wants an otherwise straight after an if, and nothing after a plain one', () => {
    const stray = expect.stringMatching(/can only go straight after the steps inside an “If”/);
    expect(first(otherwise(1), block('a'))).toEqual({ step: 1, message: stray });
    expect(first(iff(1), block('a'), block('b'), otherwise(1), block('c'))).toEqual({
      step: 4,
      message: stray,
    });
    // Said once, on the one that has to be last.
    for (const next of [otherwise(1), elseIf(1)])
      expect(problems(iff(1), block('a'), otherwise(1), block('b'), next, block('c'))).toEqual([
        { step: 3, message: 'An “Otherwise” that asks no question has to come last.' },
      ]);
  });

  it('wants steps inside, and only blocks', () => {
    expect(first(iff(0), block('a'))?.message).toBe('An “If” needs at least one step inside it.');
    expect(first(iff(2), block('a'))?.message).toBe(
      'An “If” can’t hold more steps than come after it.',
    );
    expect(first(iff(1), { ...when, action: 'keyPress' })).toEqual({
      step: 2,
      message: 'This step doesn’t use a block, so it can’t go inside an “If”.',
    });
  });

  it('refuses one inside another, for now, and a repeat with one', () => {
    expect(first(iff(2), iff(1), block('a'))).toEqual({
      step: 2,
      message: 'An “If” can’t go inside another “If” yet.',
    });
    expect(first(iff(2), repeatStep(2, 1), block('a'))).toEqual({
      step: 2,
      message: 'A repeat can’t go inside an “If” yet.',
    });
    expect(first(repeatStep(2, 2), iff(1), block('a'))).toEqual({
      step: 2,
      message: 'An “If” can’t go inside a repeat yet.',
    });
    expect(first(iff(1), block('a', { repeat: 3 }))?.step).toBe(2);
  });

  it('keeps a step from happening at the same time as an if', () => {
    const together = DECISION_WORDS.cantBeTogether;
    expect(first(block('a'), iff(1, { together: true }), block('b'))).toEqual({
      step: 2,
      message: together,
    });
    expect(first(iff(1), block('a'), block('b', { together: true }))).toEqual({
      step: 3,
      message: together,
    });
    expect(first(iff(1), block('a', { together: true }))?.message).toMatch(
      /^The first step inside an “If” can’t happen/,
    );
    // Two steps inside it can.
    expect(problems(iff(2), block('a'), block('b', { together: true }))).toEqual([]);
  });

  it('takes the questions with a yes or no answer, about anyone in the scene', () => {
    for (const action of ['isFacing', 'isAbove', 'isBehind', 'isCollidingWith'])
      expect(problems(iff(1, { action }), block('a')), action).toEqual([]);
    expect(problems(iff(1, { details: [no] }), block('a'))).toEqual([]);
    expect(problems(iff(1, { target: 'marker1' }), block('a'))).toEqual([]);
    const other = [{ name: 'other', value: 'tree' }];
    expect(problems(iff(1, { target: '', details: other }), block('a'))).toEqual([]);
  });

  it.each([
    [{ actor: '' }, 'Say who or what this question is about.'],
    [{ action: '' }, 'Say what this step asks.'],
    [{ actor: 'fox' }, 'There’s no fox in this scene yet. Add one first, or change who does this.'],
    [{ target: 'fox' }, 'There’s no fox in this scene.'],
    [{ target: '' }, 'This question needs a value for the other one.'],
    [{ action: 'isHappy' }, 'isHappy isn’t a question you can ask about the penguin.'],
    [{ action: 'walkTo' }, 'walkTo isn’t a question you can ask about the penguin.'],
    [
      { action: 'getDistanceTo' },
      '“distance to” isn’t true or false, so say what to compare it with, such as “is equal to 5”.',
    ],
    [
      { details: [{ name: 'is', value: 'maybe' }] },
      'A question’s answer can be true or false, not maybe.',
    ],
    [{ details: [{ name: 'speed', value: '2' }] }, 'A question has no speed setting.'],
    [{ details: [no, no] }, 'A question can have is only once.'],
    [
      { actor: 'marker1' },
      'marker1 is a marker, so it only marks a place and can’t do anything. Ask about someone else, such as whether they’re facing it.',
    ],
    [{ target: 'marker1', action: 'isCollidingWith' }, expect.stringMatching(/can’t use marker1/)],
    [{ line: 'l1' }, 'An “If” only asks a question, so it has no script line or sketch.'],
    [{ repeat: 2 }, 'An “If” can’t repeat.'],
  ] as const)('refuses %j', (s, message) => {
    expect(first(iff(1, s as Partial<PlanStep>), block('a'))).toEqual({ step: 1, message });
  });

  it('wants a plain otherwise to ask nothing', () => {
    expect(first(iff(1), block('a'), otherwise(1, { details: [no] }), block('b'))).toEqual({
      step: 3,
      message:
        'An “Otherwise” like this asks nothing. To ask a question, say who it’s about and what to ask.',
    });
  });

  it('leaves a question to the viewer unoffered, as it isn’t built (3.1)', () => {
    expect(
      first(iff(1, { action: 'getBooleanFromUser', target: '' }), block('a'))?.message,
    ).toMatch(/can’t build a question to the viewer yet/);
  });
});

describe('Repeat… beside a decision', () => {
  it('is offered for a step after a chain, not for one inside', () => {
    expect(canRepeat(gate())).toBe(true);
    expect(show(addRepeat(gate()).steps)).toBe('x I2 a b E1 c O1 d R1 y');
    expect(checkPlan(addRepeat(gate()).steps!, world)).toEqual([]);
    expect(canRepeat(gate().slice(0, -1))).toBe(false);
    expect(addRepeat(gate().slice(0, -1)).steps).toBeNull();
    expect(canRepeat([iff(1), block('a')])).toBe(false);
  });
});

describe('moving a decision or a step inside one', () => {
  it('carries the whole chain with its if', () => {
    expect(show(moveStep(gate(), 1, 0).steps)).toBe('I2 a b E1 c O1 d x y');
    expect(show(moveStep(gate(), 1, 2).steps)).toBe('x y I2 a b E1 c O1 d');
  });

  it('never moves an otherwise by itself', () => {
    expect(moveStep(gate(), 6, 0)).toEqual({ steps: null, words: DECISION_WORDS.stays });
  });

  it('puts a step dropped between two parts inside the one above', () => {
    // y, dropped just above "Otherwise, if" and just above "Otherwise".
    expect(show(moveStep(gate(), 8, 4).steps)).toBe('x I3 a b y E1 c O1 d');
    expect(show(moveStep(gate(), 8, 6).steps)).toBe('x I2 a b E2 c y O1 d');
    // After the chain's last step, it stays outside.
    expect(show(moveStep([...gate(), block('z')], 9, 8).steps)).toBe('x I2 a b E1 c O1 d z y');
    // Nothing but a block can go there.
    expect(moveStep([...gate(), when], 9, 4)).toEqual({
      steps: null,
      words: 'This step doesn’t use a block, so it can’t go inside an “If”.',
    });
  });

  it('takes a part with nothing left, but never an if that others follow', () => {
    // d out of the plain otherwise, to the end.
    expect(moveStep(gate(), 7, 8)).toMatchObject({
      words: 'The “Otherwise” had no steps left, so it’s gone too.',
    });
    expect(show(moveStep(gate(), 7, 8).steps)).toBe('x I2 a b E1 c y d');
    // d to just above its own otherwise: inside the part above, not left to always happen.
    expect(show(moveStep(gate(), 7, 6).steps)).toBe('x I2 a b E2 c d y');
    // c out of the question in the middle: the plain otherwise covers its answers too.
    expect(moveStep(gate(), 5, 0).words).toBe(
      'The “Otherwise” had no steps left, so it’s gone too. Step 6, Otherwise, will cover those answers too.',
    );
    expect(show(moveStep(gate(), 5, 0).steps)).toBe('c x I2 a b O1 d y');
    // Moved below it, the plain otherwise is step 5.
    expect(moveStep(gate(), 5, 8).words).toMatch(/Step 5, Otherwise, will cover/);
    expect(moveStep([iff(1), block('a'), otherwise(1), block('b')], 1, 3)).toEqual({
      steps: null,
      words: DECISION_WORDS.needsOne,
    });
    expect(show(moveStep([iff(1), block('a'), block('b')], 1, 2).steps)).toBe('b a');
  });

  it('knows a step put back where it was from a change', () => {
    expect(moveStep(gate(), 2, 2).steps).toBeNull();
    expect(moveStep(gate(), 1, 1).steps).toBeNull();
    expect(show(moveStep(gate(), 2, 3).steps)).toBe('x I2 b a E1 c O1 d y');
  });

  it('frees a step the move leaves together with an if, and refuses the one that is moved', () => {
    const steps = [iff(1), block('a'), block('b'), block('c', { together: true })];
    const moved = moveStep(steps, 2, 0);
    expect(show(moved.steps)).toBe('b I1 a c');
    expect(moved.steps![3]!.together).toBe(false);
    expect(moved.words).toBe(DECISION_WORDS.notTogether);
    expect(moved.rewrite).toEqual([3]);
    const back = [block('b'), block('c', { together: true }), iff(1), block('a')];
    expect(moveStep(back, 1, 3)).toEqual({ steps: null, words: DECISION_WORDS.cantBeTogether });
  });
});

describe('deleting a decision (D’s words)', () => {
  it('lets an if on its own go at once, and says its steps will always happen', () => {
    const steps = [block('x'), iff(2), block('a'), block('b')];
    expect(askBeforeDelete(steps, 1)).toBeNull();
    expect(show(deleteStep(steps, 1).steps)).toBe('x a b');
    expect(deleteStep([iff(1), block('a')], 0).words).toBe(
      'Step 1 deleted. The step inside it will always happen.',
    );
    expect(deleteStep(steps, 1).words).toBe(
      'Step 2 deleted. The steps inside it will always happen.',
    );
  });

  it('asks before an if with an otherwise, keeps its steps and takes the rest', () => {
    expect(askBeforeDelete(gate(), 1)).toEqual({
      title: 'Delete step 2?',
      words:
        'Steps 5 to 8 go too. Steps 3 and 4 stay, and will always happen. You can’t undo this.',
    });
    expect(show(deleteStep(gate(), 1).steps)).toBe('x a b y');
  });

  it('asks before an otherwise, which goes with its steps', () => {
    expect(askBeforeDelete(gate(), 6)).toEqual({
      title: 'Delete step 7?',
      words: 'Step 8 goes too. To keep it, move it out first. You can’t undo this.',
    });
    expect(show(deleteStep(gate(), 6).steps)).toBe('x I2 a b E1 c y');
    expect(askBeforeDelete(gate(), 4)).toEqual({
      title: 'Delete step 5?',
      words:
        'Step 6 goes too. To keep it, move it out first. Step 7, Otherwise, will cover those answers too. You can’t undo this.',
    });
    expect(show(deleteStep(gate(), 4).steps)).toBe('x I2 a b O1 d y');
  });

  it('keeps the last step inside an if that others follow', () => {
    expect(deleteStep([iff(1), block('a'), otherwise(1), block('b')], 1)).toEqual({
      steps: null,
      words: DECISION_WORDS.needsOne,
    });
    expect(show(deleteStep(gate(), 7).steps)).toBe('x I2 a b E1 c y');
  });

  it('leaves a chain the plan check takes, whatever one step is moved or deleted', () => {
    const start = gate();
    for (let i = 0; i < start.length; i++) {
      const after = [deleteStep(start, i), ...start.map((_, to) => moveStep(start, i, to))].flatMap(
        (e) => (e.steps ? [e.steps] : []),
      );
      for (const steps of after) expect(checkPlan(steps, world), show(steps)).toEqual([]);
    }
    expect(start.filter(isDecision)).toHaveLength(3);
  });
});

describe('a decision’s words', () => {
  const words = (s: PlanStep) => stepWords(s, world);

  it('reads as a question, and as its answer no', () => {
    expect(words(iff(1))).toBe('If penguin is facing tree:');
    expect(words(iff(1, { details: [no] }))).toBe('If penguin isn’t facing tree:');
    expect(words(elseIf(1, { action: 'isToTheLeftOf' }))).toBe(
      'Otherwise, if penguin is to the left of tree:',
    );
    expect(words(otherwise(1))).toBe('Otherwise:');
  });

  it('has a phrase starting with "is" for every yes-or-no question, so no can be said', () => {
    for (const action of [
      'isFacing',
      'isCollidingWith',
      'isAbove',
      'isBelow',
      'isToTheRightOf',
      'isToTheLeftOf',
      'isInFrontOf',
      'isBehind',
    ])
      expect(words(iff(1, { action, details: [no] })), action).toMatch(/^If penguin isn’t \w/);
  });
});
