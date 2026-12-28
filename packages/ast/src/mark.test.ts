/** The mark "made with AI" (`docs/spec/01-ast.md`, section 4.7). */
import { describe, expect, it } from 'vitest';
import { idMinter } from './build.ts';
import { copyNode } from './copy.ts';
import { applyEdit, applyStep, EditRefused, type EditOperation } from './edits.ts';
import { nodeId, type NodeId } from './ids.ts';
import { aiChanges, isMarkable, markAll, withoutMarks } from './mark.ts';
import type {
  AiMark,
  AstNode,
  Call,
  Expression,
  MethodDecl,
  Program,
  Statement,
} from './nodes.ts';
import { serializeProgram } from './serialize.ts';
import { EditSession } from './session.ts';
import { ids, sampleProgram } from './testing.ts';
import { programText } from './text.ts';
import { validateProgram } from './validate.ts';
import { openProgram } from './versions.ts';
import { indexProgram, walkProgram } from './walk.ts';

type Edit = EditOperation extends infer E
  ? E extends EditOperation
    ? Omit<E, 'label'>
    : never
  : never;
const edit = (e: Edit): EditOperation => ({ ...e, label: 'Change' }) as EditOperation;

const at = <T extends AstNode>(p: Program, id: NodeId): T => indexProgram(p).get(id)!.node as T;
const markOf = (p: Program, id: NodeId): AiMark | undefined => (at(p, id) as { ai?: AiMark }).ai;

/** The sample with everything marked that can be, as AI's own film would be. */
const marked = () => markAll(sampleProgram());

/** Which nodes say "changed" after one step. */
function changedBy(start: Program, ...edits: Edit[]): NodeId[] {
  const { program } = applyStep(start, edits.map(edit));
  const changed: NodeId[] = [];
  walkProgram(program, (n) => {
    if ((n as { ai?: AiMark }).ai === 'changed') changed.push(n.id);
  });
  return changed.sort();
}

let made = 0;
const newId = () => nodeId(`new${(made++).toString(36).padStart(4, '0')}`);
const number = (value: number): Expression => ({ id: newId(), kind: 'number', value });
const text = (value: string): Expression => ({ id: newId(), kind: 'text', value });

describe('what can be marked', () => {
  it('is each statement, method and listener, and a variable, but not a scene object', () => {
    const p = marked();
    walkProgram(p, (n) => {
      const can = isMarkable(n);
      expect('ai' in n, `${n.kind} ${n.id}`).toBe(can);
    });
    expect(markOf(p, ids.score)).toBe('made');
    expect(markOf(p, ids.cat)).toBeUndefined();
    expect(validateProgram(p)).toEqual([]);
  });

  it('leaves out the ones named, and changes nothing in what it is given', () => {
    const start = sampleProgram();
    const before = serializeProgram(start);
    const p = markAll(start, new Set([ids.main]));
    expect(markOf(p, ids.main)).toBeUndefined();
    expect(markOf(p, ids.say)).toBe('made');
    expect(serializeProgram(start)).toBe(before);
  });

  it('comes off again, and a program with none is the same object', () => {
    const start = sampleProgram();
    expect(withoutMarks(start)).toBe(start);
    expect(serializeProgram(withoutMarks(markAll(start)))).toBe(serializeProgram(start));
  });

  it.each([
    ['a type', ids.scene],
    ['an input', ids.height],
    ['a loop item', ids.item],
    ['a scene object', ids.cat],
  ])('is refused on %s, by the edit and by the whole check', (_, id) => {
    const p = sampleProgram();
    expect(() => applyEdit(p, edit({ kind: 'setAi', node: id, ai: 'made' }))).toThrow(EditRefused);
    const forced = JSON.parse(
      JSON.stringify(p, (_key, v: unknown) =>
        typeof v === 'object' && v !== null && (v as { id?: unknown }).id === id
          ? { ...v, ai: 'made' }
          : v,
      ),
    ) as unknown;
    expect(validateProgram(forced).length).toBeGreaterThan(0);
  });

  it('is refused on a value', () => {
    const p = sampleProgram();
    const value = at<Call>(p, ids.say).args.text!;
    expect(() => applyEdit(p, edit({ kind: 'setAi', node: value.id, ai: 'made' }))).toThrow(
      EditRefused,
    );
    const say = {
      ...at<Call>(p, ids.say),
      id: newId(),
      args: { text: { ...text('Hi'), ai: 'made' } },
    };
    expect(() =>
      applyEdit(
        p,
        edit({ kind: 'insert', parent: ids.hop, slot: 'body', index: 0, node: say as Call }),
      ),
    ).toThrow(EditRefused);
  });

  it('holds only the two words', () => {
    for (const ai of ['yes', '', true, undefined])
      expect(() =>
        applyEdit(sampleProgram(), edit({ kind: 'setAi', node: ids.say, ai: ai as AiMark })),
      ).toThrow(EditRefused);
  });

  it("can't be left on a variable that becomes a scene object", () => {
    expect(() =>
      applyEdit(
        marked(),
        edit({ kind: 'setArgument', node: ids.score, slot: 'initial', value: null }),
      ),
    ).toThrow(EditRefused);
  });
});

