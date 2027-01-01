/**
 * Spec 14, section 2.3: the menu that asks for one value, as Alice's cascading menus do, with
 * only values that fit. After a drop, `emptySlots` says what to ask, in order; Escape at any
 * point cancels the whole drop, which is the editor's business.
 */
import { walk, walkProgram } from '@storystage/ast';
import type { AstNode, Expression, NodeId, Program, Statement, TypeRef } from '@storystage/ast';
import {
  entriesOf,
  isBuilt,
  findEntry,
  findEvent,
  inRange,
  isEnumName,
  isKindOf,
} from '../catalog/catalog.ts';
import { buttonWordsFit } from '../button-words.ts';
import { clashOf, DETAILS } from '../catalog/details.ts';
import { canAct, takesMarker } from '../catalog/markers.ts';
import { BODY_MOVE_GROUPS, BODY_MOVES } from '../catalog/moves.ts';
import { BOOLEAN, NUMBER, storyType, TEXT, WHOLE } from '../catalog/program-types.ts';
import { indexOf, typesOf } from './cache.ts';
import { isSceneList, isSceneVariable } from './scene-variables.ts';
import { ENUMS } from '../catalog/types.ts';
import { COLOR_BYTES, colorName, colourFromCode, isMixedColour } from '../procedures/colours.ts';
import type { EnumName, NumberRange, ParamDef } from '../catalog/types.ts';
import type { ValuePlace } from './drop.ts';
import {
  blank,
  joinChoice,
  mathsGroup,
  randomChoice,
  randomGroup,
  testGroups,
  type OperatorGroup,
} from './operators.ts';
import {
  arrowOf,
  describer,
  fill,
  takesMixedColour,
  word,
  type ReferenceType,
  type WordsOptions,
} from './words.ts';

export type Ask = 'number' | 'wholeNumber' | 'text' | 'colour';

/**
 * What a choice looks like when it's done (the owner's choice of 18 Dec 2026): addresses of a
 * square picture that loops and of one still frame of it, for an `img`.
 */
export interface ChoicePicture {
  readonly moving: string;
  readonly still: string;
}

export interface Choice {
  readonly words: string;
  /**
   * Shown beside the words, which already name the choice, so its `alt` is empty. The still shows;
   * the moving one plays only while the choice has the focus, which the pointer takes with it, and
   * never when the device asks for reduced motion.
   */
  readonly picture?: ChoicePicture;
  /** Drawn after the words and hidden from screen readers (`arrowOf`): "left ↺". */
  readonly arrow?: string;
  /** The value it puts in the slot. Absent when it asks (`ask`) or opens a submenu. */
  readonly value?: Expression;
  /** Asks the learner to type a value, checked by `answer`. */
  readonly ask?: Ask;
  /**
   * Opens the studio's picker for a reference of this type ("From the shelf…"): the editor calls
   * `pickReference` and puts the id it gives in the slot, as text (the owner, 29 Nov 2026).
   */
  readonly pick?: ReferenceType;
  readonly choices?: readonly Choice[];
  /** The one to offer first. */
  readonly suggested?: true;
}

export interface CascadeOptions extends WordsOptions {
  /** A jointed object's joints, from its model in the manifest (spec 02, section 5). */
  readonly jointsOf?: (field: NodeId) => readonly { readonly id: string; readonly words: string }[];
  /** Backstage surfaces, sounds, scenes and clips, written as text (spec 02, section 3a). */
  readonly references?: (type: ReferenceType) => readonly {
    readonly value: string;
    readonly words: string;
  }[];
  /**
   * The studio's picker for a reference (the shelf dialog, for a sound): resolves with the id
   * chosen, or null when cancelled. Given, a sound's menu ends with "From the shelf…" (`pick`).
   * The cascade never calls it; the editor does, so the menu stays as it is, worked out at once.
   */
  readonly pickReference?: (type: ReferenceType) => Promise<string | null>;
  /** The picture of an enumeration's value (a move, a way, a gesture), or null if it has none. */
  readonly pictureOf?: (type: EnumName, value: string) => ChoicePicture | null;
}

const typeRef = (name: string): TypeRef =>
  name.endsWith('[]') ? { kind: 'array', of: typeRef(name.slice(0, -2)) } : storyType(name);

const withArrow = (arrow: string | null) => (arrow ? { arrow } : {});
const withPicture = (picture: ChoicePicture | null | undefined) => (picture ? { picture } : {});

/** Alice's common numbers, and the one each starts on. */
const NUMBERS = [0.25, 0.5, 1, 2, 5, 10];
/** Where only 0 to 1 works, such as opacity: a number past it stops the film. */
const PORTIONS = [0, 0.25, 0.5, 0.75, 1];
const WHOLE_NUMBERS = [1, 2, 3, 5, 10];
/** Which item of a list: they count from 0 (27.9). */
const ITEM_NUMBERS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9];
const SUGGESTED_VALUES: Readonly<Record<string, string>> = {
  MoveDirection: 'forward',
  TurnDirection: 'left',
  RollDirection: 'left',
  AnimationStyle: 'beginAndEndGently',
};

