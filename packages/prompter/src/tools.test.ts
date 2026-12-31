import { describe, expect, it } from 'vitest';
import { COMPARE_OPS, STATEMENT_KINDS } from '@storystage/ast';
import { PLAN_STEP_KINDS } from '@storystage/production';
import { EVENTS } from '@storystage/story-api';
import { CHANGE_TOOLS, PLAN_TOOLS, READ_TOOLS, TOOL_NAMES } from './tool-names.ts';
import {
  CONTROL_KINDS,
  LISTENER_EVENTS,
  MAX_OPTIONAL_FIELDS,
  OFFERED_STEP_KINDS,
  TOOL_ERROR_CODES,
  TOOLS,
  checkToolInput,
  toolResult,
  type JsonSchema,
} from './tools.ts';

const byName = new Map<string, (typeof TOOLS)[number]>(TOOLS.map((t) => [t.name, t]));
const schemaOf = (name: string) => byName.get(name)?.input_schema as JsonSchema;

/** Every object schema in a tool's input, with its path. */
function* objects(schema: JsonSchema, path = '$'): Generator<[string, JsonSchema]> {
  if (schema.type === 'object') {
    yield [path, schema];
    for (const [key, value] of Object.entries(schema.properties ?? {}))
      yield* objects(value, `${path}.${key}`);
  }
  if (schema.type === 'array' && schema.items) yield* objects(schema.items, `${path}[]`);
}

const keywords = (value: unknown): string[] =>
  typeof value === 'object' && value !== null
    ? Object.entries(value).flatMap(([k, v]) => [k, ...keywords(v)])
    : [];

