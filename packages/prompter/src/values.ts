/**
 * Turns a tool's text values into the program's values (`docs/spec/04-prompter.md` section 3:
 * every value is text, read by its type in the Story API catalog). Strict mode allows no union
 * types, so this is where "2.5", "left" and "cat" become a number, a direction and the cat.
 */
import type { Expression, FieldDecl, NodeId, ParameterDecl, TypeDecl } from '@storystage/ast';
import {
  TEXT_REFERENCES,
  classOfType,
  enumValues,
  isEnumName,
  isKindOf,
  type ApiClass,
  type TypeName,
} from '@storystage/story-api';

import { bracedName, canStandFor, readableIn, wordsWith, type NameTypes } from './names.ts';

export type Converted =
  | { readonly ok: true; readonly expression: Expression }
  | { readonly ok: false; readonly message: string };

/** The scene's objects, for values that name one. */
export interface SceneObjects {
  readonly type: TypeDecl;
  /** An object's class, from its field's type. */
  readonly classOf: (field: FieldDecl) => ApiClass | null;
  /** What the event a step is in gives, such as the model that was clicked (section 6.13). */
  readonly given?: readonly ParameterDecl[];
}

/**
 * A paint as the catalog names it, without `Color.` or `ModelPaint.` before it: Claude may write
 * either, as the system prompt names the original colours `ModelPaint.original`.
 */
export const paintName = (value: string): string =>
  value.trim().replace(/^(Color|ModelPaint)\./, '');

const NUMBER = /^-?\d+(\.\d+)?$/;
const WHOLE = /^-?\d+$/;

/** The object a name refers to: the scene itself, or one of its objects. */
export function objectRef(
  name: string,
  scene: SceneObjects,
  mint: () => NodeId,
): { readonly expression: Expression; readonly class: ApiClass } | null {
  if (name === 'this') return { expression: { id: mint(), kind: 'this' }, class: 'Scene' };
  const given = bracedName(name);
  if (given !== null) {
    const named = readableIn(scene.type, scene.given).get(given);
    const itsClass = named ? classOfType(named.type) : null;
    return named && itsClass ? { expression: named.read(mint), class: itsClass } : null;
  }
  const field = scene.type.fields.find((f) => f.name === name);
  const cls = field ? scene.classOf(field) : null;
  if (!field || !cls) return null;
  return {
    expression: {
      id: mint(),
      kind: 'fieldRef',
      target: { id: mint(), kind: 'this' },
      field: field.id,
    },
    class: cls,
  };
}

/** A joint written `object.joint` (section 6.11), or null for a name that isn't one. */
export function splitJoint(
  name: string,
): { readonly object: string; readonly joint: string } | null {
  const found = /^([^.\s]+)\.([A-Za-z][A-Za-z0-9]*)$/.exec(name.trim());
  return found ? { object: found[1]!, joint: found[2]! } : null;
}

/**
 * What is known of a model's joints: its list; `none` for a model without any (a prop's
 * `prop-only`); `standIn` for a stand-in, which has no model yet; `unknown` when it can't be told,
 * such as an object a plan adds before it.
 */
export type ModelJoints = readonly string[] | 'none' | 'standIn' | 'unknown';

/** Why that joint of that object can't do a step, in words, or null when it can (section 6.11). */
export function jointProblem(
  object: string,
  joint: string,
  cls: ApiClass | null,
  joints: ModelJoints,
): string | null {
  if ((cls !== null && !isKindOf(cls, 'JointedModel')) || joints === 'none')
    return `The ${object} has no joints to move.`;
  if (joints === 'standIn')
    return `The ${object} is a stand-in, so it has no joints yet. Choose its model first.`;
  if (joints === 'unknown') return null;
  return joints.includes(joint) ? null : `The ${object} has no joint called ${joint}.`;
}

/**
 * The joint a name like `penguin.head` refers to (section 6.11), as the editors' menus build it:
 * `getJoint` on the object, with the joint as a `JointId`. A model whose joints can't be told
 * is refused here, at the build, where every object in the scene has its model.
 */
