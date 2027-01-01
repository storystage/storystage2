/**
 * WP4.2: the Story API's check on a whole program, for `check` in `validateProgram` and the edit
 * session (spec 01, section 4.5; spec 02, section 9a). S2's rules have already passed when this
 * runs, so ids are unique and every reference resolves: `ast` looks after structure, and this
 * looks after meaning. Everything is `outside`, with a `reason` in plain words, which is what the
 * learner sees when an edit is refused.
 *
 * A wrong refusal stops a learner working, so a type that can't be known passes: an empty slot
 * (`none`) never refuses anything.
 *
 * Reached by `@storystage/story-api/program-check`, so that only what needs it depends on `ast`.
 */
import { isFilmVariableType, walk } from '@storystage/ast';
import { choicesProblem } from '../choices.ts';
import { indexOf, perProgram } from '../editing/cache.ts';
import { BOOLEAN, NUMBER, programTypes, storyType as story, TEXT, WHOLE } from './program-types.ts';
import type {
  Args,
  AstNode,
  Call,
  Expression,
  FieldDecl,
  FunctionCall,
  ListenerDecl,
  NodeId,
  Problem,
  Program,
  TypeRef,
} from '@storystage/ast';
import {
  checkValues,
  enumValues,
  detailsTaken,
  findEntry,
  findEvent,
  isEnumName,
  isStoryType,
} from './catalog.ts';
import type { CallProblem } from './catalog.ts';
import type { ParamDef } from './types.ts';
import { isMixedColour } from '../procedures/colours.ts';
import { buttonWordsFit } from '../button-words.ts';
import { clashOf, DETAILS } from './details.ts';
import { isViewerQuestion } from './interactive.ts';
import { canAct, takesMarker } from './markers.ts';
import { shownProblem } from './shown.ts';
import { STORY_CLASSES } from '../vocabulary.ts';
import words from '../strings/en-GB.json' with { type: 'json' };

export interface ProgramCheckOptions {
  /**
   * Whether the model a scene puts in a field has a joint (spec 02, section 5, rule 3). A
   * program doesn't say which model that is, so the caller asks the scene and the manifest.
   */
  readonly jointExists?: (field: NodeId, joint: string) => boolean;
  /**
   * Whether the production has a scene with this id (WP8.3). A scene id in a program is text, so
   * one can outlive its scene: deleting a scene is refused only while code uses its type.
   */
  readonly sceneExists?: (scene: string) => boolean;
}

/** One of the Story API's problems. `key` says which rule, as its words do under `check.`. */
export interface ProgramProblem extends Problem {
  readonly key: string;
}

/** Classes a learner's class can extend. The `Text` class is `TextModel` as a type. */
const EXTENDABLE: ReadonlySet<string> = new Set([
  ...STORY_CLASSES.filter((c) => c !== 'Text'),
  'TextModel',
]);

const COLOUR = story('Color');

const allWords = words as Readonly<Record<string, string>>;
const reason = (key: string, word = '') => (allWords[`check.${key}`] ?? '').replace('{word}', word);
const wordFor = (name: string) => allWords[`param.${name}`] ?? allWords[`detail.${name}`] ?? name;

const REASON_OF_CALL_PROBLEM = {
  unknown_block: 'unknownBlock',
  missing_value: 'missingValue',
  unknown_value: 'unknownValue',
  wrong_type: 'wrongType',
} as const;

/** A listener's list detail with nothing in it, by detail: which keys, which objects. */
const NOTHING_CHOSEN: Readonly<Record<string, string>> = {
  keys: 'noKeysChosen',
  setOfVisuals: 'noObjectsChosen',
};

/**
 * Everything wrong with a program as far as the Story API can tell. Empty means it's fine.
 *
 * `only` checks just those nodes and what's inside them (a statement, a method, an event
 * handler), for an edit that changes nothing else (`canDrop`, spec 14 3h). Each node is checked on
 * its own, against types that are declared (a method's return type, a variable's type), so an edit
 * can only make a problem in what it changed and the statement around it. Problems elsewhere, and
 * in the types themselves, aren't looked for.
 *
 * A whole check with no options is kept with its program: the session compares each edit's problems
 * with those of the program before (issue 1394), which it checked for the edit before that.
 */