interface Context {
  readonly node: AstNode;
  readonly self: TypeRef;
  readonly param?: ParamDef;
  /**
   * A side of = or ≠ before the other is chosen, or of "joined to": any value goes, so the menu
   * offers words, true and false and every variable here as well as numbers.
   */
  readonly anything?: true;
}

/** The type a value slot wants, or null if it can't be known. */
export function wantedAt(program: Program, place: ValuePlace): TypeRef | null {
  return contextOf(program, place)?.wanted ?? null;
}

function contextOf(
  program: Program,
  place: ValuePlace,
): (Context & { wanted: TypeRef | null }) | null {
  const index = indexOf(program);
  const node = index.get(place.node)?.node;
  if (!node) return null;
  const describe = describer(program);
  const { types } = describe;
  const owner = describe.ownerOf(node.id);
  const self: TypeRef = owner ? { kind: 'user', type: owner } : storyType('Scene');
  const ofParams = (params: readonly ParamDef[], name?: string) =>
    params.find((p) => p.name === name);

  const at = (wanted: TypeRef | null, param?: ParamDef) => ({
    node,
    self,
    wanted,
    ...(param ? { param } : {}),
  });
  /** What the place `node` is in wants. */
  const outside = () => {
    const up = index.get(node.id);
    if (!up?.parent) return null;
    const param = up.key === null ? {} : { param: String(up.key) };
    return wantedAt(program, { kind: 'value', node: up.parent, slot: up.slot, ...param });
  };
  switch (node.kind) {
    case 'call':
    case 'functionCall': {
      if (place.slot === 'details' && place.param) {
        const detail = DETAILS[place.param];
        return at(detail ? typeRef(detail.type) : null);
      }
      if (place.slot !== 'args') return at(null);
      if (node.callee.kind === 'user') {
        const method = types.methods.get(node.callee.method)?.method;
        return at(method?.params.find((p) => p.id === place.param)?.type ?? null);
      }
      const cls = types.classOf(types.typeOf(node.target, self));
      const param = ofParams(
        findEntry(cls ?? 'Thing', node.callee.name)?.params ?? [],
        place.param,
      );
      return at(param ? typeRef(param.type) : null, param);
    }
    case 'listener': {
      const event = findEvent(node.event);
      if (place.slot === 'details' && place.param) {
        const detail = DETAILS[place.param];
        return at(detail ? typeRef(detail.type) : null);
      }
      const param = ofParams(event?.args ?? [], place.param);
      return at(param ? typeRef(param.type) : null, param);
    }
    case 'count':
      return at(WHOLE);
    case 'while':
    case 'if':
      return at(BOOLEAN);
    case 'forEach':
    case 'eachTogether':
      return at({ kind: 'array', of: node.item.type });
    case 'local':
      return at(node.type);
    case 'field':
    case 'parameter':
      return at(node.type);
    case 'assign':
      return at(place.slot === 'value' ? types.typeOf(node.target, self) : null);
    case 'arithmetic': {
      // Inside a whole number its sides are whole numbers, so it stays one (`÷` isn't offered).
      const outer = outside();
      const whole = outer?.kind === 'story' && outer.name === 'WholeNumber';
      return at(whole ? WHOLE : NUMBER);
    }
    case 'randomNumber':
      return at(node.gives === 'WholeNumber' ? WHOLE : NUMBER);
    case 'randomItem': {
      // A list of what's wanted where the item goes.
      const of = outside();
      return at(of && { kind: 'array', of });
    }
    case 'compare': {
      if (node.op === 'sameWord') return at(TEXT);
      if (node.op !== 'equal' && node.op !== 'notEqual') return at(NUMBER);
      // = and ≠ compare two of a kind: the other side's, once it's chosen.
      const other = types.typeOf(place.slot === 'left' ? node.right : node.left, self);
      return other ? at(other) : { ...at(NUMBER), anything: true as const };
    }
    case 'join':
      return { ...at(TEXT), anything: true as const };
    case 'logic':
    case 'not':
      return at(BOOLEAN);
    case 'arrayItem': {
      if (place.slot === 'index') return at(WHOLE);
      // Another list of the same kind: what's wanted where the item goes, or, when the item is
      // being set, what the list holds now, so the new value still fits.
      const of = outside() ?? types.typeOf(node, self);
      return at(of && { kind: 'array', of });
    }
    case 'arrayOf':
      // One of a list's items: the list's own item type.
      return at(place.slot === 'items' ? node.of : null);
    case 'return': {
      for (let up = index.get(node.id); up; up = up.parent ? index.get(up.parent) : undefined)
        if (up.node.kind === 'method') return at(up.node.returns);
      return at(null);
    }
    default:
      return at(null);
  }
}