describe('setAi', () => {
  it.each([
    [null, 'made'],
    ['made', 'changed'],
    ['changed', null],
  ] as const)('goes from %s to %s and back, byte for byte', (from, to) => {
    const start = applyEdit(
      sampleProgram(),
      edit({ kind: 'setAi', node: ids.say, ai: from }),
    ).program;
    const { program, inverse } = applyEdit(start, edit({ kind: 'setAi', node: ids.say, ai: to }));
    expect(markOf(program, ids.say)).toBe(to ?? undefined);
    expect(serializeProgram(applyEdit(program, inverse).program)).toBe(serializeProgram(start));
  });

  it("doesn't run the check from outside, which may not read it", () => {
    let runs = 0;
    const check = () => (runs++, []);
    applyEdit(sampleProgram(), edit({ kind: 'setAi', node: ids.say, ai: 'made' }), { check });
    expect(runs).toBe(0);
  });
});

describe('what counts as a change', () => {
  const inside = (id: NodeId, slot: string) =>
    (at(marked(), id) as unknown as Record<string, Expression>)[slot]!.id;

  it.each<[string, Edit, NodeId]>([
    [
      'a different value',
      { kind: 'setArgument', node: ids.say, slot: 'args', param: 'text', value: text('Bye') },
      ids.say,
    ],
    [
      'a different target',
      { kind: 'setArgument', node: ids.say, slot: 'target', value: { id: newId(), kind: 'this' } },
      ids.say,
    ],
    [
      'a new detail',
      {
        kind: 'setArgument',
        node: ids.say,
        slot: 'details',
        param: 'duration',
        value: number(3),
      },
      ids.say,
    ],
    [
      'a detail taken away',
      { kind: 'setArgument', node: ids.move, slot: 'details', param: 'duration', value: null },
      ids.move,
    ],
    [
      'a value deep inside a condition',
      {
        kind: 'setArgument',
        node: inside(ids.branch, 'condition'),
        slot: 'right',
        value: { id: newId(), kind: 'boolean', value: true },
      },
      ids.branch,
    ],
    ["a note's words", { kind: 'setComment', node: ids.note, text: 'Look' }, ids.note],
    ['the name of a variable', { kind: 'rename', node: ids.local, name: 'far' }, ids.local],
    ["a loop item's name", { kind: 'rename', node: ids.item, name: 'pet' }, ids.loop],
    ["a move's name", { kind: 'rename', node: ids.hop, name: 'jump' }, ids.hop],
    ["an input's name", { kind: 'rename', node: ids.height, name: 'high' }, ids.hop],
    [
      "an input's starting value",
      { kind: 'setArgument', node: ids.height, slot: 'default', value: number(9) },
      ids.hop,
    ],
    [
      'a new input',
      {
        kind: 'declare',
        parent: ids.hop,
        index: 1,
        node: {
          id: newId(),
          kind: 'parameter',
          name: 'speed',
          type: { kind: 'story', name: 'Number' },
          default: number(1),
        },
      },
      ids.hop,
    ],
    [
      "an event's detail",
      { kind: 'setArgument', node: ids.click, slot: 'details', param: 'setOfVisuals', value: null },
      ids.click,
    ],
    ["an event's value's name", { kind: 'rename', node: ids.clicked, name: 'who' }, ids.click],
    ["a scene variable's name", { kind: 'rename', node: ids.score, name: 'points' }, ids.score],
    [
      "a scene variable's starting value",
      {
        kind: 'setArgument',
        node: ids.score,
        slot: 'initial',
        value: { id: newId(), kind: 'wholeNumber', value: 5 },
      },
      ids.score,
    ],
    [
      "a scene variable's type",
      { kind: 'retype', node: ids.score, type: { kind: 'story', name: 'Number' } },
      ids.score,
    ],
  ])('%s, and only on the node it belongs to', (_, change, node) => {
    expect(changedBy(marked(), change)).toEqual([node]);
    // With no mark, or one that says so already, there's nothing to add.
    expect(changedBy(sampleProgram(), change)).toEqual([]);
    const already = applyStep(marked(), [edit(change)]).program;
    expect(aiChanges(already, already, [edit(change)])).toEqual([]);
  });

  const say = at<Call>(marked(), ids.say);
  it.each<[string, Edit[]]>([
    [
      'an equal value in place of another',
      [{ kind: 'setArgument', node: ids.say, slot: 'args', param: 'text', value: text('Hello') }],
    ],
    ['moving it', [{ kind: 'move', node: ids.say, parent: ids.count, slot: 'body', index: 0 }]],
    [
      'putting a block in it',
      [
        {
          kind: 'insert',
          parent: ids.count,
          slot: 'body',
          index: 0,
          node: { id: newId(), kind: 'comment', text: 'Mine' },
        },
      ],
    ],
    ['taking a block out of it', [{ kind: 'remove', node: ids.add }]],
    ['switching it off', [{ kind: 'setEnabled', node: ids.say, enabled: false }]],
    ['switching it on', [{ kind: 'setEnabled', node: ids.turn, enabled: true }]],
    ['a new name for something it only uses', [{ kind: 'rename', node: ids.cat, name: 'tom' }]],
    [
      'taking it out and putting it back in one step',
      [
        { kind: 'remove', node: ids.say },
        { kind: 'insert', parent: ids.count, slot: 'body', index: 0, node: say },
      ],
    ],
    [
      'an equal value in a step that also switches it off and fills it',
      [
        {
          kind: 'setArgument',
          node: ids.count,
          slot: 'times',
          value: { id: newId(), kind: 'wholeNumber', value: 3 },
        },
        { kind: 'setEnabled', node: ids.count, enabled: false },
        {
          kind: 'insert',
          parent: ids.count,
          slot: 'body',
          index: 0,
          node: { id: newId(), kind: 'comment', text: 'Mine' },
        },
      ],
    ],
    [
      'a value changed and put back in one step',
      [
        { kind: 'setArgument', node: ids.say, slot: 'args', param: 'text', value: text('Bye') },
        { kind: 'setArgument', node: ids.say, slot: 'args', param: 'text', value: text('Hello') },
      ],
    ],
  ])('not %s', (_, changes) => {
    expect(changedBy(marked(), ...changes)).toEqual([]);
  });

  it('a block a step puts back with something different, even inside a new one', () => {
    const different = { ...say, args: { text: text('Bye') } };
    const wrap = { id: newId(), kind: 'doInOrder', body: [different] } as const;
    const step: Edit[] = [
      { kind: 'remove', node: ids.say },
      { kind: 'insert', parent: ids.main, slot: 'body', index: 0, node: wrap },
    ];
    expect(changedBy(marked(), ...step)).toEqual([ids.say]);
  });

  it('a block put back changed after the block round it was taken out', () => {
    const add = at<Statement & { kind: 'assign' }>(marked(), ids.add);
    const step: Edit[] = [
      { kind: 'remove', node: ids.count },
      {
        kind: 'insert',
        parent: ids.main,
        slot: 'body',
        index: 0,
        node: { ...add, value: { id: newId(), kind: 'wholeNumber', value: 7 } },
      },
    ];
    expect(changedBy(marked(), ...step)).toEqual([ids.add]);
  });

  it('each call that is given a value when its procedure gains an input', () => {
    const input = newId();
    const type = { kind: 'story', name: 'Number' } as const;
    const step: Edit[] = [
      {
        kind: 'declare',
        parent: ids.hop,
        index: 1,
        node: { id: input, kind: 'parameter', name: 'speed', type, default: number(1) },
      },
      { kind: 'setArgument', node: ids.callHop, slot: 'args', param: input, value: number(1) },
      { kind: 'setArgument', node: input, slot: 'default', value: null },
    ];
    expect(changedBy(marked(), ...step)).toEqual([ids.callHop, ids.hop].sort());
    const { program } = applyStep(marked(), step.map(edit));
    const back = markAll(withoutMarks(program));
    expect(
      changedBy(
        back,
        { kind: 'setArgument', node: input, slot: 'default', value: number(1) },
        { kind: 'setArgument', node: ids.callHop, slot: 'args', param: input, value: null },
        { kind: 'remove', node: input },
      ),
    ).toEqual([ids.callHop, ids.hop].sort());
  });

  it('tells an argument called id, then or body from what a node holds', () => {
    const call = (value: number): Call => ({
      ...say,
      id: nodeId('oddone'),
      target: { id: newId(), kind: 'this' },
      args: { id: number(value), then: number(1), body: number(1) },
      ai: 'made',
    });
    const start = applyEdit(
      sampleProgram(),
      edit({ kind: 'insert', parent: ids.hop, slot: 'body', index: 0, node: call(1) }),
    ).program;
    const change = (param: string, value: number): Edit => ({
      kind: 'setArgument',
      node: nodeId('oddone'),
      slot: 'args',
      param,
      value: number(value),
    });
    for (const param of ['id', 'then', 'body']) {
      expect(changedBy(start, change(param, 1))).toEqual([]);
      expect(changedBy(start, change(param, 2))).toEqual([nodeId('oddone')]);
    }
  });

  it('nothing about a new block, whose maker says what it is', () => {
    const step: Edit[] = [
      {
        kind: 'insert',
        parent: ids.hop,
        slot: 'body',
        index: 0,
        node: { id: nodeId('newnot'), kind: 'comment', text: 'One', ai: 'made' },
      },
      { kind: 'setComment', node: nodeId('newnot'), text: 'Two' },
    ];
    expect(changedBy(sampleProgram(), ...step)).toEqual([]);
  });
});