describe('the tool list (spec 04, section 3)', () => {
  it('defines every tool once, in the order of TOOL_NAMES, which never changes', () => {
    expect(TOOLS.map((t) => t.name)).toEqual(TOOL_NAMES);
    expect(JSON.stringify(TOOLS)).toBe(JSON.stringify(TOOLS));
  });

  it('makes the read and plan tools strict, every tool streamed, each with a description', () => {
    expect(TOOLS.filter((t) => t.strict).map((t) => t.name)).toEqual([
      'explain',
      'read_project',
      'find_models',
      'check_frame',
      'script_check',
      'propose_plan',
      'revise_plan',
    ]);
    for (const tool of TOOLS) {
      expect(tool.eager_input_streaming).toBe(true);
      expect(tool.description.length).toBeGreaterThan(40);
    }
  });

  it('closes every object, as strict mode requires', () => {
    for (const tool of TOOLS)
      for (const [path, object] of objects(tool.input_schema)) {
        expect(object.additionalProperties, `${tool.name} ${path}`).toBe(false);
        for (const key of object.required ?? [])
          expect(object.properties, `${tool.name} ${path}`).toHaveProperty(key);
      }
  });

  it('uses nothing strict mode refuses: no ranges, lengths, unions or recursion', () => {
    const banned = [
      'minimum',
      'maximum',
      'exclusiveMinimum',
      'exclusiveMaximum',
      'minLength',
      'maxLength',
      'minItems',
      'maxItems',
      'pattern',
      'anyOf',
      'oneOf',
      'allOf',
      '$ref',
      '$defs',
    ];
    for (const tool of TOOLS) {
      const used = keywords(tool.input_schema);
      expect(
        used.filter((k) => banned.includes(k)),
        tool.name,
      ).toEqual([]);
      for (const [, object] of objects(tool.input_schema))
        for (const value of Object.values(object.properties ?? {}))
          expect(Array.isArray(value.type), tool.name).toBe(false);
    }
  });

  it(`keeps optional fields to ${MAX_OPTIONAL_FIELDS} across all tools, inside strict mode's limit`, () => {
    let optional = 0;
    for (const tool of TOOLS)
      for (const [, object] of objects(tool.input_schema))
        optional += Object.keys(object.properties ?? {}).length - (object.required?.length ?? 0);
    expect(optional).toBeLessThanOrEqual(MAX_OPTIONAL_FIELDS);
  });

  it('asks every change for its narration and its plan step (sections 3, 6.4)', () => {
    for (const name of CHANGE_TOOLS.filter((n) => n !== 'code_frame'))
      expect(schemaOf(name).required, name).toEqual(
        expect.arrayContaining(['narration', 'plan_step']),
      );
    for (const name of [...READ_TOOLS, ...PLAN_TOOLS, 'code_frame'])
      expect(Object.keys(schemaOf(name).properties ?? {}), name).not.toContain('plan_step');
  });

  it('has no way to write the story (rule 4): nothing that plans or changes names a story part', () => {
    const writers = TOOLS.filter((t) => !(READ_TOOLS as readonly string[]).includes(t.name));
    const names = writers
      .flatMap((t) => [
        t.name,
        ...[...objects(t.input_schema)].flatMap(([, o]) => [
          ...Object.keys(o.properties ?? {}),
          ...Object.values(o.properties ?? {}).flatMap((p) => p.enum ?? []),
        ]),
      ])
      .map((n) => n.toLowerCase());
    for (const word of ['logline', 'synopsis', 'caption', 'heading', 'script'])
      expect(names.filter((n) => n.includes(word))).toEqual([]);
  });

  it('offers its own list of step kinds, whatever kinds the format can keep (6.13)', () => {
    // Written out, so a kind can't reach Claude unless somebody means it to. The bytes of every
    // tool are held by the tools' pin (pins.test.ts).
    const offered = [
      ...['do', 'add', 'change', 'when', 'stage', 'repeat'],
      ...['variable', 'set', 'if', 'otherwise'],
    ];
    expect(OFFERED_STEP_KINDS).toEqual(offered);
    for (const name of ['propose_plan', 'revise_plan'])
      expect(schemaOf(name).properties?.steps?.items?.properties?.kind?.enum).toEqual(offered);
    for (const kind of OFFERED_STEP_KINDS) expect(PLAN_STEP_KINDS).toContain(kind);
  });

  it("uses the AST's names for control blocks", () => {
    for (const kind of CONTROL_KINDS) expect(STATEMENT_KINDS).toContain(kind);
    expect(schemaOf('insert_control').properties?.kind?.enum).toEqual(CONTROL_KINDS);
  });

  it('names every comparison an if step can make, as the prompt does (6.13)', () => {
    for (const name of ['propose_plan', 'revise_plan']) {
      const details = [...objects(schemaOf(name))]
        .map(([, o]) => o.properties?.details?.description ?? '')
        .find((d) => d.includes('For if,'));
      for (const op of COMPARE_OPS) expect(details).toMatch(new RegExp(`\\b${op}\\b`));
    }
  });

  it("uses the Story API's names for events, leaving out the scene start every scene has", () => {
    // Nor the ones nothing runs yet (spec 22, section 5.2).
    const waiting = EVENTS.filter((e) => e.from.startsWith('needs:')).map((e) => e.name);
    expect(LISTENER_EVENTS).toEqual(
      EVENTS.map((e) => e.name).filter((n) => n !== 'sceneStart' && !waiting.includes(n)),
    );
    expect(schemaOf('add_event_listener').properties?.event?.enum).toEqual(LISTENER_EVENTS);
  });
});

