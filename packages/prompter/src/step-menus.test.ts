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
import type { StepInput } from './step-blocks.ts';
import {
  comparisonsFor,
  namesFor,
  type StepAnswer,
  type StepName,
  type StepQuestion,
} from './step-menus.ts';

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
const make = (name: string, type = 'WholeNumber', value = '0') =>
  step({ kind: 'variable', actor: 'this', action: name }, { type, value });
const when = (action: string, s: Partial<PlanStep> = {}) =>
  step({ kind: 'when', actor: 'this', action, ...s });
const clicked = when('clickOnObject', { actor: 'penguin', target: 'fox' });
const pressed = when('numberKeyPress');
const move = step({}, { direction: 'forward', amount: '1' });

const session = new ProductionSession<string>(withFilmKind(exampleProduction(), 'interactive'), {
  check: (p) => checkProgram(p),
});
const runner = new PrompterRunner({
  session,
  source: 'prompter',
  scene: () => sceneId('s2'),
  backstageClass: () => 'Prop',
});
const names = (...before: PlanStep[]) => runner.stepNames(before, null);
const values = (list: readonly StepName[]) => list.map((n) => n.value);

describe('the names a step can use', () => {
  it('gives variables anywhere, and what an event gives only inside it', () => {
    expect(names()).toEqual([]);
    expect(names(make('score'))).toEqual([
      {
        value: '{score}',
        words: 'score',
        type: 'WholeNumber',
        from: 'variable',
        acts: false,
        help: null,
      },
    ]);
    expect(names(make('score'), pressed)).toMatchObject([
      { value: '{number}', words: 'the number pressed', from: 'event', acts: false },
      { value: '{score}', from: 'variable' },
    ]);
    // A click gives its place on the picture too.
    expect(names(clicked)).toMatchObject([
      { value: '{model}', from: 'event', acts: true },
      {
        value: '{x}',
        words: 'the click’s distance from the left',
        help: 'From 0 at the left to 1 at the right. The middle is 0.5.',
      },
      { value: '{y}', type: 'Number', acts: false },
    ]);
    expect(values(names(clicked, pressed))).toEqual(['{number}']);
  });

  it('says which can act, and leaves them out of the actors', () => {
    expect(runner.stepActors([clicked], null)).not.toContain('{model}');
    expect(runner.stepBlocks('{model}', [clicked], null).map((b) => b.name)).toContain('move');
    expect(runner.stepBlocks('{number}', [pressed], null)).toEqual([]);
  });

  it('fits them to a setting', () => {
    const all = names(
      make('score'),
      make('hint', 'Text', 'Hi'),
      make('open', 'Boolean', 'false'),
      clicked,
    );
    expect(values(namesFor('Number', all))).toEqual(['{x}', '{y}', '{score}']);
    expect(values(namesFor('Boolean', all))).toEqual(['{open}']);
    expect(values(namesFor('Text', all))).toEqual(['{x}', '{y}', '{score}', '{hint}', '{open}']);
    expect(values(namesFor('Thing', all))).toEqual(['{model}']);
  });
});

describe('the questions', () => {
  it('asks a name about its value, and somebody an event gives about both', () => {
    const asked = (actor: string, ...before: PlanStep[]) =>
      runner.stepQuestions(actor, before, null);
    expect(asked('{score}', make('score'))).toEqual([
      { name: '', words: '', inputs: [], answer: 'WholeNumber' },
    ]);
    expect(asked('{model}', clicked)[0]).toMatchObject({ name: '', answer: 'someone' });
    expect(asked('{model}', clicked).map((q) => q.name)).toContain('isFacing');
    expect(asked('{model}')).toEqual([]);
    expect(asked('{key}', when('keyPress'))).toEqual([]);
    expect(asked('penguin').find((q) => q.name === 'getDistanceTo')).toMatchObject({
      answer: 'Number',
      inputs: [{ filledBy: 'target' }],
    });
  });

  it('marks the scene’s old random number as replaced, for a plan that asks it already', () => {
    const old = runner.stepQuestions('this', [], null).filter((q) => q.replaced);
    expect(old.map((q) => q.name)).toEqual(['getRandomWholeNumber']);
    expect(old[0]).toMatchObject({ answer: 'WholeNumber' });
    // The plan check still takes it, so the plan can still be built.
    const asks = step(
      { kind: 'if', actor: 'this', action: 'getRandomWholeNumber', holds: 1 },
      { a: '1', b: '6', is: 'equal', value: '6' },
    );
    expect(runner.checkSteps([asks, move], null)).toEqual([]);
  });

  it('compares each answer only as the plan check lets it be', () => {
    const ways = (a: StepAnswer) => comparisonsFor(a).map((c) => c.is);
    expect(ways('Boolean')).toEqual(['true', 'false']);
    expect(ways('Text')).toEqual(['equal', 'sameWord', 'notEqual']);
    expect(ways('someone')).toEqual(['equal', 'notEqual']);
    expect(ways('Number')).toHaveLength(6);
    expect(ways('Number')).not.toContain('sameWord');
    expect(comparisonsFor('someone').map((c) => c.words)).toEqual(['is', 'isn’t']);
    expect(comparisonsFor('Text').map((c) => c.words)).toEqual([
      'is equal to',
      'is equal to, ignoring capitals',
      'isn’t equal to',
    ]);
  });

  // The menus and the plan check must agree, or the learner could choose a step that's refused.
  it('offers nothing the plan check refuses', () => {
    const fill = (i: StepInput): string | null =>
      i.objects
        ? (i.objects[0] ?? null)
        : ({ Number: '1', WholeNumber: '1', Text: 'Hi', Boolean: 'true' }[i.type as string] ??
          null);
    const other: Record<StepAnswer, string> = {
      Boolean: '',
      Text: 'Hi',
      Number: '1',
      WholeNumber: '1',
      someone: 'fox',
    };
    const refused: string[] = [];
    const skipped = new Set<string>();
    let tried = 0;
    const befores = [
      [make('score'), make('hint', 'Text', 'Hi'), make('open', 'Boolean', 'false'), clicked],
      [pressed],
      [when('collisionStart', { actor: 'penguin', target: 'fox' })],
      [when('arrowKeyPress')],
    ];
    const step_ = (actor: string, q: StepQuestion, is: string): PlanStep | null => {
      const details: Record<string, string> = {};
      let target = '';
      for (const i of q.inputs) {
        const value = fill(i);
        if (value === null) return null;
        if (i.filledBy === 'target') target = value;
        else details[i.name] = value;
      }
      if (q.answer !== 'Boolean') details.value = other[q.answer];
      return step({ kind: 'if', actor, action: q.name, target, holds: 1 }, { ...details, is });
    };
    for (const before of befores)
      for (const actor of runner.questionActors(before, null))
        for (const q of runner.stepQuestions(actor, before, null))
          for (const { is } of comparisonsFor(q.answer)) {
            const made = step_(actor, q, is);
            if (!made) {
              skipped.add(q.name);
              continue;
            }
            tried++;
            const found = runner.checkSteps([...before, made, move], null);
            if (found.length) refused.push(`${actor} ${q.name} ${is}: ${found[0]!.message}`);
          }
    expect(refused).toEqual([]);
    expect(tried).toBeGreaterThan(100);
    // Settings this test can't fill in: they're choices or places, not faults in the menus.
    expect([...skipped].sort()).toEqual([]);
  });
});