export function jointRef(
  name: string,
  scene: SceneObjects,
  mint: () => NodeId,
  jointsOf: (object: string) => ModelJoints,
): { readonly expression: Expression; readonly class: ApiClass } | { readonly message: string } {
  const split = splitJoint(name);
  const object = split ? objectRef(split.object, scene, mint) : null;
  if (!split || !object || split.object === 'this')
    return { message: `There's no ${name} in this scene.` };
  const joints = jointsOf(split.object);
  const problem =
    jointProblem(split.object, split.joint, object.class, joints) ??
    (joints === 'unknown' ? `I can't tell which joints the ${split.object} has.` : null);
  if (problem) return { message: problem };
  return {
    expression: {
      id: mint(),
      kind: 'functionCall',
      target: object.expression,
      callee: { kind: 'story', name: 'getJoint' },
      args: { joint: { id: mint(), kind: 'enum', type: 'JointId', value: split.joint } },
      details: {},
    },
    class: 'Joint',
  };
}

/** A plain value as a step writes it, or null for one no step can give (an expression). */
export function plainText(e: Expression, fields: ReadonlyMap<NodeId, string>): string | null {
  switch (e.kind) {
    case 'number':
    case 'wholeNumber':
      return String(e.value);
    case 'boolean':
      return e.value ? 'true' : 'false';
    case 'text':
    case 'enum':
      return e.value;
    case 'this':
      return 'this';
    case 'variableRef':
      // What an event gives, by its name in braces; any other variable of the learner's is none.
      return fields.get(e.variable) ?? null;
    case 'fieldRef':
      return e.target.kind === 'this' ? (fields.get(e.field) ?? null) : null;
    case 'functionCall': {
      // One of an object's joints, as `penguin.head` (section 6.11).
      const joint = e.args.joint;
      if (e.callee.kind !== 'story' || e.callee.name !== 'getJoint' || joint?.kind !== 'enum')
        return null;
      const object = plainText(e.target, fields);
      return object === null || object === 'this' ? null : `${object}.${joint.value}`;
    }
    case 'join': {
      // Words with a variable looked up in them, as `You have {score}.` (section 6.13).
      const left = plainText(e.left, fields);
      const right = plainText(e.right, fields);
      return left === null || right === null ? null : left + right;
    }
    case 'arrayOf': {
      const items = e.items.map((item) => plainText(item, fields));
      return items.every((item) => item !== null) ? items.join(', ') : null;
    }
    default:
      return null;
  }
}

/** A list's items as text: separated by commas, each one trimmed, none empty. */
export function listItems(value: string): string[] {
  return value
    .split(',')
    .map((item) => item.trim())
    .filter((item) => item !== '');
}

/** A list written the one way: its items separated by a comma and a space. */
export function listText(value: string): string {
  return listItems(value).join(', ');
}

/** A scene with nothing in it: for a value that names no object. */
const NOWHERE: SceneObjects = {
  type: {
    id: 'nowhere' as NodeId,
    kind: 'type',
    name: 'Nowhere',
    extends: { kind: 'story', name: 'Scene' },
    fields: [],
    methods: [],
    listeners: [],
  },
  classOf: () => null,
};

/**
 * Whether a plan's value can be built as the given type (section 6.3), by `toValue`'s own rule.
 * `classOf` gives an object's class: null when it isn't known yet, undefined when it isn't there.
 * `names` gives the type of what a name in braces stands for (section 6.13).
 */
export function valueFits(
  value: string,
  type: TypeName,
  classOf: (name: string) => ApiClass | null | undefined,
  names: NameTypes = () => undefined,
): boolean {
  const name = bracedName(value);
  if (name !== null && type !== 'Text') {
    const held = names(name);
    return held !== undefined && canStandFor(held, type.replace(/\[\]$/, '') as TypeName);
  }
  const list = type.endsWith('[]');
  const itemType = (list ? type.slice(0, -2) : type) as TypeName;
  const items = list ? listItems(value) : [value];
  const wanted = classOfType(itemType);
  if (wanted === null)
    return (
      items.length > 0 &&
      items.every((v) => toValue(v, itemType, NOWHERE, () => NOWHERE.type.id).ok)
    );
  return (
    items.length > 0 &&
    items.every((name) => {
      const cls = name === 'this' ? 'Scene' : classOf(name);
      return cls === null || (cls !== undefined && isKindOf(cls, wanted));
    })
  );
}

