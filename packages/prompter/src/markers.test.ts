/** Markers in a plan and a build (spec 04, section 6.12; the rule is spec 02, section 2a). */
import { describe, expect, it } from 'vitest';
import type { FieldDecl, MethodDecl, NodeId, Program } from '@storystage/ast';
import {
  ProductionSession,
  exampleProduction,
  sceneId,
  withFilmKind,
  withMarkerFields,
  type Production,
} from '@storystage/production';
import type { TrackSetup } from '@storystage/story-api';
import { checkProgram } from '@storystage/story-api/program-check';
import { productionData } from './context.ts';
import type { PlanStep } from './plans.ts';
import { quotedEvent } from './variables.ts';
import { PrompterRunner } from './runner.ts';
import type { Json, JsonObject } from './transport.ts';

const place = {
  position: { x: 2, y: 0, z: 3 },
  rotation: { x: 0, y: 0, z: 0, w: 1 },
  scale: { x: 1, y: 1, z: 1 },
};

/** The example film, interactive, with `marker1` in its second scene, and the scene's own moves. */
function film(): Production {
  const base = withFilmKind(exampleProduction(), 'interactive');
  const scenes = base.scenes.map((s) =>
    s.id === 's2'
      ? { ...s, setup: { ...s.setup, markers: [{ id: 'marker1', transform: place }] } }
      : s,
  );
  const made = withMarkerFields(base.program, scenes);
  const own = (name: string, input: string, type: string): MethodDecl => ({
    id: `${name}M` as NodeId,
    kind: 'method',
    name,
    returns: null,
    params: [
      {
        id: `${name}P` as NodeId,
        kind: 'parameter',
        name: input,
        type: { kind: 'story', name: type },
        default: null,
      },
    ],
    body: [],
  });
  const program: Program = {
    ...made.program,
    types: made.program.types.map((t) =>
      t.name === 'Scene2'
        ? {
            ...t,
            methods: [...t.methods, own('gather', 'spot', 'Marker'), own('cheer', 'who', 'Thing')],
          }
        : t,
    ),
  };
  return { ...base, scenes: made.scenes, program };
}

const step = (s: Partial<PlanStep> = {}): PlanStep => ({
  words: 'Something happens.',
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
  why: 'To show it.',
  ...s,
});
const pairs = (values: Record<string, string>) =>
  Object.entries(values).map(([name, value]) => ({ name, value }));

function setUp(steps: PlanStep[] = []) {
  const session = new ProductionSession<string>(film(), { check: (p) => checkProgram(p) });
  const runner = new PrompterRunner({
    session,
    source: 'prompter',
    scene: () => sceneId('s2'),
    backstageClass: () => null,
  });
  runner.begin('go', { agreedPlan: { plan: 'p1', frame: null, steps } as unknown as Json });
  const run = (name: string, input: object) =>
    runner.run(name as never, { narration: 'It happens.', plan_step: 1, ...input } as JsonObject);
  return { session, runner, run };
}
const check = (s: Partial<PlanStep>) =>
  setUp()
    .runner.checkSteps([step(s)], null)
    .map((p) => p.message);
const cant = (block: string) =>
  `A ${block} block can’t use marker1, as a marker is only a place to go to or face.`;

describe('a marker as a target (spec 04, section 6.12)', () => {
  it.each([
    ['camera', 'moveAndOrientTo'],
    ['camera', 'pointAt'],
    ['camera', 'focusOn'],
    ['penguin', 'walkTo'],
    ['penguin', 'moveTo'],
    ['penguin', 'turnToFace'],
  ])('lets the %s %s one, and builds it', (actor, action) => {
    const agreed = step({ actor, action, target: 'marker1' });
    expect(check(agreed)).toEqual([]);
    const { run, session } = setUp([agreed]);
    expect(
      run('insert_statement', {
        method: 'myFirstMethod',
        position: 'end',
        target: actor,
        procedure: action,
        arguments: pairs({ target: 'marker1' }),
        details: [],
        line: '',
      }),
    ).toMatchObject({ ok: true });
    const scene = session.program().types.find((t) => t.name === 'Scene2')!;
    const marker = scene.fields.find((f: FieldDecl) => f.name === 'marker1')!;
    expect(JSON.stringify(scene.methods[0]!.body)).toContain(marker.id);
  });

  it('takes one given as the setting, or as both', () => {
    const both = { action: 'walkTo', details: pairs({ target: 'marker1' }) };
    expect(check(both)).toEqual([]);
    expect(check({ ...both, target: 'marker1' })).toEqual([]);
  });

  it('takes one as whose left and right a move goes by', () => {
    expect(
      check({ details: pairs({ direction: 'left', amount: '1', asSeenBy: 'marker1' }) }),
    ).toEqual([]);
  });

  it('refuses one where a block needs a thing', () => {
    expect(check({ action: 'setVehicle', target: 'marker1' })).toEqual([cant('setVehicle')]);
    expect(check({ action: 'setVehicle', details: pairs({ vehicle: 'marker1' }) })).toEqual([
      cant('setVehicle'),
    ]);
    expect(
      check({
        actor: 'camera',
        action: 'moveAndOrientToAGoodVantagePointOf',
        target: 'marker1',
      }),
    ).toEqual([cant('moveAndOrientToAGoodVantagePointOf')]);
    expect(
      check({
        actor: 'camera',
        action: 'frameShot',
        details: pairs({ shot: 'midShot', targets: 'penguin, marker1' }),
      }),
    ).toEqual([cant('frameShot')]);
  });

  it("doesn't take a word for a marker", () => {
    expect(check({ action: 'say', details: pairs({ text: 'marker1' }) })).not.toContain(
      cant('say'),
    );
  });

  it("goes in a learner's own block only where it wants a marker", () => {
    expect(check({ actor: 'this', action: 'gather', target: 'marker1' })).toEqual([]);
    expect(check({ actor: 'this', action: 'cheer', target: 'marker1' })).toEqual([cant('cheer')]);
    expect(check({ actor: 'this', action: 'cheer', target: 'penguin' })).toEqual([]);
  });
});