export function checkProgram(
  program: Program,
  options: ProgramCheckOptions = {},
  only?: ReadonlySet<NodeId>,
): readonly ProgramProblem[] {
  // Any option given at all, so one added later can never be served from what's kept.
  return only || Object.values(options).some((v) => v !== undefined)
    ? findProblems(program, options, only)
    : wholeCheck(program);
}

const wholeCheck = perProgram((program) => findProblems(program, {}));

function findProblems(
  program: Program,
  options: ProgramCheckOptions,
  only?: ReadonlySet<NodeId>,
): readonly ProgramProblem[] {
  const problems: ProgramProblem[] = [];
  const add = (node: NodeId, key: string, message: string, name?: string, word?: string) =>
    problems.push({
      code: 'outside',
      key,
      message,
      node,
      reason: reason(key, word ?? wordFor(name ?? '')),
      ...(name === undefined ? {} : { name }),
    });

  const { methods, storyName, classOf, typeFits, typeOf } = programTypes(program);

  /**
   * A value's type where a `wanted` goes: words, except that `#rrggbb` is a colour where one is
   * wanted. An Alice film's mixed colours have no name (spec 02, section 3a).
   */
  const typeHere = (e: Expression, self: TypeRef, wanted: string | undefined) =>
    wanted === 'Color' && e.kind === 'text' && isMixedColour(e.value) ? COLOUR : typeOf(e, self);

  const named = (args: Args, self: TypeRef, params: readonly ParamDef[] = []) =>
    Object.fromEntries(
      Object.entries(args).map(([name, value]) => {
        const wanted = params.find((p) => p.name === name)?.type ?? DETAILS[name]?.type;
        const type = typeHere(value, self, wanted);
        return [name, type === null ? null : storyName(type)];
      }),
    );

  const report = (at: NodeId, found: readonly CallProblem[], about: string) => {
    for (const { code, name } of found)
      add(at, REASON_OF_CALL_PROBLEM[code], `${about}: ${code}.`, name ?? about, name);
  };

  const typeRef = (type: TypeRef, at: NodeId) => {
    if (type.kind === 'array') typeRef(type.of, at);
    else if (type.kind === 'story' && !isStoryType(type.name))
      add(at, 'unknownType', `There is no type ${type.name}.`, type.name, '');
  };

  const fit = (e: Expression, wanted: TypeRef, self: TypeRef, at: NodeId) => {
    const type = typeHere(e, self, wanted.kind === 'story' ? wanted.name : undefined);
    if (typeFits(type, wanted)) return;
    add(
      at,
      isMarker(type) ? 'noMarkerHere' : 'wrongHere',
      `This doesn’t fit a ${JSON.stringify(wanted)}.`,
    );
  };

  /** A marker, or a list of them. */
  const isMarker = (type: TypeRef | null): boolean =>
    type?.kind === 'array' ? isMarker(type.of) : classOf(type) === 'Marker';

  /** A marker in an input or detail that needs something in the scene (spec 02, section 2a). */
  const markersIn = (
    at: NodeId,
    name: string,
    values: Args,
    self: TypeRef,
    takes: (param: string) => boolean,
  ) => {
    for (const [param, value] of Object.entries(values)) {
      const type = typeOf(value, self);
      if (isMarker(type) && (type?.kind === 'array' || !takes(param)))
        add(at, 'noMarkerHere', `${name} takes no marker in ${param}.`, param);
    }
  };

  const storyCall = (node: Call | FunctionCall, name: string, self: TypeRef) => {
    const target = typeOf(node.target, self);
    if (target === null) return;
    const cls = classOf(target);
    const entry = cls && findEntry(cls, name);
    if (!cls || !entry) {
      add(node.id, 'unknownBlock', `${cls ?? 'This'} has no ${name}.`, name, '');
      return;
    }
    if (!canAct(cls)) {
      add(node.id, 'markerActs', `A marker can’t ${name}.`, name, '');
      return;
    }
    if (entry.kind === 'function' && node.kind === 'call')
      add(node.id, 'givesAValue', `${name} is a function, so it needs a place to go.`, name, '');
    if (entry.kind === 'procedure' && node.kind === 'functionCall')
      add(node.id, 'noValue', `${name} is a procedure, so it has no value.`, name, '');
    report(
      node.id,
      checkValues(
        entry.params,
        detailsTaken(entry),
        named(node.args, self, entry.params),
        named(node.details, self),
      ),
      name,
    );
    const given = Object.keys(node.details);
    if (given.some((d) => clashOf(d, given)))
      add(node.id, 'speedAndTime', `${name} has two details that don’t go together.`, name, '');
    for (const values of [node.args, node.details])
      markersIn(node.id, name, values, self, (param) => takesMarker(name, param));
    const choices = node.args['choices'];
    if (name === 'getChoiceFromUser' && choices?.kind === 'arrayOf') {
      const problem = choicesProblem(
        choices.items.map((c) => (c.kind === 'text' ? c.value : null)),
      );
      if (problem) add(node.id, problem, `The choices: ${problem}.`, 'choices', '');
    }
    const joint = node.args['joint'];
    if (
      name === 'getJoint' &&
      joint?.kind === 'enum' &&
      node.target.kind === 'fieldRef' &&
      options.jointExists?.(node.target.field, joint.value) === false
    )
      add(node.id, 'noSuchJoint', `There is no joint ${joint.value}.`, joint.value, '');
    for (const p of entry.params) {
      const scene = node.args[p.name];
      if (
        p.type === 'SceneId' &&
        scene?.kind === 'text' &&
        options.sceneExists?.(scene.value) === false
      )
        add(node.id, 'noSuchScene', `There is no scene ${scene.value}.`, p.name, scene.value);
    }
  };

  const userCall = (node: Call | FunctionCall, method: NodeId, self: TypeRef) => {
    const found = methods.get(method);
    if (!found) return;
    const target = typeOf(node.target, self);
    if (target !== null && !typeFits(target, { kind: 'user', type: found.owner.id }))
      add(
        node.id,
        'notOnThis',
        `${found.method.name} isn’t on this object.`,
        found.method.name,
        '',
      );
    for (const parameter of found.method.params) {
      const value = node.args[parameter.id];
      const wanted = parameter.type.kind === 'story' ? parameter.type.name : undefined;
      const type = value ? typeHere(value, self, wanted) : null;
      if (!typeFits(type, parameter.type))
        add(
          node.id,
          isMarker(type) ? 'noMarkerHere' : 'wrongType',
          `${parameter.name} is the wrong type.`,
          parameter.name,
          parameter.name,
        );
    }
  };

  const listener = (node: ListenerDecl, self: TypeRef) => {
    const event = findEvent(node.event);
    if (!event) {
      add(node.id, 'unknownEvent', `There is no event ${node.event}.`, node.event, '');
      return;
    }
    report(
      node.id,
      checkValues(
        event.args,
        event.details,
        named(node.args, self, event.args),
        named(node.details, self),
      ),
      node.event,
    );
    for (const values of [node.args, node.details])
      markersIn(node.id, node.event, values, self, () => false);
    // An event's own values are read once, as the scene is set up. A question there would be asked
    // before the film's first moment, and in a linear film a timer's "every 0 seconds" stops it.
    for (const value of [...Object.values(node.args), ...Object.values(node.details)])
      walk(value, (inside) => {
        if (
          inside.kind === 'functionCall' &&
          inside.callee.kind === 'story' &&
          isViewerQuestion(inside.callee.name)
        )
          add(inside.id, 'questionInEvent', `${node.event} can’t ask ${inside.callee.name}.`);
      });
    // Each key event takes only its own keys: an arrow listener can't be for A (spec 02, 6a).
    const keys = Object.hasOwn(node.details, 'keys') ? node.details['keys'] : undefined;
    if (event.keys && keys?.kind === 'arrayOf')
      for (const item of keys.items)
        if (item.kind === 'enum' && !event.keys.includes(item.value))
          add(item.id, 'notThisEventsKey', `${node.event} isn’t for ${item.value}.`, 'keys');
    // Which button, and the words on it, are fixed before the scene runs, as its strip is drawn
    // first (spec 22, section 5.2). A value of the wrong kind has been said already.
    const isA = (value: Expression, type: string) => named({ value }, self)['value'] === type;
    const button = node.event === 'buttonPress' ? node.args['button'] : undefined;
    if (button && button.kind !== 'enum' && isA(button, 'JoystickButton'))
      add(button.id, 'wrongHere', 'Which button is chosen in the event.', 'button', '');
    const says = Object.hasOwn(node.details, 'buttonWords')
      ? node.details['buttonWords']
      : undefined;
    if (says?.kind === 'text') {
      if (!buttonWordsFit(says.value))
        add(says.id, 'longButton', 'The words on a button are too long.', 'buttonWords', '');
    } else if (says && isA(says, 'Text'))
      add(says.id, 'writtenWords', 'The words on a button are written ones.', 'buttonWords', '');
    // No keys or objects chosen: the listener never runs (the owner, 24 Nov 2026).
    for (const [name, value] of Object.entries(node.details)) {
      const code = NOTHING_CHOSEN[name];
      if (code && value.kind === 'arrayOf' && value.items.length === 0)
        add(value.id, code, `${node.event} has no ${name}, so it never runs.`, name);
    }
    for (const parameter of node.params) {
      const given = event.gives.find((g) => g.name === parameter.name);
      const type = given ? story(given.type) : null;
      // A handler may narrow what it's given: `setOfVisuals` can promise only bipeds.
      if (!type || !(typeFits(type, parameter.type) || typeFits(parameter.type, type)))
        add(parameter.id, 'wrongHandler', `${node.event} gives no ${parameter.name}.`);
    }
  };

  /** A score the viewer sees (spec 22, section 2.1): a scene's or the film's, and one value. */
  const shown = (node: FieldDecl, seen: string, self: TypeRef) => {
    const wrong =
      !isFilmVariableType(node.type) || classOf(self) !== 'Scene' ? 'cant' : shownProblem(seen);
    const problem = wrong && (wrong === 'cant' ? 'cantShow' : (`${wrong}Shown` as const));
    if (problem) add(node.id, problem, `${node.name}: ${problem}.`, node.name, node.name);
  };

  function visit(node: AstNode, self: TypeRef): void {
    switch (node.kind) {
      case 'field':
        typeRef(node.type, node.id);
        if (node.initial) fit(node.initial, node.type, self, node.id);
        if (node.shown !== undefined) shown(node, node.shown, self);
        break;
      case 'method':
        if (node.returns) typeRef(node.returns, node.id);
        break;
      case 'parameter':
        typeRef(node.type, node.id);
        if (node.default) fit(node.default, node.type, self, node.id);
        break;
      case 'loopItem':
        typeRef(node.type, node.id);
        break;
      case 'listener':
        listener(node, self);
        break;
      case 'count':
        fit(node.times, WHOLE, self, node.id);
        break;
      case 'while':
      case 'if':
        fit(node.condition, BOOLEAN, self, node.id);
        break;
      case 'forEach':
      case 'eachTogether':
        fit(node.items, { kind: 'array', of: node.item.type }, self, node.id);
        break;
      case 'local':
        typeRef(node.type, node.id);
        fit(node.value, node.type, self, node.id);
        break;
      case 'assign': {
        const target = typeOf(node.target, self);
        if (target) fit(node.value, target, self, node.id);
        break;
      }
      case 'call':
      case 'functionCall':
        if (node.callee.kind === 'story') storyCall(node, node.callee.name, self);
        else userCall(node, node.callee.method, self);
        break;
      case 'enum':
        if (!isEnumName(node.type) && node.type !== 'JointId')
          add(node.id, 'unknownType', `There is no type ${node.type}.`, node.type, '');
        else if (isEnumName(node.type) && !enumValues(node.type).includes(node.value))
          add(node.id, 'unknownChoice', `${node.type} has no ${node.value}.`, node.value, '');
        break;
      case 'arithmetic':
        fit(node.left, NUMBER, self, node.id);
        fit(node.right, NUMBER, self, node.id);
        break;
      case 'logic':
        fit(node.left, BOOLEAN, self, node.id);
        fit(node.right, BOOLEAN, self, node.id);
        break;
      case 'not':
        fit(node.value, BOOLEAN, self, node.id);
        break;
      case 'compare':
        if (node.op !== 'equal' && node.op !== 'notEqual') {
          const sides = node.op === 'sameWord' ? TEXT : NUMBER;
          fit(node.left, sides, self, node.id);
          fit(node.right, sides, self, node.id);
        }
        break;
      case 'arrayOf':
        typeRef(node.of, node.id);
        for (const item of node.items) fit(item, node.of, self, node.id);
        break;
      case 'arrayItem':
        fit(node.index, WHOLE, self, node.id);
        if (typeOf(node.array, self)?.kind !== 'array' && typeOf(node.array, self) !== null)
          add(node.id, 'wrongHere', 'Only a list has items.');
        break;
      case 'arrayLength':
        if (typeOf(node.array, self)?.kind !== 'array' && typeOf(node.array, self) !== null)
          add(node.id, 'wrongHere', 'Only a list has a length.');
        break;
      case 'randomNumber': {
        const ends = node.gives === 'WholeNumber' ? WHOLE : NUMBER;
        fit(node.from, ends, self, node.id);
        fit(node.to, ends, self, node.id);
        break;
      }
      case 'randomItem':
        if (typeOf(node.list, self)?.kind !== 'array' && typeOf(node.list, self) !== null)
          add(node.id, 'wrongHere', 'Only a list has items.');
        // One that's emptied as the film plays stops it there. This one always would.
        if (node.list.kind === 'arrayOf' && node.list.items.length === 0)
          add(node.id, 'nothingToChoose', 'A random item needs something to choose from.');
        break;
      default:
    }
  }

  if (only) {
    const index = indexOf(program);
    for (const id of only) {
      let at = index.get(id);
      if (!at) continue;
      const node = at.node;
      // The type it's in, for `this`, and the method, for what a `return` gives back.
      let returns: TypeRef | null = null;
      for (; at.parent !== null; at = index.get(at.parent)!)
        if (at.node.kind === 'method' && returns === null) returns = at.node.returns;
      const self: TypeRef = { kind: 'user', type: at.node.id };
      walk(node, (inside) => visit(inside, self));
      const wanted = returns;
      if (wanted)
        walk(node, (inside) => {
          if (inside.kind === 'return' && inside.value) fit(inside.value, wanted, self, inside.id);
        });
    }
    return problems;
  }

  // A film variable's start is one written value, so nothing in it asks what `this` is.
  for (const variable of program.variables ?? [])
    walk(variable, (node) => visit(node, { kind: 'story', name: 'Scene' }));
  for (const type of program.types) {
    const self: TypeRef = { kind: 'user', type: type.id };
    if (type.extends.kind === 'story' && !EXTENDABLE.has(type.extends.name))
      add(type.id, 'cantExtend', `${type.name} can’t extend ${type.extends.name}.`, type.name, '');
    walk(type, (node) => visit(node, self));
    for (const method of type.methods) {
      if (method.returns === null) continue;
      const returns = method.returns;
      walk(method, (node) => {
        if (node.kind === 'return' && node.value) fit(node.value, returns, self, node.id);
      });
    }
  }
  return problems;
}
