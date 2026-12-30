import {
  NODE_ID_PATTERN,
  applyEdits,
  idMinter,
  type Expression,
  type NodeId,
  type Statement,
} from '@storystage/ast';
import { sampleProgram } from '@storystage/ast/testing';
import {
  CONTROL_KINDS,
  newCall,
  newControl,
  palette,
  paletteKey,
} from '@storystage/story-api/editing';
import * as Blockly from 'blockly/core';
import { beforeAll, describe, expect, it } from 'vitest';
import { defineBlocks } from './definitions.ts';
import { askSides, dropFromPalette, freshIn, holdsKnown, type Ask } from './drops.ts';
import { nodeType, storyStatementType } from './shapes.ts';
import { expressionOf } from './mapping.ts';
import { CONTROL_GROUP, paletteEntry, toolboxFor, withNewIds } from './toolbox.ts';

beforeAll(() => defineBlocks());

const program = sampleProgram();
const scene = program.types[0]!;
const main = scene.methods.find((m) => m.name === 'myFirstMethod')!;
const catField = scene.fields.find((f) => f.name === 'cat')!;
let n = 0;
const mint = () => `new${++n}` as NodeId;
const cat = (): Expression => ({
  id: mint(),
  kind: 'fieldRef',
  target: { id: mint(), kind: 'this' },
  field: catField.id,
});
const blocksOf = (body: readonly Statement[]) => ({ owner: main.id, body, args: {}, details: {} });

