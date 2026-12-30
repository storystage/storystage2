/**
 * Lists that an Alice world shares (27.9; spec 19, section 5.6). In Alice, "B = A" makes B the same
 * list as A, and so does handing A to a procedure, so changing an item of one changes the other. In
 * StoryStage each has its own (spec 22, 2.2). So the report names each list that has an item
 * changed and that something else shared: the film will play differently there.
 *
 * It goes through the program once, whatever the file holds.
 */
import {
  childrenOf,
  type AstNode,
  type Expression,
  type NodeId,
  type Program,
} from '@storystage/ast';
import type { ImportGap } from './gaps.ts';

/** What holds the list a value gives: a variable, a field, or a function that gives one back. */
function holderOf(e: Expression): NodeId | null {
  if (e.kind === 'variableRef') return e.variable;
  if (e.kind === 'fieldRef') return e.field;
  if (e.kind === 'functionCall' && e.callee.kind === 'user') return e.callee.method;
  return null;
}

/** Adds to a list in a map, made when it's first needed. */
function also(map: Map<NodeId, NodeId[]>, key: NodeId, value: NodeId) {
  const had = map.get(key);
  if (had) had.push(value);
  else map.set(key, [value]);
}

export function sharedListGaps(program: Program): ImportGap[] {
  const names = new Map<NodeId, string>();
  /** Each list with an item changed, and where that first happens. */
  const changed = new Map<NodeId, string>();
  const functions = new Set<NodeId>();
  const fields = new Set<NodeId>();
  /** Two that were given one list: the one set, and where its list came from. */
  const given: [NodeId, NodeId][] = [];
  /** What each function can give back. */
  const givesBack: [NodeId, NodeId][] = [];

  const same = (to: NodeId | null, value: Expression | null) => {
    const from = value && holderOf(value);
    if (to && from && to !== from) given.push([to, from]);
  };

  const look = (node: AstNode, where: string, method: NodeId | null) => {
    if ('enabled' in node && node.enabled === false) return;
    switch (node.kind) {
      case 'field':
        names.set(node.id, node.name);
        fields.add(node.id);
        same(node.id, node.initial);
        break;
      case 'parameter':
        names.set(node.id, node.name);
        break;
      case 'local':
        names.set(node.id, node.name);
        same(node.id, node.value);
        break;
      case 'assign':
        if (node.target.kind === 'arrayItem') {
          const list = holderOf(node.target.array);
          if (list && !changed.has(list)) changed.set(list, where);
        } else same(holderOf(node.target), node.value);
        break;
      case 'call':
      case 'functionCall':
        if (node.callee.kind === 'user')
          for (const [input, value] of Object.entries(node.args)) same(input as NodeId, value);
        break;
      case 'return': {
        const from = node.value && holderOf(node.value);
        if (method && from) givesBack.push([method, from]);
        break;
      }
    }
    for (const c of childrenOf(node)) look(c.node, where, method);
  };

  for (const t of program.types) {
    for (const f of t.fields) look(f, `${t.name}, set-up`, null);
    for (const m of t.methods) {
      names.set(m.id, m.name);
      functions.add(m.id);
      look(m, `${t.name}.${m.name}`, m.id);
    }
    for (const l of t.listeners) look(l, `${t.name}.initializeEventListeners`, null);
  }

  const shared = sharedAmong(given, givesBack, functions, fields);
  return [...changed].flatMap(([list, where]): ImportGap[] =>
    shared.has(list)
      ? [
          {
            kind: 'value',
            what: `the list ${names.get(list) ?? ''}`.trim(),
            where,
            why: 'In Alice, something else shares this list, so when an item changes, it changes for both. In StoryStage each has a list of its own, so it changes in only one, and the film will play differently here.',
          },
        ]
      : [],
  );
}

/**
 * Every list that something else shared. A function's own variables are gone once it's over, so a
 * list it made and gave back is shared with nobody. One it gives back from a field is, and so is
 * one that something else in the function had too. Each is looked at once.
 */
function sharedAmong(
  given: readonly [NodeId, NodeId][],
  givesBack: readonly [NodeId, NodeId][],
  functions: ReadonlySet<NodeId>,
  fields: ReadonlySet<NodeId>,
): Set<NodeId> {
  const shared = new Set<NodeId>();
  /** From a shared list to what gives it back, and from a function to what takes its list. */
  const onTo = new Map<NodeId, NodeId[]>();
  const left: NodeId[] = [];
  const share = (id: NodeId) => {
    if (shared.has(id)) return;
    shared.add(id);
    left.push(id);
  };

  // Fields whose list a function gives to something, through other functions too.
  const backFrom = new Map<NodeId, NodeId[]>();
  for (const [f, from] of givesBack) also(backFrom, f, from);
  const taken = new Set<NodeId>();
  const taking: NodeId[] = [];
  for (const [to, from] of given) {
    if (functions.has(from)) {
      also(onTo, from, to);
      taking.push(from);
    } else {
      share(to);
      share(from);
    }
  }
  for (let f = taking.pop(); f; f = taking.pop()) {
    if (taken.has(f)) continue;
    taken.add(f);
    for (const from of backFrom.get(f) ?? [])
      if (functions.has(from)) taking.push(from);
      else if (fields.has(from)) share(from);
  }
  for (const [f, from] of givesBack) {
    also(onTo, from, f);
    if (fields.has(from)) share(f);
  }
  for (let id = left.pop(); id; id = left.pop()) for (const next of onTo.get(id) ?? []) share(next);
  return shared;
}