/**
 * One variable a value can see. `field`: a scene variable or a scene's list, read as `this`'s field (7.18). `film`: one
 * of the film's own, which any code reads (27.1).
 */
export interface InScope {
  readonly id: NodeId;
  readonly name: string;
  readonly type: TypeRef;
  readonly assignable: boolean;
  readonly field?: true;
  readonly film?: true;
}

/**
 * The variables a value at `node` can see: earlier locals, loop items and parameters, innermost
 * first, then the scene variables of the type its method is in, then the film's.
 */
export function scopeAt(program: Program, node: NodeId): readonly InScope[] {
  const index = indexOf(program);
  const found: InScope[] = [];
  for (let at = index.get(node); at?.parent;) {
    const up = index.get(at.parent);
    if (!up) break;
    const holder = up.node as unknown as Record<string, unknown>;
    if (
      (at.slot === 'body' || at.slot === 'then' || at.slot === 'else') &&
      typeof at.key === 'number'
    ) {
      for (const s of (holder[at.slot] as AstNode[]).slice(0, at.key))
        if (s.kind === 'local')
          found.push({ id: s.id, name: s.name, type: s.type, assignable: s.constant !== true });
    }
    if ((up.node.kind === 'forEach' || up.node.kind === 'eachTogether') && at.slot === 'body')
      found.push({
        id: up.node.item.id,
        name: up.node.item.name,
        type: up.node.item.type,
        assignable: false,
      });
    if (up.node.kind === 'method' || up.node.kind === 'listener')
      for (const p of up.node.params)
        found.push({ id: p.id, name: p.name, type: p.type, assignable: true });
    if (up.node.kind === 'type')
      for (const f of up.node.fields.filter((f) => isSceneVariable(f) || isSceneList(f)))
        found.push({ id: f.id, name: f.name, type: f.type, assignable: true, field: true });
    at = up;
  }
  if (index.has(node))
    for (const f of program.variables ?? [])
      if (f.id !== node)
        found.push({ id: f.id, name: f.name, type: f.type, assignable: true, film: true });
  return found;
}

/**
 * A variable's value where it's read, or set: a local's or an input's, a scene variable, which is
 * `this`'s, or one of the film's.
 */
export function variableValue(
  v: Pick<InScope, 'id' | 'field' | 'film'>,
  mint: () => NodeId,
): Expression {
  if (v.film) return { id: mint(), kind: 'filmRef', field: v.id };
  return v.field
    ? { id: mint(), kind: 'fieldRef', target: { id: mint(), kind: 'this' }, field: v.id }
    : { id: mint(), kind: 'variableRef', variable: v.id };
}

/**
 * The keys a key listener's `keys` takes, when `node` is that list: an arrow listener's are the
 * arrows (spec 02, section 6a, rule 2). Undefined for any other node, and for `keyPress`.
 */
function keysOf(program: Program, node: AstNode): readonly string[] | undefined {
  if (node.kind !== 'arrayOf') return undefined;
  const index = indexOf(program);
  const at = index.get(node.id);
  const holder = at?.parent ? index.get(at.parent)?.node : undefined;
  return holder?.kind === 'listener' && at?.slot === 'details' && at.key === 'keys'
    ? findEvent(holder.event)?.keys
    : undefined;
}

/** The other items of a listener's keys or objects, when `place` is one of them or past them. */
function takenIn(program: Program, node: AstNode, place: ValuePlace): readonly Expression[] {
  if (node.kind !== 'arrayOf' || place.slot !== 'items') return [];
  const index = indexOf(program);
  const at = index.get(node.id);
  if (index.get(at?.parent ?? ('' as NodeId))?.node.kind !== 'listener') return [];
  return node.items.filter((_, i) => String(i) !== place.param);
}

/** Whether two values are the same key or the same object. */
function sameValue(a: Expression, b: Expression): boolean {
  if (a.kind === 'enum' && b.kind === 'enum') return a.type === b.type && a.value === b.value;
  if (a.kind === 'fieldRef' && b.kind === 'fieldRef') return a.field === b.field;
  if (a.kind === 'filmRef' && b.kind === 'filmRef') return a.field === b.field;
  return a.kind === 'this' && b.kind === 'this';
}

/**
 * The scene object whose joints a block could be on instead of the whole of it ("penguin make
 * smoke", "penguin’s right wrist make smoke"), whichever it's on now; else null. Only for a block
 * that both can do, and not one that has nothing to do with where it's done (`delay`). Where only
 * a film from Alice has the block on a joint (`importedOnly`), it's one only if it's on a joint
 * already: "fox move" offers no joints, and "fox’s left hip move" offers joints alone.
 */