describe('in a session', () => {
  const change = (value: string) =>
    edit({ kind: 'setArgument', node: ids.say, slot: 'args', param: 'text', value: text(value) });

  it('is part of the same step: undone with it, and redone', () => {
    const start = marked();
    const s = new EditSession(start);
    const heard: { edits: string[]; mark: AiMark | undefined }[] = [];
    s.subscribe((c) =>
      heard.push({ edits: c.edits.map((e) => e.kind), mark: markOf(c.program, ids.say) }),
    );
    s.apply([change('Bye')], 'Change words', 'blocks');
    const after = serializeProgram(s.program());
    s.undo();
    expect(serializeProgram(s.program())).toBe(serializeProgram(start));
    s.redo();
    expect(serializeProgram(s.program())).toBe(after);
    expect(s.history()).toHaveLength(1);
    // Everyone hears of the marks at once, with the finished program; undo takes them back first.
    expect(heard).toEqual([
      { edits: ['setArgument', 'setAi'], mark: 'changed' },
      { edits: ['setAi', 'setArgument'], mark: 'made' },
      { edits: ['setArgument', 'setAi'], mark: 'changed' },
    ]);
  });

  it('counts each apply in a group, and stays changed once the old value is typed again', () => {
    const s = new EditSession(marked());
    s.begin('Slide', 'blocks');
    s.apply([change('Bye')], '', 'blocks');
    s.apply([change('Hello')], '', 'blocks');
    s.commit();
    expect(markOf(s.program(), ids.say)).toBe('changed');
    s.undo();
    expect(markOf(s.program(), ids.say)).toBe('made');
  });

  it('adds no mark for an edit that was refused', () => {
    const start = marked();
    const s = new EditSession(start);
    const gone = edit({ kind: 'remove', node: nodeId('nosuch') });
    expect(s.apply([change('Bye'), gone], 'Change', 'blocks').ok).toBe(false);
    expect(s.program()).toBe(start);
  });
});

