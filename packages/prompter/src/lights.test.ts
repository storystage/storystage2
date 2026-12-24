import { readFileSync } from 'node:fs';
import {
  ProductionSession,
  SPOT_TILT,
  exampleProduction,
  sceneId,
  tiltOf,
  turnOf,
} from '@storystage/production';
import type { LightLook } from '@storystage/story-api';
import { checkProgram } from '@storystage/story-api/program-check';
import { describe, expect, it } from 'vitest';
import { productionData } from './context.ts';
import { LIGHTS_SHINE } from './lights.ts';
import type { PlanStep } from './plans.ts';
import { PrompterRunner } from './runner.ts';
import type { ToolName } from './tool-names.ts';
import type { ToolOutcome } from './tools.ts';
import type { Json, JsonObject } from './transport.ts';

// The three lights in Props (spec 21 section 5); their values here are the tests' own.
const LOOKS: Record<string, LightLook> = {
  'storystage/Light/spotlight': { kind: 'spot', colour: '#ffffff', brightness: 1, reach: 12 },
  'storystage/Light/lamplight': { kind: 'point', colour: '#ffd9a0', brightness: 0.6, reach: 6 },
};
const SPOT = 'storystage/Light/spotlight';
const LAMP = 'storystage/Light/lamplight';

function setUp(withLooks = true) {
  const session = new ProductionSession<string>(exampleProduction(), {
    check: (p) => checkProgram(p),
  });
  const runner = new PrompterRunner({
    session,
    source: 'prompter',
    scene: () => sceneId('s2'),
    backstageClass: (id) => (id in LOOKS ? 'Light' : null),
    ...(withLooks ? { backstageLight: (id: string) => LOOKS[id] ?? null } : {}),
    checkResult: () => null,
  });
  const run = (name: ToolName, input: unknown): ToolOutcome =>
    runner.run(name, input as JsonObject);
  const objects = () => session.production().scenes.find((s) => s.id === 's2')!.setup.objects;
  const object = (id: string) => objects().find((o) => o.id === id)!;
  return { session, runner, run, objects, object };
}

const step = (s: Partial<PlanStep>): PlanStep => ({
  words: 'A light comes on.',
  kind: 'add',
  actor: 'spot',
  action: SPOT,
  target: '',
  details: [],
  line: '',
  sketch: '',
  together: false,
  repeat: 1,
  holds: 0,
  why: 'So we can see the fox.',
  ...s,
});
const agreed = (steps: PlanStep[]): { agreedPlan: Json } => ({
  agreedPlan: { plan: 'p1', frame: null, steps } as unknown as Json,
});
const add = (item: string, name: string, extra: JsonObject = {}, n = 1) => ({
  backstage_item: item,
  name,
  position: { x: 1, y: 0, z: 2 },
  narration: 'A light comes on.',
  plan_step: n,
  ...extra,
});
const change = (actor: string, action: string, value: string) =>
  step({ kind: 'change', actor, action, details: [{ name: 'value', value }] });
const set = (object: string, property: string, value: string, n = 1) => ({
  object,
  property,
  value,
  narration: 'x',
  plan_step: n,
});