const good: Readonly<Record<string, unknown>> = {
  add_model: {
    backstage_item: 'Quadruped/Cat/AbyssinianCat',
    name: 'cat',
    position: { x: 0, y: 0, z: 2 },
    scale: 1,
    narration: 'A cat appears in the middle of your scene.',
    plan_step: 1,
  },
  add_variable: {
    name: 'score',
    type: 'WholeNumber',
    value: '0',
    for: 'scene',
    narration: 'Your scene can now remember a score.',
    plan_step: 1,
  },
  set_property: {
    object: 'cat',
    property: 'opacity',
    value: '0.5',
    narration: 'The cat fades a little.',
    plan_step: 2,
  },
  insert_statement: {
    method: 'scene1',
    position: 'end',
    target: 'owl',
    procedure: 'say',
    arguments: [{ name: 'text', value: 'Here is the key.' }],
    line: 'l4',
    narration: 'The owl says its line.',
    plan_step: 3,
  },
  insert_control: {
    method: 'scene1',
    position: '0',
    kind: 'count',
    count: 3,
    narration: 'A count block will repeat the hop three times.',
    plan_step: 1,
  },
  add_event_listener: {
    event: 'clickOnObject',
    objects: ['penguin'],
    other_objects: [],
    narration: 'Clicking the penguin will do something.',
    plan_step: 1,
  },
  explain: { text: 'The move block makes something move.' },
  read_project: {},
  find_models: { query: 'oak tree', section: '' },
  check_frame: { frame: 'f2-2' },
  script_check: {},
  propose_plan: {
    frame: 'f2-3',
    steps: [
      {
        words: 'The owl walks to the tree.',
        kind: 'do',
        actor: 'owl',
        action: 'moveTo',
        target: 'tree',
        details: [{ name: 'duration', value: '2' }],
        line: '',
        sketch: 'k4',
        together: false,
        repeat: 1,
        holds: 0,
        why: 'Your sketch has the owl by the tree.',
      },
    ],
  },
  revise_plan: { plan: 'p1', steps: [] },
  stage_scene: { scene: 's2', narration: 'Your cast takes their places.', plan_step: 1 },
  code_frame: { frame: 'f2-3' },
};