export function jointedSubject(
  node: AstNode,
  types: Pick<ReturnType<typeof typesOf>, 'typeOf' | 'classOf'>,
  self: TypeRef,
): NodeId | null {
  if (node.kind !== 'call' || node.callee.kind !== 'story') return null;
  const { name } = node.callee;
  const joint = findEntry('Joint', name);
  if (!joint || joint.on === 'Thing') return null;
  const onJoint = isJoint(node.target);
  if (joint.importedOnly && !onJoint) return null;
  const object = onJoint ? node.target.target : node.target;
  if (object.kind !== 'fieldRef' || object.target.kind !== 'this') return null;
  const cls = types.classOf(types.typeOf(object, self));
  return cls && isKindOf(cls, 'JointedModel') && findEntry(cls, name) ? object.field : null;
}

/** Whether a value is an object's joint ("penguin’s head"). */
export const isJoint = (e: Expression): e is Extract<Expression, { kind: 'functionCall' }> =>
  e.kind === 'functionCall' && e.callee.kind === 'story' && e.callee.name === 'getJoint';

/** The choices written in a question that has them, in order, or none. A blank one isn't offered. */
const choicesIn = (e: Expression | null): readonly string[] =>
  e?.kind === 'functionCall' &&
  e.callee.kind === 'story' &&
  e.callee.name === 'getChoiceFromUser' &&
  e.args['choices']?.kind === 'arrayOf'
    ? e.args['choices'].items.flatMap((c) =>
        c.kind === 'text' && c.value.trim() !== '' ? [c.value] : [],
      )
    : [];

/**
 * For one side of a comparison of words, what the other side can be when it's the answer to a
 * question with choices: the question itself, or a variable that starts as one's answer or is set
 * to it anywhere.
 */
function comparedChoices(program: Program, node: AstNode, place: ValuePlace): readonly string[] {
  if (node.kind !== 'compare') return [];
  const other = place.slot === 'left' ? node.right : node.left;
  const variable =
    other.kind === 'variableRef'
      ? other.variable
      : other.kind === 'fieldRef' && other.target.kind === 'this'
        ? other.field
        : other.kind === 'filmRef'
          ? other.field
          : null;
  if (variable === null) return choicesIn(other);
  const found = new Set<string>();
  const take = (e: Expression | null) => choicesIn(e).forEach((c) => found.add(c));
  walkProgram(program, (n) => {
    if (n.kind === 'local' && n.id === variable) take(n.value);
    if (n.kind !== 'assign') return;
    const to = n.target;
    if (
      (to.kind === 'variableRef' && to.variable === variable) ||
      ((to.kind === 'fieldRef' || to.kind === 'filmRef') && to.field === variable)
    )
      take(n.value);
  });
  return [...found];
}

/**
 * How many items the list in `list` starts with, if it's a scene's own with its start written out.
 * Setting the whole list can change it, so this only says which numbers to offer first.
 */
function startingLength(program: Program, list: Expression): number | null {
  if (list.kind !== 'fieldRef') return null;
  const field = indexOf(program).get(list.field)?.node;
  const start = field?.kind === 'field' ? field.initial : null;
  return start?.kind === 'arrayOf' && start.items.length > 0 ? start.items.length : null;
}

/** Whether a loop's blocks use its item, so a list of another kind could break them. */
function itemUsed(loop: Statement & { kind: 'forEach' | 'eachTogether' }): boolean {
  let used = false;
  for (const s of loop.body)
    walk(s, (n) => {
      if (n.kind === 'variableRef' && n.variable === loop.item.id) used = true;
    });
  return used;
}

/**
 * What a menu always says above its choices, or `null`: which item of a list needs telling that they
 * count from 0 (D's words; the owner's choice of 30 Dec 2026).
 */
export function noteAt(program: Program, place: ValuePlace): string | null {
  const node = indexOf(program).get(place.node)?.node;
  return node?.kind === 'arrayItem' && place.slot === 'index' ? word('cascade.fromZero') : null;
}