describe('the palette as a toolbox (3i.2)', () => {
  it('offers the object’s actions in Alice’s categories, then the control blocks', () => {
    const toolbox = toolboxFor(program, cat(), scene.id, 'actions');
    const labels = toolbox.contents.flatMap((c) => (c.kind === 'label' ? [c.text] : []));
    expect(labels[0]).toBe('say, think');
    expect(labels.at(-1)).toBe('control');
    const types = toolbox.contents.flatMap((c) => (c.kind === 'block' ? [c.type] : []));
    expect(types).toContain(storyStatementType('say'));
    expect(types).toContain(storyStatementType('move'));
    expect(types).toContain('ss_doTogether');
    expect(types.some((t) => t.startsWith('ss_storyfn_'))).toBe(false);
  });

  it('offers questions on the questions tab, with no control blocks', () => {
    const toolbox = toolboxFor(program, cat(), scene.id, 'questions');
    const types = toolbox.contents.flatMap((c) => (c.kind === 'block' ? [c.type] : []));
    expect(types.length).toBeGreaterThan(0);
    // Questions, then the maths, chance and tests (7.18), which are values of their own.
    const values = new Set(
      ['arithmetic', 'compare', 'logic', 'not', 'join', 'randomNumber', 'randomItem'].map(nodeType),
    );
    expect(types.every((t) => t.startsWith('ss_storyfn_') || values.has(t))).toBe(true);
    expect(types.some((t) => values.has(t))).toBe(true);
  });

  it('names each block’s entry, in the shared palette’s order and then Tiles’ control bar’s', () => {
    for (const tab of ['actions', 'questions'] as const) {
      const target = cat();
      const entries = toolboxFor(program, target, scene.id, tab).contents.flatMap((c) =>
        c.kind === 'block' ? [c.data] : [],
      );
      const expected = palette(program, target, scene.id, tab).flatMap((g) =>
        g.items.map((i) => paletteKey(i)),
      );
      if (tab === 'actions') expected.push(...CONTROL_GROUP.map((k) => paletteEntry(k)));
      expect(entries).toEqual(expected);
    }
    // As Tiles' bar has them: variable and set before the note.
    const control = toolboxFor(program, cat(), scene.id, 'actions').contents.flatMap((c) =>
      c.kind === 'block' && c.data?.startsWith('control:') ? [c.data] : [],
    );
    expect(control).toEqual([
      ...CONTROL_KINDS.filter((k) => k !== 'comment').map((k) => `control:${k}`),
      'control:variable',
      'control:assign',
      'control:comment',
    ]);
    expect(paletteEntry({ kind: 'story', name: 'move' })).toBe('story:move');
    expect(paletteEntry({ kind: 'user', method: main.id })).toBe(`user:${main.id}`);
    expect(paletteEntry('doTogether')).toBe('control:doTogether');
  });

  it('gives every block in it its own id, and Blockly draws each one', () => {
    const toolbox = toolboxFor(program, cat(), scene.id, 'actions');
    const blocks = toolbox.contents.filter((c) => c.kind === 'block');
    const ids = blocks.map((b) => JSON.stringify(b).match(/"id":"[^"]+"/g)).flat();
    expect(new Set(ids).size).toBe(ids.length);
    const ws = new Blockly.Workspace();
    for (const block of blocks) {
      const state = { ...block } as Record<string, unknown>;
      delete state.kind;
      expect(() => Blockly.serialization.blocks.append(state as never, ws)).not.toThrow();
    }
    ws.dispose();
  });
});

describe('a block dropped from the palette (3i.6)', () => {
  /** A new `say` on the cat, as the palette makes it, with its words still empty. */
  const newSay = () => newCall(program, cat(), { kind: 'story', name: 'say' }, false, mint);

  it('is found where it landed, and nothing is found when nothing is new', () => {
    const say = newSay() as Statement;
    const found = freshIn(
      program,
      blocksOf([...main.body.slice(0, 1), say, ...main.body.slice(1)]),
    );
    expect(found).toEqual([
      { place: { kind: 'statement', parent: main.id, slot: 'body', index: 1 }, node: say },
    ]);
    expect(freshIn(program, blocksOf(main.body))).toEqual([]);
  });

  it('is found in a value inside a value, and in an event’s own values', () => {
    const num = (value: number): Expression => ({ id: mint(), kind: 'number', value });
    const sum = { id: mint(), kind: 'arithmetic', op: 'add', left: num(1), right: num(2) } as const;
    const wait: Statement = {
      id: mint(),
      kind: 'call',
      target: cat(),
      callee: { kind: 'story', name: 'delay' },
      args: { duration: sum },
      details: {},
    };
    const timer = mint();
    const seconds = num(2);
    const listener = {
      id: timer,
      kind: 'listener',
      event: 'timer',
      args: { seconds },
      details: {},
      params: [],
      body: [wait],
    } as const;
    const held = {
      ...program,
      types: [{ ...scene, listeners: [listener] }, ...program.types.slice(1)],
    };
    const read = { owner: timer, args: { seconds }, details: {}, body: [wait] };
    expect(freshIn(held, read)).toEqual([]);
    const asked = num(9);
    expect(freshIn(held, { ...read, args: { seconds: asked } })).toEqual([
      { place: { kind: 'value', node: timer, slot: 'args', param: 'seconds' }, node: asked },
    ]);
    const inSum = { ...wait, args: { duration: { ...sum, right: asked } } };
    expect(freshIn(held, { ...read, body: [inSum] })).toEqual([
      { place: { kind: 'value', node: sum.id, slot: 'right' }, node: asked },
    ]);
  });

  it('is told apart when it holds blocks the program has, which a step would copy', () => {
    const empty = newControl('doTogether', mint) as Statement & { body: readonly Statement[] };
    const holding = { ...empty, body: [main.body[0]!] };
    const [alone] = freshIn(program, blocksOf([...main.body, empty]));
    const [held] = freshIn(program, blocksOf([holding, ...main.body.slice(1)]));
    expect(holdsKnown(program, alone!)).toBe(false);
    expect(held!.node).toBe(holding);
    expect(holdsKnown(program, held!)).toBe(true);
  });

  it('asks for each empty value, then is one insert named for the finished block', async () => {
    const say = newSay() as Statement;
    const asked: string[] = [];
    const ask: Ask = async ({ label }) => {
      asked.push(label);
      return { id: mint(), kind: 'text', value: 'Hello' };
    };
    const outcome = await dropFromPalette(
      program,
      freshIn(program, blocksOf([...main.body, say]))[0]!,
      ask,
    );
    expect(asked).toEqual(['words']);
    expect(outcome.kind).toBe('edits');
    if (outcome.kind !== 'edits') return;
    expect(outcome.edits.map((e) => e.kind)).toEqual(['insert']);
    expect(outcome.label).toMatch(/say Hello/);
    const after = applyEdits(program, outcome.edits);
    const added = after.types[0]!.methods.find((m) => m.id === main.id)!.body.at(-1)!;
    expect(JSON.stringify(added)).toContain('"value":"Hello"');
    // Every node in it has an id the program made, not the palette's or Blockly's.
    for (const id of JSON.stringify(added).match(/"id":"([^"]+)"/g)!) {
      const value = id.slice(6, -1);
      expect(value.startsWith('new')).toBe(false);
      expect(value).toMatch(new RegExp(NODE_ID_PATTERN));
    }
  });

  it('adds nothing when the learner presses Escape at a question', async () => {
    const say = newSay() as Statement;
    const outcome = await dropFromPalette(
      program,
      freshIn(program, blocksOf([...main.body, say]))[0]!,
      async () => null,
    );
    expect(outcome).toEqual({ kind: 'cancelled' });
  });

  it('keeps its empty values when there is no one to ask', async () => {
    const control = newControl('count', mint);
    const outcome = await dropFromPalette(
      program,
      freshIn(program, blocksOf([...main.body, control]))[0]!,
      null,
    );
    expect(outcome.kind === 'edits' && outcome.edits.map((e) => e.kind)).toEqual(['insert']);
  });

  it('gives a loop dropped inside a loop an item name of its own', async () => {
    // A "for each" already in the method, then another dropped into its body.
    const outer = newControl('forEach', mint);
    const first = await dropFromPalette(
      program,
      freshIn(program, blocksOf([...main.body, outer]))[0]!,
      null,
    );
    expect(first.kind).toBe('edits');
    if (first.kind !== 'edits') return;
    const withOuter = applyEdits(program, first.edits);
    const placed = withOuter.types[0]!.methods.find((m) => m.id === main.id)!.body.at(-1)!;
    expect(placed.kind === 'forEach' && placed.item.name).toBe('item');
    const inner = newControl('forEach', mint);
    const outcome = await dropFromPalette(
      withOuter,
      { place: { kind: 'statement', parent: placed.id, slot: 'body', index: 0 }, node: inner },
      null,
    );
    expect(outcome.kind).toBe('edits');
    if (outcome.kind !== 'edits') return;
    const after = applyEdits(withOuter, outcome.edits);
    const outerAfter = after.types[0]!.methods.find((m) => m.id === main.id)!.body.at(-1)!;
    const nested = outerAfter.kind === 'forEach' ? outerAfter.body[0] : undefined;
    expect(nested?.kind === 'forEach' && nested.item.name).toBe('item2');
  });
  it('is refused, in plain words, where the drop rule refuses it', async () => {
    // A block from the palette can't go into a value's place.
    const say = newSay() as Statement;
    const outcome = await dropFromPalette(
      program,
      { place: { kind: 'value', node: main.body[0]!.id, slot: 'args', param: 'text' }, node: say },
      null,
    );
    expect(outcome.kind).toBe('refused');
    expect(outcome.kind === 'refused' && outcome.reason).toMatch(/\w/);
  });
});

