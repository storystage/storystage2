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

/** What holds the list a value gives: a variable, a field, or a function that hands one back. */
function holderOf(e: Expression): NodeId | null {
  if (e.kind === 'variableRef') return e.variable;
  if (e.kind === 'fieldRef') return e.field;
  if (e.kind === 'functionCall' && e.callee.kind === 'user') return e.callee.method;
  return null;
}

export function sharedListGaps(program: Program): ImportGap[] {
  const names = new Map<NodeId, string>();
  /** Each list, and those it was the same list as, each way. */
  const shared = new Set<NodeId>();
  /** Each list with an item changed, and where that first happens. */
  const changed = new Map<NodeId, string>();

  const same = (a: NodeId | null, value: Expression | null) => {
    const b = value && holderOf(value);
    if (!a || !b || a === b) return;
    shared.add(a);
    shared.add(b);
  };

  const look = (node: AstNode, where: string, method: NodeId | null) => {
    if ('enabled' in node && node.enabled === false) return;
    switch (node.kind) {
      case 'field':
        names.set(node.id, node.name);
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
      case 'return':
        same(method, node.value);
        break;
    }
    for (const c of childrenOf(node)) look(c.node, where, method);
  };

  for (const t of program.types) {
    for (const f of t.fields) look(f, `${t.name}, set-up`, null);
    for (const m of t.methods) {
      names.set(m.id, m.name);
      look(m, `${t.name}.${m.name}`, m.id);
    }
    for (const l of t.listeners) look(l, `${t.name}.initializeEventListeners`, null);
  }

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
