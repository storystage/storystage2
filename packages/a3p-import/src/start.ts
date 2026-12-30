/**
 * What an Alice scene does when it starts (spec 19, section 3.2).
 *
 * Alice's own template has one event, "when the scene starts", which runs `myFirstMethod`. But a
 * maker can rename the method, take the call away or put other blocks in the event, and Alice does
 * what the event says. So the scene's script here, which the studio calls "When the scene starts",
 * goes by the event, never by the method's name.
 */
import { listProp, nodeProp, nodesOf, textProp, type AliceNode } from './decode.ts';

export interface SceneStart {
  /** The method that adds the scene's events: `initializeEventListeners`, unless it was renamed. */
  readonly listeners: AliceNode | null;
  /** The method for set-up code: `performCustomSetup`, unless it was renamed. */
  readonly custom: AliceNode | null;
  /** The maker's method that is the script. Null when the script is `event`'s blocks. */
  readonly script: AliceNode | null;
  /** The statement that adds the event the script comes from, which so isn't a listener too. */
  readonly event: AliceNode | null;
  /** The event's blocks: the script's own or, beside `script`, the notes around its one call. */
  readonly blocks: readonly AliceNode[];
  /** Alice's empty `myFirstMethod`, which nothing runs: its notes are in `blocks`. */
  readonly unused: AliceNode | null;
}

const FIRST = 'myFirstMethod';

const bodyOf = (m: AliceNode | null): readonly AliceNode[] => {
  const block = m && nodeProp(m, 'body');
  return block ? listProp(block, 'statements') : [];
};

/** Whether a statement does anything: not a note, nor switched off. */
const acts = (s: AliceNode) => s.type !== 'Comment' && s.props['isEnabled'] !== false;

/** The method a statement calls, if that's all it is. */
const calledBy = (s: AliceNode): AliceNode | null => {
  const e = nodeProp(s, 'expression');
  return e?.type === 'MethodInvocation' ? nodeProp(e, 'method') : null;
};

const addsEvent = (s: AliceNode) => {
  const java = calledBy(s)?.java;
  return java?.kind === 'method' && /^add\w+(Listener|For|Manipulation)$/.test(java.name);
};

/** The blocks of "when the scene starts", or null for a statement that adds something else. */
const startBlocks = (s: AliceNode): readonly AliceNode[] | null => {
  const java = calledBy(s)?.java;
  if (java?.kind !== 'method' || java.name !== 'addSceneActivationListener' || !acts(s))
    return null;
  const lambda = listProp(nodeProp(s, 'expression')!, 'requiredArguments')
    .map((a) => nodeProp(a, 'expression'))
    .find((x) => x?.type === 'LambdaExpression');
  return lambda ? bodyOf(nodeProp(lambda, 'value')) : null;
};

/** `setsUp`: something in the set-up is kept as code, which the script starts with. */
export function sceneStart(program: AliceNode, scene: AliceNode, setsUp: boolean): SceneStart {
  const methods = listProp(scene, 'methods');
  const named = (name: string) => methods.find((m) => textProp(m, 'name') === name) ?? null;
  // Alice runs the scene's plumbing from `handleActiveChanged`, whatever its maker called it.
  const active = named('handleActiveChanged');
  const run: AliceNode[] = [];
  const within: AliceNode[] = [...bodyOf(active)];
  for (let s = within.shift(); s; s = within.shift()) {
    const called = calledBy(s);
    if (called && methods.includes(called) && textProp(called, 'managementLevel') === 'NONE')
      run.push(called);
    for (const pair of listProp(s, 'booleanExpressionBodyPairs')) within.push(...bodyOf(pair));
    const otherwise = nodeProp(s, 'elseBody');
    if (otherwise) within.push(...listProp(otherwise, 'statements'));
  }
  const listeners =
    named('initializeEventListeners') ?? run.find((m) => bodyOf(m).some(addsEvent)) ?? null;
  const custom = named('performCustomSetup') ?? run.find((m) => m !== listeners) ?? null;

  const calls = new Map<AliceNode, number>();
  for (const x of nodesOf(program)) {
    const method = x.type === 'MethodInvocation' ? nodeProp(x, 'method') : null;
    if (method) calls.set(method, (calls.get(method) ?? 0) + 1);
  }

  const first = named(FIRST);
  const events = bodyOf(listeners).flatMap((s) => {
    const blocks = startBlocks(s);
    return blocks ? [{ event: s, blocks }] : [];
  });
  const start =
    (first && events.find((e) => e.blocks.some((s) => acts(s) && calledBy(s) === first))) ??
    events.find((e) => e.blocks.some(acts)) ??
    events[0];
  const { event, blocks } = start ?? { event: null, blocks: [] };
  // Where nothing at all runs `myFirstMethod`, the world does nothing when it starts in Alice. It's
  // the script here all the same: a film of it is more use than an empty one.
  if (first && !calls.has(first) && !blocks.some(acts))
    return { listeners, custom, script: first, event, blocks, unused: null };
  const doing = blocks.filter(acts);
  const only = doing.length === 1 ? calledBy(doing[0]!) : null;
  const returns = only && nodeProp(only, 'returnType');
  // The script starts with the set-up's code, so a method that other blocks run as well, to start
  // a game again, is only the script when there's none.
  const alone = only && (calls.get(only) === 1 || (!setsUp && !bodyOf(custom).some(acts)));
  const script =
    only &&
    alone &&
    methods.includes(only) &&
    textProp(only, 'managementLevel') === 'NONE' &&
    listProp(only, 'requiredParameters').length === 0 &&
    (!returns || (returns.java?.kind === 'type' && returns.java.name === 'void'))
      ? only
      : null;
  if (script) {
    const notes = blocks.filter((s) => !acts(s));
    return { listeners, custom, script, event, blocks: notes, unused: null };
  }
  const noted = first && !calls.has(first) && bodyOf(first).every((s) => s.type === 'Comment');
  const unused = noted ? first : null;
  return { listeners, custom, script, event, blocks: [...bodyOf(unused), ...blocks], unused };
}
