import { describe, expect, it } from 'vitest';
import type { NodeId, TypeDecl } from '@storystage/ast';
import { DETAILS, ENTRIES } from '@storystage/story-api';
import {
  jointRef,
  listItems,
  listText,
  plainText,
  splitJoint,
  toValue,
  valueFits,
  type SceneObjects,
} from './values.ts';

const scene: SceneObjects = {
  type: {
    fields: ['penguin', 'fox', 'tree'].map((name) => ({
      id: `f-${name}`,
      kind: 'field',
      name,
      initial: null,
    })),
  } as unknown as TypeDecl,
  classOf: (field) => (field.name === 'tree' ? 'Prop' : 'Flyer'),
};
let n = 0;
const mint = () => `n${++n}` as NodeId;

describe('toValue: lists (spec 04, section 3)', () => {
  it('reads a list as its items, separated by commas, each by the type of one item', () => {
    expect(toValue('penguin, fox,tree', 'Thing[]', scene, mint)).toMatchObject({
      ok: true,
      expression: {
        kind: 'arrayOf',
        of: { kind: 'story', name: 'Thing' },
        items: [{ field: 'f-penguin' }, { field: 'f-fox' }, { field: 'f-tree' }],
      },
    });
    expect(toValue('1, 2.5', 'Number[]', scene, mint)).toMatchObject({
      ok: true,
      expression: { items: [{ value: 1 }, { value: 2.5 }] },
    });
  });

  it('says which item is wrong, and that a list needs one', () => {
    expect(toValue('penguin, dragon', 'Thing[]', scene, mint)).toEqual({
      ok: false,
      message: "There's no dragon in this scene.",
    });
    expect(toValue(' , ', 'Thing[]', scene, mint)).toEqual({
      ok: false,
      message: 'Give one or more, separated by commas, such as "owl, cat".',
    });
  });

  it('writes a list one way, so a step and a block compare by their items', () => {
    expect(listItems(' owl ,cat,, ')).toEqual(['owl', 'cat']);
    expect(listText('owl,cat')).toBe(listText('owl, cat'));
  });
});

describe('toValue: paints (spec 02, ModelPaint in 0.18.0)', () => {
  it('builds a colour or the original colours as the menus do, and keeps other paints as words', () => {
    const paint = (value: string) => {
      const made = toValue(value, 'Paint', scene, mint);
      return made.ok ? made.expression : made.message;
    };
    expect(paint('red')).toMatchObject({ kind: 'enum', type: 'Color', value: 'red' });
    expect(paint('Color.red')).toMatchObject({ kind: 'enum', type: 'Color', value: 'red' });
    expect(paint('original')).toMatchObject({
      kind: 'enum',
      type: 'ModelPaint',
      value: 'original',
    });
    expect(paint('ModelPaint.original')).toMatchObject({
      kind: 'enum',
      type: 'ModelPaint',
      value: 'original',
    });
    expect(paint('#ff8800')).toMatchObject({ kind: 'text', value: '#ff8800' });
    expect(paint('storystage/Ground/grass')).toMatchObject({
      kind: 'text',
      value: 'storystage/Ground/grass',
    });
  });

  it('reads the built paint back as the step wrote it, without its type', () => {
    const made = toValue('ModelPaint.original', 'Paint', scene, mint);
    expect(made.ok && plainText(made.expression, new Map())).toBe('original');
  });
});

describe('a joint as object.joint (spec 04, section 6.11)', () => {
  const head = ['spineBase', 'neck', 'head'];
  const joints = (object: string) =>
    object === 'penguin' ? head : object === 'fox' ? 'standIn' : 'none';

  it('reads penguin.head, and nothing without one full stop between two names', () => {
    expect(splitJoint('penguin.head')).toEqual({ object: 'penguin', joint: 'head' });
    expect(splitJoint('fox.leftEar')).toEqual({ object: 'fox', joint: 'leftEar' });
    for (const name of ['penguin', 'penguin.', '.head', 'penguin.head.top', 'big penguin.head'])
      expect(splitJoint(name)).toBeNull();
  });

  it('builds getJoint on the object, with the joint as a JointId, as the editors do', () => {
    const made = jointRef('penguin.head', scene, mint, joints);
    expect(made).toMatchObject({
      class: 'Joint',
      expression: {
        kind: 'functionCall',
        target: { kind: 'fieldRef', target: { kind: 'this' }, field: 'f-penguin' },
        callee: { kind: 'story', name: 'getJoint' },
        args: { joint: { kind: 'enum', type: 'JointId', value: 'head' } },
      },
    });
    // And reads back as the step wrote it, so the build is matched to its step (6.4).
    if ('expression' in made)
      expect(plainText(made.expression, new Map([['f-penguin' as NodeId, 'penguin']]))).toBe(
        'penguin.head',
      );
  });

  it("refuses a joint the model hasn't got, a stand-in's, a model without joints, and an unknown model", () => {
    expect(jointRef('penguin.tail3', scene, mint, joints)).toEqual({
      message: 'The penguin has no joint called tail3.',
    });
    expect(jointRef('fox.head', scene, mint, joints)).toEqual({
      message: 'The fox is a stand-in, so it has no joints yet. Choose its model first.',
    });
    expect(jointRef('tree.head', scene, mint, joints)).toEqual({
      message: 'The tree has no joints to move.',
    });
    expect(jointRef('penguin.head', scene, mint, () => 'unknown')).toEqual({
      message: "I can't tell which joints the penguin has.",
    });
    expect(jointRef('owl.head', scene, mint, joints)).toEqual({
      message: "There's no owl.head in this scene.",
    });
  });
});

describe('valueFits: what a plan may hold (spec 04, section 6.3)', () => {
  const classes = new Map(scene.type.fields.map((f) => [f.name, scene.classOf(f)] as const));
  const classOf = (name: string) => classes.get(name);
  const types = [
    ...new Set([
      ...ENTRIES.flatMap((e) => e.params.map((p) => p.type)),
      ...Object.values(DETAILS).map((d) => d.type),
    ]),
  ];
  const values = [
    '1',
    '2.5',
    '-3',
    'score',
    'forward',
    'true',
    'red',
    'penguin',
    'tree',
    'dragon',
    'this',
    'penguin, tree',
    'left, up',
    '#ff0000',
    ',',
  ];

  it.each(types)('says the same as the build of every value, for a %s', (type) => {
    for (const value of values)
      expect({ value, fits: valueFits(value, type, classOf) }).toEqual({
        value,
        fits: toValue(value, type, scene, mint).ok,
      });
  });

  it("passes an object whose class isn't known yet, and refuses one that isn't there", () => {
    expect(valueFits('fox', 'Thing', () => null)).toBe(true);
    expect(valueFits('fox', 'Thing', () => undefined)).toBe(false);
  });
});