describe('the Prompter places lights as the studio does (spec 21 section 5)', () => {
  it('puts a light given y 0 up, and points a spotlight down the way it turns', () => {
    const { runner, run, object } = setUp();
    const turn = [{ name: 'turn_degrees', value: '90' }];
    runner.begin(
      'add lights',
      agreed([
        step({ details: turn }),
        step({ actor: 'lamp', action: LAMP }),
        step({ actor: 'high', action: LAMP }),
      ]),
    );
    expect(run('add_model', add(SPOT, 'spot', { turn_degrees: 90 }))).toMatchObject({
      ok: true,
      summary: expect.stringContaining('2 m up'),
    });
    expect(run('add_model', add(LAMP, 'lamp', {}, 2))).toMatchObject({ ok: true });
    expect(
      run('add_model', add(LAMP, 'high', { position: { x: 0, y: 3, z: 0 } }, 3)),
    ).toMatchObject({ ok: true });
    runner.end();
    const spot = object('spot');
    expect(spot.transform.position).toEqual({ x: 1, y: 2, z: 2 });
    expect(turnOf(spot.transform.rotation)).toBeCloseTo(0.25);
    expect(tiltOf(spot.transform.rotation)).toBeCloseTo(SPOT_TILT);
    // A lamp shines all round, so it isn't tilted; a y the model gives is where it goes.
    expect(object('lamp').transform.position.y).toBe(2);
    expect(tiltOf(object('lamp').transform.rotation)).toBeCloseTo(0);
    expect(object('high').transform.position.y).toBe(3);
  });

  it("adds a spotlight level when the studio doesn't say which lights are spotlights", () => {
    const { runner, run, object } = setUp(false);
    runner.begin('add', agreed([step({})]));
    expect(run('add_model', add(SPOT, 'spot'))).toMatchObject({ ok: true });
    runner.end();
    expect(tiltOf(object('spot').transform.rotation)).toBeCloseTo(0);
  });

  it("says a light past the first three won't shine, and production data marks it", () => {
    const { runner, run, session } = setUp();
    const names = ['a', 'b', 'c', 'd'];
    runner.begin('lamps', agreed(names.map((actor) => step({ actor, action: LAMP }))));
    const results = names.map((name, i) => run('add_model', add(LAMP, name, {}, i + 1)));
    runner.end();
    expect(LIGHTS_SHINE).toBe(3);
    for (const r of results.slice(0, 3))
      expect((r as { summary?: string }).summary).not.toMatch(/won't shine/);
    expect(results[3]).toMatchObject({ summary: expect.stringContaining("won't shine") });
    const data = productionData(session.production(), { scene: sceneId('s2') });
    const objects = (data.setup as { objects: JsonObject[] }).objects;
    expect(objects.filter((o) => o.shines === false).map((o) => o.id)).toEqual(['d']);
  });

  it("refuses a light's size when it's added", () => {
    const { runner, run } = setUp();
    runner.begin('add', agreed([step({ details: [{ name: 'scale', value: '2' }] })]));
    expect(run('add_model', add(SPOT, 'spot', { scale: 2 }))).toMatchObject({
      error: 'bad_argument',
    });
    runner.end();
  });
});

describe("the Prompter changes a light's set-up (spec 21 section 5)", () => {
  /** A scene with a spotlight, turned to 90 degrees. */
  function withSpot(withLooks = true) {
    const made = setUp(withLooks);
    made.runner.begin('add', agreed([step({ details: [{ name: 'turn_degrees', value: '90' }] })]));
    made.run('add_model', add(SPOT, 'spot', { turn_degrees: 90 }));
    made.runner.end();
    return made;
  }

  it('turns it and keeps its tilt', () => {
    const { runner, run, object } = withSpot();
    runner.begin('turn', agreed([change('spot', 'turn_degrees', '180')]));
    expect(run('set_property', set('spot', 'turn_degrees', '180'))).toMatchObject({ ok: true });
    runner.end();
    const { rotation } = object('spot').transform;
    expect(turnOf(rotation)).toBeCloseTo(0.5);
    expect(tiltOf(rotation)).toBeCloseTo(SPOT_TILT);
  });

  it("sets its brightness, colour and reach, keeping only what differs from its item's", () => {
    const { runner, run, object, session } = withSpot();
    runner.begin(
      'light',
      agreed([
        change('spot', 'brightness', '0.4'),
        change('spot', 'colour', 'blue'),
        change('spot', 'reach', '20'),
      ]),
    );
    expect(run('set_property', set('spot', 'brightness', '0.4'))).toMatchObject({ ok: true });
    expect(run('set_property', set('spot', 'colour', 'blue', 2))).toMatchObject({ ok: true });
    expect(run('set_property', set('spot', 'reach', '20', 3))).toMatchObject({ ok: true });
    runner.end();
    expect(object('spot').light).toEqual({ brightness: 0.4, colour: 'blue', reach: 20 });
    const data = productionData(session.production(), { scene: sceneId('s2') });
    const spot = (data.setup as { objects: JsonObject[] }).objects.find((o) => o.id === 'spot');
    expect(spot).toMatchObject({ light: { brightness: 0.4, colour: 'blue', reach: 20 } });
    expect(spot).not.toHaveProperty('shines');

    // Put back to its item's own, a value leaves nothing in the film.
    runner.begin('back', agreed([change('spot', 'brightness', '1')]));
    expect(run('set_property', set('spot', 'brightness', '1'))).toMatchObject({ ok: true });
    runner.end();
    expect(object('spot').light).toEqual({ colour: 'blue', reach: 20 });
  });

  it('keeps every value it is given when the studio gives no item values', () => {
    const { runner, run, object } = withSpot(false);
    runner.begin('light', agreed([change('spot', 'brightness', '1')]));
    expect(run('set_property', set('spot', 'brightness', '1'))).toMatchObject({ ok: true });
    runner.end();
    expect(object('spot').light).toEqual({ brightness: 1 });
  });

  it("refuses what a light can't have, and a light's values on anything else", () => {
    const { runner, run } = withSpot();
    const refused = (object: string, property: string, value: string) => {
      runner.begin('set', agreed([change(object, property, value)]));
      const result = run('set_property', set(object, property, value));
      runner.end();
      return result;
    };
    for (const [property, value] of [
      ['scale', '2'],
      ['paint', 'red'],
      ['opacity', '0.5'],
      ['brightness', '1.5'],
      ['reach', '0'],
      ['colour', 'tartan'],
    ])
      expect(refused('spot', property!, value!)).toMatchObject({ error: 'bad_argument' });
    expect(refused('fox', 'brightness', '0.5')).toMatchObject({ error: 'bad_argument' });
  });
});

describe('the Prompter and the stage agree how many lights shine', () => {
  it("has the stage's LAMPS_MOST (S3, packages/stage/src/lamps.ts)", () => {
    const lamps = readFileSync(new URL('../../stage/src/lamps.ts', import.meta.url), 'utf8');
    expect(lamps).toContain(`export const LAMPS_MOST = ${LIGHTS_SHINE};`);
  });
});