/** A value given as text, for a parameter or detail of the given type. */
export function toValue(
  value: string,
  type: TypeName,
  scene: SceneObjects,
  mint: () => NodeId,
): Converted {
  const ok = (expression: Expression): Converted => ({ ok: true, expression });
  const no = (message: string): Converted => ({ ok: false, message });

  if (type.endsWith('[]')) {
    const itemType = type.slice(0, -2) as TypeName;
    const items = listItems(value);
    if (items.length === 0) return no(`Give one or more, separated by commas, such as "owl, cat".`);
    const expressions: Expression[] = [];
    for (const item of items) {
      const converted = toValue(item, itemType, scene, mint);
      if (!converted.ok) return converted;
      expressions.push(converted.expression);
    }
    return ok({
      id: mint(),
      kind: 'arrayOf',
      of: { kind: 'story', name: itemType },
      items: expressions,
    });
  }
  // A variable's value, or what the event gives, looked up as the scene runs (section 6.13).
  const name = bracedName(value);
  if (name !== null && type !== 'Text') {
    const named = readableIn(scene.type, scene.given).get(name);
    if (!named) return no(`There's nothing called ${name} to look up here.`);
    return canStandFor(named.type, type)
      ? ok(named.read(mint))
      : no(`${name} is a ${named.type}, and this needs a ${type}.`);
  }
  switch (type) {
    case 'Number':
      return NUMBER.test(value)
        ? ok({ id: mint(), kind: 'number', value: Number(value) })
        : no(`"${value}" should be a number, such as 2 or 0.5.`);
    case 'WholeNumber':
      return WHOLE.test(value)
        ? ok({ id: mint(), kind: 'wholeNumber', value: Number(value) })
        : no(`"${value}" should be a whole number, such as 3.`);
    case 'Text':
      return ok(wordsWith(value, readableIn(scene.type, scene.given), mint));
    case 'Boolean':
      return value === 'true' || value === 'false'
        ? ok({ id: mint(), kind: 'boolean', value: value === 'true' })
        : no(`"${value}" should be true or false.`);
    case 'JointId':
      return /^[a-z][a-zA-Z0-9]*$/.test(value)
        ? ok({ id: mint(), kind: 'enum', type: 'JointId', value })
        : no(`"${value}" isn't a joint name.`);
  }
  if (type === 'Paint') {
    // A colour from the catalog, or the original colours, as the editors' menus build them
    // (spec 02: `Color` and `ModelPaint` fit a Paint). A #rrggbb or a surface stays words.
    const name = paintName(value);
    for (const paintType of ['Color', 'ModelPaint'] as const)
      if (enumValues(paintType).includes(name))
        return ok({ id: mint(), kind: 'enum', type: paintType, value: name });
    return ok({ id: mint(), kind: 'text', value });
  }
  if (TEXT_REFERENCES.includes(type)) return ok({ id: mint(), kind: 'text', value });
  if (isEnumName(type))
    return enumValues(type).includes(value)
      ? ok({ id: mint(), kind: 'enum', type, value })
      : no(`"${value}" should be one of ${enumValues(type).join(', ')}.`);
  const wanted = classOfType(type);
  if (wanted) {
    const ref = objectRef(value, scene, mint);
    if (!ref) return no(`There's no ${value} in this scene.`);
    return isKindOf(ref.class, wanted)
      ? ok(ref.expression)
      : no(`${value} is a ${ref.class}, and this needs a ${wanted}.`);
  }
  return no(`Values of type ${type} can't be given as text.`);
}