describe('a marker does nothing itself (spec 04, section 6.12)', () => {
  const place = 'marker1 is a marker, so it only marks a place and can’t do anything.';

  it("isn't who does a step", () => {
    const why = `${place} Have someone else do this, or go to the marker or face it.`;
    expect(
      check({ actor: 'marker1', details: pairs({ direction: 'forward', amount: '1' }) }),
    ).toEqual([why]);
    expect(check({ actor: 'marker1', action: 'moveTo', target: 'penguin' })).toEqual([why]);
  });

  it("isn't changed by a step", () => {
    expect(
      check({
        kind: 'change',
        actor: 'marker1',
        action: 'opacity',
        details: pairs({ value: '0.5' }),
      }),
    ).toEqual([`${place} The learner can move it in the scene view.`]);
  });

  it("isn't what an event is about", () => {
    const about = (event: string) =>
      `${quotedEvent(event)} can’t use marker1, as a marker is only a place to go to or face.`;
    expect(check({ kind: 'when', actor: 'marker1', action: 'moveWithArrowKeys' })).toEqual([
      about('moveWithArrowKeys'),
    ]);
    expect(
      check({
        kind: 'when',
        action: 'proximityEnter',
        target: 'marker1',
        details: pairs({ distance: '1' }),
      }),
    ).toEqual([about('proximityEnter')]);
    expect(check({ kind: 'when', actor: 'marker1', action: 'clickOnObject' })).toEqual([
      about('clickOnObject'),
    ]);
  });

  it('is refused by the build too, if a plan ever let one through', () => {
    const steps = [
      step({ actor: 'marker1', details: pairs({ direction: 'forward', amount: '1' }) }),
    ];
    expect(
      setUp(steps).run('insert_statement', {
        method: 'myFirstMethod',
        position: 'end',
        target: 'marker1',
        procedure: 'move',
        arguments: steps[0]!.details,
        details: [],
        line: '',
      }),
    ).toMatchObject({ ok: false });
  });
});

describe("the step editor's menus (spec 04, section 6.9)", () => {
  it('never offers a marker as who does a step', () => {
    const actors = setUp().runner.stepActors([], null);
    expect(actors).toContain('penguin');
    expect(actors).not.toContain('marker1');
    expect(setUp().runner.stepBlocks('marker1', [], null)).toEqual([]);
  });

  it('offers one only where a block takes it', () => {
    const blocks = setUp().runner.stepBlocks('penguin', [], null);
    const objects = (name: string) =>
      blocks.find((b) => b.name === name)?.inputs.find((i) => i.objects)?.objects;
    expect(objects('walkTo')).toContain('marker1');
    expect(objects('turnToFace')).toContain('marker1');
    expect(objects('setVehicle')).not.toContain('marker1');
    expect(objects('setVehicle')).toContain('camera');
  });
});

describe('what the Prompter is sent', () => {
  it('names each marker as the code does', () => {
    const p = film();
    const data = JSON.stringify(productionData(p, { scene: sceneId('s2') }));
    expect(data).toContain('"markers":[{"id":"marker1","position":[2,0,3]}]');
  });

  it('names each track, with its ends and its length, and none of the points between (spec 24)', () => {
    const at = (x: number, y: number, z: number) => ({ position: { x, y, z } });
    const setupWith = (tracks: readonly TrackSetup[]) => {
      const p = film();
      const scenes = p.scenes.map((s) =>
        s.id === 's2' ? { ...s, setup: { ...s.setup, tracks } } : s,
      );
      const data = productionData({ ...p, scenes }, { scene: sceneId('s2') });
      return data.setup as { tracks?: unknown };
    };
    const tracks: TrackSetup[] = [
      { id: 'hill', points: [at(0, 0, 0), at(3, 0, 4), at(3, 0, 10.004)], looped: false },
      {
        id: 'railway',
        points: [at(1, 0, 1), at(5, 0, 1), at(5, 0, 4)],
        looped: true,
        rails: { gauge: 0.6 },
      },
    ];
    expect(setupWith(tracks).tracks).toEqual([
      { id: 'hill', start: [0, 0, 0], end: [3, 0, 10], metres: 11 },
      { id: 'railway', start: [1, 0, 1], looped: true, metres: 12, rails: true },
    ]);
    // Nothing at all where there are none, so other films' requests don't grow.
    expect(setupWith([])).not.toHaveProperty('tracks');
  });
});
