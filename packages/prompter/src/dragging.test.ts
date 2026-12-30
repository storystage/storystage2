/** Things the viewer moves as the film plays (spec 23; spec 04, section 6.10). */
import { describe, expect, it } from 'vitest';
import {
  ProductionSession,
  exampleProduction,
  sceneId,
  withFilmKind,
} from '@storystage/production';
import { checkProgram } from '@storystage/story-api/program-check';
import { listenerFits, type PlanStep } from './plans.ts';
import { stepsDone } from './progress.ts';
import { PrompterRunner } from './runner.ts';
import type { Json, JsonObject } from './transport.ts';

type Details = Readonly<Record<string, string>>;
const step = (s: Partial<PlanStep>, d: Details = {}): PlanStep => ({
  words: 'A step.',
  kind: 'when',
  actor: 'penguin',
  action: 'letViewerMove',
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
const move = (s: Partial<PlanStep> = {}, d: Details = {}) => step(s, d);
const drop = (s: Partial<PlanStep> = {}, d: Details = {}) =>
  step({ action: 'droppedOn', target: 'fox', ...s }, d);
const up = (actor: string) =>
  step({ kind: 'do', action: 'move', actor }, { direction: 'up', amount: '1' });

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
  runner.begin('build it', { agreedPlan: { plan: 'p1', frame: null, steps } as unknown as Json });
  const run = (name: string, input: object) =>
    runner.run(name as never, { narration: 'A block.', ...input } as unknown as JsonObject);
  const listen = (n: number, objects: string[], others: string[] = []) =>
    run('add_event_listener', {
      event: steps[n - 1]!.action,
      objects,
      other_objects: others,
      plan_step: n,
    });
  const scene = () => session.program().types.find((t) => t.name === 'Scene2')!;
  return { session, runner, run, listen, scene };
}
const check = (steps: PlanStep[], kind?: 'interactive' | 'linear') =>
  setUp([], kind)
    .runner.checkSteps(steps, null)
    .map((p) => `${p.step}: ${p.message}`);
const words = (s: PlanStep) => setUp().runner.stepWords(s, null, []);

describe('letting the viewer move things', () => {
  it('takes one thing, two, or a list, and says them all', () => {
    expect(check([move()])).toEqual([]);
    expect(words(move())).toBe('Let the viewer move penguin.');
    expect(words(move({ target: 'fox' }))).toBe('Let the viewer move penguin and fox.');
    const listed = move({ actor: 'this' }, { objects: 'penguin, fox' });
    expect(check([listed])).toEqual([]);
    expect(words(listed)).toBe('Let the viewer move penguin and fox.');
  });

  it('refuses one with nothing to move, the camera, or somebody who isn’t there', () => {
    expect(check([move({ actor: 'this' })])).toEqual([
      '1: “let the viewer move …” needs at least one thing.',
    ]);
    expect(check([move({ actor: 'camera' })])).toEqual([
      '1: “let the viewer move …” can’t use camera, as it can’t be seen in the film.',
    ]);
    expect(check([move({}, { objects: 'dragon' })])).toEqual([
      expect.stringMatching(/^1: There’s no dragon in this scene yet/),
    ]);
  });

  it('holds no steps, as it works by itself', () => {
    expect(check([move(), up('fox')])).toEqual([
      expect.stringMatching(/^2: Nothing goes inside “let the viewer move …”/),
    ]);
  });

  it('is refused in a linear film', () => {
    expect(check([move()], 'linear')).toEqual([expect.stringMatching(/^1: This film is linear/)]);
  });

  it('builds everything the step names, and nothing less', () => {
    const { listen, scene, session } = setUp([move({ target: 'fox' })]);
    expect(listen(1, ['penguin'])).toMatchObject({ error: 'not_in_plan' });
    expect(listen(1, ['penguin', 'fox'])).toMatchObject({ ok: true });
    expect(scene().listeners.at(-1)).toMatchObject({ event: 'letViewerMove', body: [] });
    expect(checkProgram(session.program())).toEqual([]);
  });
});

describe('dropping one thing on another', () => {
  it('needs what’s dropped to be something the viewer can move', () => {
    const never =
      'The viewer can’t move penguin, so this never runs. Add it to “let the viewer move”.';
    expect(check([drop()])).toEqual([`1: ${never}`]);
    expect(check([move({ actor: 'fox' }), drop()])).toEqual([`2: ${never}`]);
    expect(check([move(), drop()])).toEqual([]);
    // In either order: both hold for the whole scene.
    expect(check([drop(), up('fox'), move()])).toEqual([]);
  });

  it('counts what the scene already lets the viewer move', () => {
    const { listen, runner } = setUp([move()]);
    expect(listen(1, ['penguin'])).toMatchObject({ ok: true });
    runner.end();
    expect(runner.checkSteps([drop()], null)).toEqual([]);
    expect(runner.checkSteps([drop({ actor: 'fox', target: 'penguin' })], null)).toHaveLength(1);
  });

  it('says which is dropped, and on what', () => {
    expect(words(drop())).toBe('When penguin is dropped on fox.');
    expect(words(drop({}, { objects: 'camera', onto: 'tree' }))).toBe(
      'When penguin or camera is dropped on fox or tree.',
    );
    expect(check([move(), drop({ target: '' })])).toEqual([
      '2: “when … is dropped on …” needs two things: what’s dropped, and what it’s dropped on.',
    ]);
  });

  it('builds it only the way round the step says', () => {
    const steps = [move({ target: 'fox' }), drop()];
    const { listen, scene, session } = setUp(steps);
    listen(1, ['penguin', 'fox']);
    expect(listen(2, ['fox'], ['penguin'])).toMatchObject({
      error: 'not_in_plan',
      message: expect.stringContaining('penguin dropped on fox') as string,
    });
    expect(listen(2, ['penguin'], ['fox'])).toMatchObject({ ok: true });
    expect(
      scene()
        .listeners.at(-1)
        ?.params.map((p) => p.name),
    ).toEqual(['object', 'target']);
    expect(checkProgram(session.program())).toEqual([]);
    // And ticks only that way round, in Plan only.
    const ticks = (plan: PlanStep[]) =>
      stepsDone(plan, {
        type: scene(),
        classOf: () => 'Biped',
        objects: [],
        lines: new Map(),
        counts: () => true,
        staged: false,
        listenerFits: (s, l) =>
          listenerFits(s, l, new Map(scene().fields.map((f) => [f.id, f.name])), (name) =>
            scene().fields.some((f) => f.name === name),
          ),
      });
    expect(ticks(steps)).toEqual([true, true]);
    expect(ticks([move(), drop({ actor: 'fox', target: 'penguin' })])).toEqual([false, false]);
    // A drop waits its turn unless the step says otherwise (spec 23, section 9).
    const again = (multipleEventPolicy: string) =>
      ticks([steps[0]!, drop({}, { multipleEventPolicy })])[1];
    expect(again('enqueue')).toBe(true);
    expect(again('ignore')).toBe(false);
  });

  it('lets a step use what was dropped, and what it was dropped on', () => {
    expect(check([move(), drop(), up('{object}'), up('{target}')])).toEqual([]);
    expect(check([move(), drop(), step({ ...up('{object}'), action: 'walk' })])).toEqual([
      '3: To have the one dropped “walk”, name penguin instead.',
    ]);
    expect(check([move(), drop(), { ...up('penguin'), target: '{target}' }])).toEqual([
      '3: To use the one it was dropped on in a “move” block, name fox instead.',
    ]);
    const either = drop({}, { objects: 'fox' });
    expect(check([move(), either, step({ ...up('{object}'), action: 'walk' })])).toEqual([
      '3: The one dropped could be any of the things in this event, so it may not be able to “walk”. Name who does this step instead.',
    ]);
  });
});

describe('an event’s words, once a learner has changed its step', () => {
  it('names who and what it’s about', () => {
    expect(words(step({ action: 'collisionStart', target: 'fox' }))).toBe(
      'When penguin touches fox.',
    );
    expect(words(step({ action: 'proximityEnter', target: 'fox' }, { distance: '2' }))).toBe(
      'When penguin gets within 2 of fox.',
    );
    expect(words(step({ action: 'moveWithArrowKeys' }))).toBe('Move penguin with the arrow keys.');
    expect(words(step({ action: 'timer', actor: 'this' }, { seconds: '3' }))).toBe(
      'Every 3 seconds.',
    );
  });
});