/** The menu for one value slot. Every value in it fits the slot. */
export function cascadeFor(
  program: Program,
  place: ValuePlace,
  mint: () => NodeId,
  options: CascadeOptions = {},
): readonly Choice[] {
  const context = contextOf(program, place);
  if (!context) return [];
  const { wanted, self, node, anything } = context;
  const describe = describer(program, options);
  const { types } = describe;
  const selfId = self.kind === 'user' ? self.type : null;
  const scene = selfId ? types.types.get(selfId) : undefined;
  const thisValue = (): Expression => ({ id: mint(), kind: 'this' });
  const fieldValue = (field: NodeId): Expression => ({
    id: mint(),
    kind: 'fieldRef',
    target: thisValue(),
    field,
  });

  const jointsIn = (field: NodeId): Choice[] =>
    (options.jointsOf?.(field) ?? []).map((j) => ({
      words: j.words,
      value: {
        id: mint(),
        kind: 'functionCall',
        target: fieldValue(field),
        callee: { kind: 'story', name: 'getJoint' },
        args: { joint: { id: mint(), kind: 'enum', type: 'JointId', value: j.id } },
        details: {},
      },
    }));

  // The object a block is on: itself, or one of its joints (the owner's choice of 24 Dec 2026).
  if (node.kind === 'call' && place.slot === 'target') {
    const field = jointedSubject(node, types, self);
    const name = scene?.fields.find((f) => f.id === field)?.name;
    if (field === null || name === undefined) return [];
    const joints = jointsIn(field);
    if (node.callee.kind === 'story' && findEntry('Joint', node.callee.name)?.importedOnly)
      return joints.length > 0 ? [{ words: name, choices: joints }] : [];
    return [
      {
        words: name,
        value: fieldValue(field),
        ...(joints.length > 0 ? { choices: joints } : {}),
      },
    ];
  }
  // How many in a list: any list there is.
  const lists = () => scopeAt(program, place.node).filter((v) => v.type.kind === 'array');
  const listChoice = (v: InScope): Choice => ({ words: v.name, value: variableValue(v, mint) });
  if (node.kind === 'arrayLength') return lists().map(listChoice);
  if (!wanted) return [];

  // Maths and tests, as Alice's menus offer them (the owner's choice of 2 Dec 2026; 7.18): each
  // goes in with empty sides, which the editor then asks for (`emptySlots`).
  const group = (g: OperatorGroup): Choice => ({ words: g.words, choices: g.choices });
  const maths = (whole: boolean): Choice => group(mathsGroup(mint, whole));
  const tests = (): Choice[] => testGroups(mint).map(group);
  // Chance goes where a value of its kind can, but not in what an event is for, which is set once.
  // Nor is a random sound or scene offered: what a film's sounds and scenes are is read from the
  // blocks themselves (`playAudio`'s sound, `goToScene`'s scene).
  const held = node.kind === 'arrayOf' ? indexOf(program).get(node.id)?.parent : null;
  const ofEvent =
    node.kind === 'listener' ||
    (held ? indexOf(program).get(held)?.node.kind === 'listener' : false);
  const chance = (...numbers: Parameters<typeof randomGroup>[1]): Choice[] =>
    ofEvent ? [] : numbers.length > 0 ? [group(randomGroup(mint, numbers))] : [randomChoice(mint)];
  const joined = (): Choice => joinChoice(mint);

  // A marker is offered only where a block can go to it or face it (spec 02, section 2a).
  const markerFits =
    (node.kind === 'call' || node.kind === 'functionCall') &&
    node.callee.kind === 'story' &&
    place.param !== undefined &&
    takesMarker(node.callee.name, place.param);
  const goesHere = (type: TypeRef, wanted: TypeRef) =>
    types.typeFits(type, wanted) || (markerFits && types.classOf(type) === 'Marker');

  const variablesFor = (type: TypeRef) =>
    scopeAt(program, place.node)
      .filter((v) => goesHere(v.type, type))
      .map((v): Choice => ({ words: v.name, value: variableValue(v, mint) }));

  /** "an item of squares" for each list that holds `type` (`null`: any); which is asked for next. */
  const itemsFor = (type: TypeRef | null): Choice[] =>
    ofEvent
      ? []
      : lists()
          .filter((v) => v.type.kind === 'array' && (!type || goesHere(v.type.of, type)))
          .map((v) => ({
            words: fill(word('cascade.itemOf'), { list: v.name }),
            value: {
              id: mint(),
              kind: 'arrayItem',
              array: variableValue(v, mint),
              index: blank(mint),
            },
          }));
  const lengths = (): Choice[] =>
    ofEvent
      ? []
      : lists().map((v) => ({
          words: fill(word('words.length'), { list: v.name }),
          value: { id: mint(), kind: 'arrayLength', array: variableValue(v, mint) },
        }));

  const suggestedNumber = () => {
    const turning =
      node.kind === 'call' &&
      node.callee.kind === 'story' &&
      ['turn', 'roll'].includes(node.callee.name);
    return turning && place.param === 'amount' ? 0.25 : 1;
  };

  /** The values of `wanted` (not a list), with `keys` in place of every Key when given. */
  // Any colour by its code (the owner, 1 Jan 2027), last of the colours. Not where a colour's words
  // would be only words, such as a side of a test.
  const typedColour = (): Choice[] =>
    takesMixedColour(program, place) ? [{ words: word('cascade.typeColour'), ask: 'colour' }] : [];
  const valuesFor = (wanted: TypeRef, keys: readonly string[] | undefined): Choice[] => {
    const variables = [...variablesFor(wanted), ...itemsFor(wanted)];
    const name = wanted.kind === 'story' ? wanted.name : null;
    if (name === 'JointId') {
      const target = (node.kind === 'call' || node.kind === 'functionCall') && node.target;
      const joints =
        target && target.kind === 'fieldRef' ? (options.jointsOf?.(target.field) ?? []) : [];
      return joints.map((j) => ({
        words: j.words,
        value: { id: mint(), kind: 'enum', type: 'JointId', value: j.id },
      }));
    }
    if (name && isEnumName(name)) {
      const suggested = SUGGESTED_VALUES[name];
      const values = (name === 'Key' && keys) || ENUMS[name];
      const choiceOf = (v: string): Choice => ({
        words: word(`value.${name}.${v}`),
        ...withArrow(arrowOf(name, v)),
        ...withPicture(options.pictureOf?.(name, v)),
        value: { id: mint(), kind: 'enum', type: name, value: v },
        ...(v === suggested ? { suggested: true as const } : {}),
      });
      // Thirty moves: a submenu for each group, as the owner chose (17 Dec 2026).
      if (name === 'BodyMove')
        return [
          ...BODY_MOVE_GROUPS.map((g): Choice => ({
            words: word(`menu.BodyMove.${g}`),
            choices: values
              .filter((v) => BODY_MOVES[v as keyof typeof BODY_MOVES].group === g)
              .map(choiceOf),
          })),
          ...variables,
          ...chance(),
        ];
      return [
        ...values.map(choiceOf),
        ...(name === 'Color' ? typedColour() : []),
        ...variables,
        ...chance(),
      ];
    }
    if (name === 'Number' || name === 'WholeNumber') {
      const whole = name === 'WholeNumber';
      const which = node.kind === 'arrayItem';
      const start = which ? 0 : whole ? 1 : suggestedNumber();
      const numbers = rangeAt(program, place) === 'portion' ? PORTIONS : NUMBERS;
      const items = which ? ITEM_NUMBERS.slice(0, startingLength(program, node.array) ?? 6) : [];
      return [
        ...(which ? items : whole ? WHOLE_NUMBERS : numbers).map((n): Choice => ({
          words: String(n),
          value: { id: mint(), kind: whole ? 'wholeNumber' : 'number', value: n },
          ...(n === start ? { suggested: true as const } : {}),
        })),
        {
          words: word(whole ? 'cascade.otherWholeNumber' : 'cascade.otherNumber'),
          ask: whole ? 'wholeNumber' : 'number',
        },
        ...variables,
        ...lengths(),
        maths(whole),
        ...(whole ? chance('WholeNumber') : chance('WholeNumber', 'Number')),
      ];
    }
    if (name === 'Text')
      return [
        // Compared with the answer to a question that has choices: the choices, so nobody mistypes
        // one and makes an "if" that's never true (spec 22, section 7.1).
        ...comparedChoices(program, node, place).map((c): Choice => ({
          words: c,
          value: { id: mint(), kind: 'text', value: c },
        })),
        { words: word('cascade.otherWords'), ask: 'text' },
        ...variables,
        joined(),
        ...chance(),
      ];
    if (name === 'Boolean') {
      const objects: Choice[] = [];
      for (const field of scene?.fields ?? []) {
        const cls = types.classOf(field.type);
        if (!cls || !canAct(cls)) continue;
        const questions = entriesOf(cls)
          .filter((e) => e.kind === 'function' && e.returns === 'Boolean' && isBuilt(e))
          .map((e): Choice => {
            const value: Expression = {
              id: mint(),
              kind: 'functionCall',
              target: fieldValue(field.id),
              callee: { kind: 'story', name: e.name },
              args: Object.fromEntries(
                e.params.map((p) => [p.name, { id: mint(), kind: 'none' } as Expression]),
              ),
              details: {},
            };
            return { words: describe.inside(value, selfId!), value };
          });
        if (questions.length > 0) objects.push({ words: field.name, choices: questions });
      }
      return [
        {
          words: word('words.true'),
          value: { id: mint(), kind: 'boolean', value: true },
          suggested: true,
        },
        { words: word('words.false'), value: { id: mint(), kind: 'boolean', value: false } },
        ...objects,
        ...variables,
        ...tests(),
        ...chance(),
      ];
    }
    if (name === 'Paint' || name === 'Audio' || name === 'SceneId' || name === 'AnimationClip') {
      const colour = (type: 'Color' | 'ModelPaint') => (value: string) => ({
        words: word(`value.${type}.${value}`),
        value: { id: mint(), kind: 'enum' as const, type, value },
      });
      // The original colours come after the others: first, a new paint block would change nothing.
      const colours: Choice[] =
        name === 'Paint'
          ? [...ENUMS.Color.map(colour('Color')), ...ENUMS.ModelPaint.map(colour('ModelPaint'))]
          : [];
      const references = (options.references?.(name) ?? []).map((r): Choice => ({
        words: r.words,
        value: { id: mint(), kind: 'text', value: r.value },
      }));
      // The shelf's other sounds are chosen in the studio's dialog, where each can be heard first.
      const picker: Choice[] =
        name === 'Audio' && options.pickReference
          ? [{ words: word('cascade.fromShelf'), pick: name }]
          : [];
      return [
        ...colours,
        ...(name === 'Paint' ? typedColour() : []),
        ...references,
        ...picker,
        ...variables,
        ...(name === 'Paint' ? chance() : []),
      ];
    }

    const wantedClass = types.classOf(wanted);
    if (!wantedClass) return variables;
    const objects: Choice[] = [];
    for (const field of scene?.fields ?? []) {
      const fieldClass = types.classOf(field.type);
      const fitsWhole = goesHere(field.type, wanted);
      const joints =
        fieldClass && isKindOf(fieldClass, 'JointedModel') && isKindOf('Joint', wantedClass)
          ? jointsIn(field.id)
          : [];
      if (!fitsWhole && joints.length === 0) continue;
      objects.push({
        words: field.name,
        ...(fitsWhole ? { value: fieldValue(field.id) } : {}),
        ...(joints.length > 0 ? { choices: joints } : {}),
      });
    }
    const self_ =
      scene && types.typeFits(self, wanted)
        ? [{ words: describe.inside(thisValue(), scene.id), value: thisValue() }]
        : [];
    return [...objects, ...self_, ...variables, ...chance()];
  };

  if (wanted.kind === 'array') {
    // A listener's keys or objects: each is offered, making a list of one, and "or ▾" adds more
    // (`addItemPlace`; the owner, 24 Nov 2026). An empty list would never run. It's the same for
    // what an event needs as for its details: what the viewer moves (spec 23), what touches what.
    if (node.kind === 'listener' && place.param) {
      const keys = place.param === 'keys' ? findEvent(node.event)?.keys : undefined;
      const asList = (c: Choice): Choice => ({
        ...c,
        ...(c.value
          ? { value: { id: mint(), kind: 'arrayOf', of: wanted.of, items: [c.value] } }
          : {}),
        ...(c.choices ? { choices: c.choices.map(asList) } : {}),
      });
      return [
        ...valuesFor(wanted.of, keys)
          .filter((c) => !c.ask && !c.pick && c.value?.kind !== 'variableRef')
          .map(asList),
        ...variablesFor(wanted),
      ];
    }
    // One to choose from at random starts with two things in it: an empty one would stop the film.
    // So does a question's choices: one with fewer than two is no question.
    const ofTwo =
      node.kind === 'randomItem' ||
      node.kind === 'assign' ||
      (node.kind === 'functionCall' && place.param === 'choices');
    const items = ofTwo ? [1, 2].map(() => blank(mint)) : [];
    // A loop with nothing in it that uses its item can go through any list: the item becomes what
    // the list holds (`canDrop`).
    const anyList = (node.kind === 'forEach' || node.kind === 'eachTogether') && !itemUsed(node);
    return [
      ...(anyList ? lists().map(listChoice) : variablesFor(wanted)),
      {
        words: word(ofTwo ? 'cascade.newListOfTwo' : 'cascade.newList'),
        value: { id: mint(), kind: 'arrayOf', of: wanted.of, items },
      },
    ];
  }

  // Which of the joystick's buttons, and the words on it, are known before the scene runs (spec 22,
  // section 5.2), so nothing worked out as it plays is offered.
  const button = node.kind === 'listener' && node.event === 'buttonPress' ? place.param : null;
  if (button === 'buttonWords') return valuesFor(wanted, undefined).filter((c) => c.ask === 'text');
  if (button === 'button')
    return valuesFor(wanted, undefined).filter((c) => c.value?.kind === 'enum');

  // In a listener's keys or objects, those it has already aren't offered again ("W or W").
  const taken = takenIn(program, node, place);
  const fitting = valuesFor(wanted, keysOf(program, node)).filter(
    (c) => !c.value || !taken.some((x) => sameValue(x, c.value!)),
  );
  if (!anything) return fitting;
  // Any value goes: words, true and false, and every variable here, as well as what fits.
  const offered = new Set(fitting.map((c) => c.words));
  const more: Choice[] = [
    { words: word('cascade.otherWords'), ask: 'text' },
    { words: word('words.true'), value: { id: mint(), kind: 'boolean', value: true } },
    { words: word('words.false'), value: { id: mint(), kind: 'boolean', value: false } },
    ...scopeAt(program, place.node).map((v): Choice => ({
      words: v.name,
      value: variableValue(v, mint),
    })),
    ...itemsFor(null),
  ];
  return [...fitting, ...more.filter((c) => !offered.has(c.words))];
}