describe('everywhere else', () => {
  it('is kept by a copy, whichever it says', () => {
    const p = marked();
    const mint = idMinter(p);
    expect(copyNode(at<MethodDecl>(p, ids.hop), mint).ai).toBe('made');
    const changed = applyEdit(p, edit({ kind: 'setAi', node: ids.say, ai: 'changed' })).program;
    expect(copyNode(at<Call>(changed, ids.say), mint).ai).toBe('changed');
    expect('ai' in copyNode(at<Call>(sampleProgram(), ids.say), mint)).toBe(false);
  });

  it("isn't in the text of the program", () => {
    expect(programText(marked())).toEqual(programText(sampleProgram()));
  });

  it('comes with version 1.1.0, which an older StoryStage opens to watch', () => {
    const old = openProgram({ ...sampleProgram(), schemaVersion: '1.0.0' });
    expect(old.status).toBe('migrated');
    if (old.status !== 'migrated') return;
    expect(old.program.schemaVersion).toBe('1.1.0');
    expect(withoutMarks(old.program)).toBe(old.program);
    const now = { ...marked(), schemaVersion: '1.1.0' };
    expect(openProgram(now).status).toBe('ok');
    expect(openProgram(now, { current: '1.0.0' }).status).toBe('readOnly');
  });
});