describe('the scene’s lines, from the script (spec 06, 4.1; the owner’s choices of 2 Dec 2026)', () => {
  const lines = [
    { id: 'l1', speaker: 'CAT', words: 'Where is the key?' },
    { id: 'l2', speaker: 'OWL', words: 'Under the stone.' },
  ];
  const labels = (contents: ReturnType<typeof toolboxFor>['contents']) =>
    contents.flatMap((c) => (c.kind === 'label' ? [c.text] : []));
  /** The speak line a script line's block makes, read back as the flyout has it. */
  const spoken = (contents: ReturnType<typeof toolboxFor>['contents'], line: string) => {
    const block = contents.find((c) => c.kind === 'block' && c.data === `line:${line}`);
    if (!block || block.kind !== 'block') throw new Error(`no line:${line}`);
    const state = { ...block } as Record<string, unknown>;
    delete state.kind;
    return JSON.stringify(state);
  };

  it('come after "say, think", in script order, each a speak line with its words and line', () => {
    const { contents } = toolboxFor(program, cat(), scene.id, 'actions', lines);
    const names = labels(contents);
    // Each under its speaker's name as the script writes it, as Tiles shows "CAT: Where is…".
    expect(names.slice(0, 4)).toEqual(['say, think', 'from the script', 'CAT', 'OWL']);
    const keys = contents.flatMap((c) => (c.kind === 'block' ? [c.data] : []));
    expect(keys.filter((k) => k?.startsWith('line:'))).toEqual(['line:l1', 'line:l2']);
    const at = contents.findIndex((c) => c.kind === 'block' && c.data === 'line:l1');
    expect(contents[at - 1]).toEqual({ kind: 'label', text: 'CAT', 'web-class': 'ss-speaker' });
    const first = spoken(contents, 'l1');
    expect(first).toContain('"type":"ss_fromscript"');
    expect(first).toContain('"line":"l1"');
    expect(first).toContain('Where is the key?');
  });

  it('offer nothing from the script with no lines, or on the questions tab', () => {
    expect(labels(toolboxFor(program, cat(), scene.id, 'actions').contents)).not.toContain(
      'from the script',
    );
    expect(labels(toolboxFor(program, cat(), scene.id, 'questions', lines).contents)).not.toContain(
      'from the script',
    );
  });

  it('are said by the line’s character where the scene has an object of that name', () => {
    // A scene with an owl as well as the cat: from the cat's palette, OWL's line is the owl's,
    // and "Big Owl" matches as the script writes it. NARRATOR has no object, so the palette's
    // object (the cat) says it, and the learner can change it as for any block.
    const owlId = 'owl001' as NodeId;
    const owl = { ...catField, id: owlId, name: 'bigOwl' };
    const withOwl = {
      ...program,
      types: program.types.map((t, i) => (i === 0 ? { ...t, fields: [...t.fields, owl] } : t)),
    };
    const said = [
      { id: 'l1', speaker: 'CAT', words: 'Where is the key?' },
      { id: 'l2', speaker: 'BIG OWL', words: 'Under the stone.' },
      { id: 'l3', speaker: 'NARRATOR', words: 'And so it was.' },
    ];
    const { contents } = toolboxFor(withOwl, cat(), scene.id, 'actions', said);
    expect(spoken(contents, 'l1')).toContain(catField.id);
    expect(spoken(contents, 'l2')).toContain(owlId);
    expect(spoken(contents, 'l2')).not.toContain(catField.id);
    expect(spoken(contents, 'l3')).toContain(catField.id);
  });

  it('give every block its own id, and Blockly draws each one', () => {
    const blocks = toolboxFor(program, cat(), scene.id, 'actions', lines).contents.filter(
      (c) => c.kind === 'block',
    );
    const ids = blocks.map((b) => JSON.stringify(b).match(/"id":"[^"]+"/g)).flat();
    expect(new Set(ids).size).toBe(ids.length);
    const ws = new Blockly.Workspace();
    for (const block of blocks) {
      const state = { ...block } as Record<string, unknown>;
      delete state.kind;
      expect(() => Blockly.serialization.blocks.append(state as never, ws)).not.toThrow();
    }
    ws.dispose();
  });
});

describe('maths and tests on the questions tab (the owner’s choice of 2 Dec 2026; 7.18)', () => {
  const ops = () => toolboxFor(program, cat(), scene.id, 'questions').contents;

  it('ends the questions with maths, compare, and/or/not and words, each a value with empty sides', () => {
    const labels = ops().flatMap((c) => (c.kind === 'label' ? [c.text] : []));
    expect(labels.slice(-5)).toEqual(['maths', 'random', 'compare', 'and, or, not', 'words']);
    const blocks = ops().flatMap((c) => (c.kind === 'block' ? [c] : []));
    const of = (key: string) => blocks.find((b) => b.data === key);
    expect(of('value:multiply')?.type).toBe(nodeType('arithmetic'));
    expect(of('value:less')?.type).toBe(nodeType('compare'));
    expect(of('value:and')?.type).toBe(nodeType('logic'));
    expect(of('value:not')?.type).toBe(nodeType('not'));
    expect(of('value:join')?.type).toBe(nodeType('join'));
    expect(of('value:randomNumber')?.type).toBe(nodeType('randomNumber'));
    expect(of('value:randomItem')?.type).toBe(nodeType('randomItem'));
    // Its sides are empty, for the learner to fill.
    expect(JSON.stringify(of('value:add'))).not.toContain('"kind":"number"');
  });

  it('asks what a random item is from, and then for each item (spec 22, 7.3)', async () => {
    const say = main.body
      .flatMap((s) => (s.kind === 'doTogether' ? s.body : [s]))
      .find((s) => s.kind === 'call' && s.callee.kind === 'story' && s.callee.name === 'say')!;
    const none = (): Expression => ({ id: mint(), kind: 'none' });
    const words = (value: string): Expression => ({ id: mint(), kind: 'text', value });
    const answers: Expression[] = [
      {
        ...{ id: mint(), kind: 'arrayOf' },
        of: { kind: 'story', name: 'Text' },
        items: [none(), none()],
      },
      words('Boo!'),
      words('Hello'),
    ];
    const asked: string[] = [];
    const outcome = await dropFromPalette(
      program,
      {
        place: { kind: 'value', node: say.id, slot: 'args', param: 'text' },
        node: withIds(blocks(ops(), 'value:randomItem')),
      },
      async ({ label }) => {
        asked.push(label);
        return answers.shift() ?? null;
      },
    );
    expect(asked).toEqual(['list', 'item 0', 'item 1']);
    expect(outcome.kind).toBe('edits');
    if (outcome.kind !== 'edits') return;
    expect(outcome.label).toContain('random item from a list of');
  });

  it('asks for each side of "??? × ???" put in a number, and a side can be another', async () => {
    const times = blocks(ops(), 'value:multiply');
    const plus = blocks(ops(), 'value:add');
    const move = main.body
      .flatMap((s) => (s.kind === 'doTogether' ? s.body : [s]))
      .find((s) => s.kind === 'call' && s.callee.kind === 'story' && s.callee.name === 'move')!;
    const asked: string[] = [];
    const answers: Expression[] = [
      // The first side is "??? + ???", whose own sides are asked for in its place.
      withIds(plus),
      { id: mint(), kind: 'number', value: 2 },
      { id: mint(), kind: 'number', value: 3 },
      { id: mint(), kind: 'number', value: 4 },
    ];
    const ask: Ask = async ({ label }) => {
      asked.push(label);
      return answers.shift() ?? null;
    };
    const outcome = await dropFromPalette(
      program,
      {
        place: { kind: 'value', node: move.id, slot: 'args', param: 'amount' },
        node: withIds(times),
      },
      ask,
    );
    expect(asked).toEqual(['first value', 'first value', 'second value', 'second value']);
    expect(outcome.kind).toBe('edits');
    if (outcome.kind !== 'edits') return;
    const after = applyEdits(program, outcome.edits);
    const moved = after.types[0]!.methods.find((m) => m.id === main.id)!
      .body.flatMap((s) => (s.kind === 'doTogether' ? s.body : [s]))
      .find((s) => s.id === move.id);
    const amount = moved?.kind === 'call' ? moved.args.amount : undefined;
    // (2 + 3) × 4, every side filled.
    expect(amount).toMatchObject({
      kind: 'arithmetic',
      op: 'multiply',
      left: { kind: 'arithmetic', op: 'add', left: { value: 2 }, right: { value: 3 } },
      right: { value: 4 },
    });
    expect(JSON.stringify(amount)).not.toContain('"kind":"none"');
  });

  it('asks for the sides of a maths answer in its place, as a drop does (add detail, add item)', async () => {
    const say = main.body
      .flatMap((s) => (s.kind === 'doTogether' ? s.body : [s]))
      .find((s) => s.kind === 'call' && s.callee.kind === 'story' && s.callee.name === 'say')!;
    // "??? + ???" for a say's "how long": where it goes, with the sides so far.
    const seen: string[] = [];
    const preview = (value: Expression) => {
      seen.push(JSON.stringify(value));
      return applyEdits(program, [
        {
          kind: 'setArgument',
          label: 'x',
          node: say.id,
          slot: 'details',
          param: 'duration',
          value,
        },
      ]);
    };
    // Ids the program could hold, as the editor's are.
    const fresh = idMinter(program);
    const asked: string[] = [];
    const answers: Expression[] = [
      { id: fresh(), kind: 'number', value: 1 },
      { id: fresh(), kind: 'number', value: 2 },
    ];
    const ask: Ask = async ({ label, program: shown, place }) => {
      asked.push(label);
      // The program it's asked in has the answer where it goes.
      expect(JSON.stringify(shown)).toContain(place.node);
      return answers.shift() ?? null;
    };
    const plus = withNewIds(blocks(ops(), 'value:add'), fresh);
    const whole = await askSides(plus, preview, ask, fresh);
    expect(asked).toEqual(['first value', 'second value']);
    expect(whole).toMatchObject({ kind: 'arithmetic', left: { value: 1 }, right: { value: 2 } });
    expect(seen).toHaveLength(2);
    // A value with no empty sides is given back as it is, asking nothing.
    const two: Expression = { id: fresh(), kind: 'number', value: 2 };
    expect(await askSides(two, preview, ask, fresh)).toBe(two);
    // Escape at a side gives nothing.
    expect(await askSides(plus, preview, async () => null, fresh)).toBeNull();
  });
});

/** The palette's value for an entry, as the flyout's block has it. */
function blocks(contents: ReturnType<typeof toolboxFor>['contents'], key: string): Expression {
  const block = contents.find((c) => c.kind === 'block' && c.data === key);
  if (!block || block.kind !== 'block') throw new Error(`no ${key}`);
  return expressionOf(block as never);
}

/** A copy with fresh ids, as a drop gives it. */
const withIds = (value: Expression): Expression => withNewIds(value, mint);