/** The value slots of a new block still waiting for a value, in the order to ask them. */
export function emptySlots(node: AstNode): readonly ValuePlace[] {
  if (node.kind === 'arrayOf')
    return node.items.flatMap((x, i): ValuePlace[] =>
      x.kind === 'none' ? [{ kind: 'value', node: node.id, slot: 'items', param: String(i) }] : [],
    );
  if (node.kind !== 'call' && node.kind !== 'functionCall') {
    const holder = node as unknown as Record<string, Expression | undefined>;
    // "set item ??? of squares to ???": which item comes before what to.
    const first =
      node.kind === 'assign' && node.target.kind === 'arrayItem' ? emptySlots(node.target) : [];
    const own = [
      'array',
      'index',
      'times',
      'condition',
      'items',
      'value',
      'left',
      'right',
      'from',
      'to',
      'list',
    ]
      .filter((slot) => holder[slot]?.kind === 'none')
      .map((slot): ValuePlace => ({ kind: 'value', node: node.id, slot }));
    return [...first, ...own];
  }
  return Object.entries(node.args)
    .filter(([, v]) => v.kind === 'none')
    .map(([param]) => ({ kind: 'value', node: node.id, slot: 'args', param }));
}

/** The details a block hasn't been given yet, for "add detail ▾". */
export function detailsToAdd(
  program: Program,
  node: NodeId,
): readonly { name: string; words: string }[] {
  const found = indexOf(program).get(node)?.node;
  if (!found) return [];
  const types = typesOf(program);
  let offered: readonly string[] = [];
  if ((found.kind === 'call' || found.kind === 'functionCall') && found.callee.kind === 'story') {
    const owner = describer(program).ownerOf(found.id);
    const self: TypeRef = owner ? { kind: 'user', type: owner } : storyType('Scene');
    const cls = types.classOf(types.typeOf(found.target, self));
    offered = (cls && findEntry(cls, found.callee.name)?.details) ?? [];
  } else if (found.kind === 'listener') {
    offered = findEvent(found.event)?.details ?? [];
  }
  const given = 'details' in found ? Object.keys(found.details) : [];
  return offered
    .filter((d) => !given.includes(d) && !DETAILS[d]?.fromScript && !clashOf(d, given))
    .map((name) => ({ name, words: word(`detail.${name}`) }));
}

