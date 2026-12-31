/** 3D text in a plan (spec 04, section 2.6): its words change with `setValue`, and are the learner's. */
import { describe, expect, it } from 'vitest';
import {
  ProductionSession,
  addObject,
  exampleProduction,
  sceneId,
  withFilmKind,
  type Production,
} from '@storystage/production';
import { checkProgram } from '@storystage/story-api/program-check';
import type { PlanStep } from './plans.ts';
import { PrompterRunner } from './runner.ts';
import type { Json, JsonObject } from './transport.ts';

const s2 = sceneId('s2');

/** The example with a sign in its second scene, as an Alice world's 3D text comes in. */
function withSign(): Production {
  const film = exampleProduction();
  const { transform } = film.scenes.find((s) => s.id === s2)!.setup.objects[0]!;
  const added = addObject(
    film,
    s2,
    { name: 'sign', class: 'Text', model: { standIn: 'Sign' }, transform },
    'Add sign',
  );
  if (!added.ok) throw new Error(added.refusal.code);
  return added.step.production;
}

const says = (text: string): PlanStep => ({
  words: 'The sign changes.',
  kind: 'do',
  actor: 'sign',
  action: 'setValue',
  target: '',
  details: [{ name: 'text', value: text }],
  line: '',
  sketch: '',
  together: false,
  repeat: 1,
  holds: 0,
  why: '',
});

describe('3D text', () => {
  const session = new ProductionSession<string>(withSign(), { check: (p) => checkProgram(p) });
  const runner = new PrompterRunner({
    session,
    source: 'prompter',
    scene: () => s2,
    backstageClass: () => null,
  });
  runner.begin('Make the sign say Beware of the fox');
  const propose = (text: string) =>
    runner.run('propose_plan' as never, { steps: [says(text)] } as unknown as JsonObject);

  it('says the learner’s words in a plan', () => {
    expect(propose('Beware of the fox')).toMatchObject({ ok: true });
  });

  it('never says words of Claude’s own', () => {
    const result = propose('Turn back now');
    expect(result.ok ? '' : result.message).toContain(
      'come from the script or the learner’s own words',
    );
  });
});

describe('a scene with 3D text and a 3D shape in it (S5, 30 Dec 2026)', () => {
  const step = (s: Partial<PlanStep>, d: Record<string, string> = {}): PlanStep => ({
    ...says(''),
    words: 'A step.',
    ...s,
    details: Object.entries(d).map(([name, value]) => ({ name, value })),
  });
  const STEPS = [
    step({ kind: 'when', action: 'clickOnObject', actor: 'ball' }),
    step({ action: 'setValue' }, { text: 'Beware of the fox' }),
    step({ actor: 'ball', action: 'move' }, { direction: 'up', amount: '1' }),
    step({ actor: 'penguin', action: 'turnToFace', target: 'ball' }),
    step({ actor: 'ball', action: 'moveTo', target: 'sign' }),
  ];
  /** Both as Backstage adds them: a shape is a `Prop`, and 3D text a `Text`. */
  function setUp(steps: PlanStep[]) {
    let film = withFilmKind(exampleProduction(), 'interactive');
    const { transform } = film.scenes.find((s) => s.id === s2)!.setup.objects[0]!;
    for (const o of [
      { name: 'sign', class: 'Text', model: { standIn: 'Keep out', shape: 'text' }, transform },
      { name: 'ball', class: 'Prop', model: { standIn: 'Ball', shape: 'ball' }, transform },
    ] as const) {
      const added = addObject(film, s2, o, `Add ${o.name}`);
      if (!added.ok) throw new Error(added.refusal.code);
      film = added.step.production;
    }
    const session = new ProductionSession<string>(film, { check: (p) => checkProgram(p) });
    const runner = new PrompterRunner({
      session,
      source: 'prompter',
      scene: () => s2,
      backstageClass: () => null,
    });
    const plan = { plan: 'p1', frame: null, steps } as unknown as Json;
    runner.begin('Make the sign say Beware of the fox', { agreedPlan: plan });
    const run = (name: string, input: object) =>
      runner.run(name as never, { narration: 'A block.', ...input } as unknown as JsonObject);
    return { session, runner, run };
  }

  it('takes a plan about them, and builds every step of it', () => {
    const { session, runner, run } = setUp(STEPS);
    expect(runner.checkSteps(STEPS, null)).toEqual([]);
    const when = run('add_event_listener', {
      event: 'clickOnObject',
      objects: ['ball'],
      other_objects: [],
      plan_step: 1,
    });
    expect(when).toMatchObject({ ok: true });
    const inside = when.ok ? when.ids?.block : undefined;
    STEPS.slice(1).forEach((s, i) => {
      const result = run('insert_statement', {
        method: 'myFirstMethod',
        parent_block: inside,
        position: 'end',
        target: s.actor,
        procedure: s.action,
        arguments: s.target ? [{ name: 'target', value: s.target }] : s.details,
        plan_step: i + 2,
      });
      expect(result.ok ? '' : result.message, s.action).toBe('');
    });
    expect(checkProgram(session.program())).toEqual([]);
    expect(runner.progress(STEPS, null, new Set())).toEqual(STEPS.map(() => true));
  });

  it('says that neither has joints to move, not to choose a model first', () => {
    const { runner } = setUp([]);
    for (const actor of ['sign', 'ball'])
      expect(
        runner
          .checkSteps(
            [
              step(
                { actor: `${actor}.head`, action: 'turn' },
                { direction: 'left', amount: '0.25' },
              ),
            ],
            null,
          )
          .map((p) => p.message),
      ).toEqual([`The ${actor} has no joints to move.`]);
  });
});