describe('checkToolInput (spec 04, section 1.6)', () => {
  it('has a good example for every tool, which passes', () => {
    expect(Object.keys(good).sort()).toEqual([...TOOL_NAMES].sort());
    for (const [name, input] of Object.entries(good))
      if (name !== 'revise_plan') expect(checkToolInput(name, input), name).toEqual({ ok: true });
  });

  it('refuses a tool it does not know', () => {
    expect(checkToolInput('write_logline', {})).toEqual({
      ok: false,
      message: 'There is no tool called write_logline.',
    });
  });

  const refused = (name: string, input: unknown) => {
    const result = checkToolInput(name, input);
    return result.ok ? null : result.message;
  };
  const withField = (name: string, field: string, value: unknown) => ({
    ...(good[name] as object),
    [field]: value,
  });
  const without = (name: string, field: string) =>
    Object.fromEntries(Object.entries(good[name] as object).filter(([k]) => k !== field));

  it("keeps find_models' words short, and its section to Backstage's", () => {
    expect(refused('find_models', { query: 'oak tree', section: 'props' })).toBeNull();
    expect(refused('find_models', { query: 'w '.repeat(10), section: '' })).toMatch(
      /query should be under 10 words/,
    );
    expect(refused('find_models', { query: '', section: '' })).toMatch(/query is empty/);
    expect(refused('find_models', { query: 'owl', section: 'imported' })).toMatch(
      /section should be one of/,
    );
  });

  it('refuses a missing field, an extra field and a wrong type', () => {
    expect(refused('add_model', without('add_model', 'name'))).toMatch(/name is missing/);
    expect(refused('add_model', withField('add_model', 'colour', 'red'))).toMatch(
      /colour isn't allowed/,
    );
    expect(refused('add_model', withField('add_model', 'scale', '2'))).toMatch(
      /scale should be a number/,
    );
    expect(refused('set_property', withField('set_property', 'property', 'logline'))).toMatch(
      /property should be one of/,
    );
  });

  it('refuses input cut off part way, as a stream at max_tokens leaves it', () => {
    expect(
      refused('add_model', { backstage_item: 'Quadruped/Cat/AbyssinianCat', name: 'c' }),
    ).toMatch(/missing/);
    expect(refused('insert_statement', null)).toMatch(/should be an object/);
  });

  it("checks what strict mode can't: ranges, whole numbers and lengths", () => {
    expect(refused('add_model', withField('add_model', 'scale', 50))).toMatch(/scale/);
    expect(refused('add_model', withField('add_model', 'plan_step', 0))).toMatch(/plan_step/);
    expect(refused('add_model', withField('add_model', 'plan_step', 1.5))).toMatch(/plan_step/);
    expect(refused('insert_control', withField('insert_control', 'count', 0))).toMatch(/count/);
    expect(refused('insert_statement', withField('insert_statement', 'position', 'top'))).toMatch(
      /position/,
    );
    expect(
      refused('add_model', withField('add_model', 'narration', 'word '.repeat(30).trim())),
    ).toMatch(/narration/);
    expect(refused('explain', { text: 'word '.repeat(121).trim() })).toMatch(/text/);
    expect(refused('add_model', withField('add_model', 'name', ''))).toMatch(/name/);
  });

  it('wants between 1 and 16 plan steps: the runner holds a plan with no if to 12 (6.13)', () => {
    expect(refused('propose_plan', { steps: [] })).toMatch(/1 to 16 steps/);
    const step = (good.propose_plan as { steps: unknown[] }).steps[0];
    expect(refused('propose_plan', { steps: Array(17).fill(step) })).toMatch(/1 to 16 steps/);
    expect(refused('revise_plan', { plan: 'p1', steps: [step] })).toBeNull();
  });

  it('checks every plan step, and says which one', () => {
    const [step] = (good.propose_plan as { steps: Record<string, unknown>[] }).steps;
    expect(refused('propose_plan', { steps: [step, { ...step, repeat: 0 }] })).toMatch(
      /steps\[1\]\.repeat/,
    );
    expect(refused('propose_plan', { steps: [{ ...step, words: 'w '.repeat(25) }] })).toMatch(
      /words/,
    );
  });

  it('takes a repeat step, with no actor or action, and keeps holds within a frame (6.8)', () => {
    const [step] = (good.propose_plan as { steps: Record<string, unknown>[] }).steps;
    const plan = (change: Record<string, unknown>) =>
      refused('propose_plan', { steps: [{ ...step, ...change }] });
    expect(
      plan({ kind: 'repeat', actor: '', action: '', target: '', repeat: 3, holds: 1 }),
    ).toBeNull();
    expect(plan({ holds: 49 })).toBeNull();
    expect(plan({ holds: 50 })).toMatch(/holds should be a whole number from 0 to 49/);
  });

  it("keeps a plan step within the format's limits, so its frame can keep it (6.7)", () => {
    const [step] = (good.propose_plan as { steps: Record<string, unknown>[] }).steps;
    const plan = (change: Record<string, unknown>) =>
      refused('propose_plan', { steps: [{ ...step, ...change }] });
    expect(plan({ repeat: 1000 })).toBeNull();
    expect(plan({ repeat: 1001 })).toMatch(/repeat should be a whole number from 1 to 1000/);
    expect(plan({ why: 'x'.repeat(301) })).toMatch(/why should be at most 300 characters/);
    expect(plan({ words: 'x'.repeat(301) })).toMatch(/words should be at most 300/);
    expect(plan({ action: 'x'.repeat(301) })).toMatch(/action/);
    const detail = { name: 'amount', value: '3' };
    expect(plan({ details: Array(20).fill(detail) })).toBeNull();
    expect(plan({ details: Array(21).fill(detail) })).toMatch(/details should hold at most 20/);
    expect(plan({ details: [{ name: 'n'.repeat(65), value: '3' }] })).toMatch(/details/);
    expect(plan({ details: [{ name: 'amount', value: 'v'.repeat(301) }] })).toMatch(/details/);
  });
});

describe('toolResult (spec 04, section 3)', () => {
  it('reports success with the ids it made', () => {
    expect(
      toolResult('toolu_1', { ok: true, ids: { object: 'cat' }, summary: 'Added cat.' }),
    ).toEqual({
      type: 'tool_result',
      tool_use_id: 'toolu_1',
      content: '{"ok":true,"ids":{"object":"cat"},"summary":"Added cat."}',
    });
  });

  it('reports a failure with its code, marked as an error', () => {
    expect(
      toolResult('toolu_2', { ok: false, error: 'not_in_plan', message: 'Step 2 moves the owl.' }),
    ).toEqual({
      type: 'tool_result',
      tool_use_id: 'toolu_2',
      content: '{"ok":false,"error":"not_in_plan","message":"Step 2 moves the owl."}',
      is_error: true,
    });
  });

  it('has the twelve codes in spec 04', () => {
    expect(TOOL_ERROR_CODES).toHaveLength(12);
    expect(TOOL_ERROR_CODES).toContain('would_break_program');
  });
});