export type Answer =
  | { readonly ok: true; readonly value: Expression }
  | { readonly ok: false; readonly reason: string };

/** A value the learner typed for "Other number…", "Other words…" or "Type a colour code…", checked. */
export function answer(ask: Ask, text: string, mint: () => NodeId, range?: NumberRange): Answer {
  if (ask === 'text') return { ok: true, value: { id: mint(), kind: 'text', value: text } };
  if (ask === 'colour') {
    const colour = colourFromCode(text);
    if (colour === null) return { ok: false, reason: word('answer.notAColour') };
    // The code of a colour that has a name is that colour, so the menu shows it as chosen.
    const name = colorName(colour);
    const value: Expression = name
      ? { id: mint(), kind: 'enum', type: 'Color', value: name }
      : { id: mint(), kind: 'text', value: colour };
    return { ok: true, value };
  }
  const n = Number(text.trim().replace(',', '.'));
  if (text.trim() === '' || !Number.isFinite(n))
    return { ok: false, reason: word('answer.notANumber') };
  if (ask === 'wholeNumber' && !Number.isInteger(n))
    return { ok: false, reason: word('answer.notWhole') };
  if (range && !inRange(n, range)) return { ok: false, reason: word(`answer.${range}`) };
  return {
    ok: true,
    value: { id: mint(), kind: ask === 'wholeNumber' ? 'wholeNumber' : 'number', value: n },
  };
}

/** The code of the colour at `place`, for the box to start with: "#3A7BD5". Empty if it has none. */
export function colourCodeAt(program: Program, place: ValuePlace): string {
  const holder = indexOf(program).get(place.node)?.node as unknown as
    Readonly<Record<string, unknown>> | undefined;
  const held = holder?.[place.slot] as Readonly<Record<string, Expression>> | undefined;
  const value = (place.param === undefined ? held : held?.[place.param]) as Expression | undefined;
  if (value?.kind === 'text' && isMixedColour(value.value)) return value.value.toUpperCase();
  if (value?.kind !== 'enum' || value.type !== 'Color') return '';
  const bytes = COLOR_BYTES[value.value as keyof typeof COLOR_BYTES];
  const two = (byte: number) => byte.toString(16).padStart(2, '0');
  return bytes ? `#${bytes.map(two).join('')}`.toUpperCase() : '';
}

/** `answer`, checked against whatever limit the place itself has. */
export function answerAt(
  program: Program,
  place: ValuePlace,
  ask: Ask,
  text: string,
  mint: () => NodeId,
): Answer {
  if (place.slot === 'details' && place.param === 'buttonWords' && !buttonWordsFit(text))
    return { ok: false, reason: word('check.longButton') };
  return answer(ask, text, mint, rangeAt(program, place));
}

/** The limit on the value at `place`, if its parameter or detail has one. */
export function rangeAt(program: Program, place: ValuePlace): NumberRange | undefined {
  if (place.slot === 'details' && place.param) return DETAILS[place.param]?.range;
  if (place.slot === 'index' && indexOf(program).get(place.node)?.node.kind === 'arrayItem')
    return 'positiveOrZero';
  return contextOf(program, place)?.param?.range;
}
